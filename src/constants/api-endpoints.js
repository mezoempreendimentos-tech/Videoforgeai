/**
 * VideoForge AI — API Endpoints Registry
 * ════════════════════════════════════════
 * Single source of truth for all external API base URLs,
 * endpoint paths, polling intervals and model identifiers.
 *
 * Never scatter URLs across service files — import from here.
 * Update this file when APIs release new versions.
 */

'use strict';

// ══════════════════════════════════════════════════════════
// GOOGLE CLOUD / AI STUDIO
// ══════════════════════════════════════════════════════════

const GOOGLE = Object.freeze({
  // Gemini — AI Studio free tier + Vertex AI
  GEMINI_BASE:         'https://generativelanguage.googleapis.com/v1beta',
  GEMINI_VERTEX_BASE:  'https://{region}-aiplatform.googleapis.com/v1',
  GEMINI_DEFAULT_REGION: 'us-central1',

  // Gemini model identifiers
  GEMINI_MODEL_FLASH:  'gemini-2.0-flash-exp',   // fast, free tier
  GEMINI_MODEL_PRO:    'gemini-1.5-pro',           // high quality
  GEMINI_MODEL_ULTRA:  'gemini-ultra',             // top tier (Vertex only)

  // Imagen 3 — Vertex AI only
  IMAGEN_ENDPOINT:     'https://us-central1-aiplatform.googleapis.com/v1/projects/{project}/locations/us-central1/publishers/google/models/imagegeneration@006:predict',

  // Cloud Text-to-Speech
  TTS_BASE:            'https://texttospeech.googleapis.com/v1',
  TTS_SYNTHESIZE:      'https://texttospeech.googleapis.com/v1/text:synthesize',
  TTS_VOICES:          'https://texttospeech.googleapis.com/v1/voices',

  // Cloud Vision
  VISION_BASE:         'https://vision.googleapis.com/v1',
  VISION_ANNOTATE:     'https://vision.googleapis.com/v1/images:annotate',

  // Cloud Video Intelligence
  VIDEO_INTELLIGENCE:  'https://videointelligence.googleapis.com/v1/videos:annotate',
});

// ══════════════════════════════════════════════════════════
// OPENAI
// ══════════════════════════════════════════════════════════

const OPENAI = Object.freeze({
  BASE:           'https://api.openai.com/v1',
  CHAT:           'https://api.openai.com/v1/chat/completions',
  IMAGES:         'https://api.openai.com/v1/images/generations',
  TTS:            'https://api.openai.com/v1/audio/speech',
  TRANSCRIPTION:  'https://api.openai.com/v1/audio/transcriptions',
  EMBEDDINGS:     'https://api.openai.com/v1/embeddings',

  // Model identifiers
  GPT4O:          'gpt-4o',
  GPT4O_MINI:     'gpt-4o-mini',
  DALLE3:         'dall-e-3',
  DALLE2:         'dall-e-2',
  TTS_HD:         'tts-1-hd',
  TTS_STANDARD:   'tts-1',
  WHISPER:        'whisper-1',
});

// ══════════════════════════════════════════════════════════
// ANTHROPIC
// ══════════════════════════════════════════════════════════

const ANTHROPIC = Object.freeze({
  BASE:           'https://api.anthropic.com/v1',
  MESSAGES:       'https://api.anthropic.com/v1/messages',

  CLAUDE_35_SONNET:  'claude-3-5-sonnet-20241022',
  CLAUDE_35_HAIKU:   'claude-3-5-haiku-20241022',
  CLAUDE_3_OPUS:     'claude-3-opus-20240229',

  REQUIRED_HEADERS: {
    'anthropic-version': '2023-06-01',
    'Content-Type':      'application/json',
  },
});

// ══════════════════════════════════════════════════════════
// ELEVENLABS
// ══════════════════════════════════════════════════════════

const ELEVENLABS = Object.freeze({
  BASE:           'https://api.elevenlabs.io/v1',
  TTS:            'https://api.elevenlabs.io/v1/text-to-speech/{voice_id}',
  TTS_STREAM:     'https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream',
  VOICES:         'https://api.elevenlabs.io/v1/voices',
  MODELS:         'https://api.elevenlabs.io/v1/models',
  USER:           'https://api.elevenlabs.io/v1/user',

  // Popular voice IDs (neutral defaults)
  VOICES_PRESET: {
    rachel:     'EXAVITQu4vr4xnSDxMaL', // calm, professional
    adam:       'pNInz6obpgDQGcFmaJgB', // deep, clear
    bella:      'EXAVITQu4vr4xnSDxMaL', // soft, friendly
    josh:       'TxGEqnHWrfWFTfGW9XjX', // conversational
    elli:       'MF3mGyEYCl7XYWbV9V6O', // young, bright
    sam:        'yoZ06aMxZJJ28mfd3POQ', // mature, warm
    pt_female:  'XB0fDUnXU5powFXDhCwa', // Portuguese BR female
    pt_male:    'bVMeCyTHy58xNoL34h3p', // Portuguese BR male
  },
});

// ══════════════════════════════════════════════════════════
// MUREKA
// ══════════════════════════════════════════════════════════

const MUREKA = Object.freeze({
  BASE:            'https://api.mureka.ai',

  // Music generation (instrumental)
  MUSIC_GENERATE:  'https://api.mureka.ai/v1/song/generate',
  MUSIC_STATUS:    'https://api.mureka.ai/v1/song/query/{task_id}',

  // Polling configuration (recommended by Mureka docs)
  POLL_INTERVAL_MS:    3000,   // start at 3s
  POLL_BACKOFF:        1.5,    // 1.5x multiplier
  POLL_MAX_INTERVAL:   20000,  // cap at 20s
  POLL_TIMEOUT_MS:     900000, // 15 minute hard limit

  // Generation limits
  MAX_DURATION_SEC:    120,    // Mureka max per request
  MAX_RETRY_ATTEMPTS:  3,

  // Model versions
  MODEL_V3:        'mureka-v3',      // best quality
  MODEL_V2:        'mureka-v2',      // balanced
  MODEL_V1:        'mureka-v1',      // fast/cheap

  // Supported styles
  STYLES: [
    'cinematic', 'orchestral', 'ambient', 'electronic',
    'acoustic', 'jazz', 'classical', 'lo-fi',
    'world', 'folk', 'experimental',
  ],
});

// ══════════════════════════════════════════════════════════
// RUNWAY ML
// ══════════════════════════════════════════════════════════

const RUNWAY = Object.freeze({
  BASE:            'https://api.dev.runwayml.com/v1',

  // Image-to-video endpoints
  IMAGE_TO_VIDEO:  'https://api.dev.runwayml.com/v1/image_to_video',
  TASK_STATUS:     'https://api.dev.runwayml.com/v1/tasks/{task_id}',
  TASK_CANCEL:     'https://api.dev.runwayml.com/v1/tasks/{task_id}/cancel',

  // Required header
  API_VERSION:     '2024-11-06',

  // Model identifiers
  MODEL_GEN3_TURBO: 'gen3a_turbo',   // fast (5s/10s)
  MODEL_GEN3_ALPHA: 'gen3',          // high quality

  // Polling configuration
  POLL_INTERVAL_MS:    5000,   // Runway recommends 5s minimum
  POLL_BACKOFF:        1.2,
  POLL_MAX_INTERVAL:   30000,
  POLL_TIMEOUT_MS:     1800000, // 30 minute max (long videos)

  // Output constraints
  SUPPORTED_DURATIONS: [5, 10],   // seconds (Gen-3 Turbo)
  MAX_PROMPT_LENGTH:   512,
  SUPPORTED_RATIOS: {
    '16:9':  '1280:768',
    '9:16':  '768:1280',
    '1:1':   '960:960',
    '4:3':   '1024:768',
  },
});

// ══════════════════════════════════════════════════════════
// PIKA LABS
// ══════════════════════════════════════════════════════════

const PIKA = Object.freeze({
  BASE:            'https://api.pika.art',

  // Generation
  GENERATE:        'https://api.pika.art/v1/generate',
  TASK_STATUS:     'https://api.pika.art/v1/tasks/{task_id}',

  // Polling
  POLL_INTERVAL_MS:    6000,
  POLL_BACKOFF:        1.3,
  POLL_MAX_INTERVAL:   25000,
  POLL_TIMEOUT_MS:     1200000, // 20 minutes

  // Limits
  MAX_DURATION_SEC: 8,
  SUPPORTED_ASPECT_RATIOS: ['16:9', '9:16', '1:1', '4:3'],
});

// ══════════════════════════════════════════════════════════
// UDIO (music fallback)
// ══════════════════════════════════════════════════════════

const UDIO = Object.freeze({
  BASE:           'https://www.udio.com/api',
  GENERATE:       'https://www.udio.com/api/generate-proxy',
  STATUS:         'https://www.udio.com/api/songs',

  // Note: Udio does not have an official public API yet.
  // These endpoints are reverse-engineered and may change.
  POLL_INTERVAL_MS:   5000,
  POLL_BACKOFF:       1.4,
  POLL_TIMEOUT_MS:    600000, // 10 minutes
});

// ══════════════════════════════════════════════════════════
// STABILITY AI
// ══════════════════════════════════════════════════════════

const STABILITY = Object.freeze({
  BASE:           'https://api.stability.ai/v2beta',
  IMAGE_GENERATE: 'https://api.stability.ai/v2beta/stable-image/generate/ultra',
  IMAGE_SD3:      'https://api.stability.ai/v2beta/stable-image/generate/sd3',
  IMAGE_CORE:     'https://api.stability.ai/v2beta/stable-image/generate/core',
  UPSCALE:        'https://api.stability.ai/v2beta/stable-image/upscale/conservative',
  INPAINT:        'https://api.stability.ai/v2beta/stable-image/edit/inpaint',
  VIDEO:          'https://api.stability.ai/v2beta/image-to-video',
  VIDEO_STATUS:   'https://api.stability.ai/v2beta/image-to-video/result/{id}',
});

// ══════════════════════════════════════════════════════════
// REPLICATE
// ══════════════════════════════════════════════════════════

const REPLICATE = Object.freeze({
  BASE:        'https://api.replicate.com/v1',
  PREDICTIONS: 'https://api.replicate.com/v1/predictions',

  MODELS: {
    FLUX_DEV:     'black-forest-labs/flux-dev',
    FLUX_SCHNELL: 'black-forest-labs/flux-schnell',
    FLUX_PRO:     'black-forest-labs/flux-pro',
    SVD:          'stability-ai/stable-video-diffusion',
    MUSIC:        'meta/musicgen',
  },

  POLL_INTERVAL_MS:   3000,
  POLL_TIMEOUT_MS:    300000, // 5 minutes
});

// ══════════════════════════════════════════════════════════
// HUGGING FACE
// ══════════════════════════════════════════════════════════

const HUGGINGFACE = Object.freeze({
  INFERENCE_BASE: 'https://api-inference.huggingface.co/models',

  MODELS: {
    FLUX:         'black-forest-labs/FLUX.1-dev',
    SD_XL:        'stabilityai/stable-diffusion-xl-base-1.0',
    MUSICGEN:     'facebook/musicgen-medium',
    BARK:         'suno/bark',
  },
});

// ══════════════════════════════════════════════════════════
// PERPLEXITY
// ══════════════════════════════════════════════════════════

const PERPLEXITY = Object.freeze({
  BASE:    'https://api.perplexity.ai',
  CHAT:    'https://api.perplexity.ai/chat/completions',
  MODELS:  {
    SONAR_LARGE:  'llama-3.1-sonar-large-128k-online',
    SONAR_SMALL:  'llama-3.1-sonar-small-128k-online',
  },
});

// ══════════════════════════════════════════════════════════
// Exports
// ══════════════════════════════════════════════════════════

module.exports = {
  GOOGLE,
  OPENAI,
  ANTHROPIC,
  ELEVENLABS,
  MUREKA,
  RUNWAY,
  PIKA,
  UDIO,
  STABILITY,
  REPLICATE,
  HUGGINGFACE,
  PERPLEXITY,

  /**
   * Resolves a template URL by replacing {param} tokens.
   * @example resolveUrl(RUNWAY.TASK_STATUS, { task_id: 'abc123' })
   */
  resolveUrl(template, params = {}) {
    return Object.entries(params).reduce(
      (url, [k, v]) => url.replace(`{${k}}`, encodeURIComponent(v)),
      template
    );
  },
};
