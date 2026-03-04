/**
 * VideoForge AI — Google Imagen 3 Integration
 * ─────────────────────────────────────────────
 * Handles: scene image generation (STEP 3)
 * Model: imagegeneration@006 (Imagen 3) via Vertex AI
 *
 * Output: PNG images saved per scene
 */
'use strict';

const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const VERTEX_BASE = 'https://us-central1-aiplatform.googleapis.com/v1';

class GoogleImagen {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('GoogleImagen: apiKey is required');
    this._apiKey   = apiKey;
    this._projectId = config.projectId || process.env.GOOGLE_CLOUD_PROJECT_ID;
    this._config   = config;
  }

  async execute(task, payload) {
    if (task !== TASK_TYPES.IMAGE_GENERATION) {
      throw new Error(`GoogleImagen: unsupported task "${task}"`);
    }
    return this.generateSceneImages(payload);
  }

  /**
   * Generates one image per scene from storyboard.
   * @param {object} p
   * @param {Array}   p.scenes         Storyboard scenes
   * @param {object}  p.consistencyGuide  Art style guide from storyboard
   * @param {string}  p.outputDir      Base output path
   * @param {string}  p.format         Video format (affects aspect ratio)
   * @returns {Promise<{ images: Array }>}
   */
  async generateSceneImages({ scenes, consistencyGuide, outputDir, format }) {
    const imagesDir = path.join(outputDir, 'images');
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

    const aspectRatio = this._formatToAspectRatio(format);
    const images      = [];

    for (const scene of scenes) {
      const prompt = this._buildImagePrompt(scene, consistencyGuide);
      const buffer = await this._generateSingle(prompt, aspectRatio);
      const file   = path.join(imagesDir, `scene_${scene.sceneNumber}.png`);
      fs.writeFileSync(file, buffer);
      images.push({ sceneNumber: scene.sceneNumber, file, prompt });
    }

    return { images };
  }

  async _generateSingle(prompt, aspectRatio) {
    const endpoint = `${VERTEX_BASE}/projects/${this._projectId}/locations/us-central1/publishers/google/models/imagegeneration@006:predict`;

    const body = {
      instances: [{ prompt }],
      parameters: {
        sampleCount:       1,
        aspectRatio,
        safetyFilterLevel: 'block_some',
        personGeneration:  'allow_adult',
        outputMimeType:    'image/png',
      },
    };

    const resp = await axios.post(endpoint, body, {
      headers: { Authorization: `Bearer ${this._apiKey}`, 'Content-Type': 'application/json' },
      timeout: 60000,
    });

    const b64 = resp.data?.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) throw new Error('GoogleImagen: No image data in response');
    return Buffer.from(b64, 'base64');
  }

  _buildImagePrompt(scene, guide) {
    return [
      guide.artStyle,
      scene.description,
      `Composition: ${scene.composition}`,
      `Lighting: ${scene.lighting}`,
      `Color grading: ${scene.colorGrading}`,
      scene.imagePromptHint,
      'ultra high quality, cinematic, photorealistic, 8K',
    ].filter(Boolean).join('. ');
  }

  _formatToAspectRatio(format) {
    const map = { '16:9': '16:9', '9:16': '9:16', '1:1': '1:1', '4:3': '4:3' };
    return map[format] || '16:9';
  }
}

module.exports = GoogleImagen;

