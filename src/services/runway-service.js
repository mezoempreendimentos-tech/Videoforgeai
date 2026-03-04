/**
 * VideoForge AI — Runway ML Gen-3 Turbo Service
 * ═══════════════════════════════════════════════
 * Production-grade image-to-video animation via Runway API.
 *
 * Architecture:
 *   • Accepts scene images → submits one task per scene → polls → downloads
 *   • Supports base64 and public URL image inputs
 *   • Respects video format aspect ratios from project config
 *   • Concurrency-limited (default 3 parallel scene tasks)
 *   • All downloads verified on disk
 *   • Integrates with VideoAssetHandler for DB registration
 *
 * Runway API (SDK-based):
 *   POST https://api.dev.runwayml.com/v1/image_to_video
 *   GET  https://api.dev.runwayml.com/v1/tasks/{task_id}
 *
 * Docs: https://docs.dev.runwayml.com
 */

'use strict';

const axios   = require('axios');
const fs      = require('fs');
const path    = require('path');

const { RUNWAY, resolveUrl }     = require('../constants/api-endpoints');
const { PollingEngine,
        PollingTimeoutError,
        PollingJobFailedError }   = require('../utils/polling-engine');
const VideoAssetHandler           = require('../database/video-asset-handler');

// ── Motion prompt templates by scene type ────────────────

const MOTION_TEMPLATES = {
  establishing: 'slow cinematic dolly-in, gentle zoom into scene, smooth camera glide',
  action:       'dynamic camera tracking shot, following subject, slight shake for energy',
  dialogue:     'gentle push-in on subject, shallow depth of field, subtle rack focus',
  landscape:    'wide panoramic sweep, slow horizontal pan, drone-like movement',
  closeup:      'static with subtle breathing motion, slight parallax effect',
  transition:   'smooth camera pull-back revealing wider scene, graceful movement',
  aerial:       'orbital camera movement around subject, bird\'s eye perspective',
  chase:        'handheld tracking shot with urgency, slight motion blur',
  default:      'smooth cinematic camera movement, subtle motion, professional cinematography',
};

class RunwayService {
  /**
   * @param {object} opts
   * @param {string}  opts.apiKey
   * @param {object}  [opts.logger]
   * @param {object}  [opts.assetHandler]
   * @param {object}  [opts.config]
   * @param {number}  [opts.concurrency=2]  Max parallel scene tasks
   */
  constructor({ apiKey, logger, assetHandler, config = {}, concurrency = 2 }) {
    if (!apiKey) throw new Error('RunwayService: apiKey is required');

    this._apiKey      = apiKey;
    this._config      = config;
    this._log         = logger || console;
    this._concurrency = concurrency;

    this._headers = {
      'Authorization':  `Bearer ${apiKey}`,
      'X-Runway-Version': RUNWAY.API_VERSION,
      'Content-Type':   'application/json',
    };

    this._polling = new PollingEngine({ logger: this._log });
    this._assets  = assetHandler || new VideoAssetHandler({ logger: this._log });
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC API
  // ════════════════════════════════════════════════════════

  /**
   * Animate all scene images into short video clips.
   *
   * @param {object} p
   * @param {Array}   p.images       [{sceneNumber, file, width, height}]
   * @param {Array}   p.scenes       Storyboard scene objects
   * @param {string}  p.outputDir    Base output directory
   * @param {string}  p.projectId    For DB asset registration
   * @param {string}  [p.format='16:9']   Video format
   * @param {number}  [p.secPerScene=5]   Duration per scene (5 or 10)
   * @param {AbortSignal} [p.signal]
   * @returns {Promise<AnimationResult>}
   */
  async animateScenes({
    images,
    scenes,
    outputDir,
    projectId,
    format     = '16:9',
    secPerScene = 5,
    signal,
  }) {
    const animDir = path.join(outputDir, 'animations');
    fs.mkdirSync(animDir, { recursive: true });

    // Runway only supports 5 or 10 seconds
    const duration = secPerScene >= 8 ? 10 : 5;
    const ratio    = RUNWAY.SUPPORTED_RATIOS[format] || RUNWAY.SUPPORTED_RATIOS['16:9'];

    this._log.info(`[Runway] Animating ${images.length} scenes at ${duration}s each, ratio ${ratio}`);

    // Process in batches to respect concurrency limit
    const results = [];
    for (let i = 0; i < images.length; i += this._concurrency) {
      const batch = images.slice(i, i + this._concurrency);
      const batchResults = await Promise.all(
        batch.map(img => this._animateScene({
          img, scenes, animDir, projectId, duration, ratio, signal,
        }))
      );
      results.push(...batchResults);
      this._log.info(`[Runway] Batch ${Math.floor(i / this._concurrency) + 1} complete (${results.length}/${images.length})`);
    }

    return {
      animations:  results,
      totalScenes: images.length,
      provider:    'runway',
      duration,
    };
  }

  /**
   * Test API connectivity.
   * @returns {Promise<{ ok: boolean, latencyMs: number }>}
   */
  async testConnection() {
    const start = Date.now();
    try {
      // HEAD request to check auth without consuming credits
      await axios.get(`${RUNWAY.BASE}/tasks`, {
        headers: this._headers,
        timeout: 10000,
        params:  { limit: 1 },
      });
      return { ok: true, latencyMs: Date.now() - start };
    } catch (err) {
      if (err.response?.status === 401) return { ok: false, latencyMs: 0, error: 'Invalid API key' };
      // 404/400 = auth passed = key valid
      return {
        ok:        err.response?.status !== 401,
        latencyMs: Date.now() - start,
      };
    }
  }

  /**
   * Cancel a running task.
   * @param {string} taskId
   */
  async cancelTask(taskId) {
    try {
      const url = resolveUrl(RUNWAY.TASK_CANCEL, { task_id: taskId });
      await axios.delete(url, { headers: this._headers, timeout: 10000 });
      this._log.info(`[Runway] Task ${taskId} cancelled`);
    } catch (err) {
      this._log.warn(`[Runway] Cancel failed for ${taskId}: ${err.message}`);
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — SINGLE SCENE
  // ════════════════════════════════════════════════════════

  /**
   * Animate one scene image.
   * @private
   */
  async _animateScene({ img, scenes, animDir, projectId, duration, ratio, signal }) {
    const scene        = scenes.find(s => s.sceneNumber === img.sceneNumber) || {};
    const motionPrompt = this._buildMotionPrompt(scene);
    const imageInput   = await this._prepareImageInput(img.file);

    this._log.info(`[Runway] Scene ${img.sceneNumber}: submitting image_to_video task`);

    // Submit
    let taskId;
    try {
      taskId = await this._submitTask({ imageInput, motionPrompt, duration, ratio });
    } catch (submitErr) {
      this._log.error(`[Runway] Scene ${img.sceneNumber} submit failed: ${submitErr.message}`);
      throw submitErr;
    }

    this._log.info(`[Runway] Scene ${img.sceneNumber}: taskId=${taskId}`);

    // Poll
    const { result: videoUrl, attempts, elapsedMs } = await this._polling.poll({
      jobId:       taskId,
      apiName:     'Runway',
      signal,
      intervalMs:       RUNWAY.POLL_INTERVAL_MS,
      backoffMultiplier: RUNWAY.POLL_BACKOFF,
      maxIntervalMs:    RUNWAY.POLL_MAX_INTERVAL,
      timeoutMs:        RUNWAY.POLL_TIMEOUT_MS,
      fetchStatus:  (id) => this._fetchTaskStatus(id),
      isComplete:   (d)  => d?.status === 'SUCCEEDED',
      isFailed:     (d)  => ['FAILED', 'CANCELLED'].includes(d?.status),
      getResult:    (d)  => d?.output?.[0],
      getError:     (d)  => d?.failure || d?.failureCode || 'Task failed',
      onProgress:   ({ attempt: a, elapsedSec }) =>
        this._log.info(`[Runway] Scene ${img.sceneNumber} — poll #${a}, ${elapsedSec}s`),
    });

    // Download
    const outputFile = path.join(animDir, `scene_${img.sceneNumber}.mp4`);
    await this._downloadVideo(videoUrl, outputFile);

    // Extract metadata
    const videoMeta = await this._extractVideoMeta(outputFile);
    const stat      = fs.statSync(outputFile);

    // Register asset
    const asset = await this._assets.register({
      projectId,
      sceneNumber: img.sceneNumber,
      type:        'scene_animation',
      file:        outputFile,
      provider:    'runway',
      metadata: {
        taskId,
        motionPrompt,
        duration,
        ratio,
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
      motionPrompt,
      provider:        'runway',
      fileSizeBytes:   stat.size,
      pollingAttempts: attempts,
      elapsedMs,
      asset,
      ...videoMeta,
    };
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — API CALLS
  // ════════════════════════════════════════════════════════

  async _submitTask({ imageInput, motionPrompt, duration, ratio }) {
    const payload = {
      model:       RUNWAY.MODEL_GEN3_TURBO,
      promptImage: imageInput,
      promptText:  motionPrompt.slice(0, RUNWAY.MAX_PROMPT_LENGTH),
      duration,
      ratio,
      watermark:   false,
      seed:        Math.floor(Math.random() * 4294967295),
    };

    const resp = await axios.post(RUNWAY.IMAGE_TO_VIDEO, payload, {
      headers: this._headers,
      timeout: 60000,
    });

    const taskId = resp.data?.id;
    if (!taskId) throw new Error(`Runway: No task ID in response: ${JSON.stringify(resp.data)}`);
    return taskId;
  }

  async _fetchTaskStatus(taskId) {
    const url  = resolveUrl(RUNWAY.TASK_STATUS, { task_id: taskId });
    const resp = await axios.get(url, {
      headers: this._headers,
      timeout: 15000,
    });
    return resp.data;
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — DOWNLOAD & META
  // ════════════════════════════════════════════════════════

  async _downloadVideo(videoUrl, destPath) {
    this._log.info(`[Runway] Downloading video → ${path.basename(destPath)}`);

    const resp = await axios.get(videoUrl, {
      responseType: 'arraybuffer',
      timeout:      180000,
    });

    const buf = Buffer.from(resp.data);
    fs.writeFileSync(destPath, buf);

    const stat = fs.statSync(destPath);
    if (stat.size < 10240) { // < 10KB is suspicious
      throw new Error(`[Runway] Video file too small: ${stat.size} bytes — likely corrupt`);
    }

    this._log.info(`[Runway] Video saved: ${Math.round(stat.size / 1024)}KB`);
  }

  async _extractVideoMeta(filePath) {
    try {
      const { execSync } = require('child_process');
      const raw = execSync(
        `ffprobe -v quiet -print_format json -show_streams -show_format "${filePath}"`,
        { stdio: ['pipe', 'pipe', 'pipe'], timeout: 10000 }
      ).toString();
      const info    = JSON.parse(raw);
      const vstream = info.streams?.find(s => s.codec_type === 'video') || {};
      return {
        width:    vstream.width    || null,
        height:   vstream.height   || null,
        fps:      vstream.r_frame_rate || null,
        codec:    vstream.codec_name  || null,
        duration: parseFloat(info.format?.duration) || null,
      };
    } catch {
      return { width: null, height: null, fps: null, codec: null, duration: null };
    }
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — IMAGE PREPARATION
  // ════════════════════════════════════════════════════════

  /**
   * Prepare image as base64 data URL (Runway accepts both URL and b64).
   * @private
   */
  async _prepareImageInput(filePath) {
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return `data:${mime};base64,${buf.toString('base64')}`;
  }

  // ════════════════════════════════════════════════════════
  // PRIVATE — PROMPT BUILDERS
  // ════════════════════════════════════════════════════════

  _buildMotionPrompt(scene) {
    const type       = this._inferSceneType(scene);
    const template   = MOTION_TEMPLATES[type] || MOTION_TEMPLATES.default;
    const action     = scene.action     ? `, ${scene.action}`     : '';
    const atmosphere = scene.atmosphere ? `, ${scene.atmosphere}` : '';
    const lighting   = scene.lighting   ? `, ${scene.lighting}`   : '';

    return [template + action + atmosphere + lighting,
      'cinematic quality, smooth motion, professional cinematography',
      'no glitches, no artifacts, photorealistic motion',
    ].join('. ').slice(0, RUNWAY.MAX_PROMPT_LENGTH);
  }

  _inferSceneType(scene) {
    const desc = (scene.description || scene.action || '').toLowerCase();
    if (desc.includes('chase') || desc.includes('run'))  return 'chase';
    if (desc.includes('fly')   || desc.includes('drone')) return 'aerial';
    if (desc.includes('close') || desc.includes('face'))  return 'closeup';
    if (desc.includes('land')  || desc.includes('wide'))  return 'landscape';
    if (desc.includes('talk')  || desc.includes('speak')) return 'dialogue';
    if (desc.includes('open')  || desc.includes('estab')) return 'establishing';
    if (desc.includes('action')|| desc.includes('fight')) return 'action';
    return 'default';
  }

  // ── Statics ──────────────────────────────────────────

  static getMotionTemplates() { return MOTION_TEMPLATES; }
}

module.exports = RunwayService;
