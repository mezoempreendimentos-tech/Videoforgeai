/**
 * VideoForge AI — Intelligent API Mapping
 * ─────────────────────────────────────────
 * Defines which APIs are valid for each workflow task,
 * their priority order, estimated cost, and speed rating.
 *
 * KEY RULE: Prevents wrong API type for wrong task
 * (e.g. ElevenLabs CANNOT be used for image generation).
 */

'use strict';

// ── Task type constants ───────────────────────────────────
const TASK_TYPES = {
  PROMPT_EXPANSION:   'prompt_expansion',
  STORYBOARD:         'storyboard',
  IMAGE_GENERATION:   'image_generation',
  VIDEO_ANIMATION:    'video_animation',
  TEXT_TO_SPEECH:     'text_to_speech',
  MUSIC_GENERATION:   'music_generation',
  VIDEO_COMPILATION:  'video_compilation',
  RESEARCH:           'research',
  WEB_SEARCH:         'web_search',
};

// ── API category tags ─────────────────────────────────────
const API_CATEGORIES = {
  TEXT_LLM:    'text_llm',      // GPT-4, Claude, Gemini — text in, text out
  IMAGE_GEN:   'image_gen',     // DALL-E, Imagen, SD — text in, image out
  VIDEO_GEN:   'video_gen',     // Runway, Pika — image/text in, video out
  AUDIO_TTS:   'audio_tts',     // ElevenLabs, Google TTS — text in, audio out
  AUDIO_MUSIC: 'audio_music',   // Mureka, Udio — text in, music out
  VIDEO_COMP:  'video_comp',    // FFmpeg — assets in, video out
  SEARCH:      'search',        // Perplexity, Serper — query in, results out
};

// ── API capability declarations ───────────────────────────
const API_CAPABILITIES = {
  'google-gemini':      [API_CATEGORIES.TEXT_LLM],
  'google-imagen':      [API_CATEGORIES.IMAGE_GEN],
  'google-tts':         [API_CATEGORIES.AUDIO_TTS],
  'openai-gpt':         [API_CATEGORIES.TEXT_LLM],
  'openai-dalle':       [API_CATEGORIES.IMAGE_GEN],
  'openai-tts':         [API_CATEGORIES.AUDIO_TTS],
  'anthropic-claude':   [API_CATEGORIES.TEXT_LLM],
  'elevenlabs-tts':     [API_CATEGORIES.AUDIO_TTS],
  'stability-ai':       [API_CATEGORIES.IMAGE_GEN],
  'runway-video':       [API_CATEGORIES.VIDEO_GEN],
  'pika-labs':          [API_CATEGORIES.VIDEO_GEN],
  'mureka-music':       [API_CATEGORIES.AUDIO_MUSIC],
  'udio-music':         [API_CATEGORIES.AUDIO_MUSIC],
  'replicate-models':   [API_CATEGORIES.IMAGE_GEN, API_CATEGORIES.VIDEO_GEN],
  'huggingface-models': [API_CATEGORIES.IMAGE_GEN, API_CATEGORIES.TEXT_LLM],
  'ffmpeg-compiler':    [API_CATEGORIES.VIDEO_COMP],
};

// ── Priority list per task (descending preference) ────────
// CRITICAL: Never mix categories. Each task only lists
// APIs whose category matches the task's required output.
const TASK_API_PRIORITY = {
  [TASK_TYPES.PROMPT_EXPANSION]: {
    requiredCategory: API_CATEGORIES.TEXT_LLM,
    apis: [
      { id: 'google-gemini',    model: 'gemini-2.0-flash', cost: '$', speed: 'fast',   reliability: 0.97 },
      { id: 'openai-gpt',       model: 'gpt-4o',           cost: '$$', speed: 'fast',  reliability: 0.99 },
      { id: 'anthropic-claude', model: 'claude-3-5-sonnet-20241022', cost: '$$', speed: 'medium', reliability: 0.98 },
    ],
  },

  [TASK_TYPES.STORYBOARD]: {
    requiredCategory: API_CATEGORIES.TEXT_LLM,
    apis: [
      { id: 'google-gemini',    model: 'gemini-2.0-flash',            cost: '$',   speed: 'fast',   reliability: 0.97 },
      { id: 'anthropic-claude', model: 'claude-3-5-sonnet-20241022',  cost: '$$',  speed: 'medium', reliability: 0.98 },
      { id: 'openai-gpt',       model: 'gpt-4o',                      cost: '$$',  speed: 'fast',   reliability: 0.99 },
    ],
  },

  [TASK_TYPES.IMAGE_GENERATION]: {
    requiredCategory: API_CATEGORIES.IMAGE_GEN,
    apis: [
      { id: 'google-imagen',    model: 'imagegeneration@006',           cost: '$',   speed: 'fast',   reliability: 0.95 },
      { id: 'openai-dalle',     model: 'dall-e-3',                      cost: '$$',  speed: 'medium', reliability: 0.97 },
      { id: 'stability-ai',     model: 'stable-diffusion-xl-1024-v1-0', cost: '$',   speed: 'medium', reliability: 0.93 },
      { id: 'replicate-models', model: 'flux-schnell',                  cost: '$',   speed: 'fast',   reliability: 0.90 },
      { id: 'huggingface-models', model: 'stabilityai/stable-diffusion-2', cost: 'free', speed: 'slow', reliability: 0.80 },
    ],
  },

  [TASK_TYPES.VIDEO_ANIMATION]: {
    requiredCategory: API_CATEGORIES.VIDEO_GEN,
    apis: [
      { id: 'runway-video',     model: 'gen3a_turbo',  cost: '$$$', speed: 'medium', reliability: 0.90 },
      { id: 'pika-labs',        model: 'pika-1.5',     cost: '$$',  speed: 'medium', reliability: 0.88 },
      { id: 'replicate-models', model: 'stable-video-diffusion', cost: '$$', speed: 'slow', reliability: 0.85 },
    ],
  },

  [TASK_TYPES.TEXT_TO_SPEECH]: {
    requiredCategory: API_CATEGORIES.AUDIO_TTS,
    apis: [
      { id: 'elevenlabs-tts',  model: 'eleven_multilingual_v2',   cost: '$$',  speed: 'fast',   reliability: 0.97 },
      { id: 'openai-tts',      model: 'tts-1-hd',                 cost: '$$',  speed: 'fast',   reliability: 0.99 },
      { id: 'google-tts',      model: 'neural2',                  cost: '$',   speed: 'fast',   reliability: 0.96 },
    ],
  },

  [TASK_TYPES.MUSIC_GENERATION]: {
    requiredCategory: API_CATEGORIES.AUDIO_MUSIC,
    apis: [
      { id: 'mureka-music', model: 'mureka-v1',  cost: '$$',  speed: 'slow',   reliability: 0.88 },
      { id: 'udio-music',   model: 'udio-130k',  cost: '$$',  speed: 'medium', reliability: 0.87 },
    ],
  },

  [TASK_TYPES.VIDEO_COMPILATION]: {
    requiredCategory: API_CATEGORIES.VIDEO_COMP,
    apis: [
      { id: 'ffmpeg-compiler', model: 'local', cost: 'free', speed: 'fast', reliability: 0.99 },
    ],
  },

  [TASK_TYPES.RESEARCH]: {
    requiredCategory: API_CATEGORIES.SEARCH,
    apis: [
      { id: 'google-gemini', model: 'gemini-2.0-flash', cost: '$', speed: 'fast', reliability: 0.95 },
    ],
  },
};

// ── ApiMapping public interface ───────────────────────────
class ApiMapping {
  /**
   * Returns ordered array of API IDs for the given task.
   * @param {string} task  One of TASK_TYPES values
   * @returns {string[]}
   */
  static getPriorityList(task) {
    const entry = TASK_API_PRIORITY[task];
    if (!entry) throw new Error(`Unknown task type: "${task}"`);
    return entry.apis.map(a => a.id);
  }

  /**
   * Returns all API IDs except the primary (fallbacks only).
   */
  static getFallbacks(task) {
    return ApiMapping.getPriorityList(task).slice(1);
  }

  /**
   * Returns full metadata for all APIs available for a task.
   * Used by the UI to render the "Switch API" modal.
   */
  static getTaskApis(task) {
    const entry = TASK_API_PRIORITY[task];
    if (!entry) throw new Error(`Unknown task type: "${task}"`);
    return entry.apis;
  }

  /**
   * Validates whether a given API ID is valid for a task.
   * Enforces type safety — prevents category mismatches.
   */
  static isValidForTask(apiId, task) {
    const entry = TASK_API_PRIORITY[task];
    if (!entry) return false;
    const requiredCategory = entry.requiredCategory;
    const apiCaps = API_CAPABILITIES[apiId] || [];
    return apiCaps.includes(requiredCategory);
  }

  /**
   * Returns all task types that the given API can handle.
   */
  static getTasksForApi(apiId) {
    return Object.entries(TASK_API_PRIORITY)
      .filter(([, entry]) => entry.apis.some(a => a.id === apiId))
      .map(([task]) => task);
  }

  /**
   * Returns the category required for a task.
   */
  static getRequiredCategory(task) {
    return TASK_API_PRIORITY[task]?.requiredCategory || null;
  }

  /**
   * Returns all APIs in the registry with their category info.
   * Used by the API configuration UI.
   */
  static getAllApis() {
    return Object.entries(API_CAPABILITIES).map(([id, categories]) => ({
      id,
      categories,
      tasks: ApiMapping.getTasksForApi(id),
    }));
  }
}

module.exports = { ApiMapping, TASK_TYPES, API_CATEGORIES, API_CAPABILITIES, TASK_API_PRIORITY };

