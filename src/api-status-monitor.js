/**
 * VideoForge AI — API Status Monitor
 * ─────────────────────────────────────
 * Runs periodic health checks on all configured APIs
 * and emits real-time status updates via WebSocket.
 *
 * Health check strategy per API:
 *   - LLMs: minimal generation request (1 token)
 *   - Image: validation only (no generation — expensive)
 *   - Video: validate credentials endpoint
 *   - TTS: minimal synthesis (1 word)
 *   - Local tools: process check (ffmpeg)
 */

'use strict';

const { exec }  = require('child_process');
const https     = require('https');
const logger    = require('./utils/logger');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;   // 5 minutes
const PING_TIMEOUT_MS   = 8000;

const STATUS = { OK: 'ok', DEGRADED: 'degraded', DOWN: 'down', UNKNOWN: 'unknown', UNCONFIGURED: 'unconfigured' };

class StatusMonitor {
  constructor(db, io) {
    this.db       = db;
    this.io       = io;
    this._timer   = null;
    this._running = false;
  }

  start() {
    if (this._running) return;
    this._running = true;
    logger.info('[StatusMonitor] Started — interval: 5min');
    this._runChecks();   // immediate first run
    this._timer = setInterval(() => this._runChecks(), CHECK_INTERVAL_MS);
  }

  stop() {
    if (this._timer) clearInterval(this._timer);
    this._running = false;
    logger.info('[StatusMonitor] Stopped');
  }

  /**
   * Trigger an immediate check for a specific API (called from UI).
   * @param {string} apiId
   * @returns {Promise<object>} status result
   */
  async checkApi(apiId) {
    const checker = HEALTH_CHECKS[apiId];
    if (!checker) return this._unknownStatus(apiId, 'No health check defined');

    const config = this.db.getApiConfig(apiId);
    if (!config?.encryptedKey && !this._hasEnvKey(apiId)) {
      return this._saveAndEmit(apiId, { status: STATUS.UNCONFIGURED, message: 'No API key configured', latency: null });
    }

    const start = Date.now();
    try {
      await checker(this._getKey(apiId));
      const latency = Date.now() - start;
      return this._saveAndEmit(apiId, { status: STATUS.OK, message: 'Healthy', latency });
    } catch (err) {
      const latency = Date.now() - start;
      const degraded = err.status === 429 || /rate.limit/i.test(err.message);
      return this._saveAndEmit(apiId, {
        status:  degraded ? STATUS.DEGRADED : STATUS.DOWN,
        message: err.message || String(err),
        latency,
      });
    }
  }

  async _runChecks() {
    logger.debug('[StatusMonitor] Running health checks...');
    const allApiIds = Object.keys(HEALTH_CHECKS);
    // Run all checks in parallel (with concurrency limit of 4)
    const chunks = this._chunk(allApiIds, 4);
    for (const chunk of chunks) {
      await Promise.allSettled(chunk.map(id => this.checkApi(id)));
    }
    logger.debug('[StatusMonitor] Health checks complete');
  }

  _saveAndEmit(apiId, status) {
    const result = { ...status, apiId, checkedAt: new Date().toISOString() };
    this.db.saveHealthStatus(apiId, result);
    if (this.io) this.io.emit('api:status_update', result);
    return result;
  }

  _unknownStatus(apiId, message) {
    return this._saveAndEmit(apiId, { status: STATUS.UNKNOWN, message, latency: null });
  }

  _getKey(apiId) {
    const { Encryption } = require('./encryption');
    const enc    = new Encryption();
    const config = this.db.getApiConfig(apiId);
    if (config?.encryptedKey) return enc.decrypt(config.encryptedKey);
    return process.env[ENV_KEYS[apiId]] || '';
  }

  _hasEnvKey(apiId) {
    const envKey = ENV_KEYS[apiId];
    return envKey ? !!process.env[envKey] : false;
  }

  _chunk(arr, size) {
    const result = [];
    for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
    return result;
  }
}

// ── ENV key mapping ────────────────────────────────────────
const ENV_KEYS = {
  'google-gemini':      'GOOGLE_GEMINI_API_KEY',
  'google-imagen':      'GOOGLE_CLOUD_API_KEY',
  'google-tts':         'GOOGLE_CLOUD_API_KEY',
  'openai-gpt':         'OPENAI_API_KEY',
  'openai-dalle':       'OPENAI_API_KEY',
  'openai-tts':         'OPENAI_API_KEY',
  'anthropic-claude':   'ANTHROPIC_API_KEY',
  'elevenlabs-tts':     'ELEVENLABS_API_KEY',
  'stability-ai':       'STABILITY_API_KEY',
  'runway-video':       'RUNWAYML_API_KEY',
  'pika-labs':          'PIKA_API_KEY',
  'mureka-music':       'MUREKA_API_KEY',
  'udio-music':         'UDIO_API_KEY',
  'replicate-models':   'REPLICATE_API_TOKEN',
  'huggingface-models': 'HUGGINGFACE_API_KEY',
  'ffmpeg-compiler':    '',
};

// ── Health check implementations ──────────────────────────
// Each function should resolve on success, reject on failure.
// Ping endpoints should be cheap (no generation).
const HEALTH_CHECKS = {
  'google-gemini': async (key) => {
    const resp = await _fetch(`https://generativelanguage.googleapis.com/v1/models?key=${key}`);
    if (!resp.ok) throw Object.assign(new Error('Gemini API error'), { status: resp.status });
  },

  'google-imagen': async (key) => {
    // Validate by listing available models
    const resp = await _fetch(`https://us-central1-aiplatform.googleapis.com/v1/projects/-/locations/us-central1/models?key=${key}`);
    if (resp.status === 401 || resp.status === 403) throw Object.assign(new Error('Unauthorized'), { status: resp.status });
  },

  'google-tts': async (key) => {
    const resp = await _fetch(`https://texttospeech.googleapis.com/v1/voices?key=${key}`);
    if (!resp.ok) throw Object.assign(new Error('TTS API error'), { status: resp.status });
  },

  'openai-gpt': async (key) => {
    const resp = await _fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('OpenAI API error'), { status: resp.status });
  },

  'openai-dalle': async (key) => {
    const resp = await _fetch('https://api.openai.com/v1/models/dall-e-3', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('DALL-E API error'), { status: resp.status });
  },

  'openai-tts': async (key) => {
    const resp = await _fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('OpenAI TTS error'), { status: resp.status });
  },

  'anthropic-claude': async (key) => {
    const resp = await _fetch('https://api.anthropic.com/v1/models', {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    });
    if (!resp.ok) throw Object.assign(new Error('Claude API error'), { status: resp.status });
  },

  'elevenlabs-tts': async (key) => {
    const resp = await _fetch('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': key } });
    if (!resp.ok) throw Object.assign(new Error('ElevenLabs API error'), { status: resp.status });
  },

  'stability-ai': async (key) => {
    const resp = await _fetch('https://api.stability.ai/v1/user/account', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('Stability AI error'), { status: resp.status });
  },

  'runway-video': async (key) => {
    const resp = await _fetch('https://api.dev.runwayml.com/v1/organization', {
      headers: { Authorization: `Bearer ${key}`, 'X-Runway-Version': '2024-11-06' },
    });
    if (!resp.ok) throw Object.assign(new Error('Runway API error'), { status: resp.status });
  },

  'pika-labs': async (_key) => {
    // Pika Labs API is invite-only — just verify connectivity
    const resp = await _fetch('https://api.pika.art/ping');
    if (!resp.ok && resp.status !== 401) throw new Error('Pika Labs unreachable');
  },

  'mureka-music': async (key) => {
    const resp = await _fetch('https://api.mureka.ai/v1/account', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('Mureka API error'), { status: resp.status });
  },

  'udio-music': async (_key) => {
    // Udio public API — basic connectivity check
    const resp = await _fetch('https://www.udio.com/api/health');
    if (!resp.ok) throw new Error('Udio unreachable');
  },

  'replicate-models': async (key) => {
    const resp = await _fetch('https://api.replicate.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('Replicate API error'), { status: resp.status });
  },

  'huggingface-models': async (key) => {
    const resp = await _fetch('https://huggingface.co/api/whoami', { headers: { Authorization: `Bearer ${key}` } });
    if (!resp.ok) throw Object.assign(new Error('HuggingFace API error'), { status: resp.status });
  },

  'ffmpeg-compiler': async (_key) => {
    return new Promise((resolve, reject) => {
      exec('ffmpeg -version', (err) => {
        if (err) reject(new Error('FFmpeg not found. Install from https://ffmpeg.org/download.html'));
        else resolve();
      });
    });
  },
};

/** Minimal fetch wrapper with timeout */
function _fetch(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Request timeout')), PING_TIMEOUT_MS);
    const urlObj  = new URL(url);
    const reqOpts = {
      hostname: urlObj.hostname,
      path:     urlObj.pathname + urlObj.search,
      method:   opts.method || 'GET',
      headers:  opts.headers || {},
    };
    const req = https.request(reqOpts, (res) => {
      clearTimeout(timeout);
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => resolve({ ok: res.statusCode < 400, status: res.statusCode, body }));
    });
    req.on('error', (e) => { clearTimeout(timeout); reject(e); });
    req.end();
  });
}

module.exports = StatusMonitor;
module.exports.STATUS = STATUS;

