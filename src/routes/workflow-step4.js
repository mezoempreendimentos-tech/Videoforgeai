/**
 * VideoForge AI — Workflow Step 4: Animation Routes
 * ════════════════════════════════════════════════════
 * Express routes for the animation step (Step 4) of the VideoForge workflow.
 *
 * Endpoints:
 *   POST   /api/workflow/step4             — Start animation for a project
 *   GET    /api/workflow/step4/:projectId/status — Poll animation status
 *   POST   /api/workflow/step4/:projectId/cancel — Cancel running animation
 *   POST   /api/workflow/step4/:projectId/retry  — Retry with different provider
 *   POST   /api/workflow/step4/:projectId/skip   — Skip animation (use static)
 *   GET    /api/workflow/step4/providers    — List available providers + status
 */

'use strict';

const express                 = require('express');
const path                    = require('path');
const fs                      = require('fs');

const AnimationOrchestrator   = require('../integrations/animation-orchestrator');
const VideoAssetHandler       = require('../database/video-asset-handler');

const router = express.Router();

// ── In-memory state for running animation jobs ────────────
// In production, use Redis or a proper job queue
const runningJobs = new Map(); // projectId → { status, controller, result, error }

// ════════════════════════════════════════════════════════
// POST /api/workflow/step4 — Start animation
// ════════════════════════════════════════════════════════

router.post('/', async (req, res) => {
  const {
    projectId,
    images,        // [{sceneNumber, file}]
    scenes,        // storyboard scenes
    outputDir,
    format,
    secPerScene,
    forceProvider, // 'runway' | 'pika' | 'static' | undefined
    apiKeys,       // { runway, pika }
  } = req.body;

  if (!projectId || !images?.length || !scenes?.length || !outputDir) {
    return res.status(400).json({
      error: 'Missing required fields: projectId, images, scenes, outputDir',
    });
  }

  // Check if already running
  if (runningJobs.has(projectId)) {
    const existing = runningJobs.get(projectId);
    if (existing.status === 'running') {
      return res.status(409).json({
        error: 'Animation already running for this project',
        status: existing.status,
      });
    }
  }

  // AbortController for cancellation
  const controller = new AbortController();

  runningJobs.set(projectId, {
    status:     'running',
    startedAt:  new Date().toISOString(),
    controller,
    result:     null,
    error:      null,
    attemptLog: [],
    provider:   null,
  });

  // Respond immediately — job runs async
  res.json({
    message:   'Animation started',
    projectId,
    status:    'running',
    statusUrl: `/api/workflow/step4/${projectId}/status`,
  });

  // ── Async execution ──────────────────────────────────
  const io = req.app.get('io');

  const resolvedKeys = apiKeys || {
    runway: process.env.RUNWAY_API_KEY,
    pika:   process.env.PIKA_API_KEY,
  };

  const orchestrator = new AnimationOrchestrator({
    apiKeys:      resolvedKeys,
    logger:       req.app.get('logger'),
    io,
    assetHandler: new VideoAssetHandler({ logger: req.app.get('logger') }),
  });

  try {
    const result = await orchestrator.animate({
      images,
      scenes,
      outputDir,
      projectId,
      format,
      secPerScene,
      forceProvider,
      signal: controller.signal,
      onAttempt: ({ provider, attempt, status, errorCode }) => {
        if (io) {
          io.emit('step4:attempt', { projectId, provider, attempt, status, errorCode });
        }
        const job = runningJobs.get(projectId);
        if (job) job.attemptLog.push({ provider, attempt, status, errorCode, ts: new Date().toISOString() });
      },
    });

    const job    = runningJobs.get(projectId);
    if (job) {
      job.status   = 'completed';
      job.result   = result;
      job.provider = result.provider;
    }

    if (io) {
      io.emit('step4:completed', {
        projectId,
        provider:   result.provider,
        sceneCount: result.animations?.length,
        fallback:   result.fallback,
        attemptLog: result.attemptLog,
      });
    }

  } catch (err) {
    const job = runningJobs.get(projectId);
    if (job) {
      job.status = err.code === 'POLL_CANCELLED' ? 'cancelled' : 'failed';
      job.error  = {
        message: err.message,
        code:    err.code || 'UNKNOWN',
      };
    }

    if (io) {
      io.emit('step4:failed', {
        projectId,
        error:   err.message,
        code:    err.code,
      });
    }
  }
});

// ════════════════════════════════════════════════════════
// GET /api/workflow/step4/:projectId/status
// ════════════════════════════════════════════════════════

router.get('/:projectId/status', async (req, res) => {
  const { projectId } = req.params;
  const job           = runningJobs.get(projectId);

  if (!job) {
    // Check asset DB for completed jobs
    try {
      const handler = new VideoAssetHandler();
      const assets  = await handler.getByProject(projectId);
      if (assets.length > 0) {
        return res.json({
          status:     'completed',
          projectId,
          sceneCount: assets.length,
          assets,
        });
      }
    } catch {}

    return res.status(404).json({ error: 'No animation job found for this project' });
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
      animations:  job.result.animations?.map(a => ({
        sceneNumber: a.sceneNumber,
        file:        a.file,
        provider:    a.provider,
        duration:    a.duration,
        fileSizeBytes: a.fileSizeBytes,
      })),
      provider:    job.result.provider,
      fallback:    job.result.fallback,
      sceneCount:  job.result.animations?.length,
    };
  }

  if (job.status === 'failed' || job.status === 'cancelled') {
    response.error = job.error;
  }

  res.json(response);
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step4/:projectId/cancel
// ════════════════════════════════════════════════════════

router.post('/:projectId/cancel', (req, res) => {
  const { projectId } = req.params;
  const job           = runningJobs.get(projectId);

  if (!job || job.status !== 'running') {
    return res.status(404).json({ error: 'No running animation job for this project' });
  }

  job.controller.abort();
  job.status = 'cancelling';

  res.json({ message: 'Cancellation requested', projectId });
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step4/:projectId/retry
// ════════════════════════════════════════════════════════

router.post('/:projectId/retry', async (req, res) => {
  const { projectId }   = req.params;
  const { forceProvider, images, scenes, outputDir, format, secPerScene, apiKeys } = req.body;

  const job = runningJobs.get(projectId);
  if (job?.status === 'running') {
    return res.status(409).json({ error: 'Animation still running — cancel first' });
  }

  // Clear old job state and re-trigger
  runningJobs.delete(projectId);

  // Re-use the same POST logic by calling the route internally
  req.body = { projectId, images, scenes, outputDir, format, secPerScene, forceProvider, apiKeys };
  return router.handle(req, res, () => {});
});

// ════════════════════════════════════════════════════════
// POST /api/workflow/step4/:projectId/skip
// ════════════════════════════════════════════════════════

router.post('/:projectId/skip', async (req, res) => {
  const { projectId }         = req.params;
  const { images, outputDir } = req.body;

  if (!images?.length) {
    return res.status(400).json({ error: 'images array required to create static fallback' });
  }

  const animDir = path.join(outputDir, 'animations');
  fs.mkdirSync(animDir, { recursive: true });

  // Copy source images as "animation" references
  const animations = images.map(img => ({
    sceneNumber: img.sceneNumber,
    file:        img.file,
    isStatic:    true,
    provider:    'static',
  }));

  runningJobs.set(projectId, {
    status:   'completed',
    provider: 'static',
    result:   { animations, provider: 'static', fallback: true },
    error:    null,
    attemptLog: [{ provider: 'static', status: 'skipped', reason: 'User chose to skip animation' }],
  });

  const io = req.app.get('io');
  if (io) {
    io.emit('step4:skipped', { projectId, animations: animations.length });
  }

  res.json({
    message:    'Animation step skipped — will use static images',
    projectId,
    animations,
    provider:   'static',
  });
});

// ════════════════════════════════════════════════════════
// GET /api/workflow/step4/providers — list available providers
// ════════════════════════════════════════════════════════

router.get('/providers', async (req, res) => {
  const providers = {
    runway: {
      name:        'Runway Gen-3 Turbo',
      configured:  !!process.env.RUNWAY_API_KEY,
      description: 'Best quality, 5-10s clips, $0.05-$0.10 per clip',
      priority:    1,
    },
    pika: {
      name:        'Pika Labs',
      configured:  !!process.env.PIKA_API_KEY,
      description: 'Good quality fallback, up to 8s clips, $0.04 per clip',
      priority:    2,
    },
    static: {
      name:        'Static (FFmpeg Slideshow)',
      configured:  true,
      description: 'Free — no animation, just image transitions',
      priority:    3,
    },
  };

  // Quick connectivity test if configured
  if (providers.runway.configured) {
    try {
      const svc    = new (require('../services/runway-service'))({
        apiKey: process.env.RUNWAY_API_KEY,
      });
      const result  = await svc.testConnection();
      providers.runway.reachable  = result.ok;
      providers.runway.latencyMs  = result.latencyMs;
    } catch {
      providers.runway.reachable = false;
    }
  }

  if (providers.pika.configured) {
    try {
      const svc    = new (require('../services/pika-service'))({
        apiKey: process.env.PIKA_API_KEY,
      });
      const result  = await svc.testConnection();
      providers.pika.reachable   = result.ok;
      providers.pika.latencyMs   = result.latencyMs;
    } catch {
      providers.pika.reachable = false;
    }
  }

  res.json({ providers });
});

module.exports = router;
