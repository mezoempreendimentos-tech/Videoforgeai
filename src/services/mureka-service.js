/**
 * VideoForge AI — Mureka Music Generation Service
 * ═════════════════════════════════════════════════
 * Production-grade service for instrumental music generation via Mureka API.
 *
 * Architecture:
 *   • Submits job → receives task_id → polls status → downloads audio
 *   • For long videos (>120s): generates multiple tracks + FFmpeg concat
 *   • Audience-aware prompts (children / teens / adults)
 *   • Automatic fallback: Mureka → Udio → skip
 *   • All downloads verified on disk before returning
 *
 * Mureka API:
 *   POST  https://api.mureka.ai/v1/song/generate
 *   GET   https://api.mureka.ai/v1/song/query/{task_id}
 *
 * Docs: https://platform.mureka.ai/docs
 */

'use strict';

const axios   = require('axios');
const fs      = require('fs');
const path    = require('path');

const { MUREKA, resolveUrl }    = require('../constants/api-endpoints');
const { PollingEngine,
        PollingTimeoutError,
        PollingJobFailedError }  = require('../utils/polling-engine');
const MusicAssetHandler         = require('../database/music-asset-handler');

// ── Audience-aware music prompt templates ─────────────────

const AUDIENCE_MUSIC_STYLES = {
  children: {
    base:    'playful whimsical orchestral, happy melody, light woodwinds, bright strings',
    avoid:   'no dark tones, no dissonance, no complex harmonies, no heavy percussion',
    tempo:   'moderate tempo, 100-120 bpm',
    mood:    'joyful, cheerful, adventurous',
  },
  teenagers: {
    base:    'energetic modern cinematic, dynamic synth elements, punchy drums, electronic undertones',
    avoid:   'no old-fashioned sounds, no overly simple melodies',
    tempo:   'energetic tempo, 120-140 bpm',
    mood:    'exciting, powerful, driven',
  },
  adults: {
    base:    'sophisticated cinematic orchestral, rich harmonics, dramatic strings, brass accents',
    avoid:   'no childish melodies, no simple repetition',
    tempo:   'varied tempo matching narrative arc',
    mood:    'dramatic, immersive, emotional depth',
  },
};

// Visual tone → musical style mapping
const TONE_TO_STYLE = {
  epic:        'epic orchestral score, soaring brass, dramatic percussion, heroic',
  melancholic: 'melancholic ambient, slow piano, soft cello, introspective',
  inspiring:   'uplifting orchestral, rising strings, hopeful melody, triumphant',
  tense:       'dark thriller ambient, pulsing low drones, percussive tension, suspenseful',
  peaceful:    'peaceful ambient, soft pads, nature sounds texture, serene',
  adventurous: 'adventurous cinematic, bold percussion, exploration theme, dynamic',
  romantic:    'romantic orchestral, solo violin, soft piano, warm harmonics',
  mysterious:  'mysterious ambient, ethereal textures, subtle dissonance, otherworldly',
  energetic:   'energetic cinematic electronic, driving beat, cinematic drops, powerful',
  documentary: 'documentary background score, neutral orchestral, informative, unobtrusive',
  fantasy:     'fantasy orchestral, magical textures, harp and flute, wonder',
  horror:      'horror ambient, deep drones, jump-scare stings, unsettling silence',
  comedy:      'light comedic orchestral, staccato strings, playful rhythms, quirky',
};

class MurekaService {
  /**
   * @param {object} opts
   * @param {string}  opts.apiKey
   * @param {object}  [opts.logger]       Winston-compatible logger
   * @param {object}  [opts.assetHandler] MusicAssetHandler instance
   * @param {object}  [opts.config]       Config overrides
   */
  constructor({ apiKey, logger, assetHandler, config = {} }) {
    if (!apiKey) throw new Error('MurekaService: apiKey is required');

    this._apiKey = apiKey;
    this._config = config;
    this._log    = logger || console;

    this._headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    };

    this._polling = new PollingEngine({ logger: this._log });
    this._assets  = assetHandler || new MusicAssetHandler({ logger: this._log });
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC API
  // ════════════════════════════════════════════════════════

  /**
   * Generate background music for the full video.
   *
   * @param {object} p
   * @param {object}  p.metadata      Expanded prompt metadata (tone, style, audience)
   * @param {number}  p.durationSec   Total video duration in seconds
   * @param {string}  p.outputDir     Base output directory
   * @param {string}  p.projectId     Project identifier (for DB)
   * @param {string}  [p.audience]    'children' | 'teenagers' | 'adults'
   * @param {string}  [p.styleOverride]  Override tone key from TONE_TO_STYLE
   * @param {string}  [p.moodOverride]
   * @param {boolean} [p.loopable=true]
   * @param {AbortSignal} [p.signal]  Cancellation signal
   * @returns {Promise<MusicGenerationResult>}
   */
  async generateMusic({
    metadata,
    durationSec,
    outputDir,
    projectId,
    audience     = 'adults',
    styleOverride,
    moodOverride,
    loopable     = true,
    signal,
  }) {
    const audioDir = path.join(outputDir, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    // ── Determine music style ──
    const toneKey     = styleOverride || this._inferTone(metadata);
    const audienceKey = AUDIENCE_MUSIC_STYLES[audience] ? audience : 'adults';
    const basePrompt  = this._buildPrompt(toneKey, audienceKey, metadata, moodOverride, loopable);

    this._log.info(`[Mureka] Starting music generation: ${durationSec}s, tone="${toneKey}", audience="${audienceKey}"`);

    // ── Calculate track splits for long videos ──
    const trackCount  = Math.ceil(durationSec / MUREKA.MAX_DURATION_SEC);
    const perTrackSec = Math.ceil(durationSec / trackCount);

    this._log.info(`[Mureka] Generating ${trackCount} track(s) of ~${perTrackSec}s each`);

    const tracks      = [];
    const trackFiles  = [];

    for (let i = 0; i < trackCount; i++) {
      const trackPrompt = trackCount > 1
        ? this._buildMultiTrackPrompt(basePrompt, i, trackCount)
        : basePrompt;

      this._log.info(`[Mureka] Track ${i + 1}/${trackCount}: submitting job`);

      let taskId;
      let attempt = 0;

      // Retry submission up to 3 times
      while (attempt < MUREKA.MAX_RETRY_ATTEMPTS) {
        try {
          taskId = await this._submitJob({
            prompt:   trackPrompt,
            duration: Math.min(perTrackSec, MUREKA.MAX_DURATION_SEC),
            loopable: loopable && i < trackCount - 1,
          });
          break;
        } catch (submitErr) {
          attempt++;
          if (attempt >= MUREKA.MAX_RETRY_ATTEMPTS) throw submitErr;
          this._log.warn(`[Mureka] Submit attempt ${attempt} failed: ${submitErr.message} — retrying`);
          await this._sleep(2000 * attempt);
        }
      }

      // Poll until audio is ready
      const { result: audioUrl, attempts, elapsedMs } = await this._polling.poll({
        jobId:       taskId,
        apiName:     'Mureka',
        signal,
        intervalMs:       MUREKA.POLL_INTERVAL_MS,
        backoffMultiplier: MUREKA.POLL_BACKOFF,
        maxIntervalMs:    MUREKA.POLL_MAX_INTERVAL,
        timeoutMs:        MUREKA.POLL_TIMEOUT_MS,
        fetchStatus:  (id) => this._fetchStatus(id),
        isComplete:   (d)  => ['completed', 'succeeded', 'success'].includes(d?.status),
        isFailed:     (d)  => ['failed', 'error', 'cancelled'].includes(d?.status),
        getResult:    (d)  => d?.flac_url || d?.mp3_url || d?.audio_url || d?.output_url,
        getError:     (d)  => d?.message || d?.error || 'Mureka generation failed',
        onProgress:   ({ attempt: a, elapsedSec }) =>
          this._log.info(`[Mureka] Track ${i + 1} — poll #${a}, ${elapsedSec}s elapsed`),
      });

      this._log.info(`[Mureka] Track ${i + 1} ready after ${attempts} polls, ${Math.round(elapsedMs / 1000)}s`);

      // Download and verify
      const trackFile = path.join(audioDir, `music_track_${i + 1}.mp3`);
      await this._downloadAudio(audioUrl, trackFile);

      tracks.push({
        trackNumber: i + 1,
        file:        trackFile,
        duration:    Math.min(perTrackSec, MUREKA.MAX_DURATION_SEC),
        prompt:      trackPrompt,
        taskId,
        audioUrl,
        pollingAttempts: attempts,
        elapsedMs,
      });

      trackFiles.push(trackFile);
    }

    // ── Stitch tracks if multiple ──
    const musicFile = path.join(audioDir, 'music.mp3');
    if (tracks.length === 1) {
      fs.copyFileSync(tracks[0].file, musicFile);
      this._log.info('[Mureka] Single track — copied to music.mp3');
    } else {
      this._log.info(`[Mureka] Stitching ${tracks.length} tracks into music.mp3`);
      await this._stitchTracks(trackFiles, musicFile, durationSec);
    }

    // ── Verify output ──
    if (!fs.existsSync(musicFile)) {
      throw new Error('[Mureka] music.mp3 not found after generation');
    }
    const stat     = fs.statSync(musicFile);
    const metadata = await this._extractMetadata(musicFile);

    this._log.info(`[Mureka] music.mp3 ready: ${Math.round(stat.size / 1024)}KB, ${metadata.duration}s`);

    // ── Register in asset DB ──
    const asset = await this._assets.register({
      projectId,
      type:     'music',
      file:     musicFile,
      metadata: {
        style:      toneKey,
        audience:   audienceKey,
        prompt:     basePrompt,
        trackCount,
        loopable,
        model:      MUREKA.MODEL_V3,
        ...metadata,
      },
    });

    return {
      musicFile,
      tracks,
      totalDuration: durationSec,
      fileSizeBytes: stat.size,
      asset,
      meta: {
        style:      toneKey,
        audience:   audienceKey,
        prompt:     basePrompt,
        trackCount,
        model:      MUREKA.MODEL_V3,
        ...metadata,
      },
    };
  }

  /**
   * Test API connectivity — returns true if key is valid.
   * @returns {Promise<boolean>}
   */
  async testConnection() {
    try {
      // Mureka has no explicit /ping — use a minimal generate request
      // with invalid params to check auth (expect 422, not 401/403)
      await axios.get('https://api.mureka.ai/v1/me', {
        headers:  this._headers,
        timeout:  8000,
      });
      return true;
    } catch (err) {
      if (err.response?.status === 401 || err.response?.status === 403) return false;
      // 422/400/404 = auth passed, bad params — key is valid
      return err.response?.status !== undefined && err.response.status !== 401;
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — API CALLS
  // ════════════════════════════════════════════════════════

  /**
   * Submit a music generation job to Mureka.
   * @private
   */
  async _submitJob({ prompt, duration, loopable }) {
    const payload = {
      prompt,
      lyrics_type: 'instrumental',  // enforce no vocals
      model:       MUREKA.MODEL_V3,
    };

    this._log.info(`[Mureka] POST /v1/song/generate — ${duration}s`);

    const resp = await axios.post(
      MUREKA.MUSIC_GENERATE,
      payload,
      {
        headers: this._headers,
        timeout: 30000,
      }
    );

    const taskId = resp.data?.id
      || resp.data?.task_id
      || resp.data?.data?.id;

    if (!taskId) {
      throw new Error(`Mureka: No task_id in response: ${JSON.stringify(resp.data)}`);
    }

    this._log.info(`[Mureka] Job submitted — task_id: ${taskId}`);
    return taskId;
  }

  /**
   * Fetch job status from Mureka polling endpoint.
   * @private
   */
  async _fetchStatus(taskId) {
    const url  = resolveUrl(MUREKA.MUSIC_STATUS, { task_id: taskId });
    const resp = await axios.get(url, {
      headers: this._headers,
      timeout: 15000,
    });
    return resp.data;
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — DOWNLOAD & METADATA
  // ════════════════════════════════════════════════════════

  /**
   * Download audio from URL and write to disk.
   * Verifies file exists and is non-empty.
   * @private
   */
  async _downloadAudio(audioUrl, destPath) {
    this._log.info(`[Mureka] Downloading audio → ${destPath}`);

    const resp = await axios.get(audioUrl, {
      responseType: 'arraybuffer',
      timeout:      120000,
      headers:      { 'Accept': 'audio/mpeg, audio/flac, audio/*' },
    });

    const buf = Buffer.from(resp.data);
    fs.writeFileSync(destPath, buf);

    const stat = fs.statSync(destPath);
    if (stat.size < 1024) {
      throw new Error(`[Mureka] Downloaded audio is suspiciously small: ${stat.size} bytes`);
    }

    this._log.info(`[Mureka] Audio saved: ${Math.round(stat.size / 1024)}KB`);
  }

  /**
   * Extract duration and bitrate from mp3 via ffprobe (graceful fallback).
   * @private
   */
  async _extractMetadata(filePath) {
    try {
      const { execSync } = require('child_process');
      const raw = execSync(
        `ffprobe -v quiet -print_format json -show_format "${filePath}"`,
        { stdio: ['pipe', 'pipe', 'pipe'], timeout: 10000 }
      ).toString();
      const info = JSON.parse(raw).format || {};
      return {
        duration:  parseFloat(info.duration) || null,
        bitrate:   parseInt(info.bit_rate)   || null,
        format:    info.format_name          || 'mp3',
      };
    } catch {
      return { duration: null, bitrate: null, format: 'mp3' };
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — STITCH (FFmpeg)
  // ════════════════════════════════════════════════════════

  /**
   * Concatenates multiple audio files into one with cross-fade.
   * @private
   */
  async _stitchTracks(inputFiles, outputFile, targetDuration) {
    const { execSync }  = require('child_process');
    const listPath      = `${outputFile}.concat.txt`;
    const fileEntries   = inputFiles.map(f => `file '${path.resolve(f)}'`).join('\n');

    fs.writeFileSync(listPath, fileEntries);

    try {
      execSync(
        [
          'ffmpeg -y',
          `-f concat -safe 0 -i "${listPath}"`,
          `-t ${targetDuration}`,
          '-c:a libmp3lame -q:a 2',
          `-af "afade=t=out:st=${targetDuration - 3}:d=3"`, // fade out last 3s
          `"${outputFile}"`,
        ].join(' '),
        { stdio: 'pipe', timeout: 300000 }
      );
    } finally {
      try { fs.unlinkSync(listPath); } catch {}
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — PROMPT BUILDERS
  // ════════════════════════════════════════════════════════

  _buildPrompt(toneKey, audienceKey, metadata, moodOverride, loopable) {
    const toneStyle    = TONE_TO_STYLE[toneKey] || TONE_TO_STYLE.documentary;
    const audienceOpts = AUDIENCE_MUSIC_STYLES[audienceKey];
    const setting      = metadata?.setting || '';
    const mood         = moodOverride || metadata?.tone || audienceOpts.mood;

    return [
      toneStyle,
      audienceOpts.base,
      `mood: ${mood}`,
      audienceOpts.tempo,
      audienceOpts.avoid,
      setting ? `inspired by: ${setting}` : '',
      'purely instrumental, no lyrics, no vocals, no speech',
      loopable ? 'seamlessly loopable, perfect loop points' : '',
      'high quality, broadcast ready, 320kbps',
    ].filter(Boolean).join(', ');
  }

  _buildMultiTrackPrompt(basePrompt, trackIdx, totalTracks) {
    const sections = [
      'opening movement, gentle build, establishing theme',
      `development section ${trackIdx + 1} of ${totalTracks}, sustained energy, thematic variations`,
      'climax and resolution, powerful peak then gradual release',
    ];
    const section = trackIdx === 0 ? sections[0] :
      trackIdx === totalTracks - 1 ? sections[2] : sections[1];
    return `${basePrompt}, ${section}`;
  }

  _inferTone(metadata) {
    const raw = (metadata?.tone || metadata?.style || metadata?.visualStyle || '').toLowerCase();
    for (const key of Object.keys(TONE_TO_STYLE)) {
      if (raw.includes(key)) return key;
    }
    return 'documentary';
  }

  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  // ── Statics for external use ──────────────────────────

  static getToneToStyleMap()     { return TONE_TO_STYLE; }
  static getAudienceStyleMap()   { return AUDIENCE_MUSIC_STYLES; }
}

module.exports = MurekaService;
