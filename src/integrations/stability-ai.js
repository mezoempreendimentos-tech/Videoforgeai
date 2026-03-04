/**
 * VideoForge AI — Stability AI (Stable Diffusion XL) Integration
 * Handles: scene image generation (fallback)
 * Endpoint: Stability AI REST API v1
 */
'use strict';
const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL = 'https://api.stability.ai/v1';

class StabilityAI {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('StabilityAI: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.IMAGE_GENERATION) throw new Error(`StabilityAI: unsupported task "${task}"`);
    return this.generateSceneImages(payload);
  }
  async generateSceneImages({ scenes, consistencyGuide, outputDir, format }) {
    const imagesDir = path.join(outputDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
    const { width, height } = this._formatToDimensions(format);
    const images = [];
    for (const scene of scenes) {
      const prompt = `${consistencyGuide.artStyle}. ${scene.description}. ${scene.imagePromptHint}. Cinematic. High quality. ${scene.lighting}`.slice(0, 2000);
      const resp = await axios.post(
        `${BASE_URL}/generation/stable-diffusion-xl-1024-v1-0/text-to-image`,
        { text_prompts: [{ text: prompt, weight: 1 }, { text: 'blurry, low quality, text, watermark', weight: -1 }], cfg_scale: 7, height, width, steps: 30, samples: 1 },
        { headers: { Authorization: `Bearer ${this._apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 90000 }
      );
      const b64  = resp.data.artifacts?.[0]?.base64;
      if (!b64) throw new Error('StabilityAI: No image data returned');
      const file = path.join(imagesDir, `scene_${scene.sceneNumber}.png`);
      fs.writeFileSync(file, Buffer.from(b64, 'base64'));
      images.push({ sceneNumber: scene.sceneNumber, file, prompt });
    }
    return { images };
  }
  _formatToDimensions(format) {
    const map = { '16:9': { width: 1344, height: 768 }, '9:16': { width: 768, height: 1344 }, '1:1': { width: 1024, height: 1024 }, '4:3': { width: 1024, height: 768 } };
    return map[format] || { width: 1344, height: 768 };
  }
}
module.exports = StabilityAI;

