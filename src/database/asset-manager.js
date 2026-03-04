/**
 * VideoForge AI — Asset Manager (DB Layer)
 * ==========================================
 * CRUD de assets no flat-file database.
 *
 * Cada asset representa um arquivo gerado pelo pipeline:
 *   - type: 'image' | 'audio_narration' | 'audio_music' | 'video_animation' | 'video_final'
 *   - jobId: referência ao job do workflow
 *   - stepId: qual etapa gerou este asset (step3, step4, step5, step6, step7)
 *   - localPath: caminho absoluto no filesystem
 *   - apiUsed: qual API gerou (google-imagen, mureka-music, etc.)
 *   - checksum: SHA-256 para validação de integridade
 *   - size: bytes
 *   - metadata: dados extras (duração, resolução, fps, codec, etc.)
 *
 * Persiste em: data/assets.json (não confundir com os arquivos de mídia em /uploads)
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const logger       = require('../utils/logger');
const assetStorage = require('../services/asset-storage');

// ─── Constantes ───────────────────────────────────────────────────────────────

const DB_PATH = process.env.ASSETS_DB_PATH || path.join(process.cwd(), 'data', 'assets.json');

const ASSET_TYPES = {
  IMAGE            : 'image',
  AUDIO_NARRATION  : 'audio_narration',
  AUDIO_MUSIC      : 'audio_music',
  VIDEO_ANIMATION  : 'video_animation',
  VIDEO_FINAL      : 'video_final',
  STORYBOARD       : 'storyboard',
  BRIEF            : 'brief',
};

// ─── AssetManager ─────────────────────────────────────────────────────────────

class AssetManager {

  constructor(dbPath = DB_PATH) {
    this._dbPath = dbPath;
    this._ensureDb();
  }

  // ── DB bootstrap ──────────────────────────────────────────────────────────

  _ensureDb() {
    const dir = path.dirname(this._dbPath);
    if (!fs.existsSync(dir))          fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(this._dbPath)) this._write({ assets: [], lastUpdated: new Date().toISOString() });
  }

  _read() {
    try {
      return JSON.parse(fs.readFileSync(this._dbPath, 'utf8'));
    } catch {
      return { assets: [], lastUpdated: new Date().toISOString() };
    }
  }

  _write(store) {
    const tmp = this._dbPath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, this._dbPath);
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  /**
   * Creates a new asset record after a file is generated.
   *
   * @param {object} data
   * @param {string}  data.jobId       Workflow job ID
   * @param {string}  data.stepId      e.g. 'step3_image_generation'
   * @param {string}  data.type        ASSET_TYPES constant
   * @param {string}  data.localPath   Absolute filesystem path
   * @param {string}  data.apiUsed     e.g. 'google-imagen'
   * @param {string}  [data.checksum]  SHA-256 (computed if not provided)
   * @param {number}  [data.size]      File size in bytes (stat'd if not provided)
   * @param {object}  [data.metadata]  Type-specific data
   * @param {number}  [data.sceneNumber] For image/video assets
   * @returns {Promise<object>} Saved asset record
   */
  async createAsset(data) {
    const {
      jobId, stepId, type, localPath, apiUsed,
      checksum: givenChecksum,
      size: givenSize,
      metadata = {},
      sceneNumber = null,
    } = data;

    // Validate required fields
    if (!jobId || !stepId || !type || !localPath) {
      throw new Error(`AssetManager.createAsset: missing required fields (jobId, stepId, type, localPath)`);
    }

    // Validate file exists
    const validation = assetStorage.validateFile(localPath);
    if (!validation.valid) {
      throw new Error(`AssetManager.createAsset: file not valid — ${validation.error} (${localPath})`);
    }

    // Compute checksum if not provided
    const checksum = givenChecksum || await assetStorage.computeChecksum(localPath);
    const size     = givenSize     || validation.size;

    const asset = {
      id          : `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      jobId,
      stepId,
      type,
      localPath,
      filename    : path.basename(localPath),
      apiUsed     : apiUsed || 'unknown',
      checksum,
      size,
      sceneNumber,
      metadata,
      createdAt   : new Date().toISOString(),
      accessCount : 0,
      lastAccessed: null,
    };

    const store = this._read();
    store.assets.push(asset);
    store.lastUpdated = new Date().toISOString();
    this._write(store);

    logger.info(`[AssetManager] Asset registered: ${asset.id} (${type}, ${this._formatBytes(size)})`);
    return asset;
  }

  /**
   * Retrieves an asset by ID.
   */
  getAsset(assetId) {
    const store = this._read();
    return store.assets.find(a => a.id === assetId) || null;
  }

  /**
   * Retrieves all assets for a job.
   * Optionally filter by type or stepId.
   */
  getJobAssets(jobId, { type = null, stepId = null } = {}) {
    const store = this._read();
    return store.assets.filter(a => {
      if (a.jobId !== jobId)     return false;
      if (type   && a.type !== type)     return false;
      if (stepId && a.stepId !== stepId) return false;
      return true;
    });
  }

  /**
   * Lists all assets (optional filters).
   */
  listAssets({ type = null, jobId = null, limit = 100, offset = 0 } = {}) {
    const store  = this._read();
    let   assets = store.assets;

    if (type)  assets = assets.filter(a => a.type  === type);
    if (jobId) assets = assets.filter(a => a.jobId === jobId);

    // Sort by newest first
    assets = assets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      total  : assets.length,
      items  : assets.slice(offset, offset + limit),
      offset,
      limit,
    };
  }

  /**
   * Updates an asset record.
   */
  updateAsset(assetId, updates) {
    const store = this._read();
    const idx   = store.assets.findIndex(a => a.id === assetId);
    if (idx === -1) throw new Error(`Asset not found: ${assetId}`);
    store.assets[idx] = { ...store.assets[idx], ...updates, updatedAt: new Date().toISOString() };
    this._write(store);
    return store.assets[idx];
  }

  /**
   * Increments access counter (call when asset is downloaded/streamed).
   */
  recordAccess(assetId) {
    try {
      const store = this._read();
      const idx   = store.assets.findIndex(a => a.id === assetId);
      if (idx >= 0) {
        store.assets[idx].accessCount  = (store.assets[idx].accessCount || 0) + 1;
        store.assets[idx].lastAccessed = new Date().toISOString();
        this._write(store);
      }
    } catch { /* non-critical */ }
  }

  /**
   * Deletes an asset record AND the file from disk.
   * @param {string} assetId
   * @param {boolean} [deleteFile=true] Whether to delete the file from disk
   */
  deleteAsset(assetId, deleteFile = true) {
    const store = this._read();
    const idx   = store.assets.findIndex(a => a.id === assetId);
    if (idx === -1) throw new Error(`Asset not found: ${assetId}`);

    const asset = store.assets[idx];

    if (deleteFile) {
      assetStorage.removeFile(asset.localPath);
    }

    store.assets.splice(idx, 1);
    store.lastUpdated = new Date().toISOString();
    this._write(store);

    logger.info(`[AssetManager] Deleted asset: ${assetId} (file: ${deleteFile})`);
    return asset;
  }

  /**
   * Deletes all assets for a job (and optionally their files).
   */
  deleteJobAssets(jobId, deleteFiles = true) {
    const assets = this.getJobAssets(jobId);
    let   count  = 0;
    for (const asset of assets) {
      try {
        this.deleteAsset(asset.id, deleteFiles);
        count++;
      } catch (err) {
        logger.warn(`[AssetManager] Failed to delete asset ${asset.id}: ${err.message}`);
      }
    }
    logger.info(`[AssetManager] Deleted ${count} assets for job ${jobId}`);
    return count;
  }

  // ── Validation ────────────────────────────────────────────────────────────

  /**
   * Verifies that the physical file for each asset still exists and
   * has the correct checksum. Returns list of issues found.
   * @param {string} [jobId]  If provided, only checks assets for that job
   */
  async auditAssets(jobId = null) {
    const { items: assets } = this.listAssets({ jobId, limit: 9999 });
    const issues = [];

    for (const asset of assets) {
      const validation = assetStorage.validateFile(asset.localPath);
      if (!validation.valid) {
        issues.push({ assetId: asset.id, issue: validation.error, path: asset.localPath });
        continue;
      }

      if (asset.checksum) {
        const valid = await assetStorage.verifyChecksum(asset.localPath, asset.checksum);
        if (!valid) {
          issues.push({ assetId: asset.id, issue: 'Checksum mismatch — file may be corrupted', path: asset.localPath });
        }
      }
    }

    return { total: assets.length, issues };
  }

  /**
   * Removes asset records whose files no longer exist on disk.
   */
  async pruneOrphanRecords() {
    const { items: assets } = this.listAssets({ limit: 9999 });
    let pruned = 0;
    for (const asset of assets) {
      if (!fs.existsSync(asset.localPath)) {
        const store = this._read();
        const idx   = store.assets.findIndex(a => a.id === asset.id);
        if (idx >= 0) {
          store.assets.splice(idx, 1);
          this._write(store);
          pruned++;
        }
      }
    }
    logger.info(`[AssetManager] Pruned ${pruned} orphan asset records`);
    return pruned;
  }

  // ── Aggregates ────────────────────────────────────────────────────────────

  /**
   * Returns storage statistics.
   */
  getStorageStats(jobId = null) {
    const { items: assets } = this.listAssets({ jobId, limit: 9999 });
    const byType = {};
    let totalSize = 0;

    for (const asset of assets) {
      if (!byType[asset.type]) byType[asset.type] = { count: 0, size: 0 };
      byType[asset.type].count++;
      byType[asset.type].size += asset.size || 0;
      totalSize += asset.size || 0;
    }

    return {
      totalAssets : assets.length,
      totalSize,
      totalSizeFormatted: this._formatBytes(totalSize),
      byType,
    };
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  _formatBytes(bytes) {
    if (!bytes || bytes < 1024)        return `${bytes || 0} B`;
    if (bytes < 1024 * 1024)           return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 ** 3)             return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  }
}

// ─── Singleton + exports ──────────────────────────────────────────────────────

const assetManager = new AssetManager();
module.exports = assetManager;
module.exports.AssetManager = AssetManager;
module.exports.ASSET_TYPES  = ASSET_TYPES;

