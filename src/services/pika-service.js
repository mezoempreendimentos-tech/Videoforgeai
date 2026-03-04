/**
 * VideoForge AI — Pika Labs Animation Service
 * ═════════════════════════════════════════════
 * Fallback service for video animation when Runway Gen-3 is unavailable.
 * Implements the same interface as RunwayService for seamless substitution.
 *
 * Pika API:
 *   POST https://api.pika.art/v1/generate
 *   GET  https://api.pika.art/v1/tasks/{task_id}
 *
 * Note: Pika Labs API is invite-based. Check https://pika.art/api for access.
 */

'use strict';

const axios = require('axios');
const fs    = require('fs');
const path  = require('path');

const { PIKA, resolveUrl }       = require('../constants/api-endpoints');
const { PollingEngine }          = require('../utils/polling-engine');
const VideoAssetHandler          = require('../database/video-asset-handler');

class PikaService {
  /**
   * @param {object} opts
   * @param {string}  opts.apiKey
   * @param {object}  [opts.logger]
   * @param {object}  [opts.assetHandler]
   * @param {number}  [opts.concurrency=2]
   */
  constructor({ apiKey, logger, assetHandler, config = {}, concurrency = 2 }) {
    if (!apiKey) throw new Error('PikaService: apiKey is required');

    this._apiKey      = apiKey;
    this._config      = config;
    this._log         = logger || console;
    this._concurrency = concurrency;

    this._headers = {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    };

    this._polling = new PollingEngine({ logger: this._log });
    this._assets  = assetHandler || new VideoAssetHandler({ logger: this._log });
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC — same interface as RunwayService
  // ════════════════════════════════════════════════════════

  /**
   * Animate scene images using Pika Labs.
   * Drop-in replacement for RunwayService.animateScenes().
   */
  async animateScenes({ images, scenes, outputDir, projectId, format = '16:9', secPerScene = 5, signal }) {
    const animDir = path.join(outputDir, 'animations');
    fs.mkdirSync(animDir, { recursive: true });

    // Pika max is 8 seconds
    const duration = Math.min(secPerScene, PIKA.MAX_DURATION_SEC);

    this._log.info(`[Pika] Animating ${images.length} scenes at ${duration}s each`);

    const results = [];
    for (let i = 0; i < images.length; i += this._concurrency) {
      const batch = images.slice(i, i + this._concurrency);
      const batchResults = await Promise.all(
        batch.map(img => this._animateScene({ img, scenes, animDir, projectId, duration, format, signal }))
      );
      results.push(...batchResults);
      this._log.info(`[Pika] Progress: ${results.length}/${images.length} scenes`);
    }

    return {
      animations:  results,
      totalScenes: images.length,
      provider:    'pika',
      duration,
    };
  }

  async testConnection() {
    const start = Date.now();
    try {
      await axios.get(`${PIKA.BASE}/v1/me`, {
        headers: this._headers,
        timeout: 8000,
      });
      return { ok: true, latencyMs: Date.now() - start };
    } catch (err) {
      const latencyMs = Date.now() - start;
      if (err.response?.status === 401) return { ok: false, latencyMs, error: 'Invalid API key' };
      return { ok: err.response?.status !== undefined, latencyMs };
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE
  // ════════════════════════════════════════════════════════

  async _animateScene({ img, scenes, animDir, projectId, duration, format, signal }) {
    const scene  = scenes.find(s => s.sceneNumber === img.sceneNumber) || {};
    const prompt = this._buildPrompt(scene);
    const imageB64 = fs.readFileSync(img.file).toString('base64');
    const mimeType = img.file.endsWith('.png') ? 'image/png' : 'image/jpeg';

    this._log.info(`[Pika] Scene ${img.sceneNumber}: submitting generate task`);

    // Submit
    const resp = await axios.post(PIKA.GENERATE, {
      promptText:   prompt,
      image:        `data:${mimeType};base64,${imageB64}`,
      options: {
        frameRate:    24,
        aspectRatio:  format,
        duration,
        motion:       1,         // 1-4 scale
        guidanceScale: 16,
        negative_prompt: 'blur, glitch, distortion, watermark, text overlay',
      },
    }, {
      headers: this._headers,
      timeout: 45000,
    });

    const taskId = resp.data?.id || resp.data?.task_id;
    if (!taskId) throw new Error(`Pika: No task ID returned: ${JSON.stringify(resp.data)}`);

    this._log.info(`[Pika] Scene ${img.sceneNumber}: taskId=${taskId}`);

    // Poll
    const { result: videoUrl, attempts, elapsedMs } = await this._polling.poll({
      jobId:       taskId,
      apiName:     'Pika',
      signal,
      intervalMs:       PIKA.POLL_INTERVAL_MS,
      backoffMultiplier: PIKA.POLL_BACKOFF,
      maxIntervalMs:    PIKA.POLL_MAX_INTERVAL,
      timeoutMs:        PIKA.POLL_TIMEOUT_MS,
      fetchStatus:  (id) => this._fetchStatus(id),
      isComplete:   (d)  => ['completed', 'succeeded', 'success'].includes(d?.status),
      isFailed:     (d)  => ['failed', 'error', 'cancelled'].includes(d?.status),
      getResult:    (d)  => d?.video?.url || d?.output_url || d?.video_url,
      getError:     (d)  => d?.error || d?.message || 'Pika task failed',
      onProgress:   ({ attempt: a, elapsedSec }) =>
        this._log.info(`[Pika] Scene ${img.sceneNumber} — poll #${a}, ${elapsedSec}s`),
    });

    // Download
    const outputFile = path.join(animDir, `scene_${img.sceneNumber}.mp4`);
    await this._downloadVideo(videoUrl, outputFile);

    const stat      = fs.statSync(outputFile);
    const videoMeta = await this._extractVideoMeta(outputFile);

    // Register asset
    const asset = await this._assets.register({
      projectId,
      sceneNumber: img.sceneNumber,
      type:        'scene_animation',
      file:        outputFile,
      provider:    'pika',
      metadata: {
        taskId,
        prompt,
        duration,
        format,
        pollingAttempts: attempts,
        elapsedMs,
        fileSizeBytes:   stat.size,
        ...videoMeta,
      },
    });

    return {
      sceneNumber:     img.sceneNumber,
      file:            outputFile,
      taskId,
      provider:        'pika',
      fileSizeBytes:   stat.size,
      pollingAttempts: attempts,
      elapsedMs,
      asset,
      ...videoMeta,
    };
  }

  async _fetchStatus(taskId) {
    const url  = resolveUrl(PIKA.TASK_STATUS, { task_id: taskId });
    const resp = await axios.get(url, {
      headers: this._headers,
      timeout: 15000,
    });
    return resp.data;
  }

  async _downloadVideo(videoUrl, destPath) {
    this._log.info(`[Pika] Downloading → ${path.basename(destPath)}`);
    const resp = await axios.get(videoUrl, {
      responseType: 'arraybuffer',
      timeout:      180000,
    });
    const buf = Buffer.from(resp.data);
    fs.writeFileSync(destPath, buf);
    const stat = fs.statSync(destPath);
    if (stat.size < 10240) throw new Error(`[Pika] Video too small: ${stat.size}B`);
    this._log.info(`[Pika] Saved: ${Math.round(stat.size / 1024)}KB`);
  }

  async _extractVideoMeta(filePath) {
    try {
      const { execSync } = require('child_process');
      const raw     = execSync(
        `ffprobe -v quiet -print_format json -show_streams -show_format "${filePath}"`,
        { stdio: ['pipe', 'pipe', 'pipe'], timeout: 8000 }
      ).toString();
      const info    = JSON.parse(raw);
      const vstream = info.streams?.find(s => s.codec_type === 'video') || {};
      return {
        width:    vstream.width    || null,
        height:   vstream.height   || null,
        codec:    vstream.codec_name  || null,
        duration: parseFloat(info.format?.duration) || null,
      };
    } catch {
      return { width: null, height: null, codec: null, duration: null };
    }
  }

  _buildPrompt(scene) {
    const parts = [
      scene.cameraMovement || 'smooth cinematic camera movement',
      scene.action         || '',
      scene.atmosphere     || '',
      'cinematic quality, professional motion, no glitches',
    ].filter(Boolean);
    return parts.join(', ').slice(0, 300);
  }
}

module.exports = PikaService;
