/**
 * VideoForge AI — OpenAI TTS Integration
 * Handles: narration synthesis (fallback from ElevenLabs)
 * Models: tts-1-hd (quality) | tts-1 (speed)
 * Voices: alloy, echo, fable, onyx, nova, shimmer
 */
'use strict';
const OpenAI = require('openai');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

class OpenAITTS {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('OpenAITTS: apiKey is required');
    this._client = new OpenAI({ apiKey });
    this._config = config;
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.TEXT_TO_SPEECH) throw new Error(`OpenAITTS: unsupported task "${task}"`);
    return this.synthesizeNarration(payload);
  }
  async synthesizeNarration({ scenes, outputDir, voiceName = 'nova' }) {
    const audioDir = path.join(outputDir, 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
    const voice = ['alloy','echo','fable','onyx','nova','shimmer'].includes(voiceName) ? voiceName : 'nova';
    const narratedScenes = scenes.filter(s => s.narrationText?.trim());
    const segments = [];
    for (const scene of narratedScenes) {
      const mp3 = await this._client.audio.speech.create({
        model: this._config.model || 'tts-1-hd',
        voice,
        input: scene.narrationText,
        speed: this._config.speed || 0.9,
      });
      const buffer = Buffer.from(await mp3.arrayBuffer());
      const file   = path.join(audioDir, `narration_scene_${scene.sceneNumber}.mp3`);
      fs.writeFileSync(file, buffer);
      segments.push({ sceneNumber: scene.sceneNumber, file, text: scene.narrationText });
    }
    // Combine segments
    const combinedPath = path.join(audioDir, 'narration.mp3');
    if (segments.length === 1) { fs.copyFileSync(segments[0].file, combinedPath); }
    else {
      const { execSync } = require('child_process');
      const listFile = combinedPath + '.list.txt';
      fs.writeFileSync(listFile, segments.map(s => `file '${s.file}'`).join('\n'));
      execSync(`ffmpeg -y -f concat -safe 0 -i "${listFile}" -c copy "${combinedPath}"`, { stdio: 'pipe' });
      fs.unlinkSync(listFile);
    }
    return { narrationFile: combinedPath, segments, metadata: { voice, model: 'tts-1-hd' } };
  }
}
module.exports = OpenAITTS;

