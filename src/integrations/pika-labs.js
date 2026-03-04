/**
 * VideoForge AI — Pika Labs Integration
 * Handles: video animation (fallback from Runway)
 * API: Pika Labs v1.5 (invite-only beta)
 */
'use strict';
const axios = require('axios');
const fs    = require('fs');
const path  = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL = 'https://api.pika.art/v1';

class PikaLabs {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('PikaLabs: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
    this._headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.VIDEO_ANIMATION) throw new Error(`PikaLabs: unsupported task "${task}"`);
    return this.animateScenes(payload);
  }
  async animateScenes({ images, scenes, outputDir, secPerScene = 8 }) {
    const animDir = path.join(outputDir, 'animations');
    if (!fs.existsSync(animDir)) fs.mkdirSync(animDir, { recursive: true });
    const animations = [];
    for (const img of images) {
      const scene = scenes.find(s => s.sceneNumber === img.sceneNumber);
      const imageB64 = fs.readFileSync(img.file).toString('base64');
      const submitResp = await axios.post(`${BASE_URL}/generate`, {
        image:    `data:image/png;base64,${imageB64}`,
        prompt:   `${scene?.cameraMovement || 'cinematic motion'}, ${scene?.action || ''}, smooth`.slice(0, 300),
        duration: Math.min(secPerScene, 8),
        fps:      24,
      }, { headers: this._headers, timeout: 30000 });
      const jobId = submitResp.data?.id;
      if (!jobId) throw new Error('PikaLabs: No job ID returned');
      // Poll
      const videoUrl = await this._poll(jobId);
      const dlResp   = await axios.get(videoUrl, { responseType: 'arraybuffer', timeout: 120000 });
      const file     = path.join(animDir, `scene_${img.sceneNumber}.mp4`);
      fs.writeFileSync(file, Buffer.from(dlResp.data));
      animations.push({ sceneNumber: img.sceneNumber, file });
    }
    return { animations };
  }
  async _poll(jobId) {
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 6000));
      const resp = await axios.get(`${BASE_URL}/jobs/${jobId}`, { headers: this._headers, timeout: 10000 });
      if (resp.data?.status === 'completed') return resp.data?.video_url;
      if (resp.data?.status === 'failed') throw new Error(`PikaLabs: Job failed: ${resp.data?.error}`);
    }
    throw new Error('PikaLabs: Job timed out');
  }
}
module.exports = PikaLabs;

