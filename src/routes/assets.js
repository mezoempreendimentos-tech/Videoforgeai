/**
 * VideoForge AI — Assets API Routes
 * ====================================
 * Endpoints para acesso, streaming, download e gerenciamento de assets.
 *
 * GET  /api/assets                      — lista todos os assets (paginado)
 * GET  /api/assets/:id                  — detalhes de um asset
 * GET  /api/assets/:id/stream           — stream inline (player)
 * GET  /api/assets/:id/download         — força download (Content-Disposition: attachment)
 * GET  /api/assets/job/:jobId           — todos os assets de um job
 * GET  /api/assets/job/:jobId/summary   — resumo do job (imagens, áudio, vídeo)
 * GET  /api/assets/job/:jobId/download  — download ZIP de todos os assets do job
 * DELETE /api/assets/:id                — deleta asset + arquivo
 * GET  /api/assets/health               — storage health check
 * GET  /api/assets/stats                — estatísticas gerais de storage
 * POST /api/assets/audit                — auditoria de integridade
 * POST /api/assets/prune                — remove registros órfãos
 */

'use strict';

const express  = require('express');
const fs       = require('fs');
const path     = require('path');
const archiver = require('archiver');

const router       = express.Router();
const logger       = require('../utils/logger');
const assetStorage = require('../services/asset-storage');
const assetManager = require('../database/asset-manager');
const { OUTPUT_DIR } = require('../services/asset-storage');

// ─── GET /api/assets ──────────────────────────────────────────────────────────

router.get('/', (req, res) => {
  try {
    const { type, jobId, limit = 50, offset = 0 } = req.query;
    const result = assetManager.listAssets({
      type,
      jobId,
      limit  : Math.min(parseInt(limit) || 50, 200),
      offset : parseInt(offset) || 0,
    });

    res.json({
      success : true,
      ...result,
      items   : result.items.map(a => _safeAsset(a)),
    });
  } catch (err) {
    logger.error('[Assets] List error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/health ───────────────────────────────────────────────────

router.get('/health', (req, res) => {
  const { STORAGE_DIRS } = require('../services/asset-storage');
  const checks = {};

  for (const [name, dir] of Object.entries(STORAGE_DIRS)) {
    const exists = fs.existsSync(dir);
    let writable = false;
    if (exists) {
      try {
        const testFile = path.join(dir, `.healthcheck_${Date.now()}`);
        fs.writeFileSync(testFile, 'ok');
        fs.unlinkSync(testFile);
        writable = true;
      } catch { /* not writable */ }
    }
    checks[name] = { path: dir, exists, writable };
  }

  const outputExists = fs.existsSync(OUTPUT_DIR);
  const allOk = Object.values(checks).every(c => c.exists && c.writable);

  res.json({
    success    : true,
    healthy    : allOk,
    outputDir  : { path: OUTPUT_DIR, exists: outputExists },
    directories: checks,
    timestamp  : new Date().toISOString(),
  });
});

// ─── GET /api/assets/stats ────────────────────────────────────────────────────

router.get('/stats', (req, res) => {
  try {
    const { jobId } = req.query;
    const stats = assetManager.getStorageStats(jobId || null);
    res.json({ success: true, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── POST /api/assets/audit ───────────────────────────────────────────────────

router.post('/audit', async (req, res) => {
  try {
    const { jobId } = req.body;
    const result = await assetManager.auditAssets(jobId || null);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── POST /api/assets/prune ───────────────────────────────────────────────────

router.post('/prune', async (req, res) => {
  try {
    const pruned = await assetManager.pruneOrphanRecords();
    res.json({ success: true, pruned });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/job/:jobId ───────────────────────────────────────────────

router.get('/job/:jobId', (req, res) => {
  try {
    const { jobId } = req.params;
    const { type }  = req.query;
    const assets    = assetManager.getJobAssets(jobId, { type });

    res.json({
      success : true,
      jobId,
      count   : assets.length,
      assets  : assets.map(a => _safeAsset(a)),
    });
  } catch (err) {
    logger.error('[Assets] Job assets error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/job/:jobId/summary ──────────────────────────────────────

router.get('/job/:jobId/summary', (req, res) => {
  try {
    const { jobId } = req.params;
    const all       = assetManager.getJobAssets(jobId);

    const summary = {
      jobId,
      total    : all.length,
      images   : all.filter(a => a.type === 'image').length,
      narration: all.filter(a => a.type === 'audio_narration').length,
      music    : all.filter(a => a.type === 'audio_music').length,
      animations: all.filter(a => a.type === 'video_animation').length,
      final    : all.filter(a => a.type === 'video_final').length,
      totalSize: all.reduce((s, a) => s + (a.size || 0), 0),
      assets   : all.map(a => _safeAsset(a)),
    };

    // Check if final video exists
    const finalVideo = all.find(a => a.type === 'video_final');
    summary.finalVideoReady = !!finalVideo && fs.existsSync(finalVideo.localPath);

    // File system scan of job dir for any files not in DB
    const jobDir = path.join(OUTPUT_DIR, jobId);
    if (fs.existsSync(jobDir)) {
      const fsAssets = assetStorage.listJobAssets(jobId);
      summary.filesOnDisk = fsAssets.length;
      summary.filesNotInDb = fsAssets.filter(f =>
        !all.some(a => path.resolve(a.localPath) === path.resolve(f.fullPath))
      ).length;
    }

    res.json({ success: true, ...summary });
  } catch (err) {
    logger.error('[Assets] Job summary error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/job/:jobId/download (ZIP) ───────────────────────────────

router.get('/job/:jobId/download', (req, res) => {
  try {
    const { jobId }  = req.params;
    const { type }   = req.query;   // optional filter
    const assets     = assetManager.getJobAssets(jobId, { type });

    const existingAssets = assets.filter(a => fs.existsSync(a.localPath));
    if (existingAssets.length === 0) {
      return res.status(404).json({ success: false, error: 'No assets found for this job' });
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="videoforge_${jobId}.zip"`);

    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', (err) => {
      logger.error('[Assets] ZIP error:', err.message);
      if (!res.headersSent) res.status(500).end();
    });

    archive.pipe(res);

    for (const asset of existingAssets) {
      archive.file(asset.localPath, { name: `${asset.type}/${asset.filename}` });
    }

    archive.finalize();
    logger.info(`[Assets] ZIP download started for job ${jobId}: ${existingAssets.length} files`);

  } catch (err) {
    logger.error('[Assets] Download ZIP error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/:id ──────────────────────────────────────────────────────

router.get('/:id', (req, res) => {
  try {
    const asset = assetManager.getAsset(req.params.id);
    if (!asset) return res.status(404).json({ success: false, error: 'Asset not found' });

    // Check if file still exists
    const fileExists = fs.existsSync(asset.localPath);
    res.json({
      success : true,
      asset   : { ..._safeAsset(asset), fileExists },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/:id/stream ───────────────────────────────────────────────

router.get('/:id/stream', (req, res) => {
  try {
    const asset = assetManager.getAsset(req.params.id);
    if (!asset) return res.status(404).json({ success: false, error: 'Asset not found' });

    // Inject req into res for range header detection
    res.req = req;

    assetStorage.streamToResponse(asset.localPath, res, {
      filename : asset.filename,
      inline   : true,
    });

    assetManager.recordAccess(asset.id);
    logger.info(`[Assets] Streaming: ${asset.id} (${asset.type})`);

  } catch (err) {
    logger.error('[Assets] Stream error:', err.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/assets/:id/download ────────────────────────────────────────────

router.get('/:id/download', (req, res) => {
  try {
    const asset = assetManager.getAsset(req.params.id);
    if (!asset) return res.status(404).json({ success: false, error: 'Asset not found' });

    res.req = req;

    assetStorage.streamToResponse(asset.localPath, res, {
      filename : asset.filename,
      inline   : false,   // forces browser to "Save As"
    });

    assetManager.recordAccess(asset.id);
    logger.info(`[Assets] Download: ${asset.id} (${asset.type})`);

  } catch (err) {
    logger.error('[Assets] Download error:', err.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message });
  }
});

// ─── DELETE /api/assets/:id ───────────────────────────────────────────────────

router.delete('/:id', (req, res) => {
  try {
    const { deleteFile = 'true' } = req.query;
    const deleted = assetManager.deleteAsset(req.params.id, deleteFile !== 'false');

    res.json({
      success : true,
      deleted : _safeAsset(deleted),
    });
  } catch (err) {
    logger.error('[Assets] Delete error:', err.message);
    const status = err.message.includes('not found') ? 404 : 500;
    res.status(status).json({ success: false, error: err.message });
  }
});

// ─── Helper ───────────────────────────────────────────────────────────────────

/**
 * Returns safe public representation of asset (no absolute paths).
 * Injects streamUrl and downloadUrl for frontend use.
 */
function _safeAsset(asset) {
  return {
    id          : asset.id,
    jobId       : asset.jobId,
    stepId      : asset.stepId,
    type        : asset.type,
    filename    : asset.filename,
    apiUsed     : asset.apiUsed,
    size        : asset.size,
    checksum    : asset.checksum,
    sceneNumber : asset.sceneNumber,
    metadata    : asset.metadata,
    createdAt   : asset.createdAt,
    updatedAt   : asset.updatedAt,
    accessCount : asset.accessCount,
    lastAccessed: asset.lastAccessed,
    // Frontend-usable URLs
    streamUrl   : `/api/assets/${asset.id}/stream`,
    downloadUrl : `/api/assets/${asset.id}/download`,
  };
}

module.exports = router;

