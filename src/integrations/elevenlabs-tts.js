/**
 * VideoForge AI — ElevenLabs Text-to-Speech Integration
 * ────────────────────────────────────────────────────────
 * Handles: full narration synthesis, per-scene audio segments
 *
 * Features:
 *   - Multilingual narration (30+ languages)
 *   - Voice cloning support (via voice_id)
 *   - Per-scene granular synthesis with timing metadata
 *   - Automatic file saving to output directory
 *
 * Voices recommended for narration:
 *   - Rachel        (en, warm, narrative)
 *   - Mateus        (pt-BR, clear)
 *   - Antoni        (en, professional)
 *   - Adam          (en, authoritative)
 *   - Custom cloned voice via voice_id
 */

'use strict';

const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL      = 'https://api.elevenlabs.io/v1';
const DEFAULT_VOICE = 'Rachel';   // Default English voice

// Pre-curated voice catalog (id → display info)
const VOICE_CATALOG = {
  'Rachel':   { id: '21m00Tcm4TlvDq8ikWAM', lang: 'en', style: 'warm narrative' },
  'Adam':     { id: 'pNInz6obpgDQGcFmaJgB', lang: 'en', style: 'professional' },
  'Antoni':   { id: 'ErXwobaYiN019PkySvjV', lang: 'en', style: 'crisp clear' },
  'Bella':    { id: 'EXAVITQu4vr4xnSDxMaL', lang: 'en', style: 'soft expressive' },
  'Elli':     { id: 'MF3mGyEYCl7XYWbV9V6O', lang: 'en', style: 'young energetic' },
  'Josh':     { id: 'TxGEqnHWrfWFTfGW9XjX', lang: 'en', style: 'deep authoritative' },
  'Arnold':   { id: 'VR6AewLTigWG4xSOukaG', lang: 'en', style: 'strong decisive' },
  'Mateus':   { id: 'cjVigY5qzO86Huf0OWal', lang: 'pt', style: 'clear narrator' },
};

class ElevenLabsTTS {
  /**
   * @param {object} opts
   * @param {string} opts.apiKey   ElevenLabs API key
   * @param {object} opts.config   Optional overrides: voiceId, model, stability, similarityBoost
   */
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('ElevenLabsTTS: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
    this._headers = {
      'xi-api-key':   apiKey,
      'Content-Type': 'application/json',
    };
  }

  // ── Main dispatch ──────────────────────────────────────

  async execute(task, payload) {
    if (task !== TASK_TYPES.TEXT_TO_SPEECH) {
      throw new Error(`ElevenLabsTTS: unsupported task "${task}" — only text_to_speech is supported`);
    }
    return this.synthesizeNarration(payload);
  }

  // ── STEP 5: Full narration synthesis ──────────────────

  /**
   * Synthesizes complete narration from storyboard scene texts.
   * Produces one combined narration.mp3 + per-scene segments.
   *
   * @param {object} p
   * @param {Array}   p.scenes          Storyboard scenes with .narrationText
   * @param {string}  p.outputDir       Base output directory
   * @param {string}  [p.voiceName]     Voice name from VOICE_CATALOG
   * @param {string}  [p.voiceId]       Custom voice ID (overrides voiceName)
   * @param {string}  [p.language]      Language code (e.g. 'pt-BR', 'en-US')
   * @param {string}  [p.style]         Speaking style: 'narrative'|'documentary'
   * @returns {Promise<{ narrationFile, segments, totalDuration, metadata }>}
   */
  async synthesizeNarration({ scenes, outputDir, voiceName, voiceId, language = 'pt-BR', style = 'narrative' }) {
    const audioDir = path.join(outputDir, 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });

    // Resolve voice ID
    const resolvedVoiceId = voiceId || this._resolveVoiceId(voiceName || DEFAULT_VOICE, language);

    // Filter scenes with narration text
    const narratedScenes = scenes.filter(s => s.narrationText?.trim());

    if (narratedScenes.length === 0) {
      throw new Error('ElevenLabsTTS: No scenes contain narration text');
    }

    // Synthesize per-scene segments in batches (ElevenLabs recommends sequential)
    const segments = [];
    for (const scene of narratedScenes) {
      const segmentPath = path.join(audioDir, `narration_scene_${scene.sceneNumber}.mp3`);
      const audioBuffer = await this._synthesizeSegment({
        text:    this._cleanText(scene.narrationText),
        voiceId: resolvedVoiceId,
        style,
      });

      fs.writeFileSync(segmentPath, audioBuffer);
      const duration = await this._estimateDuration(scene.narrationText);

      segments.push({
        sceneNumber: scene.sceneNumber,
        file:        segmentPath,
        text:        scene.narrationText,
        duration,
      });
    }

    // Combine all segments into one narration.mp3 via FFmpeg concat
    const combinedPath = path.join(audioDir, 'narration.mp3');
    await this._concatAudio(segments.map(s => s.file), combinedPath);

    const totalDuration = segments.reduce((sum, s) => sum + s.duration, 0);

    return {
      narrationFile: combinedPath,
      segments,
      totalDuration,
      metadata: {
        voiceId:    resolvedVoiceId,
        voiceName:  voiceName || DEFAULT_VOICE,
        language,
        sceneCount: segments.length,
        model:      this._config.model || 'eleven_multilingual_v2',
      },
    };
  }

  // ── Helpers ────────────────────────────────────────────

  /**
   * Calls ElevenLabs API for a single text segment.
   * @private
   */
  async _synthesizeSegment({ text, voiceId, style }) {
    const modelId = this._config.model || 'eleven_multilingual_v2';

    // Voice settings tuned for narration
    const voiceSettings = {
      stability:         this._config.stability        ?? 0.65,  // slight variation for natural feel
      similarity_boost:  this._config.similarityBoost  ?? 0.80,
      style:             style === 'documentary' ? 0.4 : 0.2,
      use_speaker_boost: true,
    };

    const response = await axios.post(
      `${BASE_URL}/text-to-speech/${voiceId}`,
      { text, model_id: modelId, voice_settings: voiceSettings },
      {
        headers:         { ...this._headers, Accept: 'audio/mpeg' },
        responseType:    'arraybuffer',
        timeout:         Number(process.env.API_TIMEOUT_MS) || 120000,
      }
    );

    return Buffer.from(response.data);
  }

  /**
   * Concatenates multiple MP3 segments using FFmpeg.
   * @private
   */
  async _concatAudio(inputFiles, outputFile) {
    const { execSync } = require('child_process');
    if (inputFiles.length === 1) {
      fs.copyFileSync(inputFiles[0], outputFile);
      return;
    }

    // Create FFmpeg concat list
    const listFile = outputFile + '.list.txt';
    fs.writeFileSync(listFile, inputFiles.map(f => `file '${f}'`).join('\n'));

    try {
      execSync(
        `ffmpeg -y -f concat -safe 0 -i "${listFile}" -c copy "${outputFile}"`,
        { stdio: 'pipe', timeout: 60000 }
      );
    } finally {
      if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
    }
  }

  /**
   * Estimates audio duration from text length (rough heuristic).
   * Average speaking speed: 150 words/min for narration.
   * @private
   */
  _estimateDuration(text) {
    const words   = text.trim().split(/\s+/).length;
    const minutes = words / 150;
    return Math.ceil(minutes * 60);
  }

  /**
   * Cleans text for TTS (removes markdown, excessive punctuation).
   * @private
   */
  _cleanText(text) {
    return text
      .replace(/\*+/g, '')
      .replace(/_+/g,  '')
      .replace(/#+\s*/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /**
   * Resolves voice ID from name, with language fallback.
   * @private
   */
  _resolveVoiceId(voiceName, language) {
    const voice = VOICE_CATALOG[voiceName];
    if (voice) return voice.id;

    // Language-based fallback
    if (language.startsWith('pt')) return VOICE_CATALOG['Mateus'].id;
    return VOICE_CATALOG['Rachel'].id;
  }

  // ── Account/listing ────────────────────────────────────

  async getAvailableVoices() {
    const resp = await axios.get(`${BASE_URL}/voices`, { headers: this._headers });
    return resp.data.voices.map(v => ({
      id:          v.voice_id,
      name:        v.name,
      category:    v.category,
      description: v.description,
      previewUrl:  v.preview_url,
      labels:      v.labels,
    }));
  }

  async getUserInfo() {
    const resp = await axios.get(`${BASE_URL}/user`, { headers: this._headers });
    return {
      tier:          resp.data.subscription?.tier,
      characterLimit: resp.data.subscription?.character_limit,
      charactersUsed: resp.data.subscription?.character_count,
      nextReset:      resp.data.subscription?.next_character_count_reset_unix,
    };
  }

  static getVoiceCatalog() {
    return VOICE_CATALOG;
  }
}

module.exports = ElevenLabsTTS;

