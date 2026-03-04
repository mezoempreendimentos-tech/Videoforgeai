/**
 * VideoForge AI — Udio Music Generation Integration
 * Handles: instrumental music generation (fallback from Mureka)
 */
'use strict';
const axios = require('axios');
const fs    = require('fs');
const path  = require('path');
const { TASK_TYPES } = require('../api-mapping');

class UdioMusic {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('UdioMusic: apiKey is required');
    this._apiKey = apiKey;
    this._config = config;
    this._headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  }
  async execute(task, payload) {
    if (task !== TASK_TYPES.MUSIC_GENERATION) throw new Error(`UdioMusic: unsupported task "${task}"`);
    return this.generateBackgroundMusic(payload);
  }
  async generateBackgroundMusic({ metadata, durationSec, outputDir }) {
    const audioDir = path.join(outputDir, 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
    const tone   = metadata?.tone || 'cinematic';
    const prompt = `instrumental ${tone} background music, no vocals, no lyrics, no voice, cinematic, seamless loop, high quality`;
    const resp = await axios.post('https://www.udio.com/api/generate-proxy', {
      prompt, duration: Math.min(durationSec, 130), instrumental: true, customLyrics: '',
    }, { headers: this._headers, timeout: 30000 });
    const trackId = resp.data?.id || resp.data?.track_id;
    if (!trackId) throw new Error('UdioMusic: No track ID returned');
    // Poll for completion
    const audioUrl = await this._pollTrack(trackId);
    const dlResp   = await axios.get(audioUrl, { responseType: 'arraybuffer', timeout: 60000 });
    const musicFile = path.join(audioDir, 'music.mp3');
    fs.writeFileSync(musicFile, Buffer.from(dlResp.data));
    return { musicFile, tracks: [{ file: musicFile }], totalDuration: durationSec, metadata: { model: 'udio' } };
  }
  async _pollTrack(trackId) {
    for (let i = 0; i < 90; i++) {
      await new Promise(r => setTimeout(r, 5000));
      const resp = await axios.get(`https://www.udio.com/api/songs?songIds=${trackId}`, { headers: this._headers, timeout: 10000 });
      const song = resp.data?.songs?.[0];
      if (song?.finished) return song?.song_path || song?.audio_url;
      if (song?.error) throw new Error(`UdioMusic: ${song.error}`);
    }
    throw new Error('UdioMusic: Track generation timed out');
  }
}
module.exports = UdioMusic;

