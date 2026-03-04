/**
 * VideoForge AI — Google Unified Service
 * =======================================
 * Serviço unificado para todas as APIs Google:
 *   - Gemini 2.0 Flash / 1.5 Pro (texto, multimodal)
 *   - Imagen 3 (geração de imagens via Vertex AI)
 *   - Cloud Text-to-Speech Neural2 (narração)
 *   - Cloud Vision (análise de qualidade)
 *
 * Autenticação:
 *   - Gemini: GOOGLE_AI_API_KEY (AI Studio)
 *   - Imagen / TTS / Vision: GOOGLE_CLOUD_KEY_JSON (Service Account JSON)
 *     OU GOOGLE_APPLICATION_CREDENTIALS (path para arquivo de chave)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const { createWriteStream } = require('fs');

// ─── Constantes ───────────────────────────────────────────────────────────────

const GEMINI_BASE    = 'https://generativelanguage.googleapis.com/v1beta';
const VERTEX_BASE    = 'https://us-central1-aiplatform.googleapis.com/v1';
const GCP_TTS_BASE   = 'https://texttospeech.googleapis.com/v1';
const GCP_VISION_BASE= 'https://vision.googleapis.com/v1';

const GEMINI_MODELS = {
  flash  : 'gemini-2.0-flash-exp',
  pro    : 'gemini-1.5-pro-latest',
  vision : 'gemini-1.5-flash-latest',
};

const IMAGEN_MODEL = 'imagegeneration@006'; // Imagen 3 no Vertex AI

// ─── Helpers HTTP ─────────────────────────────────────────────────────────────

/**
 * Faz requisição HTTPS retornando Promise com body parseado
 */
function httpsRequest(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode >= 400) {
            const err = new Error(parsed.error?.message || `HTTP ${res.statusCode}`);
            err.statusCode = res.statusCode;
            err.apiError = parsed.error || parsed;
            reject(err);
          } else {
            resolve(parsed);
          }
        } catch (e) {
          reject(new Error(`JSON parse error: ${e.message}. Body: ${data.slice(0, 200)}`));
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

/**
 * Download de imagem URL para arquivo local
 */
function downloadImage(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(destPath);
    https.get(url, (res) => {
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(destPath)));
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

/**
 * Salva buffer base64 como arquivo
 */
function saveBase64(base64Data, destPath, mimeType = 'image/png') {
  const buffer = Buffer.from(base64Data, 'base64');
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buffer);
  return destPath;
}

// ─── Token Manager (Service Account OAuth2) ───────────────────────────────────

class GoogleAuthManager {
  constructor() {
    this._token = null;
    this._tokenExpiry = 0;
  }

  /**
   * Obtém access token via Service Account JSON
   * Suporta: GOOGLE_CLOUD_KEY_JSON (string JSON) ou GOOGLE_APPLICATION_CREDENTIALS (path)
   */
  async getAccessToken() {
    if (this._token && Date.now() < this._tokenExpiry - 60000) {
      return this._token;
    }

    let serviceAccount;

    if (process.env.GOOGLE_CLOUD_KEY_JSON) {
      serviceAccount = JSON.parse(process.env.GOOGLE_CLOUD_KEY_JSON);
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
      serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    } else {
      throw new Error(
        'Google Cloud auth não configurada. ' +
        'Defina GOOGLE_CLOUD_KEY_JSON ou GOOGLE_APPLICATION_CREDENTIALS.'
      );
    }

    const jwt = this._createJWT(serviceAccount);
    const tokenData = await this._exchangeJWT(jwt);

    this._token = tokenData.access_token;
    this._tokenExpiry = Date.now() + (tokenData.expires_in * 1000);
    return this._token;
  }

  /**
   * Cria JWT assinado com chave privada do Service Account
   */
  _createJWT(sa) {
    const crypto = require('crypto');
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })).toString('base64url');

    const sigInput = `${header}.${payload}`;
    const sign = crypto.createSign('RSA-SHA256');
    sign.update(sigInput);
    const signature = sign.sign(sa.private_key).toString('base64url');
    return `${sigInput}.${signature}`;
  }

  /**
   * Troca JWT por access token OAuth2
   */
  async _exchangeJWT(jwt) {
    const body = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`;
    return httpsRequest({
      hostname: 'oauth2.googleapis.com',
      path: '/token',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    }, body);
  }
}

const authManager = new GoogleAuthManager();

// ─── GEMINI SERVICE ───────────────────────────────────────────────────────────

class GeminiService {
  constructor() {
    this.apiKey = process.env.GOOGLE_AI_API_KEY;
    this.model = GEMINI_MODELS.flash;
  }

  _validateKey() {
    if (!this.apiKey) throw new Error('GOOGLE_AI_API_KEY não configurada');
  }

  /**
   * Chamada base ao Gemini — retorna texto gerado
   * @param {string} systemPrompt — instrução de sistema
   * @param {string} userPrompt   — prompt do usuário
   * @param {object} options      — temperatura, maxTokens, etc.
   */
  async generate(systemPrompt, userPrompt, options = {}) {
    this._validateKey();

    const model = options.model || this.model;
    const body = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature     : options.temperature ?? 0.7,
        maxOutputTokens : options.maxTokens   ?? 8192,
        topP            : options.topP        ?? 0.95,
      },
    };

    const result = await httpsRequest({
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${model}:generateContent?key=${this.apiKey}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }, body);

    const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini retornou resposta vazia');
    return text;
  }

  /**
   * Gera JSON estruturado a partir de resposta Gemini
   * Usa response_mime_type: application/json quando suportado
   */
  async generateJSON(systemPrompt, userPrompt, options = {}) {
    const text = await this.generate(
      systemPrompt + '\n\nIMPORTANTE: Responda SOMENTE com JSON válido, sem markdown, sem ```json.',
      userPrompt,
      { ...options, temperature: options.temperature ?? 0.3 }
    );

    // Limpeza robusta: remove blocos markdown se presentes
    const cleaned = text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    return JSON.parse(cleaned);
  }

  // ── Etapa 1: Expansão de Prompt ──────────────────────────────────────────

  /**
   * Expande prompt resumido do usuário em prompt cinematográfico detalhado
   * @param {object} params — { prompt, audience, duration, format, animationType, audioOptions }
   * @returns {object} — { expandedPrompt, theme, tone, visualStyle, narrativeArc, characters, settings }
   */
  async expandPrompt(params) {
    const { prompt, audience, duration, format, animationType, audioOptions } = params;

    const audienceMap = {
      children    : 'crianças de 4 a 12 anos — linguagem simples, cores vibrantes, temas positivos, sem violência ou conteúdo assustador',
      adolescents : 'adolescentes de 13 a 18 anos — linguagem dinâmica, temas de aventura/identidade, estética manga/urban/digital é permitida',
      adults      : 'adultos acima de 18 anos — linguagem sofisticada, temas maduros permitidos, estética cinematográfica/fotorrealista',
    };

    const systemPrompt = `Você é um diretor criativo e roteirista especializado em vídeos narrativos com IA.
Sua missão é expandir prompts resumidos em descrições cinematográficas extremamente detalhadas.
Você nunca gera diálogos de personagens — apenas narração e descrição visual.
Público-alvo deste vídeo: ${audienceMap[audience] || audienceMap.adults}.`;

    const userPrompt = `Expanda este prompt resumido em um brief criativo completo para um vídeo de ${duration} segundos no formato ${format}:

PROMPT ORIGINAL: "${prompt}"

Configurações técnicas:
- Duração: ${duration} segundos (~${Math.ceil(duration / 8)} cenas de ~8 segundos cada)
- Formato: ${format}
- Animação: ${animationType === 'dynamic' ? 'dinâmica com movimento de câmera e transições' : 'estática com transições suaves'}
- Áudio: ${Array.isArray(audioOptions) ? audioOptions.join(' + ') : audioOptions}

Retorne um JSON com esta estrutura exata:
{
  "expandedPrompt": "descrição narrativa completa do vídeo (500-800 palavras)",
  "theme": "tema central em 1 frase",
  "tone": "tom emocional (ex: épico, melancólico, esperançoso, misterioso)",
  "visualStyle": "estilo visual detalhado (ex: aquarela digital com contornos expressivos)",
  "colorPalette": ["#hex1", "#hex2", "#hex3", "#hex4", "#hex5"],
  "narrativeArc": {
    "setup": "descrição da situação inicial",
    "conflict": "descrição do conflito ou jornada",
    "resolution": "descrição da resolução"
  },
  "characters": [
    { "name": "nome", "description": "aparência e personalidade detalhada", "role": "protagonista|antagonista|secundário" }
  ],
  "settings": [
    { "name": "nome do cenário", "description": "descrição visual detalhada do ambiente" }
  ],
  "keywords": ["palavra1", "palavra2", "palavra3"],
  "estimatedScenes": ${Math.ceil(duration / 8)}
}`;

    return this.generateJSON(systemPrompt, userPrompt);
  }

  // ── Etapa 2: Geração de Storyboard ───────────────────────────────────────

  /**
   * Gera storyboard completo com N cenas baseado no brief expandido
   * @param {object} expandedBrief — resultado do expandPrompt()
   * @param {object} params        — { duration, format, animationType }
   * @returns {object}             — { scenes: [...], globalStyle, consistency }
   */
  async generateStoryboard(expandedBrief, params) {
    const { duration, format, animationType } = params;
    const numScenes = Math.ceil(duration / 8);

    const systemPrompt = `Você é um storyboard artist especializado em vídeos com IA.
Crie descrições de cenas ultra-detalhadas para guiar a geração de imagens com Imagen 3.
Cada cena deve ser visualmente coerente com as anteriores — mesmo estilo, mesmos personagens, mesma paleta.
Nunca inclua diálogos — apenas descrição narrativa e visual.`;

    const userPrompt = `Com base neste brief criativo, gere um storyboard completo de ${numScenes} cenas:

BRIEF: ${JSON.stringify(expandedBrief, null, 2)}

Gere exatamente ${numScenes} cenas. Cada cena tem ~8 segundos.
Formato de vídeo: ${format}
Tipo de animação: ${animationType}

Retorne JSON com esta estrutura:
{
  "globalStyle": {
    "artStyle": "estilo artístico consistente para todas as cenas",
    "colorPalette": ["#hex1", "#hex2", "#hex3"],
    "lightingStyle": "tipo de iluminação (ex: luz dourada de entardecer)",
    "cameraStyle": "estilo de câmera (ex: grande-angular para épico)"
  },
  "scenes": [
    {
      "sceneNumber": 1,
      "duration": 8,
      "title": "título descritivo curto",
      "visualDescription": "descrição visual extremamente detalhada para Imagen 3 (3-5 frases)",
      "cameraAngle": "descrição do ângulo e movimento de câmera",
      "lighting": "descrição específica da iluminação desta cena",
      "characters": ["personagens presentes"],
      "setting": "cenário específico desta cena",
      "mood": "atmosfera emocional",
      "transitionIn": "corte|fade|dissolve|wipe",
      "transitionOut": "corte|fade|dissolve|wipe",
      "narrativeNote": "o que acontece narrativamente nesta cena",
      "imagePromptHints": ["dica1 para prompt de imagem", "dica2", "dica3"]
    }
  ],
  "narrativeNotes": "notas gerais sobre o arco narrativo do storyboard"
}`;

    return this.generateJSON(systemPrompt, userPrompt, { maxTokens: 16384 });
  }

  // ── Quality Check (Vision multimodal) ───────────────────────────────────

  /**
   * Analisa imagem gerada e verifica consistência com a cena esperada
   * @param {string} imagePath  — caminho local da imagem
   * @param {object} sceneData  — dados da cena do storyboard
   * @returns {object}          — { score, issues, approved, suggestions }
   */
  async analyzeImageQuality(imagePath, sceneData) {
    this._validateKey();

    // Lê imagem como base64
    const imageBuffer = fs.readFileSync(imagePath);
    const base64Image = imageBuffer.toString('base64');
    const mimeType = imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';

    const body = {
      contents: [{
        role: 'user',
        parts: [
          {
            inline_data: { mime_type: mimeType, data: base64Image },
          },
          {
            text: `Analise esta imagem gerada para um vídeo com IA.
Cena esperada: "${sceneData.visualDescription}"
Estilo esperado: "${sceneData.artStyle || 'consistente com o storyboard'}"

Avalie:
1. Coerência visual com a descrição da cena (0-10)
2. Qualidade técnica da imagem (0-10)
3. Consistência de estilo (0-10)

Responda em JSON:
{
  "overallScore": 0-10,
  "coherenceScore": 0-10,
  "qualityScore": 0-10,
  "styleScore": 0-10,
  "approved": true/false,
  "issues": ["problema1", "problema2"],
  "suggestions": ["sugestão de melhoria 1", "sugestão 2"]
}`,
          },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
      },
    };

    const result = await httpsRequest({
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${GEMINI_MODELS.vision}:generateContent?key=${this.apiKey}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }, body);

    const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
    return JSON.parse(text);
  }

  // ── Geração de prompt de imagem ultra-detalhado ──────────────────────────

  /**
   * Gera prompt otimizado para Imagen 3 a partir da descrição da cena
   */
  async generateImagePrompt(sceneData, globalStyle, audience) {
    const audienceStyleMap = {
      children    : 'vibrant cartoon illustration, soft rounded shapes, cheerful colors, child-friendly',
      adolescents : 'dynamic digital art, bold lines, energetic composition, modern aesthetic',
      adults      : 'cinematic photorealism, dramatic lighting, high detail, professional photography style',
    };

    const systemPrompt = `Você é especialista em engenharia de prompts para Imagen 3 (Google).
Crie prompts em inglês extremamente detalhados que produzem imagens consistentes e de alta qualidade.
Prompts devem incluir: estilo artístico, composição, iluminação, cores, detalhes específicos, negative prompts.`;

    const userPrompt = `Gere um prompt Imagen 3 para esta cena de storyboard:

CENA: ${JSON.stringify(sceneData, null, 2)}
ESTILO GLOBAL: ${JSON.stringify(globalStyle, null, 2)}
PÚBLICO: ${audience}

Gere um JSON com:
{
  "positivePrompt": "prompt principal em inglês (200-300 palavras) extremamente detalhado",
  "negativePrompt": "elementos a evitar em inglês",
  "aspectRatio": "${globalStyle.aspectRatio || '16:9'}",
  "style": "${audienceStyleMap[audience] || audienceStyleMap.adults}"
}`;

    return this.generateJSON(systemPrompt, userPrompt, { temperature: 0.4 });
  }

  // ── Geração de script de narração ───────────────────────────────────────

  /**
   * Gera script de narração sincronizado com as cenas
   * @param {object} storyboard — storyboard completo
   * @param {object} brief      — brief expandido
   * @param {string} language   — 'pt-BR', 'en-US', etc.
   */
  async generateNarrationScript(storyboard, brief, language = 'pt-BR') {
    const systemPrompt = `Você é um narrador profissional de vídeos documentários e animações.
Crie scripts de narração em terceira pessoa, sem diálogos de personagens.
Linguagem clara, envolvente e adequada ao público. Sincronize com a duração de cada cena.
Idioma: ${language}`;

    const userPrompt = `Gere o script completo de narração para este vídeo:

BRIEF: ${JSON.stringify(brief, null, 2)}
CENAS: ${JSON.stringify(storyboard.scenes, null, 2)}

Retorne JSON:
{
  "fullScript": "narração completa do vídeo",
  "segments": [
    {
      "sceneNumber": 1,
      "text": "texto da narração para esta cena",
      "duration": 7.5,
      "startTime": 0.0,
      "endTime": 7.5,
      "ssml": "<speak>texto com marcações SSML para entonação</speak>"
    }
  ],
  "totalDuration": 60,
  "language": "${language}",
  "voiceRecommendation": "nome da voz recomendada"
}`;

    return this.generateJSON(systemPrompt, userPrompt, { maxTokens: 8192 });
  }

  // ── Test de Conexão ──────────────────────────────────────────────────────

  async testConnection() {
    this._validateKey();
    const result = await this.generate(
      'Você é um assistente técnico.',
      'Responda apenas: {"status": "ok", "model": "gemini"}',
      { maxTokens: 50, temperature: 0 }
    );
    return { ok: true, model: this.model, response: result.slice(0, 100) };
  }
}

// ─── IMAGEN SERVICE ───────────────────────────────────────────────────────────

class ImagenService {
  constructor() {
    this.projectId  = process.env.GOOGLE_CLOUD_PROJECT_ID;
    this.location   = process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';
    this.outputDir  = process.env.OUTPUT_DIR || './data/output';
  }

  _validateConfig() {
    if (!this.projectId) throw new Error('GOOGLE_CLOUD_PROJECT_ID não configurado');
  }

  /**
   * Gera imagem para uma cena usando Imagen 3 via Vertex AI
   * @param {object} promptData  — resultado de generateImagePrompt()
   * @param {string} sceneId     — identificador da cena (ex: 'scene_001')
   * @param {string} outputDir   — diretório de saída
   * @returns {string}           — caminho do arquivo de imagem gerado
   */
  async generateSceneImage(promptData, sceneId, outputDir) {
    this._validateConfig();
    const token = await authManager.getAccessToken();

    const endpoint = `${VERTEX_BASE}/projects/${this.projectId}/locations/${this.location}/publishers/google/models/${IMAGEN_MODEL}:predict`;

    const body = {
      instances: [{
        prompt: promptData.positivePrompt,
        ...(promptData.negativePrompt && { negativePrompt: promptData.negativePrompt }),
      }],
      parameters: {
        sampleCount    : 1,
        aspectRatio    : promptData.aspectRatio || '16:9',
        safetyFilterLevel: 'block_some',
        personGeneration: 'allow_adult',
        addWatermark   : false,
      },
    };

    const result = await httpsRequest({
      hostname: 'us-central1-aiplatform.googleapis.com',
      path: endpoint.replace('https://us-central1-aiplatform.googleapis.com', ''),
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    }, body);

    const prediction = result.predictions?.[0];
    if (!prediction) throw new Error('Imagen não retornou imagem');

    // Salvar imagem base64
    const outputPath = path.join(outputDir, `${sceneId}.png`);
    fs.mkdirSync(outputDir, { recursive: true });

    if (prediction.bytesBase64Encoded) {
      saveBase64(prediction.bytesBase64Encoded, outputPath);
    } else if (prediction.gcsUri) {
      // Download do GCS se retornou URI
      await downloadImage(prediction.gcsUri, outputPath);
    }

    return outputPath;
  }

  /**
   * Gera imagens para todas as cenas em paralelo (com limite de concorrência)
   * @param {Array}  scenes      — cenas do storyboard
   * @param {Array}  prompts     — prompts gerados para cada cena
   * @param {string} outputDir   — diretório de saída
   * @param {Function} onProgress — callback (sceneNumber, total, imagePath)
   */
  async generateAllSceneImages(scenes, prompts, outputDir, onProgress) {
    const CONCURRENCY = parseInt(process.env.IMAGE_GENERATION_CONCURRENCY || '3');
    const results = [];

    for (let i = 0; i < scenes.length; i += CONCURRENCY) {
      const batch = scenes.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map(async (scene, batchIdx) => {
          const globalIdx = i + batchIdx;
          const sceneId = `scene_${String(scene.sceneNumber).padStart(3, '0')}`;
          const promptData = prompts[globalIdx];

          try {
            const imagePath = await this.generateSceneImage(promptData, sceneId, outputDir);
            if (onProgress) onProgress(scene.sceneNumber, scenes.length, imagePath);
            return { sceneNumber: scene.sceneNumber, imagePath, success: true };
          } catch (err) {
            return { sceneNumber: scene.sceneNumber, error: err.message, success: false };
          }
        })
      );
      results.push(...batchResults);

      // Pequena pausa entre batches para respeitar rate limits
      if (i + CONCURRENCY < scenes.length) {
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    return results;
  }

  async testConnection() {
    this._validateConfig();
    const token = await authManager.getAccessToken();
    // Verifica se o modelo existe no Vertex
    const result = await httpsRequest({
      hostname: 'us-central1-aiplatform.googleapis.com',
      path: `/v1/projects/${this.projectId}/locations/${this.location}/publishers/google/models/${IMAGEN_MODEL}`,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    });
    return { ok: true, model: IMAGEN_MODEL, name: result.name };
  }
}

// ─── CLOUD TTS SERVICE ────────────────────────────────────────────────────────

class CloudTTSService {
  /**
   * Lista de vozes Neural2 recomendadas por idioma e público
   */
  static VOICES = {
    'pt-BR': {
      female  : { name: 'pt-BR-Neural2-A', gender: 'FEMALE' },
      male    : { name: 'pt-BR-Neural2-B', gender: 'MALE'   },
      warm    : { name: 'pt-BR-Neural2-C', gender: 'FEMALE' },
    },
    'en-US': {
      female  : { name: 'en-US-Neural2-F', gender: 'FEMALE' },
      male    : { name: 'en-US-Neural2-D', gender: 'MALE'   },
      warm    : { name: 'en-US-Neural2-H', gender: 'FEMALE' },
    },
  };

  /**
   * Sintetiza narração completa a partir de script segmentado
   * @param {object} script     — resultado de generateNarrationScript()
   * @param {object} options    — { voice, speakingRate, pitch, volumeGainDb }
   * @param {string} outputDir  — diretório de saída
   * @returns {object}          — { fullAudioPath, segmentPaths }
   */
  async synthesizeNarration(script, options = {}, outputDir) {
    const token = await authManager.getAccessToken();

    const language = script.language || 'pt-BR';
    const voiceMap = CloudTTSService.VOICES[language] || CloudTTSService.VOICES['pt-BR'];
    const selectedVoice = voiceMap[options.voiceStyle || 'female'];

    fs.mkdirSync(outputDir, { recursive: true });

    // Sintetiza segmentos individuais
    const segmentPaths = [];
    for (const segment of script.segments) {
      const segPath = path.join(outputDir, `narration_seg_${segment.sceneNumber}.mp3`);
      await this._synthesizeSegment(
        segment.ssml || `<speak>${segment.text}</speak>`,
        selectedVoice,
        language,
        options,
        segPath,
        token
      );
      segmentPaths.push({ sceneNumber: segment.sceneNumber, path: segPath, duration: segment.duration });
    }

    // Concatena todos os segmentos com FFmpeg
    const fullPath = path.join(outputDir, 'narration.mp3');
    await this._concatenateAudio(segmentPaths.map(s => s.path), fullPath);

    return { fullAudioPath: fullPath, segmentPaths };
  }

  async _synthesizeSegment(ssml, voice, language, options, outputPath, token) {
    const body = {
      input       : { ssml },
      voice       : { languageCode: language, name: voice.name, ssmlGender: voice.gender },
      audioConfig : {
        audioEncoding  : 'MP3',
        speakingRate   : options.speakingRate   ?? 1.0,
        pitch          : options.pitch           ?? 0.0,
        volumeGainDb   : options.volumeGainDb    ?? 0.0,
        effectsProfileId: ['headphone-class-device'],
      },
    };

    const result = await httpsRequest({
      hostname: 'texttospeech.googleapis.com',
      path    : '/v1/text:synthesize',
      method  : 'POST',
      headers : {
        'Authorization': `Bearer ${token}`,
        'Content-Type' : 'application/json',
      },
    }, body);

    if (!result.audioContent) throw new Error('TTS não retornou áudio');
    saveBase64(result.audioContent, outputPath, 'audio/mp3');
    return outputPath;
  }

  async _concatenateAudio(segmentPaths, outputPath) {
    const { execSync } = require('child_process');
    const listFile = outputPath.replace('.mp3', '_list.txt');
    const content = segmentPaths.map(p => `file '${p}'`).join('\n');
    fs.writeFileSync(listFile, content);

    execSync(
      `ffmpeg -y -f concat -safe 0 -i "${listFile}" -c copy "${outputPath}"`,
      { stdio: 'pipe' }
    );

    fs.unlinkSync(listFile);
    return outputPath;
  }

  async testConnection() {
    const token = await authManager.getAccessToken();
    const result = await httpsRequest({
      hostname: 'texttospeech.googleapis.com',
      path    : '/v1/voices?languageCode=pt-BR',
      method  : 'GET',
      headers : { 'Authorization': `Bearer ${token}` },
    });
    const voiceCount = result.voices?.length || 0;
    return { ok: true, voicesAvailable: voiceCount, languages: ['pt-BR', 'en-US', 'es-ES'] };
  }
}

// ─── CLOUD VISION SERVICE ─────────────────────────────────────────────────────

class CloudVisionService {
  /**
   * Analisa imagem para verificar qualidade e adequação ao conteúdo
   * @param {string} imagePath — caminho local ou URL da imagem
   * @returns {object}         — { labels, safeSearch, quality, objects }
   */
  async analyzeImage(imagePath) {
    const token = await authManager.getAccessToken();

    // Lê imagem como base64
    const imageBuffer = fs.readFileSync(imagePath);
    const base64Image = imageBuffer.toString('base64');

    const body = {
      requests: [{
        image: { content: base64Image },
        features: [
          { type: 'LABEL_DETECTION',     maxResults: 10 },
          { type: 'SAFE_SEARCH_DETECTION'               },
          { type: 'IMAGE_PROPERTIES'                    },
          { type: 'OBJECT_LOCALIZATION', maxResults: 10 },
        ],
      }],
    };

    const result = await httpsRequest({
      hostname: 'vision.googleapis.com',
      path    : '/v1/images:annotate',
      method  : 'POST',
      headers : {
        'Authorization': `Bearer ${token}`,
        'Content-Type' : 'application/json',
      },
    }, body);

    const response = result.responses?.[0];
    if (!response) throw new Error('Vision API não retornou análise');

    // Analisa safe search
    const safeSearch = response.safeSearchAnnotation || {};
    const isSafe = !['LIKELY', 'VERY_LIKELY'].some(level =>
      [safeSearch.adult, safeSearch.violence, safeSearch.racy].includes(level)
    );

    return {
      labels    : response.labelAnnotations?.map(l => ({ label: l.description, score: l.score })) || [],
      safeSearch: safeSearch,
      isSafe    : isSafe,
      objects   : response.localizedObjectAnnotations?.map(o => o.name) || [],
      colors    : response.imagePropertiesAnnotation?.dominantColors?.colors?.slice(0, 5)
                    .map(c => ({ r: c.color.red, g: c.color.green, b: c.color.blue, score: c.score })) || [],
    };
  }

  async testConnection() {
    const token = await authManager.getAccessToken();
    await httpsRequest({
      hostname: 'vision.googleapis.com',
      path    : '/v1/images:annotate',
      method  : 'POST',
      headers : {
        'Authorization': `Bearer ${token}`,
        'Content-Type' : 'application/json',
      },
    }, { requests: [] }); // Requisição vazia apenas para verificar auth
    return { ok: true, service: 'Cloud Vision API' };
  }
}

// ─── EXPORTAÇÃO UNIFICADA ─────────────────────────────────────────────────────

/**
 * GoogleService — instância singleton de todos os serviços Google
 * Uso:
 *   const { gemini, imagen, tts, vision } = require('./google-service');
 */
module.exports = {
  gemini : new GeminiService(),
  imagen : new ImagenService(),
  tts    : new CloudTTSService(),
  vision : new CloudVisionService(),
  auth   : authManager,

  /**
   * Testa todas as APIs Google configuradas
   * Retorna status individual de cada serviço
   */
  async testAllServices() {
    const results = {};

    const tests = [
      { name: 'gemini',  fn: () => module.exports.gemini.testConnection()  },
      { name: 'imagen',  fn: () => module.exports.imagen.testConnection()  },
      { name: 'tts',     fn: () => module.exports.tts.testConnection()     },
      { name: 'vision',  fn: () => module.exports.vision.testConnection()  },
    ];

    await Promise.all(tests.map(async ({ name, fn }) => {
      try {
        results[name] = { ...(await fn()), status: 'connected' };
      } catch (err) {
        results[name] = {
          status : 'error',
          error  : err.message,
          hint   : getSetupHint(name, err),
        };
      }
    }));

    return results;
  },

  /**
   * Análise do que o Google pode fazer sozinho no pipeline VideoForge
   */
  GOOGLE_CAPABILITIES: {
    step1_prompt_expansion : { api: 'Gemini 2.0 Flash',         replaces: 'OrchestratorAgent' },
    step2_storyboard       : { api: 'Gemini 2.0 Flash',         replaces: 'StoryboardAgent'   },
    step3_image_generation : { api: 'Imagen 3 (Vertex AI)',      replaces: 'ImageGenerationAgent' },
    step3_quality_check    : { api: 'Gemini Vision + Vision API', replaces: 'QualityAgent'     },
    step5_narration        : { api: 'Cloud TTS Neural2',         replaces: 'NarrationAgent'    },
    step5_script_gen       : { api: 'Gemini 2.0 Flash',         replaces: 'ScriptwriterAgent' },
    // Etapas que PRECISAM de outras APIs:
    step4_animation        : { api: 'Runway / Pika / Kling',     reason: 'Google não tem video generation pública em produção' },
    step6_music            : { api: 'Mureka / Udio',              reason: 'Google não tem música instrumental via API pública' },
    step7_compilation      : { api: 'FFmpeg (local)',             reason: 'Processamento local mais eficiente e sem custo' },
  },
};

function getSetupHint(service, err) {
  const hints = {
    gemini : 'Verifique GOOGLE_AI_API_KEY em console.cloud.google.com → AI Studio → API Keys',
    imagen : 'Verifique GOOGLE_CLOUD_PROJECT_ID e Service Account com permissão Vertex AI',
    tts    : 'Habilite Cloud Text-to-Speech API no Google Cloud Console',
    vision : 'Habilite Cloud Vision API no Google Cloud Console',
  };
  return hints[service] || 'Verifique as configurações de API';
}
