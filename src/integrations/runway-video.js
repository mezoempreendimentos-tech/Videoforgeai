/**
 * VideoForge AI — Runway ML Gen-3 Turbo Integration
 * Handles: image-to-video animation (STEP 4)
 * Model: gen3a_turbo — fast, high quality
 * Strategy: image + motion prompt → short video clip per scene
 */
'use strict';
const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL      = 'https://api.dev.runwayml.com/v1';
const POLL_INTERVAL = 8000;
const MAX_POLLS     = 60;

class RunwayVideo {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('RunwayVideo: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
    this._headers = { Authorization: `Bearer ${apiKey}`, 'X-Runway-Version': '2024-11-06', 'Content-Type': 'application/json' };
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.VIDEO_ANIMATION) throw new Error(`RunwayVideo: unsupported task "${task}"`);
    return this.animateScenes(payload);
  }
  /**
   * Animates each scene image into a short video clip.
   * @param {{ images, scenes, outputDir, secPerScene }} p
   */
  async animateScenes({ images, scenes, outputDir, secPerScene = 8 }) {
    const animDir = path.join(outputDir, 'animations');
    if (!fs.existsSync(animDir)) fs.mkdirSync(animDir, { recursive: true });
    const animations = [];
    for (const img of images) {
      const scene        = scenes.find(s => s.sceneNumber === img.sceneNumber);
      const motionPrompt = this._buildMotionPrompt(scene);
      const imageB64     = fs.readFileSync(img.file).toString('base64');
      const imageUrl     = `data:image/png;base64,${imageB64}`;
      // Submit task
      const submitResp = await axios.post(`${BASE_URL}/image_to_video`, {
        model:            'gen3a_turbo',
        promptImage:      imageUrl,
        promptText:       motionPrompt,
        duration:         Math.min(secPerScene, 10),
        ratio:            '1280:768',
        watermark:        false,
      }, { headers: this._headers, timeout: 30000 });
      const taskId = submitResp.data?.id;
      if (!taskId) throw new Error('RunwayVideo: No task ID returned');
      // Poll for completion
      const videoUrl = await this._pollTask(taskId);
      // Download video
      const dlResp = await axios.get(videoUrl, { responseType: 'arraybuffer', timeout: 120000 });
      const file   = path.join(animDir, `scene_${img.sceneNumber}.mp4`);
      fs.writeFileSync(file, Buffer.from(dlResp.data));
      animations.push({ sceneNumber: img.sceneNumber, file, motionPrompt });
    }
    return { animations };
  }
  async _pollTask(taskId) {
    for (let i = 0; i < MAX_POLLS; i++) {
      await new Promise(r => setTimeout(r, POLL_INTERVAL));
      const resp = await axios.get(`${BASE_URL}/tasks/${taskId}`, { headers: this._headers, timeout: 10000 });
      const { status, output } = resp.data;
      if (status === 'SUCCEEDED') return output?.[0];
      if (status === 'FAILED') throw new Error(`RunwayVideo: Task ${taskId} failed: ${resp.data.failure}`);
    }
    throw new Error(`RunwayVideo: Task ${taskId} timed out`);
  }
  _buildMotionPrompt(scene) {
    const mvt = scene?.cameraMovement || 'smooth camera movement';
    const act = scene?.action || '';
    return `${mvt}, ${act}, cinematic motion, smooth transitions, professional`.slice(0, 512);
  }
}
module.exports = RunwayVideo;

