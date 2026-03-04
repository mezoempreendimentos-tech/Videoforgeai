/**
 * VideoForge AI — OpenAI DALL-E 3 Integration
 * Handles: scene image generation (fallback from Imagen 3)
 */
'use strict';
const OpenAI = require('openai');
const fs     = require('fs');
const path   = require('path');
const axios  = require('axios');
const { TASK_TYPES } = require('../api-mapping');

class OpenAIDALLE {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('OpenAIDALLE: apiKey is required');
    this._client = new OpenAI({ apiKey });
    this._config = config;
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.IMAGE_GENERATION) throw new Error(`OpenAIDALLE: unsupported task "${task}"`);
    return this.generateSceneImages(payload);
  }
  async generateSceneImages({ scenes, consistencyGuide, outputDir, format }) {
    const imagesDir = path.join(outputDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
    const size   = this._formatToSize(format);
    const images = [];
    for (const scene of scenes) {
      const prompt = `${consistencyGuide.artStyle}. ${scene.description}. ${scene.imagePromptHint}. Cinematic composition: ${scene.composition}. Lighting: ${scene.lighting}. High quality, cinematic.`;
      const resp = await this._client.images.generate({ model: 'dall-e-3', prompt: prompt.slice(0, 4000), n: 1, size, quality: 'hd', style: 'vivid' });
      const url = resp.data[0].url;
      const file = path.join(imagesDir, `scene_${scene.sceneNumber}.png`);
      const imgResp = await axios.get(url, { responseType: 'arraybuffer' });
      fs.writeFileSync(file, Buffer.from(imgResp.data));
      images.push({ sceneNumber: scene.sceneNumber, file, prompt, revisedPrompt: resp.data[0].revised_prompt });
    }
    return { images };
  }
  _formatToSize(format) {
    const map = { '16:9': '1792x1024', '9:16': '1024x1792', '1:1': '1024x1024', '4:3': '1024x1024' };
    return map[format] || '1792x1024';
  }
}
module.exports = OpenAIDALLE;

