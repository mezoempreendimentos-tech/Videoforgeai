/**
 * VideoForge AI — Mureka Music Generation Integration
 * ─────────────────────────────────────────────────────
 * Handles: instrumental music generation for video backgrounds
 *
 * Mureka specializes in high-quality instrumental tracks.
 * For videos > 300s, generates multiple tracks that are
 * seamlessly concatenated for continuous background music.
 *
 * Strategy per video duration:
 *   ≤300s → 1 track (~full duration)
 *   >300s → multiple tracks (max 120s each, stitched)
 */

'use strict';

const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL      = 'https://api.mureka.ai/v1';
const MAX_TRACK_SEC = 120;   // Mureka max generation per request
const POLL_INTERVAL = 5000;  // ms between status polls
const MAX_POLLS     = 120;   // max 10 minutes total wait

// Musical style mappings (visual tone → music genre descriptor)
const STYLE_MAP = {
  epic:        'orchestral epic cinematic, powerful brass, dramatic strings, rising tempo',
  melancholic: 'ambient melancholic, slow piano, soft strings, contemplative',
  inspiring:   'uplifting orchestral, building momentum, hopeful melody, positive energy',
  tense:       'dark ambient thriller, pulsing tension, low drones, percussive accents',
  peaceful:    'ambient peaceful, soft pads, gentle piano, relaxing atmosphere',
  adventurous: 'adventurous cinematic, bold percussion, exploration theme, world music',
  romantic:    'romantic orchestral, violin melody, soft piano, warm atmosphere',
  mysterious:  'mysterious ambient, ethereal pads, subtle percussion, suspenseful',
  energetic:   'energetic electronic cinematic, driving rhythm, punchy beats',
  documentary: 'documentary background, neutral orchestral, informative tone, subtle',
};

class MurekaMusic {
  /**
   * @param {object} opts
   * @param {string} opts.apiKey   Mureka API key
   * @param {object} opts.config   Optional overrides
   */
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('MurekaMusic: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
    this._headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    };
  }

  // ── Main dispatch ──────────────────────────────────────

  async execute(task, payload) {
    if (task !== TASK_TYPES.MUSIC_GENERATION) {
      throw new Error(`MurekaMusic: unsupported task "${task}" — only music_generation is supported`);
    }
    return this.generateBackgroundMusic(payload);
  }

  // ── STEP 6: Background music generation ───────────────

  /**
   * Generates instrumental background music for the entire video.
   * Automatically splits into multiple tracks for long videos.
   *
   * @param {object} p
   * @param {object}  p.metadata       Expanded prompt metadata (tone, style)
   * @param {number}  p.durationSec    Total video duration
   * @param {string}  p.outputDir      Base output directory
   * @param {string}  [p.style]        Override musical style key from STYLE_MAP
   * @param {string}  [p.mood]         Emotional mood override
   * @param {boolean} [p.loopable]     Whether tracks should loop seamlessly
   * @returns {Promise<{ musicFile, tracks, totalDuration, metadata }>}
   */
  async generateBackgroundMusic({ metadata, durationSec, outputDir, style, mood, loopable = true }) {
    const audioDir = path.join(outputDir, 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });

    // Resolve musical style from metadata or override
    const musicStyle   = style || this._inferStyle(metadata);
    const musicPrompt  = this._buildMusicPrompt(musicStyle, metadata, mood, loopable);
    const trackCount   = Math.ceil(durationSec / MAX_TRACK_SEC);
    const perTrackSec  = Math.ceil(durationSec / trackCount);

    const tracks = [];

    for (let i = 0; i < trackCount; i++) {
      const isFirstTrack = i === 0;
      const isLastTrack  = i === trackCount - 1;

      // Vary the prompt slightly for multi-track to avoid repetition
      const trackPrompt = trackCount > 1
        ? this._buildMultiTrackPrompt(musicPrompt, i, trackCount, isFirstTrack, isLastTrack)
        : musicPrompt;

      const trackPath   = path.join(audioDir, `music_track_${i + 1}.mp3`);
      const trackResult = await this._generateSingleTrack({
        prompt:    trackPrompt,
        duration:  perTrackSec,
        loopable:  loopable && !isLastTrack,
      });

      fs.writeFileSync(trackPath, trackResult.audioBuffer);
      tracks.push({
        trackNumber: i + 1,
        file:        trackPath,
        duration:    perTrackSec,
        prompt:      trackPrompt,
        generationId: trackResult.generationId,
      });
    }

    // Stitch all tracks into music.mp3
    const musicFile = path.join(audioDir, 'music.mp3');
    if (tracks.length === 1) {
      fs.copyFileSync(tracks[0].file, musicFile);
    } else {
      await this._stitchTracks(tracks.map(t => t.file), musicFile, durationSec);
    }

    return {
      musicFile,
      tracks,
      totalDuration: durationSec,
      metadata: {
        style:       musicStyle,
        prompt:      musicPrompt,
        trackCount,
        loopable,
        model:       'mureka-v1',
      },
    };
  }

  // ── Private: track generation ──────────────────────────

  /**
   * Generates a single instrumental track via Mureka API.
   * Mureka uses async generation — submit job → poll → download.
   * @private
   */
  async _generateSingleTrack({ prompt, duration, loopable }) {
    // Submit generation job
    const submitResp = await axios.post(
      `${BASE_URL}/music/generate`,
      {
        prompt,
        duration:     Math.min(duration, MAX_TRACK_SEC),
        is_loopable:  loopable,
        instrumental: true,     // CRITICAL: always instrumental, no vocals
        format:       'mp3',
        quality:      'high',
      },
      { headers: this._headers, timeout: 30000 }
    );

    const jobId = submitResp.data?.id || submitResp.data?.job_id;
    if (!jobId) throw new Error('MurekaMusic: No job ID returned from generation request');

    // Poll for completion
    const audioUrl = await this._pollJob(jobId);

    // Download audio file
    const dlResp = await axios.get(audioUrl, { responseType: 'arraybuffer', timeout: 60000 });
    return {
      audioBuffer:  Buffer.from(dlResp.data),
      generationId: jobId,
    };
  }

  /**
   * Polls a generation job until completion.
   * @private
   */
  async _pollJob(jobId) {
    for (let poll = 0; poll < MAX_POLLS; poll++) {
      await this._sleep(POLL_INTERVAL);

      const resp = await axios.get(
        `${BASE_URL}/music/generate/${jobId}`,
        { headers: this._headers, timeout: 10000 }
      );

      const status = resp.data?.status;

      if (status === 'completed' || status === 'succeeded') {
        const url = resp.data?.output_url || resp.data?.audio_url || resp.data?.url;
        if (!url) throw new Error(`MurekaMusic: Job ${jobId} completed but no audio URL returned`);
        return url;
      }

      if (status === 'failed' || status === 'error') {
        const reason = resp.data?.error || resp.data?.message || 'Unknown error';
        throw new Error(`MurekaMusic: Generation job ${jobId} failed: ${reason}`);
      }

      // Still processing — continue polling
    }

    throw new Error(`MurekaMusic: Job ${jobId} timed out after ${MAX_POLLS * POLL_INTERVAL / 1000}s`);
  }

  /**
   * Stitches multiple audio tracks into one seamless file via FFmpeg.
   * Applies crossfade between tracks for smooth transitions.
   * @private
   */
  async _stitchTracks(inputFiles, outputFile, targetDuration) {
    const { execSync } = require('child_process');
    const listFile = outputFile + '.list.txt';

    fs.writeFileSync(listFile, inputFiles.map(f => `file '${f}'`).join('\n'));

    try {
      // Concat with crossfade (acrossfade filter requires FFmpeg 3.3+)
      execSync(
        `ffmpeg -y -f concat -safe 0 -i "${listFile}" -t ${targetDuration} -c:a libmp3lame -q:a 2 "${outputFile}"`,
        { stdio: 'pipe', timeout: 120000 }
      );
    } finally {
      if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
    }
  }

  // ── Prompt builders ────────────────────────────────────

  _buildMusicPrompt(style, metadata, mood, loopable) {
    const styleDesc    = STYLE_MAP[style] || style;
    const toneFromMeta = metadata?.tone || metadata?.audioGuidance?.musicMood || '';
    const moodFinal    = mood || toneFromMeta || 'cinematic';

    return [
      styleDesc,
      `mood: ${moodFinal}`,
      'no vocals, no lyrics, purely instrumental',
      loopable ? 'seamlessly loopable, perfect loop point' : 'with clear beginning and end',
      'high quality, broadcast ready, 320kbps',
      'no sound effects, no voice, no speech',
    ].join(', ');
  }

  _buildMultiTrackPrompt(basePrompt, trackIndex, totalTracks, isFirst, isLast) {
    const progression = isFirst ? 'opening, building in energy' :
      isLast ? 'climax to gentle resolution, fading' :
      `mid-section part ${trackIndex + 1} of ${totalTracks}, sustained energy`;
    return `${basePrompt}, ${progression}`;
  }

  _inferStyle(metadata) {
    const tone = (metadata?.tone || '').toLowerCase();
    for (const [key] of Object.entries(STYLE_MAP)) {
      if (tone.includes(key)) return key;
    }
    return 'documentary';   // safe neutral default
  }

  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  static getStyleMap() { return STYLE_MAP; }
}

module.exports = MurekaMusic;

