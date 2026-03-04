/**
 * VideoForge AI — Workflow Step 6: Music Generation Routes
 * ══════════════════════════════════════════════════════════
 * Express routes for the music generation step (Step 6).
 *
 * Endpoints:
 *   POST   /api/workflow/step6             — Start music generation
 *   GET    /api/workflow/step6/:projectId/status — Poll status
 *   POST   /api/workflow/step6/:projectId/cancel — Cancel job
 *   POST   /api/workflow/step6/:projectId/retry  — Retry (same or different API)
 *   POST   /api/workflow/step6/:projectId/skip   — Skip music step
 *   GET    /api/workflow/step6/providers    — Available music providers + status
 *   GET    /api/workflow/step6/styles       — Available music style presets
 */

'use strict';

const express            = require('express');
const path               = require('path');

const MurekaService      = require('../services/mureka-service');
const MusicAssetHandler  = require('../database/music-asset-handler');

const router = express.Router();

// ── In-memory job state ───────────────────────────────────
const musicJobs = new Map(); // projectId → { status, result, error, ... }

// ── Fallback provider order ───────────────────────────────
const PROVIDER_CHAIN = ['mureka', 'udio', 'skip'];

// ════════════════════════════════════════════════════════
// POST /api/workflow/step6 — Start music generation
// ════════════════════════════════════════════════════════

router.post('/', async (req, res) => {
  const {
    projectId,
    metadata,       // Expanded prompt metadata
    durationSec,    // Total video duration
    outputDir,
    audience,       // 'children' | 'teenagers' | 'adults'
    styleOverride,
    moodOverride,
    loopable,
    apiKeys,        // { mureka: '...', udio: '...' }
    forceProvider,  // Override provider chain
  } = req.body;

  if (!projectId || !durationSec || !outputDir) {
    return res.status(400).json({
      error: 'Missing required fields: projectId, durationSec, outputDir',
    });
  }

  // Check if running
  if (musicJobs.get(projectId)?.status === 'running') {
    return res.status(409).json({
      error: 'Music generation already running for this project',
    });
  }

  const controller = new AbortController();
  musicJobs.set(projectId, {
    status:     'running',
    startedAt:  new Date().toISOString(),
    controller,
    result:     null,
    error:      null,
    provider:   null,
    attemptLog: [],
  });

  // Respond immediately
  res.json({
    message:   'Music generation started',
    projectId,
    status:    'running',
    statusUrl: `/api/workflow/step6/${projectId}/status`,
  });

  // ── Async execution ──────────────────────────────────
  const io      = req.app.get('io');
  const logger  = req.app.get('logger');

  const resolvedKeys = apiKeys || {
    mureka: process.env.MUREKA_API_KEY,
    udio:   process.env.UDIO_API_KEY,
  };

  const chain = forceProvider
    ? [forceProvider, 'skip']
    : PROVIDER_CHAIN;

  for (const provider of chain) {
    if (provider === 'skip') {
      _setJobState(projectId, 'completed', { provider: 'none', musicFile: null, skipped: true });
      if (io) io.emit('step6:skipped', { projectId });
      break;
    }

    const apiKey = resolvedKeys[provider];
    if (!apiKey) {
      _logAttempt(projectId, provider, 'skipped', 'API key not configured');
      continue;
    }

    if (io) io.emit('step6:attempt', { projectId, provider });

    const attemptStart = Date.now();
    try {
      let result;

      if (provider === 'mureka') {
        const svc = new MurekaService({
          apiKey,
          logger,
          assetHandler: new MusicAssetHandler({ logger }),
        });

        result = await svc.generateMusic({
          metadata,
          durationSec,
          outputDir,
          projectId,
          audience,
          styleOverride,
          moodOverride,
          loopable,
          signal: controller.signal,
        });

      } else if (provider === 'udio') {
        // Udio fallback — uses same interface pattern
        const UdioService = require('../integrations/udio-music');
        const svc = new UdioService({ apiKey, logger });

        result = await svc.generateMusic({
          metadata,
          durationSec,
          outputDir,
          projectId,
          audience,
          signal: controller.signal,
        });
      }

      const elapsed = Date.now() - attemptStart;
      _logAttempt(projectId, provider, 'success', null, elapsed);

      _setJobState(projectId, 'completed', {
        ...result,
        provider,
        fallback: provider !== chain[0],
      });

      if (io) {
        io.emit('step6:completed', {
          projectId,
          provider,
          musicFile:   result?.musicFile,
          trackCount:  result?.tracks?.length,
          duration:    result?.totalDuration,
          fallback:    provider !== chain[0],
        });
      }

      break; // Success — exit chain

    } catch (err) {
      const elapsed = Date.now() - attemptStart;
      const code    = _classifyError(err);

      _logAttempt(projectId, provider, 'failed', err.message, elapsed, code);

      if (logger) logger.error(`[Step6] ${provider} failed (${code}): ${err.message}`);
      if (io) io.emit('step6:fallback', { projectId, from: provider, errorCode: code });

      // If cancelled, don't try next
      if (controller.signal.aborted || err.code === 'POLL_CANCELLED') {
        _setJobState(projectId, 'cancelled', null, { message: err.message, code: err.code });
        if (io) io.emit('step6:cancelled', { projectId });
        break;
      }

      // Try next provider
    }
  }

  // Handle case where job was never set to completed
  const finalJob = musicJobs.get(projectId);
  if (finalJob?.status === 'running') {
    _setJobState(projectId, 'failed', null, { message: 'All providers exhausted', code: 'ALL_FAILED' });
    if (io) io.emit('step6:failed', { projectId, error: 'All music providers failed' });
  }
});

// ════════════════════════════════════════════════════════
// GET /api/workflow/step6/:projectId/status
// ════════════════════════════════════════════════════════

router.get('/:projectId/status', async (req, res) => {
  const { projectId } = req.params;
  const job           = musicJobs.get(projectId);

  if (!job) {
    // Check asset DB
    try {
      const handler = new MusicAssetHandler();
      const assets  = await handler.getByProject(projectId);
      if (assets.length > 0) {
        return res.json({ status: 'completed', projectId, assets });
      }
    } catch {}

    return res.status(404).json({ error: 'No music job found for this project' });
  }

  const response = {
    projectId,
    status:     job.status,
    startedAt:  job.startedAt,
    provider:   job.provider,
    attemptLog: job.attemptLog,
  };

  if (job.status === 'completed' && job.result) {
    response.result = {
      musicFile:   job.result.musicFile,
      trackCount:  job.result.tracks?.length,
      duration:    job.result.totalDuration,
      provider:    job.result.provider,
      fallback:    job.result.fallback,
      skipped:     job.result.skipped,
    };
  }

  if (job.status === 'failed') {
    response.error = job.error;
  }

  res.json(response);
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step6/:projectId/cancel
// ════════════════════════════════════════════════════════

router.post('/:projectId/cancel', (req, res) => {
  const { projectId } = req.params;
  const job           = musicJobs.get(projectId);

  if (!job || job.status !== 'running') {
    return res.status(404).json({ error: 'No running music job to cancel' });
  }

  job.controller.abort();
  job.status = 'cancelling';
  res.json({ message: 'Cancellation requested', projectId });
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step6/:projectId/retry
// ════════════════════════════════════════════════════════

router.post('/:projectId/retry', (req, res) => {
  const { projectId } = req.params;
  const job           = musicJobs.get(projectId);

  if (job?.status === 'running') {
    return res.status(409).json({ error: 'Music still generating — cancel first' });
  }

  musicJobs.delete(projectId);

  // Re-trigger
  return router.handle(
    { ...req, method: 'POST', url: '/', body: { ...req.body, projectId } },
    res,
    () => {}
  );
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step6/:projectId/skip
// ════════════════════════════════════════════════════════

router.post('/:projectId/skip', (req, res) => {
  const { projectId } = req.params;

  _setJobState(projectId, 'completed', {
    provider:  'none',
    musicFile: null,
    skipped:   true,
  });

  const io = req.app.get('io');
  if (io) io.emit('step6:skipped', { projectId });

  res.json({
    message:   'Music step skipped — video will have no background music',
    projectId,
    skipped:   true,
  });
});

// ════════════════════════════════════════════════════════
// GET /api/workflow/step6/providers
// ════════════════════════════════════════════════════════

router.get('/providers', async (req, res) => {
  const providers = {
    mureka: {
      name:         'Mureka',
      configured:   !!process.env.MUREKA_API_KEY,
      description:  'Best instrumental music quality. Up to 120s per track. Credits-based.',
      costPerMin:   '$0.10–$0.20 (estimate)',
      priority:     1,
      maxDurationSec: 120,
    },
    udio: {
      name:         'Udio',
      configured:   !!process.env.UDIO_API_KEY,
      description:  'High quality music generation. Unofficial API — may be unstable.',
      costPerMin:   'Unknown (unofficial API)',
      priority:     2,
      maxDurationSec: 120,
    },
    none: {
      name:         'Skip (No Music)',
      configured:   true,
      description:  'Video will have narration only or no audio background',
      costPerMin:   'Free',
      priority:     3,
    },
  };

  // Test Mureka connectivity
  if (providers.mureka.configured) {
    try {
      const svc    = new MurekaService({ apiKey: process.env.MUREKA_API_KEY });
      const ok     = await svc.testConnection();
      providers.mureka.reachable = ok;
    } catch {
      providers.mureka.reachable = false;
    }
  }

  res.json({ providers });
});

// ════════════════════════════════════════════════════════
// GET /api/workflow/step6/styles — available music styles
// ════════════════════════════════════════════════════════

router.get('/styles', (req, res) => {
  res.json({
    toneStyles:    MurekaService.getToneToStyleMap(),
    audienceStyles: MurekaService.getAudienceStyleMap(),
  });
});

// ════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════

function _setJobState(projectId, status, result, error = null) {
  const job = musicJobs.get(projectId) || {};
  musicJobs.set(projectId, {
    ...job,
    status,
    result,
    error,
    provider: result?.provider || job.provider,
    updatedAt: new Date().toISOString(),
  });
}

function _logAttempt(projectId, provider, status, message, elapsedMs, code) {
  const job = musicJobs.get(projectId);
  if (job) {
    job.attemptLog.push({
      provider, status, message, elapsedMs, code,
      ts: new Date().toISOString(),
    });
  }
}

function _classifyError(err) {
  if (err.code === 'POLL_TIMEOUT')   return 'timeout';
  if (err.code === 'JOB_FAILED')     return 'job_failed';
  if (err.code === 'POLL_CANCELLED') return 'cancelled';
  if (err.response?.status === 401)  return 'auth_failed';
  if (err.response?.status === 402)  return 'quota_exceeded';
  if (err.response?.status === 429)  return 'rate_limited';
  return 'unknown';
}

module.exports = router;
