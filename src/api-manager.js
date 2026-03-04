/**
 * VideoForge AI — API Manager
 * ────────────────────────────
 * Central registry and orchestrator for all external APIs.
 *
 * Responsibilities:
 *   1. Load/store API configurations (encrypted keys)
 *   2. Execute tasks via the correct API with priority ordering
 *   3. Retry with exponential backoff
 *   4. Automatic fallback to next available API on failure
 *   5. Emit real-time progress events via WebSocket
 *   6. Rate-limit tracking and quota management
 */

'use strict';

const { ApiMapping }       = require('./api-mapping');
const ErrorHandler         = require('./error-handler');
const { Encryption }       = require('./encryption');
const logger               = require('./utils/logger');

// ── Integration imports ────────────────────────────────────
const GoogleGemini         = require('./integrations/google-gemini');
const GoogleImagen         = require('./integrations/google-imagen');
const GoogleTTS            = require('./integrations/google-tts');
const OpenAIGPT            = require('./integrations/openai-gpt');
const OpenAIDALLE          = require('./integrations/openai-dalle');
const OpenAITTS            = require('./integrations/openai-tts');
const AnthropicClaude      = require('./integrations/anthropic-claude');
const ElevenLabsTTS        = require('./integrations/elevenlabs-tts');
const StabilityAI          = require('./integrations/stability-ai');
const RunwayVideo          = require('./integrations/runway-video');
const PikaLabs             = require('./integrations/pika-labs');
const MurekaMusic          = require('./integrations/mureka-music');
const UdioMusic            = require('./integrations/udio-music');
const ReplicateModels      = require('./integrations/replicate-models');
const HuggingFaceModels    = require('./integrations/huggingface-models');
const FFmpegCompiler       = require('./integrations/ffmpeg-compiler');

// ── Integration registry ─────────────────────────────────
const INTEGRATIONS = {
  'google-gemini':     GoogleGemini,
  'google-imagen':     GoogleImagen,
  'google-tts':        GoogleTTS,
  'openai-gpt':        OpenAIGPT,
  'openai-dalle':      OpenAIDALLE,
  'openai-tts':        OpenAITTS,
  'anthropic-claude':  AnthropicClaude,
  'elevenlabs-tts':    ElevenLabsTTS,
  'stability-ai':      StabilityAI,
  'runway-video':      RunwayVideo,
  'pika-labs':         PikaLabs,
  'mureka-music':      MurekaMusic,
  'udio-music':        UdioMusic,
  'replicate-models':  ReplicateModels,
  'huggingface-models':HuggingFaceModels,
  'ffmpeg-compiler':   FFmpegCompiler,
};

// ── In-flight sessions ────────────────────────────────────
const _sessions = new Map();   // projectId → WorkflowSession
const _approvalWaiters = new Map();  // `${projectId}:${step}` → resolver fn

class ApiManager {
  /**
   * @param {import('./database').Database} db
   * @param {import('socket.io').Server} io
   */
  constructor(db, io) {
    this.db  = db;
    this.io  = io;
    this.enc = new Encryption();
    this._instanceCache = new Map();  // apiId → integration instance
  }

  // ── Integration instantiation ──────────────────────────

  /**
   * Returns a (cached) integration instance with decrypted key injected.
   * @param {string} apiId  e.g. 'google-gemini'
   * @returns {object} integration instance
   */
  getInstance(apiId) {
    if (this._instanceCache.has(apiId)) return this._instanceCache.get(apiId);

    const Integration = INTEGRATIONS[apiId];
    if (!Integration) throw new Error(`Unknown API integration: "${apiId}"`);

    const config = this.db.getApiConfig(apiId);
    const apiKey = config?.encryptedKey
      ? this.enc.decrypt(config.encryptedKey)
      : process.env[this._envKeyFor(apiId)] || '';

    const instance = new Integration({ apiKey, config: config?.settings || {} });
    this._instanceCache.set(apiId, instance);
    return instance;
  }

  /**
   * Maps an API ID to its ENV variable name.
   * @private
   */
  _envKeyFor(apiId) {
    const map = {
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
    return map[apiId] || '';
  }

  // ── Key configuration ──────────────────────────────────

  /**
   * Saves an API key (encrypted) to the DB and invalidates instance cache.
   */
  saveApiKey(apiId, rawKey, settings = {}) {
    const encryptedKey = rawKey ? this.enc.encrypt(rawKey) : null;
    this.db.saveApiConfig(apiId, { encryptedKey, settings, updatedAt: new Date().toISOString() });
    this._instanceCache.delete(apiId);   // force re-instantiation with new key
    logger.info(`API key saved for: ${apiId}`);
  }

  /**
   * Returns masked key info (never the raw key).
   */
  getApiInfo(apiId) {
    const config = this.db.getApiConfig(apiId);
    if (!config) return { configured: false };
    return {
      configured: !!config.encryptedKey,
      maskedKey:  config.encryptedKey ? '***' + this.enc.decrypt(config.encryptedKey).slice(-4) : null,
      settings:   config.settings,
      updatedAt:  config.updatedAt,
    };
  }

  // ── Core execution engine ──────────────────────────────

  /**
   * Execute a task using the best available API, with automatic fallback.
   *
   * @param {object} opts
   * @param {string}  opts.task         Task type (see api-mapping.js TASK_TYPES)
   * @param {object}  opts.payload      Task-specific data payload
   * @param {string}  opts.projectId    Project ID for WebSocket events
   * @param {number}  opts.step         Workflow step number (1-7)
   * @param {string}  [opts.preferApi]  Force a specific API ID
   * @returns {Promise<object>} { result, apiUsed, duration, retries }
   */
  async execute({ task, payload, projectId, step, preferApi = null }) {
    const startTime = Date.now();
    const priorityList = preferApi
      ? [preferApi, ...ApiMapping.getFallbacks(task).filter(id => id !== preferApi)]
      : ApiMapping.getPriorityList(task);

    const filteredList = this._filterConfigured(priorityList);

    if (filteredList.length === 0) {
      throw ErrorHandler.create('NO_API_CONFIGURED', task, {
        task,
        available: priorityList,
        message: `No configured API found for task "${task}". Please add an API key in Settings.`,
      });
    }

    this._emit(projectId, 'workflow:task_start', { step, task, apiQueue: filteredList });

    let lastError = null;
    let retries   = 0;

    for (const apiId of filteredList) {
      const maxAttempts = Number(process.env.MAX_RETRY_ATTEMPTS) || 3;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          this._emit(projectId, 'workflow:api_attempt', {
            step, task, apiId, attempt, totalApis: filteredList.length,
          });

          logger.info(`[${task}] Attempting ${apiId} (attempt ${attempt}/${maxAttempts})`);

          const instance = this.getInstance(apiId);
          const result   = await instance.execute(task, payload);
          const duration = Date.now() - startTime;

          this._emit(projectId, 'workflow:task_success', { step, task, apiId, duration, retries });
          this._logUsage(apiId, task, true, duration);

          logger.info(`[${task}] Success via ${apiId} in ${duration}ms`);
          return { result, apiUsed: apiId, duration, retries };

        } catch (err) {
          lastError = err;
          retries++;

          const classified = ErrorHandler.classifyApiError(err, apiId);
          this._logUsage(apiId, task, false, Date.now() - startTime, classified.code);

          this._emit(projectId, 'workflow:api_error', {
            step, task, apiId, attempt,
            error: { code: classified.code, message: classified.message, retryable: classified.retryable },
          });

          logger.warn(`[${task}] ${apiId} failed (attempt ${attempt}): ${classified.message}`);

          // Non-retryable errors skip to next API immediately
          if (!classified.retryable) break;

          // Exponential backoff before retry (only if more attempts remain)
          if (attempt < maxAttempts) {
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
            logger.debug(`Retrying in ${delay}ms...`);
            await this._sleep(delay);
          }
        }
      }

      // All attempts for this API exhausted — emit fallback signal
      this._emit(projectId, 'workflow:api_fallback', {
        step, task, failedApi: apiId,
        nextApi: filteredList[filteredList.indexOf(apiId) + 1] || null,
      });
    }

    // All APIs exhausted
    throw ErrorHandler.create('ALL_APIS_FAILED', task, {
      task, apisAttempted: filteredList, retries,
      lastError: lastError?.message,
      message: `All available APIs failed for task "${task}" after ${retries} total attempts.`,
    });
  }

  // ── Workflow session management ────────────────────────

  /**
   * Registers a workflow session (used for approval/skip/swap signals).
   */
  registerSession(projectId, session) {
    _sessions.set(projectId, session);
  }

  deregisterSession(projectId) {
    _sessions.delete(projectId);
    // Clean up any pending approval waiters
    for (const key of _approvalWaiters.keys()) {
      if (key.startsWith(`${projectId}:`)) _approvalWaiters.delete(key);
    }
  }

  /**
   * Waits for UI approval before continuing (blocks the workflow).
   * Resolves when the user clicks Approve or Skip.
   * @returns {Promise<'approved'|'skipped'>}
   */
  waitForApproval(projectId, step) {
    return new Promise((resolve) => {
      const key = `${projectId}:${step}`;
      _approvalWaiters.set(key, resolve);
      logger.debug(`Workflow paused — awaiting approval: ${key}`);
    });
  }

  resumeFromApproval(projectId, step) {
    const key = `${projectId}:${step}`;
    const resolve = _approvalWaiters.get(key);
    if (resolve) { resolve('approved'); _approvalWaiters.delete(key); }
  }

  skipStep(projectId, step) {
    const key = `${projectId}:${step}`;
    const resolve = _approvalWaiters.get(key);
    if (resolve) { resolve('skipped'); _approvalWaiters.delete(key); }
  }

  swapApiForStep(projectId, step, newApiId) {
    const session = _sessions.get(projectId);
    if (session) session.preferredApis[step] = newApiId;
    const key = `${projectId}:${step}:swap`;
    const resolve = _approvalWaiters.get(key);
    if (resolve) { resolve(newApiId); _approvalWaiters.delete(key); }
  }

  // ── Helpers ────────────────────────────────────────────

  _filterConfigured(apiList) {
    return apiList.filter(apiId => {
      if (apiId === 'ffmpeg-compiler') return true;   // local, always available
      const config = this.db.getApiConfig(apiId);
      const envKey = this._envKeyFor(apiId);
      return (config?.encryptedKey) || (envKey && process.env[envKey]);
    });
  }

  _emit(projectId, event, data) {
    if (this.io && projectId) {
      this.io.to(`project:${projectId}`).emit(event, { ...data, timestamp: Date.now() });
    }
  }

  _logUsage(apiId, task, success, duration, errorCode = null) {
    try {
      this.db.logApiUsage({ apiId, task, success, duration, errorCode, timestamp: new Date().toISOString() });
    } catch (e) {
      logger.warn(`Failed to log API usage: ${e.message}`);
    }
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = ApiManager;

