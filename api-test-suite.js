/**
 * VideoForge AI — API Test Suite
 * ================================
 * Testa conexão real com todas as APIs configuradas.
 * Pode ser executado standalone: node api-test-suite.js
 * Ou importado como módulo pelo backend.
 *
 * Uso:
 *   node api-test-suite.js              — testa todas
 *   node api-test-suite.js google       — testa apenas Google
 *   node api-test-suite.js gemini tts   — testa APIs específicas
 */

'use strict';

require('dotenv').config();
const https = require('https');
const fs    = require('fs');
const path  = require('path');

// ─── Cores para output formatado ─────────────────────────────────────────────

const C = {
  reset  : '\x1b[0m',
  green  : '\x1b[32m',
  red    : '\x1b[31m',
  yellow : '\x1b[33m',
  blue   : '\x1b[34m',
  cyan   : '\x1b[36m',
  bold   : '\x1b[1m',
  dim    : '\x1b[2m',
};

const ok   = (msg) => `${C.green}✓${C.reset} ${msg}`;
const fail = (msg) => `${C.red}✗${C.reset} ${msg}`;
const warn = (msg) => `${C.yellow}⚠${C.reset} ${msg}`;
const info = (msg) => `${C.blue}ℹ${C.reset} ${msg}`;

// ─── HTTP Helper ──────────────────────────────────────────────────────────────

function request(options, body, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        clearTimeout(timer);
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, body: parsed });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

// ─── Definições dos Testes ────────────────────────────────────────────────────

const API_TESTS = [

  // ── Google Gemini ──────────────────────────────────────────────────────────
  {
    id      : 'gemini',
    group   : 'google',
    name    : 'Google Gemini 2.0 Flash',
    purpose : 'Etapas 1 (prompt), 2 (storyboard), 5 (narration script)',
    envKey  : 'GOOGLE_AI_API_KEY',
    test    : async () => {
      const key = process.env.GOOGLE_AI_API_KEY;
      if (!key) throw new Error('GOOGLE_AI_API_KEY não definida');

      const res = await request({
        hostname: 'generativelanguage.googleapis.com',
        path    : `/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${key}`,
        method  : 'POST',
        headers : { 'Content-Type': 'application/json' },
      }, {
        contents: [{ role: 'user', parts: [{ text: 'Responda apenas: OK' }] }],
        generationConfig: { maxOutputTokens: 10 },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${JSON.stringify(res.body.error)}`);
      const text = res.body.candidates?.[0]?.content?.parts?.[0]?.text;
      return `Resposta: "${text?.trim()}" | Modelo: gemini-2.0-flash-exp`;
    },
  },

  // ── Google Imagen 3 ────────────────────────────────────────────────────────
  {
    id      : 'imagen',
    group   : 'google',
    name    : 'Google Imagen 3 (Vertex AI)',
    purpose : 'Etapa 3 — geração de imagens',
    envKey  : 'GOOGLE_CLOUD_PROJECT_ID + GOOGLE_CLOUD_KEY_JSON',
    test    : async () => {
      const projectId = process.env.GOOGLE_CLOUD_PROJECT_ID;
      if (!projectId) throw new Error('GOOGLE_CLOUD_PROJECT_ID não definido');

      // Verifica se Service Account está configurada
      const hasKeyJson = !!process.env.GOOGLE_CLOUD_KEY_JSON;
      const hasKeyFile = !!process.env.GOOGLE_APPLICATION_CREDENTIALS &&
                          fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS);

      if (!hasKeyJson && !hasKeyFile) {
        throw new Error('GOOGLE_CLOUD_KEY_JSON ou GOOGLE_APPLICATION_CREDENTIALS necessários');
      }

      // Testa via listagem de modelos (sem gerar imagem — economiza quota)
      const { auth } = require('./src/services/google-service');
      const token = await auth.getAccessToken();

      const res = await request({
        hostname: 'us-central1-aiplatform.googleapis.com',
        path    : `/v1/projects/${projectId}/locations/us-central1/publishers/google/models/imagegeneration@006`,
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${token}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      return `Modelo: ${res.body.name?.split('/').pop()} | Projeto: ${projectId}`;
    },
  },

  // ── Google Cloud TTS ───────────────────────────────────────────────────────
  {
    id      : 'google-tts',
    group   : 'google',
    name    : 'Google Cloud Text-to-Speech',
    purpose : 'Etapa 5 — narração neural',
    envKey  : 'GOOGLE_CLOUD_KEY_JSON',
    test    : async () => {
      const { auth } = require('./src/services/google-service');
      const token = await auth.getAccessToken();

      const res = await request({
        hostname: 'texttospeech.googleapis.com',
        path    : '/v1/voices?languageCode=pt-BR',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${token}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const count = res.body.voices?.length || 0;
      const neural2Count = (res.body.voices || []).filter(v => v.name.includes('Neural2')).length;
      return `${count} vozes pt-BR disponíveis (${neural2Count} Neural2)`;
    },
  },

  // ── Google Cloud Vision ────────────────────────────────────────────────────
  {
    id      : 'vision',
    group   : 'google',
    name    : 'Google Cloud Vision API',
    purpose : 'Quality check de imagens geradas',
    envKey  : 'GOOGLE_CLOUD_KEY_JSON',
    test    : async () => {
      const { auth } = require('./src/services/google-service');
      const token = await auth.getAccessToken();

      // Chama com array vazio (só valida auth)
      const res = await request({
        hostname: 'vision.googleapis.com',
        path    : '/v1/images:annotate',
        method  : 'POST',
        headers : { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      }, { requests: [] });

      if (res.status !== 200 && res.status !== 400) throw new Error(`HTTP ${res.status}`);
      return 'Cloud Vision API autenticada e acessível';
    },
  },

  // ── OpenAI GPT ────────────────────────────────────────────────────────────
  {
    id      : 'openai-gpt',
    group   : 'openai',
    name    : 'OpenAI GPT-4o',
    purpose : 'Fallback para etapas 1 e 2',
    envKey  : 'OPENAI_API_KEY',
    test    : async () => {
      const key = process.env.OPENAI_API_KEY;
      if (!key) throw new Error('OPENAI_API_KEY não definida');

      const res = await request({
        hostname: 'api.openai.com',
        path    : '/v1/models/gpt-4o',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${key}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${res.body.error?.message}`);
      return `Modelo: ${res.body.id} | Criado: ${new Date(res.body.created * 1000).toLocaleDateString()}`;
    },
  },

  // ── OpenAI DALL-E ─────────────────────────────────────────────────────────
  {
    id      : 'dalle',
    group   : 'openai',
    name    : 'OpenAI DALL-E 3',
    purpose : 'Fallback para etapa 3 — imagens',
    envKey  : 'OPENAI_API_KEY',
    test    : async () => {
      const key = process.env.OPENAI_API_KEY;
      if (!key) throw new Error('OPENAI_API_KEY não definida');

      // Verifica model list (sem gerar imagem)
      const res = await request({
        hostname: 'api.openai.com',
        path    : '/v1/models',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${key}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const hasDalle3 = res.body.data?.some(m => m.id === 'dall-e-3');
      if (!hasDalle3) throw new Error('DALL-E 3 não disponível nesta conta');
      return 'DALL-E 3 disponível nesta conta OpenAI';
    },
  },

  // ── Anthropic Claude ──────────────────────────────────────────────────────
  {
    id      : 'claude',
    group   : 'anthropic',
    name    : 'Anthropic Claude 3.5 Sonnet',
    purpose : 'Fallback para etapas 1 e 2',
    envKey  : 'ANTHROPIC_API_KEY',
    test    : async () => {
      const key = process.env.ANTHROPIC_API_KEY;
      if (!key) throw new Error('ANTHROPIC_API_KEY não definida');

      const res = await request({
        hostname: 'api.anthropic.com',
        path    : '/v1/messages',
        method  : 'POST',
        headers : {
          'x-api-key'         : key,
          'anthropic-version' : '2023-06-01',
          'Content-Type'      : 'application/json',
        },
      }, {
        model      : 'claude-3-5-sonnet-20241022',
        max_tokens : 10,
        messages   : [{ role: 'user', content: 'Say: OK' }],
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${res.body.error?.message}`);
      return `Modelo: ${res.body.model} | Tokens usados: ${res.body.usage?.output_tokens}`;
    },
  },

  // ── ElevenLabs TTS ────────────────────────────────────────────────────────
  {
    id      : 'elevenlabs',
    group   : 'elevenlabs',
    name    : 'ElevenLabs TTS',
    purpose : 'Etapa 5 — narração expressiva multilíngue',
    envKey  : 'ELEVENLABS_API_KEY',
    test    : async () => {
      const key = process.env.ELEVENLABS_API_KEY;
      if (!key) throw new Error('ELEVENLABS_API_KEY não definida');

      const res = await request({
        hostname: 'api.elevenlabs.io',
        path    : '/v1/voices',
        method  : 'GET',
        headers : { 'xi-api-key': key },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${JSON.stringify(res.body.detail)}`);
      const voiceCount = res.body.voices?.length || 0;
      return `${voiceCount} vozes disponíveis na conta`;
    },
  },

  // ── Stability AI ──────────────────────────────────────────────────────────
  {
    id      : 'stability',
    group   : 'stability',
    name    : 'Stability AI (SDXL)',
    purpose : 'Fallback para etapa 3 — imagens',
    envKey  : 'STABILITY_API_KEY',
    test    : async () => {
      const key = process.env.STABILITY_API_KEY;
      if (!key) throw new Error('STABILITY_API_KEY não definida');

      const res = await request({
        hostname: 'api.stability.ai',
        path    : '/v1/engines/list',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${key}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const sdxlEngines = (res.body || []).filter(e => e.id?.includes('sdxl'));
      return `${sdxlEngines.length} engines SDXL disponíveis`;
    },
  },

  // ── Runway Gen-3 ─────────────────────────────────────────────────────────
  {
    id      : 'runway',
    group   : 'runway',
    name    : 'Runway Gen-3 Turbo',
    purpose : 'Etapa 4 — animação de vídeo',
    envKey  : 'RUNWAY_API_KEY',
    test    : async () => {
      const key = process.env.RUNWAY_API_KEY;
      if (!key) throw new Error('RUNWAY_API_KEY não definida');

      const res = await request({
        hostname: 'api.dev.runwayml.com',
        path    : '/v1/organization',
        method  : 'GET',
        headers : {
          'Authorization': `Bearer ${key}`,
          'X-Runway-Version': '2024-11-06',
        },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      return `Organização: ${res.body.name || 'Conta válida'} | Créditos: ${res.body.creditsBalance ?? 'N/A'}`;
    },
  },

  // ── Mureka Music ──────────────────────────────────────────────────────────
  {
    id      : 'mureka',
    group   : 'mureka',
    name    : 'Mureka (Música Instrumental)',
    purpose : 'Etapa 6 — música de fundo',
    envKey  : 'MUREKA_API_KEY',
    test    : async () => {
      const key = process.env.MUREKA_API_KEY;
      if (!key) throw new Error('MUREKA_API_KEY não definida');

      const res = await request({
        hostname: 'api.mureka.ai',
        path    : '/v1/models',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${key}` },
      });

      if (res.status === 401) throw new Error('API Key inválida');
      if (res.status === 404) return 'API acessível (endpoint de modelos pode variar)';
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      return 'Mureka API acessível e autenticada';
    },
  },

  // ── Replicate ─────────────────────────────────────────────────────────────
  {
    id      : 'replicate',
    group   : 'replicate',
    name    : 'Replicate (Flux, SVD)',
    purpose : 'Fallback para etapas 3 e 4',
    envKey  : 'REPLICATE_API_TOKEN',
    test    : async () => {
      const key = process.env.REPLICATE_API_TOKEN;
      if (!key) throw new Error('REPLICATE_API_TOKEN não definido');

      const res = await request({
        hostname: 'api.replicate.com',
        path    : '/v1/account',
        method  : 'GET',
        headers : { 'Authorization': `Token ${key}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${res.body.detail}`);
      return `Conta: ${res.body.username} | Tipo: ${res.body.type}`;
    },
  },

  // ── HuggingFace ───────────────────────────────────────────────────────────
  {
    id      : 'huggingface',
    group   : 'huggingface',
    name    : 'HuggingFace Inference API',
    purpose : 'Fallback gratuito para etapa 3',
    envKey  : 'HUGGINGFACE_API_TOKEN',
    test    : async () => {
      const key = process.env.HUGGINGFACE_API_TOKEN;
      if (!key) throw new Error('HUGGINGFACE_API_TOKEN não definido');

      const res = await request({
        hostname: 'huggingface.co',
        path    : '/api/whoami-v2',
        method  : 'GET',
        headers : { 'Authorization': `Bearer ${key}` },
      });

      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      return `Usuário: ${res.body.name} | Tipo: ${res.body.type}`;
    },
  },

  // ── FFmpeg (local) ────────────────────────────────────────────────────────
  {
    id      : 'ffmpeg',
    group   : 'local',
    name    : 'FFmpeg (compilação local)',
    purpose : 'Etapa 7 — compilação do vídeo final',
    envKey  : 'N/A (instalação local)',
    test    : async () => {
      const { execSync } = require('child_process');
      try {
        const version = execSync('ffmpeg -version 2>&1', { encoding: 'utf8' }).split('\n')[0];
        const ffprobe = execSync('ffprobe -version 2>&1', { encoding: 'utf8' }).split('\n')[0];
        return `${version} | ffprobe: ${ffprobe.includes('version') ? 'disponível' : 'não encontrado'}`;
      } catch {
        throw new Error('FFmpeg não encontrado. Instale: https://ffmpeg.org/download.html');
      }
    },
  },
];

// ─── Runner ───────────────────────────────────────────────────────────────────

/**
 * Executa testes e retorna resultados estruturados
 * @param {string[]} filter — lista de IDs ou groups para filtrar (vazio = todos)
 */
async function runTests(filter = []) {
  const tests = filter.length
    ? API_TESTS.filter(t => filter.some(f => t.id.includes(f) || t.group.includes(f)))
    : API_TESTS;

  const results = {};

  for (const testDef of tests) {
    process.stdout.write(`  Testando ${C.bold}${testDef.name}${C.reset}... `);
    const start = Date.now();
    try {
      const detail = await testDef.test();
      const elapsed = Date.now() - start;
      results[testDef.id] = { status: 'ok', detail, elapsed };
      console.log(ok(`${elapsed}ms — ${detail}`));
    } catch (err) {
      const elapsed = Date.now() - start;
      results[testDef.id] = { status: 'error', error: err.message, elapsed };
      console.log(fail(`${err.message}`));
    }
  }

  return results;
}

/**
 * Formata relatório final
 */
function printReport(results) {
  const entries = Object.entries(results);
  const passed  = entries.filter(([, r]) => r.status === 'ok').length;
  const failed  = entries.filter(([, r]) => r.status === 'error').length;

  console.log('\n' + '─'.repeat(60));
  console.log(`${C.bold}Resultado: ${C.green}${passed} OK${C.reset} | ${C.red}${failed} falhou${C.reset} | Total: ${entries.length}`);
  console.log('─'.repeat(60));

  if (failed > 0) {
    console.log(`\n${C.yellow}APIs com falha (configure no .env):${C.reset}`);
    for (const testDef of API_TESTS) {
      const r = results[testDef.id];
      if (r?.status === 'error') {
        console.log(`  ${fail(testDef.name)}: ${C.dim}${r.error}${C.reset}`);
        console.log(`  ${info('Chave necessária:')} ${C.cyan}${testDef.envKey}${C.reset}`);
      }
    }
  }

  // Determina capacidades disponíveis
  const capabilities = {
    'Expansão de Prompt' : results.gemini?.status === 'ok' || results['openai-gpt']?.status === 'ok' || results.claude?.status === 'ok',
    'Storyboard'         : results.gemini?.status === 'ok' || results['openai-gpt']?.status === 'ok',
    'Geração de Imagens' : results.imagen?.status === 'ok' || results.dalle?.status === 'ok' || results.stability?.status === 'ok',
    'Animação'           : results.runway?.status === 'ok',
    'Narração'           : results['google-tts']?.status === 'ok' || results.elevenlabs?.status === 'ok',
    'Música'             : results.mureka?.status === 'ok',
    'Compilação'         : results.ffmpeg?.status === 'ok',
  };

  console.log(`\n${C.bold}Capacidades disponíveis:${C.reset}`);
  for (const [cap, available] of Object.entries(capabilities)) {
    console.log(`  ${available ? ok(cap) : warn(cap + ' (API não configurada)')}`);
  }

  const canRun = capabilities['Expansão de Prompt'] &&
                 capabilities['Storyboard'] &&
                 capabilities['Geração de Imagens'] &&
                 capabilities['Compilação'];

  console.log('\n' + '─'.repeat(60));
  if (canRun) {
    console.log(`${C.green}${C.bold}✓ Sistema pronto para execução mínima de vídeo!${C.reset}`);
  } else {
    console.log(`${C.red}${C.bold}✗ Configure as APIs obrigatórias antes de executar.${C.reset}`);
    console.log(`  ${info('Veja docs/SETUP_APIS.md para instruções detalhadas.')}`);
  }
  console.log('─'.repeat(60) + '\n');

  return { passed, failed, canRun, capabilities };
}

// ─── Entry point CLI ─────────────────────────────────────────────────────────

if (require.main === module) {
  const filter = process.argv.slice(2);

  console.log(`\n${C.bold}${C.blue}VideoForge AI — API Test Suite${C.reset}`);
  console.log(`${C.dim}${new Date().toLocaleString()}${C.reset}\n`);

  if (filter.length) {
    console.log(info(`Filtrando por: ${filter.join(', ')}\n`));
  } else {
    console.log(info(`Testando ${API_TESTS.length} APIs configuradas...\n`));
  }

  runTests(filter)
    .then(results => {
      printReport(results);
      const anyFailed = Object.values(results).some(r => r.status === 'error');
      process.exit(anyFailed ? 1 : 0);
    })
    .catch(err => {
      console.error(fail('Erro inesperado no test suite:'), err);
      process.exit(2);
    });
}

module.exports = { runTests, printReport, API_TESTS };
