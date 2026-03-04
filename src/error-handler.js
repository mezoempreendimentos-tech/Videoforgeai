/**
 * VideoForge AI — Error Handler
 * ──────────────────────────────
 * Classifies, enriches, and handles all errors from API calls,
 * workflow steps, and server-side operations.
 *
 * Error taxonomy:
 *   RATE_LIMIT     → 429, retryable after delay
 *   AUTH_FAILED    → 401/403, not retryable (fix key)
 *   QUOTA_EXCEEDED → 402/429+specific, not retryable (billing)
 *   TIMEOUT        → network timeout, retryable
 *   SERVER_ERROR   → 5xx, retryable
 *   NOT_FOUND      → 404 (model/resource), not retryable
 *   INVALID_REQUEST → 400/422, not retryable (fix payload)
 *   CONTENT_FILTER → safety block, not retryable (fix prompt)
 *   NO_API_CONFIGURED → no key found, not retryable
 *   ALL_APIS_FAILED → exhausted all options
 *   UNKNOWN        → unclassified
 */

'use strict';

// ── Error codes with HTTP mappings ────────────────────────
const ERROR_CODES = {
  RATE_LIMIT:          { httpStatus: 429, retryable: true,  userMessage: 'API rate limit reached. Will retry automatically.' },
  AUTH_FAILED:         { httpStatus: 401, retryable: false, userMessage: 'API authentication failed. Please check your API key.' },
  QUOTA_EXCEEDED:      { httpStatus: 402, retryable: false, userMessage: 'API quota exceeded. Check your billing or upgrade your plan.' },
  TIMEOUT:             { httpStatus: 408, retryable: true,  userMessage: 'Request timed out. Retrying...' },
  SERVER_ERROR:        { httpStatus: 502, retryable: true,  userMessage: 'API server error. Retrying automatically.' },
  NOT_FOUND:           { httpStatus: 404, retryable: false, userMessage: 'Model or resource not found. Check your configuration.' },
  INVALID_REQUEST:     { httpStatus: 400, retryable: false, userMessage: 'Invalid request parameters. Please review your inputs.' },
  CONTENT_FILTER:      { httpStatus: 400, retryable: false, userMessage: 'Content was blocked by safety filter. Try rephrasing your prompt.' },
  NO_API_CONFIGURED:   { httpStatus: 503, retryable: false, userMessage: 'No API configured for this task. Add an API key in Settings.' },
  ALL_APIS_FAILED:     { httpStatus: 503, retryable: false, userMessage: 'All available APIs failed. Please check your keys and quotas.' },
  UNKNOWN:             { httpStatus: 500, retryable: true,  userMessage: 'An unexpected error occurred.' },
};

// ── API-specific error pattern matchers ───────────────────
const API_ERROR_PATTERNS = [
  // OpenAI
  { pattern: /rate.limit/i,           apis: ['openai-gpt', 'openai-dalle', 'openai-tts'],   code: 'RATE_LIMIT' },
  { pattern: /quota.exceeded/i,       apis: ['openai-gpt', 'openai-dalle', 'openai-tts'],   code: 'QUOTA_EXCEEDED' },
  { pattern: /invalid.api.key/i,      apis: ['openai-gpt', 'openai-dalle', 'openai-tts'],   code: 'AUTH_FAILED' },
  { pattern: /content.policy/i,       apis: ['openai-gpt', 'openai-dalle'],                 code: 'CONTENT_FILTER' },
  // Anthropic
  { pattern: /rate_limit_error/i,     apis: ['anthropic-claude'],                            code: 'RATE_LIMIT' },
  { pattern: /authentication.error/i, apis: ['anthropic-claude'],                            code: 'AUTH_FAILED' },
  { pattern: /overloaded/i,           apis: ['anthropic-claude'],                            code: 'SERVER_ERROR' },
  // Google
  { pattern: /quota.exceeded/i,       apis: ['google-gemini', 'google-imagen', 'google-tts'], code: 'QUOTA_EXCEEDED' },
  { pattern: /api.key.not.valid/i,    apis: ['google-gemini', 'google-imagen', 'google-tts'], code: 'AUTH_FAILED' },
  // ElevenLabs
  { pattern: /quota.exceeded/i,       apis: ['elevenlabs-tts'],                              code: 'QUOTA_EXCEEDED' },
  { pattern: /unauthorized/i,         apis: ['elevenlabs-tts'],                              code: 'AUTH_FAILED' },
  // Runway
  { pattern: /insufficient.credits/i, apis: ['runway-video'],                                code: 'QUOTA_EXCEEDED' },
  // Stability
  { pattern: /invalid.credentials/i,  apis: ['stability-ai'],                                code: 'AUTH_FAILED' },
  // Generic HTTP codes
  { httpCode: 401, code: 'AUTH_FAILED' },
  { httpCode: 403, code: 'AUTH_FAILED' },
  { httpCode: 402, code: 'QUOTA_EXCEEDED' },
  { httpCode: 429, code: 'RATE_LIMIT' },
  { httpCode: 404, code: 'NOT_FOUND' },
  { httpCode: 400, code: 'INVALID_REQUEST' },
  { httpCode: 422, code: 'INVALID_REQUEST' },
];

class VideoForgeError extends Error {
  constructor(code, task, details = {}) {
    const meta = ERROR_CODES[code] || ERROR_CODES.UNKNOWN;
    super(details.message || meta.userMessage);
    this.name        = 'VideoForgeError';
    this.code        = code;
    this.task        = task;
    this.httpStatus  = meta.httpStatus;
    this.retryable   = meta.retryable;
    this.userMessage = details.message || meta.userMessage;
    this.details     = details;
  }
}

class ErrorHandler {
  /**
   * Creates a typed VideoForge error.
   */
  static create(code, task, details = {}) {
    return new VideoForgeError(code, task, details);
  }

  /**
   * Classifies a raw API error into a VideoForge error code.
   * @param {Error} err     Original error from API client
   * @param {string} apiId  API that threw the error
   * @returns {{ code, message, retryable, httpStatus }}
   */
  static classifyApiError(err, apiId) {
    const statusCode = err.status || err.statusCode || err.response?.status;
    const message    = err.message || String(err);

    // Match against API-specific patterns
    for (const pattern of API_ERROR_PATTERNS) {
      if (pattern.httpCode && pattern.httpCode === statusCode) {
        const meta = ERROR_CODES[pattern.code];
        return { code: pattern.code, message: meta.userMessage, retryable: meta.retryable, httpStatus: meta.httpStatus };
      }
      if (pattern.pattern && pattern.pattern.test(message)) {
        if (!pattern.apis || pattern.apis.includes(apiId)) {
          const meta = ERROR_CODES[pattern.code];
          return { code: pattern.code, message: meta.userMessage, retryable: meta.retryable, httpStatus: meta.httpStatus };
        }
      }
    }

    // Timeout detection
    if (message.includes('ETIMEDOUT') || message.includes('ECONNRESET') || message.includes('timeout')) {
      const meta = ERROR_CODES.TIMEOUT;
      return { code: 'TIMEOUT', message: meta.userMessage, retryable: true, httpStatus: meta.httpStatus };
    }

    // Default: unknown
    const meta = ERROR_CODES.UNKNOWN;
    return { code: 'UNKNOWN', message: `${apiId}: ${message}`, retryable: true, httpStatus: meta.httpStatus };
  }

  /**
   * Express error handler — normalizes any error to a safe JSON response.
   * @param {Error} err
   * @param {import('express').Request} req
   * @returns {{ code, message, httpStatus, details }}
   */
  static handle(err, req = {}) {
    if (err instanceof VideoForgeError) {
      return {
        code:       err.code,
        message:    err.userMessage,
        httpStatus: err.httpStatus,
        details:    err.details,
      };
    }

    // Express validation errors
    if (err.type === 'entity.too.large') {
      return { code: 'INVALID_REQUEST', message: 'Request body too large (50MB limit)', httpStatus: 413, details: {} };
    }

    if (err.status === 404) {
      return { code: 'NOT_FOUND', message: 'Route not found', httpStatus: 404, details: { path: req.path } };
    }

    // Unclassified — never expose internal stack to client
    return {
      code:       'UNKNOWN',
      message:    process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
      httpStatus: 500,
      details:    process.env.NODE_ENV === 'development' ? { stack: err.stack } : {},
    };
  }

  /**
   * Builds a user-facing fallback decision prompt.
   * Used by the UI to offer: [Retry] [Switch API] [Skip step]
   */
  static buildFallbackOptions(error, apiId, availableApis = []) {
    const hasAlternatives = availableApis.filter(a => a !== apiId).length > 0;

    return {
      error: {
        code:    error.code || 'UNKNOWN',
        message: error.userMessage || error.message,
      },
      options: [
        {
          action: 'retry',
          label:  'Tentar novamente',
          enabled: error.retryable !== false,
          description: 'Repetir a mesma API',
        },
        {
          action: 'switch_api',
          label:  'Trocar API',
          enabled: hasAlternatives,
          description: `Usar outra API disponível (${availableApis.filter(a => a !== apiId).length} alternativas)`,
          alternatives: availableApis.filter(a => a !== apiId),
        },
        {
          action: 'skip',
          label:  'Pular etapa',
          enabled: true,
          description: 'Ignorar esta etapa e continuar o workflow',
        },
      ],
    };
  }

  /**
   * Returns all error codes with their metadata (for the UI).
   */
  static getCatalog() {
    return Object.entries(ERROR_CODES).map(([code, meta]) => ({ code, ...meta }));
  }
}

module.exports = ErrorHandler;
module.exports.VideoForgeError = VideoForgeError;
module.exports.ERROR_CODES = ERROR_CODES;

