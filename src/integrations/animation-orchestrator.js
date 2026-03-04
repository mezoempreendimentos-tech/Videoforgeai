/**
 * VideoForge AI — Animation Orchestrator
 * ════════════════════════════════════════
 * Manages the animation pipeline with automatic fallback.
 *
 * Fallback Chain:
 *   1. Runway Gen-3 Turbo (primary — best quality)
 *   2. Pika Labs (fallback 1 — good quality)
 *   3. Static slideshow (fallback 2 — no animation, uses FFmpeg)
 *
 * Decision logic:
 *   • Both providers attempted if primary fails
 *   • Each failure logged with specific error code
 *   • Manual override via `forceProvider` option
 *   • Socket.IO events emitted at each decision point
 *   • StepRun record updated with provider used
 */

'use strict';

const RunwayService                          = require('../services/runway-service');
const PikaService                            = require('../services/pika-service');
const { PollingTimeoutError,
        PollingJobFailedError }               = require('../utils/polling-engine');

// ── Animation skip fallback (pure FFmpeg static) ─────────

const STATIC_FALLBACK = 'static_images';

class AnimationOrchestrator {
  /**
   * @param {object} opts
   * @param {object}  opts.apiKeys       { runway: '...', pika: '...' }
   * @param {object}  [opts.logger]
   * @param {object}  [opts.io]          Socket.IO server instance for live events
   * @param {object}  [opts.assetHandler]
   * @param {object}  [opts.config]
   */
  constructor({ apiKeys, logger, io, assetHandler, config = {} }) {
    this._keys    = apiKeys || {};
    this._log     = logger || console;
    this._io      = io     || null;
    this._config  = config;

    // Instantiate providers lazily (only if key present)
    this._runway  = this._keys.runway
      ? new RunwayService({
          apiKey:       this._keys.runway,
          logger:       this._log,
          assetHandler,
          config,
          concurrency:  config.runwayConcurrency || 2,
        })
      : null;

    this._pika    = this._keys.pika
      ? new PikaService({
          apiKey:       this._keys.pika,
          logger:       this._log,
          assetHandler,
          config,
          concurrency:  config.pikaConcurrency || 2,
        })
      : null;
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC
  // ════════════════════════════════════════════════════════

  /**
   * Animate scenes with automatic fallback.
   *
   * @param {object} p
   * @param {Array}    p.images          [{sceneNumber, file}]
   * @param {Array}    p.scenes          Storyboard scenes
   * @param {string}   p.outputDir       Base output directory
   * @param {string}   p.projectId
   * @param {string}   [p.format]        '16:9' | '9:16' | '1:1' | '4:3'
   * @param {number}   [p.secPerScene]   Seconds per scene clip
   * @param {string}   [p.forceProvider] 'runway' | 'pika' | 'static'
   * @param {AbortSignal} [p.signal]
   * @param {Function} [p.onAttempt]     ({provider, attempt, status}) callback
   * @returns {Promise<OrchestrationResult>}
   */
  async animate({
    images,
    scenes,
    outputDir,
    projectId,
    format      = '16:9',
    secPerScene = 5,
    forceProvider,
    signal,
    onAttempt,
  }) {
    const attemptLog = [];

    // Build provider chain
    const chain = forceProvider
      ? this._buildForcedChain(forceProvider)
      : this._buildDefaultChain();

    this._log.info(`[AnimationOrchestrator] Chain: ${chain.join(' → ')}`);
    this._emit('animation:chain', { chain, imageCount: images.length });

    for (const provider of chain) {
      if (provider === STATIC_FALLBACK) {
        this._log.info('[AnimationOrchestrator] Using static fallback (no animation)');
        const result = this._buildStaticResult(images, outputDir);
        attemptLog.push({ provider, status: 'skipped', reason: 'All animation APIs failed or unavailable' });
        return { ...result, attemptLog, provider: STATIC_FALLBACK, fallback: true };
      }

      const service = this._getService(provider);
      if (!service) {
        this._log.warn(`[AnimationOrchestrator] ${provider} not configured — skipping`);
        attemptLog.push({ provider, status: 'skipped', reason: 'API key not configured' });
        continue;
      }

      this._log.info(`[AnimationOrchestrator] Trying ${provider}...`);
      this._emit('animation:attempt', { provider, imageCount: images.length });

      if (onAttempt) onAttempt({ provider, attempt: attemptLog.length + 1, status: 'starting' });

      const attemptStart = Date.now();
      try {
        const result = await service.animateScenes({
          images, scenes, outputDir, projectId, format, secPerScene, signal,
        });

        const elapsed = Date.now() - attemptStart;
        this._log.info(`[AnimationOrchestrator] ${provider} succeeded in ${Math.round(elapsed / 1000)}s`);

        attemptLog.push({
          provider,
          status:    'success',
          elapsedMs: elapsed,
          sceneCount: result.animations?.length,
        });

        this._emit('animation:success', { provider, elapsed, sceneCount: result.animations?.length });

        return {
          ...result,
          attemptLog,
          provider,
          fallback: provider !== chain[0],
        };

      } catch (err) {
        const elapsed   = Date.now() - attemptStart;
        const errorCode = this._classifyError(err);

        this._log.error(`[AnimationOrchestrator] ${provider} failed (${errorCode}): ${err.message}`);
        attemptLog.push({
          provider,
          status:    'failed',
          errorCode,
          message:   err.message,
          elapsedMs: elapsed,
        });

        this._emit('animation:fallback', { from: provider, errorCode, message: err.message });

        if (onAttempt) onAttempt({ provider, attempt: attemptLog.length, status: 'failed', errorCode });

        // If signal was aborted, don't try next provider
        if (signal?.aborted || err.code === 'POLL_CANCELLED') {
          throw err;
        }

        // Continue to next provider
      }
    }

    // All providers exhausted — should not reach here (chain ends with static)
    throw new Error('[AnimationOrchestrator] All providers failed including static fallback');
  }

  /**
   * Run connectivity tests on all configured providers.
   * @returns {Promise<{ runway: object, pika: object }>}
   */
  async testConnections() {
    const results = {};

    if (this._runway) {
      try {
        results.runway = await this._runway.testConnection();
      } catch (err) {
        results.runway = { ok: false, error: err.message };
      }
    } else {
      results.runway = { ok: false, error: 'Not configured' };
    }

    if (this._pika) {
      try {
        results.pika = await this._pika.testConnection();
      } catch (err) {
        results.pika = { ok: false, error: err.message };
      }
    } else {
      results.pika = { ok: false, error: 'Not configured' };
    }

    return results;
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE
  // ════════════════════════════════════════════════════════

  _buildDefaultChain() {
    const chain = [];
    if (this._runway) chain.push('runway');
    if (this._pika)   chain.push('pika');
    chain.push(STATIC_FALLBACK);
    return chain;
  }

  _buildForcedChain(provider) {
    if (provider === STATIC_FALLBACK) return [STATIC_FALLBACK];
    const chain = [provider];
    // Still add static as safety net
    chain.push(STATIC_FALLBACK);
    return chain;
  }

  _getService(provider) {
    if (provider === 'runway') return this._runway;
    if (provider === 'pika')   return this._pika;
    return null;
  }

  /**
   * Create a static result pointing to the original images.
   * The FFmpeg compiler handles these as a slideshow.
   * @private
   */
  _buildStaticResult(images, outputDir) {
    return {
      animations: images.map(img => ({
        sceneNumber: img.sceneNumber,
        file:        img.file,   // original image path — FFmpeg will handle
        isStatic:    true,
        provider:    'static',
      })),
      totalScenes: images.length,
      provider:    STATIC_FALLBACK,
      outputDir,
    };
  }

  _classifyError(err) {
    if (err.code === 'POLL_TIMEOUT')    return 'timeout';
    if (err.code === 'JOB_FAILED')      return 'job_failed';
    if (err.code === 'POLL_CANCELLED')  return 'cancelled';
    if (err.response?.status === 401)   return 'auth_failed';
    if (err.response?.status === 402)   return 'quota_exceeded';
    if (err.response?.status === 429)   return 'rate_limited';
    if (err.response?.status === 503)   return 'service_unavailable';
    if (err.code === 'ECONNREFUSED')    return 'connection_refused';
    if (err.code === 'ETIMEDOUT')       return 'network_timeout';
    return 'unknown';
  }

  _emit(event, data) {
    if (this._io) {
      this._io.emit(event, { ...data, timestamp: new Date().toISOString() });
    }
  }
}

module.exports = AnimationOrchestrator;
