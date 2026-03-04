/**
 * VideoForge AI — OpenAI GPT-4o Integration
 * ────────────────────────────────────────────
 * Handles: prompt expansion, storyboard (fallback from Gemini)
 */
'use strict';

const OpenAI = require('openai');
const { TASK_TYPES } = require('../api-mapping');

class OpenAIGPT {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('OpenAIGPT: apiKey is required');
    this._client = new OpenAI({ apiKey, timeout: Number(process.env.API_TIMEOUT_MS) || 120000 });
    this._config = config;
  }

  async execute(task, payload) {
    switch (task) {
      case TASK_TYPES.PROMPT_EXPANSION: return this.expandPrompt(payload);
      case TASK_TYPES.STORYBOARD:       return this.generateStoryboard(payload);
      default: throw new Error(`OpenAIGPT: unsupported task "${task}"`);
    }
  }

  async expandPrompt({ prompt, format, durationSec, animationType, audioType, language = 'pt-BR' }) {
    const systemMsg = `You are a creative director specializing in cinematic video narratives. 
Expand the user's short prompt into a rich, detailed creative brief for a ${durationSec}s video 
in ${format} format with ${animationType} animation and ${audioType} audio.
RULES: Third-person narrative only, no character dialogues. Language: ${language}.
Respond ONLY with valid JSON: { "title", "logline", "theme", "tone", "visualStyle", 
"colorPalette", "narrativeArc", "protagonists", "settings", "conflict", "resolution", 
"keyMoments", "expandedNarrative", "audioGuidance" }`;

    const completion = await this._client.chat.completions.create({
      model:       this._config.model || 'gpt-4o',
      messages:    [{ role: 'system', content: systemMsg }, { role: 'user', content: prompt }],
      temperature: 0.8,
      max_tokens:  4096,
      response_format: { type: 'json_object' },
    });

    const parsed = JSON.parse(completion.choices[0].message.content);
    return { expandedPrompt: parsed.expandedNarrative, metadata: parsed };
  }

  async generateStoryboard({ metadata, durationSec, secPerScene = 8, animationType, audioType }) {
    const totalScenes = Math.ceil(durationSec / secPerScene);

    const completion = await this._client.chat.completions.create({
      model:       this._config.model || 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Create a ${totalScenes}-scene storyboard for this video brief:\n${JSON.stringify(metadata)}\n\nDuration: ${durationSec}s, ${secPerScene}s/scene, ${animationType} animation, ${audioType} audio.\nRespond with JSON: { "projectTitle", "totalScenes", "consistencyGuide", "scenes": [...] }`,
      }],
      temperature: 0.7,
      max_tokens:  8192,
      response_format: { type: 'json_object' },
    });

    const parsed = JSON.parse(completion.choices[0].message.content);
    return { scenes: parsed.scenes, totalScenes: parsed.totalScenes, storyboard: parsed };
  }
}

module.exports = OpenAIGPT;

