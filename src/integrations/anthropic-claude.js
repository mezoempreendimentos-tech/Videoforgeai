/**
 * VideoForge AI — Anthropic Claude 3.5 Sonnet Integration
 * Handles: prompt expansion, storyboard (fallback)
 * Model: claude-3-5-sonnet-20241022
 */
'use strict';
const Anthropic = require('@anthropic-ai/sdk');
const { TASK_TYPES } = require('../api-mapping');

class AnthropicClaude {
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('AnthropicClaude: apiKey is required');
    this._client = new Anthropic({ apiKey });
    this._config = config;
  }
  async execute(task, payload) {
    switch (task) {
      case TASK_TYPES.PROMPT_EXPANSION: return this.expandPrompt(payload);
      case TASK_TYPES.STORYBOARD:       return this.generateStoryboard(payload);
      default: throw new Error(`AnthropicClaude: unsupported task "${task}"`);
    }
  }
  async expandPrompt({ prompt, format, durationSec, animationType, audioType, language = 'pt-BR' }) {
    const msg = await this._client.messages.create({
      model:      this._config.model || 'claude-3-5-sonnet-20241022',
      max_tokens: 4096,
      messages:   [{
        role: 'user',
        content: `You are a creative director for cinematic video production. Expand this prompt into a rich creative brief for a ${durationSec}s ${format} video. Animation: ${animationType}. Audio: ${audioType}. Language: ${language}.\n\nPROMPT: "${prompt}"\n\nRules: Third-person narrative only, ZERO character dialogues. Respond ONLY with valid JSON: { "title", "logline", "theme", "tone", "visualStyle", "colorPalette", "narrativeArc", "protagonists", "settings", "conflict", "resolution", "keyMoments", "expandedNarrative", "audioGuidance" }`,
      }],
    });
    const text   = msg.content[0].text;
    const parsed = this._parseJSON(text);
    return { expandedPrompt: parsed.expandedNarrative, metadata: parsed };
  }
  async generateStoryboard({ metadata, durationSec, secPerScene = 8, animationType, audioType }) {
    const totalScenes = Math.ceil(durationSec / secPerScene);
    const msg = await this._client.messages.create({
      model:      this._config.model || 'claude-3-5-sonnet-20241022',
      max_tokens: 8192,
      messages:   [{
        role: 'user',
        content: `Create a detailed ${totalScenes}-scene storyboard.\nBrief: ${JSON.stringify(metadata)}\nSpecs: ${durationSec}s total, ${secPerScene}s/scene, ${animationType}, ${audioType}\nRespond ONLY with valid JSON: { "projectTitle", "totalScenes", "consistencyGuide", "scenes": [ { sceneNumber, duration, title, description, composition, cameraMovement, lighting, colorGrading, characters, setting, action, emotion, transitionTo, narrationText, imagePromptHint } ] }`,
      }],
    });
    const parsed = this._parseJSON(msg.content[0].text);
    return { scenes: parsed.scenes, totalScenes: parsed.totalScenes, storyboard: parsed };
  }
  _parseJSON(text) {
    const cleaned = text.replace(/^```json\s*/i,'').replace(/^```\s*/,'').replace(/\s*```$/,'').trim();
    try { return JSON.parse(cleaned); } catch {
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) return JSON.parse(m[0]);
      throw new Error('AnthropicClaude: Failed to parse JSON response');
    }
  }
}
module.exports = AnthropicClaude;

