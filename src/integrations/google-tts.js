/**
 * VideoForge AI — Google Cloud Text-to-Speech Integration
 * Handles: narration synthesis (fallback from ElevenLabs)
 * Voices: Neural2, WaveNet, Standard
 */
'use strict';
const axios  = require('axios');
const fs     = require('fs');
const path   = require('path');
const { TASK_TYPES } = require('../api-mapping');

const BASE_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';

const VOICE_CONFIGS = {
  'pt-BR': { languageCode: 'pt-BR', name: 'pt-BR-Neural2-B', ssmlGender: 'MALE' },
  'en-US': { languageCode: 'en-US', name: 'en-US-Neural2-J', ssmlGender: 'MALE' },
  'es-ES': { languageCode: 'es-ES', name: 'es-ES-Neural2-B', ssmlGender: 'MALE' },
};

class GoogleTTS {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('GoogleTTS: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.TEXT_TO_SPEECH) throw new Error(`GoogleTTS: unsupported task "${task}"`);
    return this.synthesizeNarration(payload);
  }
  async synthesizeNarration({ scenes, outputDir, language = 'pt-BR' }) {
    const audioDir = path.join(outputDir, 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
    const voiceConfig = VOICE_CONFIGS[language] || VOICE_CONFIGS['en-US'];
    const narratedScenes = scenes.filter(s => s.narrationText?.trim());
    const segments = [];
    for (const scene of narratedScenes) {
      const resp = await axios.post(`${BASE_URL}?key=${this._apiKey}`, {
        input:       { text: scene.narrationText },
        voice:       voiceConfig,
        audioConfig: { audioEncoding: 'MP3', speakingRate: 0.9, pitch: -1.0 },
      }, { timeout: 30000 });
      const buffer = Buffer.from(resp.data.audioContent, 'base64');
      const file   = path.join(audioDir, `narration_scene_${scene.sceneNumber}.mp3`);
      fs.writeFileSync(file, buffer);
      segments.push({ sceneNumber: scene.sceneNumber, file, text: scene.narrationText });
    }
    const combinedPath = path.join(audioDir, 'narration.mp3');
    if (segments.length === 1) { fs.copyFileSync(segments[0].file, combinedPath); }
    else {
      const { execSync } = require('child_process');
      const listFile = combinedPath + '.list.txt';
      fs.writeFileSync(listFile, segments.map(s => `file '${s.file}'`).join('\n'));
      execSync(`ffmpeg -y -f concat -safe 0 -i "${listFile}" -c copy "${combinedPath}"`, { stdio: 'pipe' });
      fs.unlinkSync(listFile);
    }
    return { narrationFile: combinedPath, segments, metadata: { voice: voiceConfig.name, language } };
  }
}
module.exports = GoogleTTS;

