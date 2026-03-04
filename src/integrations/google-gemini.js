/**
 * VideoForge AI — Google Gemini Integration
 * ─────────────────────────────────────────────
 * Handles: prompt expansion, storyboard generation, text tasks
 *
 * Models used:
 *   - gemini-2.0-flash       → fast, cheap, default
 *   - gemini-2.0-flash-thinking → reasoning tasks
 *   - gemini-1.5-pro         → long context (storyboard)
 *
 * Supported tasks: prompt_expansion, storyboard, research
 */

'use strict';

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { TASK_TYPES }         = require('../api-mapping');

class GoogleGemini {
  /**
   * @param {object} opts
   * @param {string} opts.apiKey  Google AI Studio key
   * @param {object} opts.config  Optional override settings
   */
  constructor({ apiKey, config = {} }) {
    if (!apiKey) throw new Error('GoogleGemini: apiKey is required');
    this._client = new GoogleGenerativeAI(apiKey);
    this._config = config;
  }

  /**
   * Main entry point called by ApiManager.
   * @param {string} task    One of TASK_TYPES.*
   * @param {object} payload Task-specific data
   * @returns {Promise<object>} Structured result
   */
  async execute(task, payload) {
    switch (task) {
      case TASK_TYPES.PROMPT_EXPANSION:  return this.expandPrompt(payload);
      case TASK_TYPES.STORYBOARD:        return this.generateStoryboard(payload);
      case TASK_TYPES.RESEARCH:          return this.research(payload);
      default:
        throw new Error(`GoogleGemini: unsupported task "${task}"`);
    }
  }

  // ── STEP 1: Prompt Expansion ──────────────────────────

  /**
   * Expands a short user prompt into a rich, detailed narrative brief.
   *
   * @param {object} p
   * @param {string}  p.prompt         Raw user prompt
   * @param {string}  p.format         Video format: '16:9'|'9:16'|'1:1'|'4:3'
   * @param {number}  p.durationSec    Total video duration in seconds
   * @param {string}  p.animationType  'static' | 'dynamic'
   * @param {string}  p.audioType      'narration'|'music'|'both'|'none'
   * @param {string}  [p.language]     Narration language (default: 'pt-BR')
   * @returns {Promise<{ expandedPrompt: string, metadata: object }>}
   */
  async expandPrompt({ prompt, format, durationSec, animationType, audioType, language = 'pt-BR' }) {
    const model = this._client.getGenerativeModel({
      model: this._config.model || 'gemini-2.0-flash',
      generationConfig: {
        temperature:     0.8,
        topK:            40,
        topP:            0.95,
        maxOutputTokens: 4096,
      },
    });

    const systemPrompt = `
Você é um diretor criativo especialista em roteiros e narrativas visuais para vídeos de alta qualidade.
Sua tarefa é expandir prompts resumidos em briefings criativos extremamente detalhados.

REGRAS CRÍTICAS:
- Use apenas narrativa em terceira pessoa ou voz narrativa (ZERO diálogos entre personagens)
- Seja visual, específico e cinematográfico
- Adapte o estilo ao formato: ${format} e duração: ${durationSec}s
- Tipo de animação: ${animationType}
- Áudio: ${audioType}
- Idioma da narração: ${language}

Responda SOMENTE com um JSON válido no seguinte formato:
{
  "title": "Título criativo do vídeo",
  "logline": "Frase de uma linha descrevendo a essência",
  "theme": "Tema central",
  "tone": "Tom emocional (ex: épico, melancólico, inspirador)",
  "visualStyle": "Estilo visual detalhado (ex: cinema 4K, animação 2D, aquarela digital)",
  "colorPalette": ["cor1", "cor2", "cor3"],
  "narrativeArc": "Descrição do arco narrativo completo",
  "protagonists": [{"name": "...", "description": "..."}],
  "settings": [{"name": "...", "description": "...", "atmosphere": "..."}],
  "conflict": "Descrição do conflito/tensão central",
  "resolution": "Como a narrativa se resolve",
  "keyMoments": ["momento1", "momento2", "momento3"],
  "moodProgression": "Como o humor/emoção evolui ao longo do vídeo",
  "expandedNarrative": "Narrativa completa expandida (mínimo 400 palavras)",
  "audioGuidance": {
    "narrationStyle": "...",
    "musicMood": "...",
    "soundDesign": "..."
  }
}`.trim();

    const result = await model.generateContent([
      { text: systemPrompt },
      { text: `\n\nPROMPT DO USUÁRIO:\n"${prompt}"` },
    ]);

    const responseText = result.response.text();
    const parsed = this._parseJSON(responseText, 'expandPrompt');

    return {
      expandedPrompt: parsed.expandedNarrative,
      metadata: parsed,
    };
  }

  // ── STEP 2: Storyboard Generation ─────────────────────

  /**
   * Generates a scene-by-scene storyboard based on the expanded prompt.
   *
   * @param {object} p
   * @param {object}  p.metadata        Result from expandPrompt
   * @param {number}  p.durationSec     Total video duration
   * @param {number}  [p.secPerScene]   Seconds per scene (default: 8)
   * @param {string}  p.animationType   'static' | 'dynamic'
   * @param {string}  p.audioType       'narration'|'music'|'both'|'none'
   * @returns {Promise<{ scenes: Array, totalScenes: number, storyboard: object }>}
   */
  async generateStoryboard({ metadata, durationSec, secPerScene = 8, animationType, audioType }) {
    const totalScenes = Math.ceil(durationSec / secPerScene);

    const model = this._client.getGenerativeModel({
      model: this._config.model || 'gemini-1.5-pro',   // Long context for storyboards
      generationConfig: {
        temperature:     0.7,
        maxOutputTokens: 8192,
      },
    });

    const prompt = `
Você é um storyboard artist profissional. Crie um storyboard cinematográfico detalhado.

BRIEFING CRIATIVO:
${JSON.stringify(metadata, null, 2)}

ESPECIFICAÇÕES TÉCNICAS:
- Total de cenas: ${totalScenes}
- Duração por cena: ${secPerScene} segundos
- Duração total: ${durationSec} segundos
- Tipo de animação: ${animationType}
- Áudio: ${audioType}

REGRAS:
- Cada cena deve ter exatamente ${secPerScene} segundos
- Mantenha consistência de personagens, cenário e paleta de cores entre cenas
- Descreva composição, iluminação, perspectiva e movimento de câmera para cada cena
- Para narração: inclua o texto exato a ser narrado em cada cena (sem diálogos)
- Progrida narrativamente: introdução → desenvolvimento → clímax → resolução

Responda SOMENTE com JSON válido:
{
  "projectTitle": "...",
  "totalScenes": ${totalScenes},
  "durationSec": ${durationSec},
  "consistencyGuide": {
    "artStyle": "Descrição única e consistente do estilo artístico",
    "colorPalette": {"primary": "...", "secondary": "...", "accent": "...", "background": "..."},
    "characterDesign": [{"character": "...", "appearance": "..."}],
    "lightingStyle": "...",
    "cameraStyle": "..."
  },
  "scenes": [
    {
      "sceneNumber": 1,
      "duration": ${secPerScene},
      "title": "Título descritivo da cena",
      "description": "Descrição visual detalhada (mínimo 80 palavras) — o que acontece, o que se vê",
      "composition": "Plano aberto, plano médio, close-up, etc.",
      "cameraMovement": "Zoom in, pan esquerda, estático, etc.",
      "lighting": "Luz natural suave, iluminação dramática, contraluz, etc.",
      "colorGrading": "Paleta e temperatura de cor desta cena",
      "characters": ["personagem1", "personagem2"],
      "setting": "Nome do cenário",
      "action": "O que está acontecendo na cena",
      "emotion": "Emoção dominante",
      "transitionTo": "Como transiciona para próxima cena",
      "narrationText": "Texto exato da narração para esta cena (se aplicável)",
      "imagePromptHint": "Palavras-chave visuais específicas para geração de imagem"
    }
  ]
}`.trim();

    const result  = await model.generateContent(prompt);
    const parsed  = this._parseJSON(result.response.text(), 'generateStoryboard');

    return {
      scenes:      parsed.scenes,
      totalScenes: parsed.totalScenes,
      storyboard:  parsed,
    };
  }

  // ── Research task ──────────────────────────────────────

  /**
   * Deep research on a topic to enrich the creative brief.
   */
  async research({ query, context = '' }) {
    const model = this._client.getGenerativeModel({
      model: 'gemini-2.0-flash',
      generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
    });

    const result = await model.generateContent(
      `Research the following topic for creative video production: "${query}".\nContext: ${context}\n\nProvide factual, visual, and narrative insights in JSON: { "facts": [], "visualReferences": [], "narrativeSuggestions": [], "keywords": [] }`
    );

    return this._parseJSON(result.response.text(), 'research');
  }

  // ── Helpers ────────────────────────────────────────────

  /**
   * Parses JSON from model response (handles markdown code blocks).
   * @private
   */
  _parseJSON(text, fnName) {
    // Strip markdown code fences if present
    const cleaned = text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/,      '')
      .replace(/\s*```$/,      '')
      .trim();

    try {
      return JSON.parse(cleaned);
    } catch (e) {
      // Attempt to extract JSON object from larger text
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        try { return JSON.parse(match[0]); } catch {}
      }
      throw new Error(`GoogleGemini.${fnName}: Failed to parse JSON response. Raw: ${text.slice(0, 200)}`);
    }
  }
}

module.exports = GoogleGemini;

