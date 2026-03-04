/**
 * VideoForge AI — Video Asset Handler (Refatorado)
 * ==================================================
 * Gerencia download e registro de assets de vídeo:
 *   • Animações por cena (Runway Gen-3 / Pika Labs) — Etapa 4
 *   • Vídeo final compilado (FFmpeg) — Etapa 7
 *   • Narração (Google TTS / ElevenLabs) — Etapa 5
 *
 * Fluxo:
 *   1. Recebe { videoUrl?, localPath?, sceneNumber?, jobId }
 *   2. Se URL temporária → download para storage permanente
 *   3. Extrai metadados (resolução, fps, codec, duração)
 *   4. Registra no AssetManager
 *   5. Retorna asset completo
 */

'use strict';

const fs           = require('fs');
const path         = require('path');
const { execSync } = require('child_process');

const logger       = require('../utils/logger');
const assetStorage = require('../services/asset-storage');
const assetManager = require('./asset-manager');
const { ASSET_TYPES } = require('./asset-manager');
const { OUTPUT_DIR }  = require('../services/asset-storage');

class VideoAssetHandler {

  /**
   * Registers a scene animation asset (Etapa 4).
   *
   * @param {object} opts
   * @param {string}      opts.jobId         Workflow job ID
   * @param {number}      opts.sceneNumber    Scene number (1-based)
   * @param {string}      opts.apiUsed        e.g. 'runway-video', 'pika-labs'
   * @param {string|null} opts.localPath      Already-saved local path
   * @param {string|null} opts.videoUrl       Temporary URL from API
   * @param {object}      [opts.apiHeaders]   Extra headers for download
   * @param {object}      [opts.animMeta]     { motionPrompt, model }
   * @returns {Promise<object>} Asset record
   */
  async registerAnimationAsset(opts) {
    const {
      jobId,
      sceneNumber,
      apiUsed,
      localPath,
      videoUrl,
      apiHeaders = {},
      animMeta   = {},
    } = opts;

    if (!jobId || !sceneNumber || !apiUsed) {
      throw new Error('VideoAssetHandler: missing required opts (jobId, sceneNumber, apiUsed)');
    }

    const animDir  = path.join(OUTPUT_DIR, jobId, 'animations');
    fs.mkdirSync(animDir, { recursive: true });

    const sceneId  = `scene_${String(sceneNumber).padStart(3, '0')}`;
    const destPath = path.join(animDir, `${sceneId}.mp4`);
    const finalPath = await this._resolveFile(localPath, videoUrl, destPath, apiHeaders);

    const validation = assetStorage.validateFile(finalPath);
    if (!validation.valid) {
      throw new Error(`[VideoHandler] Animation invalid: ${validation.error}`);
    }

    const metadata = await this._extractVideoMetadata(finalPath, animMeta);
    logger.info(`[VideoHandler] Scene ${sceneNumber}: ${metadata.width}x${metadata.height} @ ${metadata.fps}fps`);

    const asset = await assetManager.createAsset({
      jobId,
      stepId      : 'step4_animation',
      type        : ASSET_TYPES.VIDEO_ANIMATION,
      localPath   : finalPath,
      apiUsed,
      sceneNumber,
      metadata,
    });

    logger.info(`[VideoHandler] Registered animation asset: ${asset.id}`);
    return asset;
  }

  /**
   * Batch registration for all scene animations.
   * @param {Array<{sceneNumber, localPath?, videoUrl?}>} scenes
   * @param {string} jobId
   * @param {string} apiUsed
   * @returns {Promise<object>} { registered, failed, assets }
   */
  async registerAllAnimations(scenes, jobId, apiUsed, animMeta = {}) {
    const registered = [];
    const failed     = [];

    for (const scene of scenes) {
      try {
        const asset = await this.registerAnimationAsset({
          jobId,
          sceneNumber : scene.sceneNumber,
          apiUsed,
          localPath   : scene.localPath || scene.file || scene.path,
          videoUrl    : scene.videoUrl  || scene.url,
          animMeta,
        });
        registered.push(asset);
      } catch (err) {
        logger.error(`[VideoHandler] Failed to register scene ${scene.sceneNumber}: ${err.message}`);
        failed.push({ sceneNumber: scene.sceneNumber, error: err.message });
      }
    }

    logger.info(`[VideoHandler] Batch animations: ${registered.length} registered, ${failed.length} failed`);
    return { registered, failed, assets: registered };
  }

  /**
   * Registers the narration audio asset (Etapa 5).
   * Uses AUDIO type since narration is audio, not video.
   */
  async registerNarrationAsset(opts) {
    const { jobId, apiUsed, localPath, audioUrl, apiHeaders = {}, narratMeta = {} } = opts;

    if (!jobId || !apiUsed) throw new Error('VideoAssetHandler.registerNarration: missing jobId or apiUsed');

    const audioDir  = path.join(OUTPUT_DIR, jobId, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    const destPath  = path.join(audioDir, 'narration.mp3');
    const finalPath = await this._resolveFile(localPath, audioUrl, destPath, apiHeaders);

    const validation = assetStorage.validateFile(finalPath);
    if (!validation.valid) throw new Error(`[VideoHandler] Narration invalid: ${validation.error}`);

    const metadata = await this._extractAudioMetadata(finalPath, narratMeta);

    const asset = await assetManager.createAsset({
      jobId,
      stepId   : 'step5_narration',
      type     : ASSET_TYPES.AUDIO_NARRATION,
      localPath: finalPath,
      apiUsed,
      metadata,
    });

    logger.info(`[VideoHandler] Registered narration asset: ${asset.id}`);
    return asset;
  }

  /**
   * Registers the final compiled video (Etapa 7).
   */
  async registerFinalVideo(opts) {
    const { jobId, localPath, compilationMeta = {} } = opts;

    if (!jobId || !localPath) throw new Error('VideoAssetHandler.registerFinalVideo: missing jobId or localPath');

    const validation = assetStorage.validateFile(localPath);
    if (!validation.valid) throw new Error(`[VideoHandler] Final video invalid: ${validation.error}`);

    const metadata = await this._extractVideoMetadata(localPath, compilationMeta);

    const asset = await assetManager.createAsset({
      jobId,
      stepId   : 'step7_compilation',
      type     : ASSET_TYPES.VIDEO_FINAL,
      localPath,
      apiUsed  : 'ffmpeg-compiler',
      metadata,
    });

    logger.info(`[VideoHandler] Registered final video: ${asset.id} (${this._fmt(asset.size)})`);
    return asset;
  }

  // ── Internal helpers ──────────────────────────────────────────────────────

  async _resolveFile(localPath, url, destPath, apiHeaders) {
    if (localPath && fs.existsSync(localPath)) {
      if (path.resolve(localPath) !== path.resolve(destPath)) {
        await assetStorage.copyFile(localPath, destPath);
      }
      return destPath;
    }
    if (url) {
      await assetStorage.downloadFile(url, destPath, { headers: apiHeaders });
      return destPath;
    }
    throw new Error(`No valid source: localPath "${localPath}" missing and no URL provided`);
  }

  async _extractVideoMetadata(filePath, extra = {}) {
    const stat = fs.statSync(filePath);
    const base = { size: stat.size, ...extra };

    try {
      const result = execSync(
        `ffprobe -v quiet -print_format json -show_streams -show_format "${filePath}"`,
        { encoding: 'utf8', timeout: 20_000, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      const info    = JSON.parse(result);
      const format  = info.format || {};
      const vstream = info.streams?.find(s => s.codec_type === 'video') || {};
      const astream = info.streams?.find(s => s.codec_type === 'audio') || {};

      let fps = null;
      if (vstream.r_frame_rate) {
        const [num, den] = vstream.r_frame_rate.split('/').map(Number);
        fps = den > 0 ? Math.round((num / den) * 10) / 10 : null;
      }

      return {
        ...base,
        durationSec : parseFloat(format.duration) || null,
        width       : vstream.width               || null,
        height      : vstream.height              || null,
        fps,
        codec       : vstream.codec_name          || null,
        audioCodec  : astream.codec_name          || null,
        bitrate     : Math.round((parseInt(format.bit_rate) || 0) / 1000),
      };
    } catch {
      return { ...base, codec: 'h264' };
    }
  }

  async _extractAudioMetadata(filePath, extra = {}) {
    const stat = fs.statSync(filePath);
    const base = { size: stat.size, ...extra };
    try {
      const result = execSync(
        `ffprobe -v quiet -print_format json -show_format -show_streams "${filePath}"`,
        { encoding: 'utf8', timeout: 10_000, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      const info    = JSON.parse(result);
      const format  = info.format || {};
      const astream = info.streams?.find(s => s.codec_type === 'audio') || {};
      return {
        ...base,
        durationSec: parseFloat(format.duration) || null,
        bitrate    : Math.round((parseInt(format.bit_rate) || 0) / 1000),
        codec      : astream.codec_name          || 'mp3',
        sampleRate : parseInt(astream.sample_rate) || null,
        channels   : astream.channels            || null,
      };
    } catch {
      return { ...base, codec: 'mp3' };
    }
  }

  _fmt(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1e6)  return `${(bytes/1024).toFixed(1)} KB`;
    if (bytes < 1e9)  return `${(bytes/1e6).toFixed(1)} MB`;
    return `${(bytes/1e9).toFixed(2)} GB`;
  }

  // ── Queries ───────────────────────────────────────────────────────────────

  getJobAnimations(jobId) {
    return assetManager.getJobAssets(jobId, { type: ASSET_TYPES.VIDEO_ANIMATION })
      .sort((a, b) => (a.sceneNumber || 0) - (b.sceneNumber || 0));
  }

  getJobFinalVideo(jobId) {
    const finals = assetManager.getJobAssets(jobId, { type: ASSET_TYPES.VIDEO_FINAL });
    return finals[finals.length - 1] || null;
  }

  getJobNarration(jobId) {
    const narrations = assetManager.getJobAssets(jobId, { type: ASSET_TYPES.AUDIO_NARRATION });
    return narrations[narrations.length - 1] || null;
  }
}

const videoAssetHandler = new VideoAssetHandler();
module.exports = videoAssetHandler;
module.exports.VideoAssetHandler = VideoAssetHandler;

