/**
 * VideoForge AI — Music Asset Handler (Refatorado)
 * ==================================================
 * Gerencia download e registro de assets de música gerados pelo Mureka/Udio.
 *
 * Usado na Etapa 6 (Geração de Música).
 *
 * Fluxo:
 *   1. Recebe { audioUrl, localPath?, jobId, duration, apiUsed }
 *   2. Se localPath existir e for válido → registra direto no DB
 *   3. Se audioUrl (URL temporária) → faz download para storage permanente
 *   4. Extrai metadados de áudio (duração real, bitrate, codec)
 *   5. Registra no AssetManager
 *   6. Retorna asset completo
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

class MusicAssetHandler {

  /**
   * Registers a music track asset.
   *
   * @param {object} opts
   * @param {string}       opts.jobId        Workflow job ID
   * @param {string}       opts.apiUsed      e.g. 'mureka-music', 'udio-music'
   * @param {string|null}  opts.localPath    Already-saved local path
   * @param {string|null}  opts.audioUrl     Temporary URL from API
   * @param {number}       [opts.duration]   Requested duration in seconds
   * @param {object}       [opts.apiHeaders] Extra headers for download
   * @param {object}       [opts.musicMeta]  { genre, bpm, mood, style }
   * @param {number}       [opts.trackIndex] For multi-track jobs (0-based)
   * @returns {Promise<object>} Asset record
   */
  async registerMusicAsset(opts) {
    const {
      jobId,
      apiUsed,
      localPath,
      audioUrl,
      duration,
      apiHeaders = {},
      musicMeta  = {},
      trackIndex = 0,
    } = opts;

    if (!jobId || !apiUsed) {
      throw new Error('MusicAssetHandler: missing required opts (jobId, apiUsed)');
    }
    if (!localPath && !audioUrl) {
      throw new Error('MusicAssetHandler: must provide localPath or audioUrl');
    }

    // ── A: Resolve final local path ──────────────────────────────────────────

    const audioDir = path.join(OUTPUT_DIR, jobId, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });

    const filename  = trackIndex === 0 ? 'music.mp3' : `music_track_${trackIndex + 1}.mp3`;
    const destPath  = path.join(audioDir, filename);
    let   finalPath = destPath;

    if (localPath && fs.existsSync(localPath)) {
      if (path.resolve(localPath) !== path.resolve(destPath)) {
        await assetStorage.copyFile(localPath, destPath);
        logger.info(`[MusicHandler] Copied existing file → ${destPath}`);
      } else {
        finalPath = localPath;
      }

    } else if (audioUrl) {
      logger.info(`[MusicHandler] Downloading music from: ${audioUrl}`);
      await assetStorage.downloadFile(audioUrl, destPath, { headers: apiHeaders });
      logger.info(`[MusicHandler] Downloaded music: ${path.basename(destPath)}`);

    } else {
      throw new Error(`MusicAssetHandler: no valid source (localPath missing or URL not provided)`);
    }

    // ── B: Validate ──────────────────────────────────────────────────────────

    const validation = assetStorage.validateFile(finalPath);
    if (!validation.valid) {
      throw new Error(`[MusicHandler] Music file invalid: ${validation.error} (${finalPath})`);
    }

    // ── C: Extract audio metadata ────────────────────────────────────────────

    const metadata = await this._extractAudioMetadata(finalPath, duration, musicMeta);
    logger.info(`[MusicHandler] Audio: ${metadata.durationSec?.toFixed(1)}s, ${metadata.bitrate}kbps, ${metadata.codec}`);

    // ── D: Register in DB ────────────────────────────────────────────────────

    const asset = await assetManager.createAsset({
      jobId,
      stepId   : 'step6_music',
      type     : ASSET_TYPES.AUDIO_MUSIC,
      localPath: finalPath,
      apiUsed,
      metadata,
    });

    logger.info(`[MusicHandler] Registered music asset: ${asset.id}`);
    return asset;
  }

  /**
   * Registers multiple music tracks (for videos > 300s).
   * @param {Array<{localPath?, audioUrl?}>} tracks
   * @param {string} jobId
   * @param {string} apiUsed
   * @returns {Promise<object[]>} Array of asset records
   */
  async registerMultipleTracks(tracks, jobId, apiUsed, musicMeta = {}) {
    const assets = [];
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      try {
        const asset = await this.registerMusicAsset({
          jobId,
          apiUsed,
          localPath  : track.localPath || track.path,
          audioUrl   : track.audioUrl  || track.url,
          duration   : track.duration,
          musicMeta,
          trackIndex : i,
        });
        assets.push(asset);
      } catch (err) {
        logger.error(`[MusicHandler] Failed to register track ${i + 1}: ${err.message}`);
      }
    }
    return assets;
  }

  // ── Metadata ──────────────────────────────────────────────────────────────

  async _extractAudioMetadata(filePath, requestedDuration = null, musicMeta = {}) {
    const stat = fs.statSync(filePath);
    const base = {
      size          : stat.size,
      requestedDuration,
      ...musicMeta,
    };

    try {
      const result = execSync(
        `ffprobe -v quiet -print_format json -show_format -show_streams "${filePath}"`,
        { encoding: 'utf8', timeout: 15_000, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      const info    = JSON.parse(result);
      const format  = info.format  || {};
      const astream = info.streams?.find(s => s.codec_type === 'audio') || {};

      return {
        ...base,
        durationSec  : parseFloat(format.duration)    || null,
        bitrate      : Math.round((parseInt(format.bit_rate) || 0) / 1000),
        codec        : astream.codec_name              || 'mp3',
        sampleRate   : parseInt(astream.sample_rate)   || null,
        channels     : astream.channels               || null,
        channelLayout: astream.channel_layout          || null,
      };
    } catch {
      return { ...base, codec: 'mp3' };
    }
  }

  // ── Queries ───────────────────────────────────────────────────────────────

  getJobMusicAssets(jobId) {
    return assetManager.getJobAssets(jobId, { type: ASSET_TYPES.AUDIO_MUSIC });
  }
}

const musicAssetHandler = new MusicAssetHandler();
module.exports = musicAssetHandler;
module.exports.MusicAssetHandler = MusicAssetHandler;

