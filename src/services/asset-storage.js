/**
 * VideoForge AI — Asset Storage Service
 * =======================================
 * Camada unificada de persistência de assets (imagens, áudio, vídeo).
 *
 * Responsabilidades:
 *   • Criar e garantir a existência de todos os diretórios de storage
 *   • Download de URLs externas com retry e verificação de integridade
 *   • Cálculo de checksum (SHA-256) para validação
 *   • Streaming de arquivos para HTTP response
 *   • Limpeza de assets corrompidos/falhos
 *   • Abstração local/S3 (S3 opcional via env S3_BUCKET)
 *
 * Estrutura de diretórios:
 *   uploads/
 *   ├── images/       ← cenas geradas pelo Imagen 3 / DALL-E
 *   ├── audio/        ← narração (TTS) + música (Mureka)
 *   ├── video/        ← animações por cena (Runway/Pika)
 *   ├── final/        ← video_final.mp4 + arquivos de saída
 *   └── temp/         ← arquivos temporários (limpeza automática)
 *
 *   data/output/{jobId}/   ← saída bruta do pipeline (durante execução)
 */

'use strict';

const fs         = require('fs');
const fsp        = require('fs').promises;
const path       = require('path');
const https      = require('https');
const http       = require('http');
const crypto     = require('crypto');
const { pipeline: streamPipeline } = require('stream');
const { promisify } = require('util');
const pipelineAsync = promisify(streamPipeline);

const logger = require('../utils/logger');

// ─── Constantes ───────────────────────────────────────────────────────────────

const BASE_DIR       = process.env.STORAGE_BASE_DIR  || path.join(process.cwd(), 'uploads');
const OUTPUT_DIR     = process.env.OUTPUT_DIR         || path.join(process.cwd(), 'data', 'output');
const S3_BUCKET      = process.env.S3_BUCKET          || null;
const S3_REGION      = process.env.AWS_REGION         || 'us-east-1';

const STORAGE_DIRS = {
  images  : path.join(BASE_DIR, 'images'),
  audio   : path.join(BASE_DIR, 'audio'),
  video   : path.join(BASE_DIR, 'video'),
  final   : path.join(BASE_DIR, 'final'),
  temp    : path.join(BASE_DIR, 'temp'),
};

const DOWNLOAD_TIMEOUT_MS  = 120_000;   // 2 min per file
const DOWNLOAD_MAX_RETRIES = 3;
const DOWNLOAD_RETRY_DELAY = 2_000;

// ─── AssetStorage ─────────────────────────────────────────────────────────────

class AssetStorage {

  constructor() {
    this._s3 = null;   // populated lazily if S3_BUCKET set
    this._directoriesEnsured = false;
  }

  // ── Boot ──────────────────────────────────────────────────────────────────

  /**
   * Creates all required directories.
   * Must be called once at server startup.
   */
  ensureDirectories() {
    const allDirs = [
      BASE_DIR,
      ...Object.values(STORAGE_DIRS),
      OUTPUT_DIR,
      path.join(process.cwd(), 'data'),
      path.join(process.cwd(), 'data', 'logs'),
      path.join(process.cwd(), 'data', 'projects'),
    ];

    for (const dir of allDirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        logger.info(`[AssetStorage] Created directory: ${dir}`);
      }
    }

    this._directoriesEnsured = true;
    logger.info('[AssetStorage] All storage directories verified ✓');
    return this;
  }

  /**
   * Creates job-specific output directory structure.
   * @param {string} jobId
   * @returns {object} Paths for each subdirectory
   */
  createJobDirs(jobId) {
    const jobDir = path.join(OUTPUT_DIR, jobId);
    const dirs = {
      root        : jobDir,
      images      : path.join(jobDir, 'images'),
      audio       : path.join(jobDir, 'audio'),
      animations  : path.join(jobDir, 'animations'),
      slides      : path.join(jobDir, 'slides'),
      final       : path.join(jobDir, 'final'),
    };

    for (const dir of Object.values(dirs)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    logger.info(`[AssetStorage] Job dirs created: ${jobDir}`);
    return dirs;
  }

  // ── Download ──────────────────────────────────────────────────────────────

  /**
   * Downloads a file from an external URL to a local path.
   * Retries up to DOWNLOAD_MAX_RETRIES times with exponential backoff.
   *
   * @param {string} url         Source URL (http/https)
   * @param {string} destPath    Absolute destination path
   * @param {object} [opts]
   * @param {object} [opts.headers]   Extra headers (e.g. Authorization)
   * @param {number} [opts.timeoutMs] Override default timeout
   * @returns {Promise<DownloadResult>}
   */
  async downloadFile(url, destPath, opts = {}) {
    const { headers = {}, timeoutMs = DOWNLOAD_TIMEOUT_MS } = opts;

    // Ensure destination directory exists
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    let lastError;
    for (let attempt = 1; attempt <= DOWNLOAD_MAX_RETRIES; attempt++) {
      try {
        logger.info(`[AssetStorage] Download attempt ${attempt}/${DOWNLOAD_MAX_RETRIES}: ${url}`);

        await this._downloadWithTimeout(url, destPath, headers, timeoutMs);

        // Verify file was written
        const stat = fs.statSync(destPath);
        if (stat.size === 0) throw new Error('Downloaded file is empty (0 bytes)');

        const checksum = await this.computeChecksum(destPath);
        const mimeType = this._detectMimeType(destPath);

        logger.info(`[AssetStorage] Downloaded OK: ${path.basename(destPath)} (${this._formatBytes(stat.size)}, sha256: ${checksum.slice(0, 12)}...)`);

        return {
          localPath  : destPath,
          size       : stat.size,
          checksum,
          mimeType,
          attempts   : attempt,
        };

      } catch (err) {
        lastError = err;
        logger.warn(`[AssetStorage] Download attempt ${attempt} failed: ${err.message}`);

        // Clean up partial file
        if (fs.existsSync(destPath)) {
          try { fs.unlinkSync(destPath); } catch { /* ignore */ }
        }

        if (attempt < DOWNLOAD_MAX_RETRIES) {
          const delay = DOWNLOAD_RETRY_DELAY * Math.pow(2, attempt - 1);
          logger.info(`[AssetStorage] Retrying in ${delay}ms...`);
          await this._sleep(delay);
        }
      }
    }

    throw new Error(`[AssetStorage] Failed to download ${url} after ${DOWNLOAD_MAX_RETRIES} attempts: ${lastError?.message}`);
  }

  /**
   * Downloads via stream with timeout.
   * Handles both http and https, follows redirects.
   * @private
   */
  _downloadWithTimeout(url, destPath, extraHeaders, timeoutMs) {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https') ? https : http;
      const file     = fs.createWriteStream(destPath);

      const timeout = setTimeout(() => {
        file.destroy();
        reject(new Error(`Download timeout after ${timeoutMs}ms: ${url}`));
      }, timeoutMs);

      const doRequest = (requestUrl) => {
        const parsedUrl = new URL(requestUrl);
        const options = {
          hostname : parsedUrl.hostname,
          path     : parsedUrl.pathname + parsedUrl.search,
          method   : 'GET',
          headers  : {
            'User-Agent': 'VideoForge-AI/1.0',
            ...extraHeaders,
          },
        };

        const proto = requestUrl.startsWith('https') ? https : http;
        const req = proto.get(options, (res) => {
          // Follow redirects (3xx)
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            const redirectUrl = res.headers.location.startsWith('http')
              ? res.headers.location
              : `${parsedUrl.protocol}//${parsedUrl.hostname}${res.headers.location}`;
            logger.debug(`[AssetStorage] Redirect → ${redirectUrl}`);
            res.resume();
            doRequest(redirectUrl);
            return;
          }

          if (res.statusCode !== 200) {
            file.destroy();
            clearTimeout(timeout);
            reject(new Error(`HTTP ${res.statusCode} downloading ${url}`));
            return;
          }

          res.pipe(file);
          file.on('finish', () => {
            clearTimeout(timeout);
            resolve();
          });
          file.on('error', (err) => {
            clearTimeout(timeout);
            reject(err);
          });
        });

        req.on('error', (err) => {
          clearTimeout(timeout);
          file.destroy();
          reject(err);
        });
      };

      doRequest(url);
    });
  }

  /**
   * Copies a file from src to dest (within the filesystem — no HTTP).
   * @param {string} srcPath   Absolute source path
   * @param {string} destPath  Absolute destination path
   */
  async copyFile(srcPath, destPath) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    await fsp.copyFile(srcPath, destPath);
    const stat = fs.statSync(destPath);
    const checksum = await this.computeChecksum(destPath);
    return { localPath: destPath, size: stat.size, checksum };
  }

  // ── Checksum & Validation ─────────────────────────────────────────────────

  /**
   * Computes SHA-256 checksum of a local file.
   * @param {string} filePath
   * @returns {Promise<string>} hex digest
   */
  computeChecksum(filePath) {
    return new Promise((resolve, reject) => {
      const hash   = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', chunk => hash.update(chunk));
      stream.on('end',  ()    => resolve(hash.digest('hex')));
      stream.on('error', err  => reject(err));
    });
  }

  /**
   * Verifies a file's checksum matches expected value.
   */
  async verifyChecksum(filePath, expectedChecksum) {
    const actual = await this.computeChecksum(filePath);
    return actual === expectedChecksum;
  }

  /**
   * Validates that a file exists and has non-zero size.
   */
  validateFile(filePath) {
    if (!fs.existsSync(filePath)) {
      return { valid: false, error: 'File does not exist', path: filePath };
    }
    const stat = fs.statSync(filePath);
    if (stat.size === 0) {
      return { valid: false, error: 'File is empty (0 bytes)', path: filePath };
    }
    return { valid: true, size: stat.size, path: filePath };
  }

  // ── Streaming ─────────────────────────────────────────────────────────────

  /**
   * Streams a local file to an Express HTTP response.
   * Supports Range requests for video/audio seeking.
   *
   * @param {string}         filePath  Absolute path to file
   * @param {object}         res       Express response object
   * @param {object}         [opts]
   * @param {string}         [opts.filename]   Override download filename
   * @param {boolean}        [opts.inline]     true = display inline, false = force download
   */
  streamToResponse(filePath, res, opts = {}) {
    const { filename, inline = true } = opts;

    const validation = this.validateFile(filePath);
    if (!validation.valid) {
      res.status(404).json({ error: validation.error, path: filePath });
      return;
    }

    const stat     = fs.statSync(filePath);
    const fileSize = stat.size;
    const mimeType = this._detectMimeType(filePath);
    const fname    = filename || path.basename(filePath);

    const disposition = inline ? `inline; filename="${fname}"` : `attachment; filename="${fname}"`;
    res.setHeader('Content-Disposition', disposition);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    // Range request (video/audio seeking)
    const rangeHeader = res.req?.headers?.range;
    if (rangeHeader) {
      const parts  = rangeHeader.replace(/bytes=/, '').split('-');
      const start  = parseInt(parts[0], 10);
      const end    = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;

      res.status(206);
      res.setHeader('Content-Range',  `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);

      const fileStream = fs.createReadStream(filePath, { start, end });
      fileStream.pipe(res);
      fileStream.on('error', (err) => {
        logger.error('[AssetStorage] Stream error:', err.message);
        if (!res.headersSent) res.status(500).end();
      });
    } else {
      res.setHeader('Content-Length', fileSize);
      res.status(200);
      const fileStream = fs.createReadStream(filePath);
      fileStream.pipe(res);
      fileStream.on('error', (err) => {
        logger.error('[AssetStorage] Stream error:', err.message);
        if (!res.headersSent) res.status(500).end();
      });
    }
  }

  // ── Cleanup ───────────────────────────────────────────────────────────────

  /**
   * Removes a single file safely (no-op if not found).
   */
  removeFile(filePath) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.info(`[AssetStorage] Removed: ${filePath}`);
        return true;
      }
    } catch (err) {
      logger.warn(`[AssetStorage] Failed to remove ${filePath}: ${err.message}`);
    }
    return false;
  }

  /**
   * Removes an entire job output directory.
   * @param {string} jobId
   */
  cleanupJobDir(jobId) {
    const jobDir = path.join(OUTPUT_DIR, jobId);
    if (fs.existsSync(jobDir)) {
      fs.rmSync(jobDir, { recursive: true, force: true });
      logger.info(`[AssetStorage] Cleaned job dir: ${jobDir}`);
    }
  }

  /**
   * Removes temp files older than maxAgeMs.
   * @param {number} maxAgeMs  Default: 24h
   */
  cleanupTempFiles(maxAgeMs = 24 * 60 * 60 * 1000) {
    const tempDir = STORAGE_DIRS.temp;
    if (!fs.existsSync(tempDir)) return 0;

    const now   = Date.now();
    const files = fs.readdirSync(tempDir);
    let removed = 0;

    for (const file of files) {
      const fp  = path.join(tempDir, file);
      const stat = fs.statSync(fp);
      if (now - stat.mtimeMs > maxAgeMs) {
        this.removeFile(fp);
        removed++;
      }
    }

    logger.info(`[AssetStorage] Temp cleanup: removed ${removed}/${files.length} files`);
    return removed;
  }

  // ── Path Helpers ──────────────────────────────────────────────────────────

  /**
   * Resolves a stable public path for a job's asset.
   * @param {string} jobId
   * @param {'images'|'audio'|'animations'|'final'} type
   * @param {string} filename
   */
  resolveJobAssetPath(jobId, type, filename) {
    return path.join(OUTPUT_DIR, jobId, type, filename);
  }

  /**
   * Returns the relative path for use in API URLs.
   * Example: "/api/assets/download?path=data/output/job123/images/scene_001.png"
   */
  toApiPath(absolutePath) {
    return absolutePath.replace(process.cwd() + path.sep, '').replace(/\\/g, '/');
  }

  /**
   * List all files in a job directory.
   */
  listJobAssets(jobId) {
    const jobDir = path.join(OUTPUT_DIR, jobId);
    if (!fs.existsSync(jobDir)) return [];

    const result = [];
    const scan   = (dir, relative) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          scan(path.join(dir, entry.name), path.join(relative, entry.name));
        } else {
          const fullPath = path.join(dir, entry.name);
          const stat     = fs.statSync(fullPath);
          result.push({
            name      : entry.name,
            relativePath: path.join(relative, entry.name),
            fullPath,
            size      : stat.size,
            type      : this._detectMimeType(fullPath),
            modified  : stat.mtime.toISOString(),
          });
        }
      }
    };

    scan(jobDir, '');
    return result;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  _detectMimeType(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const map = {
      '.mp4'  : 'video/mp4',
      '.webm' : 'video/webm',
      '.mov'  : 'video/quicktime',
      '.mp3'  : 'audio/mpeg',
      '.wav'  : 'audio/wav',
      '.ogg'  : 'audio/ogg',
      '.flac' : 'audio/flac',
      '.png'  : 'image/png',
      '.jpg'  : 'image/jpeg',
      '.jpeg' : 'image/jpeg',
      '.webp' : 'image/webp',
      '.gif'  : 'image/gif',
      '.json' : 'application/json',
    };
    return map[ext] || 'application/octet-stream';
  }

  _formatBytes(bytes) {
    if (bytes < 1024)          return `${bytes} B`;
    if (bytes < 1024 * 1024)   return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 ** 3)     return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  }

  _sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }
}

// ─── Singleton ────────────────────────────────────────────────────────────────

const assetStorage = new AssetStorage();
module.exports = assetStorage;
module.exports.AssetStorage = AssetStorage;
module.exports.STORAGE_DIRS = STORAGE_DIRS;
module.exports.OUTPUT_DIR   = OUTPUT_DIR;

