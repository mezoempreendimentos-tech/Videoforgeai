/**
 * VideoForge AI — Replicate Models Integration
 * Handles: image generation (flux-schnell, sdxl) + video animation (SVD)
 */
'use strict';
const Replicate = require('replicate');
const axios     = require('axios');
const fs        = require('fs');
const path      = require('path');
const { TASK_TYPES } = require('../api-mapping');

const MODELS = {
  image: 'black-forest-labs/flux-schnell',
  video: 'stability-ai/stable-video-diffusion:3f0457e4619daac51203dedb472816fd4af51f3149fa7a9e0b5ffcf1b8172438',
};

class ReplicateModels {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('ReplicateModels: apiKey is required');
    this._client = new Replicate({ auth: apiKey });
    this._config = config;
  }
  async execute(task, payload) {
    switch (task) {
      case TASK_TYPES.IMAGE_GENERATION: return this.generateSceneImages(payload);
      case TASK_TYPES.VIDEO_ANIMATION:  return this.animateScenes(payload);
      default: throw new Error(`ReplicateModels: unsupported task "${task}"`);
    }
  }
  async generateSceneImages({ scenes, consistencyGuide, outputDir }) {
    const imagesDir = path.join(outputDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
    const images = [];
    for (const scene of scenes) {
      const prompt = `${consistencyGuide.artStyle}. ${scene.description}. ${scene.imagePromptHint}. Cinematic, high quality`.slice(0, 1500);
      const output = await this._client.run(MODELS.image, { input: { prompt, num_outputs: 1, aspect_ratio: '16:9' } });
      const url    = Array.isArray(output) ? output[0] : output;
      const dlResp = await axios.get(url.toString(), { responseType: 'arraybuffer' });
      const file   = path.join(imagesDir, `scene_${scene.sceneNumber}.png`);
      fs.writeFileSync(file, Buffer.from(dlResp.data));
      images.push({ sceneNumber: scene.sceneNumber, file, prompt });
    }
    return { images };
  }
  async animateScenes({ images, scenes, outputDir }) {
    const animDir = path.join(outputDir, 'animations');
    if (!fs.existsSync(animDir)) fs.mkdirSync(animDir, { recursive: true });
    const animations = [];
    for (const img of images) {
      const imageB64 = `data:image/png;base64,${fs.readFileSync(img.file).toString('base64')}`;
      const output   = await this._client.run(MODELS.video, { input: { input_image: imageB64, video_length: '25_frames_with_svd_xt', fps_id: 10, decoding_t: 7, cond_aug: 0.02, seed: 42 } });
      const url      = Array.isArray(output) ? output[0] : output;
      const dlResp   = await axios.get(url.toString(), { responseType: 'arraybuffer' });
      const file     = path.join(animDir, `scene_${img.sceneNumber}.mp4`);
      fs.writeFileSync(file, Buffer.from(dlResp.data));
      animations.push({ sceneNumber: img.sceneNumber, file });
    }
    return { animations };
  }
}
module.exports = ReplicateModels;

