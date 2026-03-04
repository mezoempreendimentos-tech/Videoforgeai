/**
 * VideoForge AI — API Test Route
 * =================================
 * Rotas que testam conexão com APIs externas em tempo real.
 * Usadas pela interface auth.html quando o usuário clica em "Testar".
 *
 * POST /api/test-api/:apiId
 * Body: { value?, project?, json?, orgId? }
 * Returns: { ok: boolean, detail?: string, error?: string }
 */

'use strict';

const express = require('express');
const https   = require('https');
const router  = express.Router();
const { logger } = require('../utils/logger');

// ─── HTTP Helper ──────────────────────────────────────────────────────────────

function req(options, body, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout após ' + timeoutMs + 'ms')), timeoutMs);
    const request = https.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        clearTimeout(timer);
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    request.on('error', e => { clearTimeout(timer); reject(e); });
    if (body) request.write(typeof body === 'string' ? body : JSON.stringify(body));
    request.end();
  });
}

// ─── Test Handlers ────────────────────────────────────────────────────────────

const testers = {

  async gemini({ value: key }) {
    if (!key) throw new Error('API Key do Gemini não fornecida');
    const r = await req({
      hostname: 'generativelanguage.googleapis.com',
      path    : `/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${key}`,
      method  : 'POST',
      headers : { 'Content-Type': 'application/json' },
    }, {
      contents           : [{ role: 'user', parts: [{ text: 'Reply: OK' }] }],
      generationConfig   : { maxOutputTokens: 5 },
    });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.body?.error?.message || 'Chave inválida'}`);
    return `Modelo: gemini-2.0-flash-exp — resposta OK (${r.body.candidates?.[0]?.content?.parts?.[0]?.text?.trim()})`;
  },

  async 'google-cloud'({ project, region = 'us-central1', json: saJson }) {
    if (!project) throw new Error('Project ID não fornecido');
    if (!saJson)  throw new Error('Service Account JSON não fornecido');

    let sa;
    try { sa = JSON.parse(saJson); }
    catch { throw new Error('Service Account JSON inválido'); }

    // Troca JWT por access token
    const crypto    = require('crypto');
    const now       = Math.floor(Date.now() / 1000);
    const header    = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload   = Buffer.from(JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now, exp: now + 300,
    })).toString('base64url');
    const sigInput  = `${header}.${payload}`;
    const sign      = crypto.createSign('RSA-SHA256');
    sign.update(sigInput);
    const signature = sign.sign(sa.private_key).toString('base64url');
    const jwt       = `${sigInput}.${signature}`;

    const tokenBody = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`;
    const tokenRes  = await req({
      hostname: 'oauth2.googleapis.com',
      path    : '/token',
      method  : 'POST',
      headers : { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(tokenBody) },
    }, tokenBody);

    if (!tokenRes.body.access_token) throw new Error('Falha ao obter token: ' + JSON.stringify(tokenRes.body));
    const token = tokenRes.body.access_token;

    // Testa Vertex AI (Imagen)
    const vertexRes = await req({
      hostname: `${region}-aiplatform.googleapis.com`,
      path    : `/v1/projects/${project}/locations/${region}/publishers/google/models/imagegeneration@006`,
      method  : 'GET',
      headers : { 'Authorization': `Bearer ${token}` },
    });

    if (vertexRes.status !== 200) throw new Error(`Vertex AI HTTP ${vertexRes.status} — verifique as permissões do Service Account`);
    return `Service Account OK · Proyecto: ${project} · Imagen 3: acessível`;
  },

  async openai({ value: key, orgId }) {
    if (!key) throw new Error('OpenAI API Key não fornecida');
    const headers = { 'Authorization': `Bearer ${key}` };
    if (orgId) headers['OpenAI-Organization'] = orgId;
    const r = await req({ hostname: 'api.openai.com', path: '/v1/models/gpt-4o', method: 'GET', headers });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.body?.error?.message}`);
    return `GPT-4o disponível · Org: ${orgId || 'padrão'}`;
  },

  async anthropic({ value: key }) {
    if (!key) throw new Error('Anthropic API Key não fornecida');
    const r = await req({
      hostname: 'api.anthropic.com',
      path    : '/v1/messages',
      method  : 'POST',
      headers : { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
    }, { model: 'claude-3-5-sonnet-20241022', max_tokens: 5, messages: [{ role: 'user', content: 'OK' }] });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.body?.error?.message}`);
    return `Claude 3.5 Sonnet · Tokens usados: ${r.body.usage?.output_tokens}`;
  },

  async elevenlabs({ value: key }) {
    if (!key) throw new Error('ElevenLabs API Key não fornecida');
    const r = await req({ hostname: 'api.elevenlabs.io', path: '/v1/voices', method: 'GET', headers: { 'xi-api-key': key } });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return `${r.body.voices?.length || 0} vozes disponíveis`;
  },

  async runway({ value: key }) {
    if (!key) throw new Error('Runway API Key não fornecida');
    const r = await req({
      hostname: 'api.dev.runwayml.com',
      path    : '/v1/organization',
      method  : 'GET',
      headers : { 'Authorization': `Bearer ${key}`, 'X-Runway-Version': '2024-11-06' },
    });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return `Org: ${r.body.name || 'válida'} · Créditos: ${r.body.creditsBalance ?? 'N/A'}`;
  },

  async mureka({ value: key }) {
    if (!key) throw new Error('Mureka API Key não fornecida');
    const r = await req({ hostname: 'api.mureka.ai', path: '/v1/models', method: 'GET', headers: { 'Authorization': `Bearer ${key}` } });
    if (r.status === 401) throw new Error('API Key inválida');
    return 'Mureka API acessível e autenticada';
  },

  async stability({ value: key }) {
    if (!key) throw new Error('Stability AI API Key não fornecida');
    const r = await req({ hostname: 'api.stability.ai', path: '/v1/engines/list', method: 'GET', headers: { 'Authorization': `Bearer ${key}` } });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const engines = (r.body || []).filter(e => e.id?.includes('sdxl'));
    return `${engines.length} engines SDXL disponíveis`;
  },

  async replicate({ value: key }) {
    if (!key) throw new Error('Replicate token não fornecido');
    const r = await req({ hostname: 'api.replicate.com', path: '/v1/account', method: 'GET', headers: { 'Authorization': `Token ${key}` } });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}: ${r.body?.detail}`);
    return `Conta: ${r.body.username} (${r.body.type})`;
  },

  async ffmpeg() {
    const { execSync } = require('child_process');
    const v = execSync('ffmpeg -version 2>&1', { encoding: 'utf8' }).split('\n')[0];
    return v.includes('version') ? v : 'FFmpeg disponível';
  },
};

// ─── Route Handler ────────────────────────────────────────────────────────────

router.post('/:apiId', async (req, res) => {
  const { apiId }  = req.params;
  const testerFn   = testers[apiId];

  if (!testerFn) {
    return res.status(404).json({ ok: false, error: `API "${apiId}" não reconhecida` });
  }

  try {
    logger.info(`[API Test] Testando ${apiId}`);
    const detail = await testerFn(req.body || {});
    logger.info(`[API Test] ${apiId}: OK — ${detail}`);
    res.json({ ok: true, detail, apiId });
  } catch (err) {
    logger.warn(`[API Test] ${apiId}: falhou — ${err.message}`);
    res.status(400).json({ ok: false, error: err.message, apiId });
  }
});

module.exports = router;
