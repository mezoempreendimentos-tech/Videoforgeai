/**
 * VideoForge AI — HuggingFace Models Integration
 * Handles: image generation via Inference API (free tier fallback)
 */
'use strict';
const { HfInference } = require('@huggingface/inference');
const fs   = require('fs');
const path = require('path');
const { TASK_TYPES } = require('../api-mapping');

class HuggingFaceModels {
  constructor({ apiKey, config = {} }) {
    this._hf     = new HfInference(apiKey || undefined);
    this._config = config;
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.IMAGE_GENERATION) throw new Error(`HuggingFaceModels: unsupported task "${task}"`);
    return this.generateSceneImages(payload);
  }
  async generateSceneImages({ scenes, consistencyGuide, outputDir }) {
    const imagesDir = path.join(outputDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
    const model  = this._config.model || 'stabilityai/stable-diffusion-2';
    const images = [];
    for (const scene of scenes) {
      const prompt = `${consistencyGuide.artStyle}. ${scene.description}. ${scene.imagePromptHint}`.slice(0, 500);
      const blob   = await this._hf.textToImage({ model, inputs: prompt, parameters: { negative_prompt: 'blurry, low quality', num_inference_steps: 25 } });
      const buffer = Buffer.from(await blob.arrayBuffer());
      const file   = path.join(imagesDir, `scene_${scene.sceneNumber}.png`);
      fs.writeFileSync(file, buffer);
      images.push({ sceneNumber: scene.sceneNumber, file, prompt });
    }
    return { images };
  }
}
module.exports = HuggingFaceModels;

