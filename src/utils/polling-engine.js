/**
 * VideoForge AI — Universal Async Polling Engine
 * ═══════════════════════════════════════════════
 * Reusable polling utility for job-based APIs (Mureka, Runway, Pika, Udio).
 *
 * Features:
 *   • Exponential backoff with configurable multiplier and ceiling
 *   • AbortController-based cancellation support
 *   • Timeout enforcement (hard wall-clock limit)
 *   • Progress callbacks with ETA estimation
 *   • Structured logging with attempt metadata
 *   • Terminal-state detection for any API schema
 *
 * Usage:
 *   const engine = new PollingEngine({ logger });
 *   const result = await engine.poll({
 *     jobId: 'abc123',
 *     apiName: 'Mureka',
 *     fetchStatus: async (id) => apiClient.getStatus(id),
 *     isComplete: (data) => data.status === 'completed',
 *     isFailed:   (data) => data.status === 'failed',
 *     getResult:  (data) => data.audio_url,
 *     getError:   (data) => data.error_message,
 *     onProgress: ({ attempt, elapsedSec, estimatedSec }) => ...,
 *   });
 */

'use strict';

const DEFAULT_OPTS = {
  intervalMs:       3000,   // initial poll interval
  backoffMultiplier: 1.4,   // multiply interval by this each attempt
  maxIntervalMs:    30000,  // ceiling for interval (30s)
  timeoutMs:        900000, // hard timeout: 15 minutes
  maxAttempts:      300,    // safety net — very high
};

class PollingEngine {
  /**
   * @param {object} deps
   * @param {object} deps.logger  Winston-compatible logger (optional)
   */
  constructor({ logger } = {}) {
    this._log = logger || {
      info:  (...a) => console.log('[Poll]', ...a),
      warn:  (...a) => console.warn('[Poll]', ...a),
      error: (...a) => console.error('[Poll]', ...a),
    };
  }

  /**
   * Polls until a job completes, fails, or times out.
   *
   * @param {object} opts
   * @param {string}   opts.jobId           ID to pass to fetchStatus
   * @param {string}   opts.apiName         API label for logging
   * @param {Function} opts.fetchStatus     async (jobId) => rawData
   * @param {Function} opts.isComplete      (rawData) => boolean
   * @param {Function} opts.isFailed        (rawData) => boolean
   * @param {Function} opts.getResult       (rawData) => result value (URL, object…)
   * @param {Function} [opts.getError]      (rawData) => error string
   * @param {Function} [opts.onProgress]    ({ attempt, elapsedSec, intervalMs, estimatedSec, rawData }) => void
   * @param {AbortSignal} [opts.signal]     AbortController signal for cancellation
   * @param {number}   [opts.intervalMs]    Override initial interval
   * @param {number}   [opts.backoffMultiplier]
   * @param {number}   [opts.maxIntervalMs]
   * @param {number}   [opts.timeoutMs]
   * @param {number}   [opts.maxAttempts]
   * @returns {Promise<{ result, attempts, elapsedMs, finalInterval }>}
   */
  async poll(opts) {
    const {
      jobId,
      apiName,
      fetchStatus,
      isComplete,
      isFailed,
      getResult,
      getError    = () => 'Unknown error',
      onProgress  = null,
      signal      = null,
    } = opts;

    const cfg = {
      intervalMs:       opts.intervalMs       ?? DEFAULT_OPTS.intervalMs,
      backoffMultiplier: opts.backoffMultiplier ?? DEFAULT_OPTS.backoffMultiplier,
      maxIntervalMs:    opts.maxIntervalMs    ?? DEFAULT_OPTS.maxIntervalMs,
      timeoutMs:        opts.timeoutMs        ?? DEFAULT_OPTS.timeoutMs,
      maxAttempts:      opts.maxAttempts      ?? DEFAULT_OPTS.maxAttempts,
    };

    const startMs   = Date.now();
    let   currentMs = cfg.intervalMs;
    let   attempt   = 0;

    this._log.info(`[${apiName}] Polling job ${jobId} — timeout: ${cfg.timeoutMs / 1000}s`);

    while (attempt < cfg.maxAttempts) {
      // ── Cancellation check ──
      if (signal?.aborted) {
        throw new PollingCancelledError(`[${apiName}] Polling job ${jobId} cancelled by user`);
      }

      // ── Hard timeout check ──
      const elapsedMs = Date.now() - startMs;
      if (elapsedMs >= cfg.timeoutMs) {
        throw new PollingTimeoutError(
          `[${apiName}] Job ${jobId} timed out after ${Math.round(elapsedMs / 1000)}s`,
          { jobId, apiName, attempts: attempt, elapsedMs }
        );
      }

      // ── Wait current interval ──
      await this._sleep(currentMs, signal);

      attempt++;
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);

      // ── Fetch status ──
      let rawData;
      try {
        rawData = await fetchStatus(jobId);
      } catch (fetchErr) {
        this._log.warn(`[${apiName}] Poll attempt ${attempt} fetch error: ${fetchErr.message} — retrying`);
        currentMs = this._nextInterval(currentMs, cfg);
        continue; // don't abort on transient network errors
      }

      // ── ETA estimation (simple linear extrapolation if onProgress provided) ──
      if (onProgress) {
        const progressFraction = attempt / cfg.maxAttempts;
        const estimatedSec     = progressFraction > 0
          ? Math.round(elapsedSec / progressFraction)
          : null;
        onProgress({ attempt, elapsedSec, intervalMs: currentMs, estimatedSec, rawData });
      }

      // ── Terminal: complete ──
      if (isComplete(rawData)) {
        const result = getResult(rawData);
        this._log.info(`[${apiName}] Job ${jobId} completed — ${attempt} attempts, ${elapsedSec}s`);
        return {
          result,
          attempts:      attempt,
          elapsedMs:     Date.now() - startMs,
          finalInterval: currentMs,
        };
      }

      // ── Terminal: failed ──
      if (isFailed(rawData)) {
        const reason = getError(rawData);
        this._log.error(`[${apiName}] Job ${jobId} FAILED: ${reason}`);
        throw new PollingJobFailedError(
          `[${apiName}] Job ${jobId} failed: ${reason}`,
          { jobId, apiName, reason, rawData, attempts: attempt }
        );
      }

      // ── Still processing ──
      this._log.info(
        `[${apiName}] Job ${jobId} — attempt ${attempt}, elapsed ${elapsedSec}s, next poll in ${Math.round(currentMs / 1000)}s`
      );
      currentMs = this._nextInterval(currentMs, cfg);
    }

    throw new PollingTimeoutError(
      `[${apiName}] Job ${jobId} exceeded ${cfg.maxAttempts} attempts`,
      { jobId, apiName, attempts: attempt }
    );
  }

  // ── Helpers ────────────────────────────────────────────

  _nextInterval(current, cfg) {
    return Math.min(current * cfg.backoffMultiplier, cfg.maxIntervalMs);
  }

  /**
   * Sleep with optional cancellation support.
   * @private
   */
  _sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new PollingCancelledError('Polling sleep cancelled'));
        }, { once: true });
      }
    });
  }

  /**
   * Creates a pre-configured poller for a specific API.
   * Useful when you create one instance per service class.
   *
   * @param {object} apiDefaults  Default options merged with each poll() call
   * @returns {BoundPoller}
   */
  bindTo(apiDefaults) {
    return new BoundPoller(this, apiDefaults);
  }
}

// ── Bound Poller ─────────────────────────────────────────

class BoundPoller {
  constructor(engine, defaults) {
    this._engine   = engine;
    this._defaults = defaults;
  }

  poll(opts) {
    return this._engine.poll({ ...this._defaults, ...opts });
  }
}

// ── Custom Errors ─────────────────────────────────────────

class PollingTimeoutError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'PollingTimeoutError';
    this.meta = meta;
    this.code = 'POLL_TIMEOUT';
  }
}

class PollingJobFailedError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = 'PollingJobFailedError';
    this.meta = meta;
    this.code = 'JOB_FAILED';
  }
}

class PollingCancelledError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PollingCancelledError';
    this.code = 'POLL_CANCELLED';
  }
}

module.exports = {
  PollingEngine,
  BoundPoller,
  PollingTimeoutError,
  PollingJobFailedError,
  PollingCancelledError,
  DEFAULT_OPTS,
};
