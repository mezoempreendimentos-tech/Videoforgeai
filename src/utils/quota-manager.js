/**
 * VideoForge AI — Quota Manager
 * ================================
 * Rastreia e controla uso de quotas por API.
 * Persiste contadores em data/quota-usage.json.
 *
 * Limites configuráveis por API:
 *   - Requests por minuto / hora / dia
 *   - Custo estimado por chamada
 *   - Alertas quando atingir % do limite
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { logger } = require('./logger');

const QUOTA_FILE = path.join(__dirname, '../../data/quota-usage.json');

// ─── Limites padrão por API (configuráveis via QUOTA_* env vars) ─────────────

const DEFAULT_QUOTAS = {
  'google-gemini' : { rpm: 60,    rpd: 1500,  costPerCall: 0.0001,  currency: 'USD' },
  'google-imagen' : { rpm: 10,    rpd: 200,   costPerCall: 0.020,   currency: 'USD' },
  'google-tts'    : { rpm: 100,   rpd: 5000,  costPerCall: 0.000016,currency: 'USD' }, // por char
  'google-vision' : { rpm: 300,   rpd: 20000, costPerCall: 0.0015,  currency: 'USD' },
  'openai-gpt'    : { rpm: 500,   rpd: 10000, costPerCall: 0.005,   currency: 'USD' },
  'openai-dalle'  : { rpm: 5,     rpd: 100,   costPerCall: 0.040,   currency: 'USD' },
  'openai-tts'    : { rpm: 50,    rpd: 1000,  costPerCall: 0.015,   currency: 'USD' },
  'anthropic'     : { rpm: 50,    rpd: 2000,  costPerCall: 0.003,   currency: 'USD' },
  'elevenlabs'    : { rpm: 20,    rpd: 100,   costPerCall: 0.30,    currency: 'USD' }, // por 1k chars
  'stability-ai'  : { rpm: 30,    rpd: 300,   costPerCall: 0.020,   currency: 'USD' },
  'runway'        : { rpm: 5,     rpd: 50,    costPerCall: 0.50,    currency: 'USD' }, // por 5s
  'mureka'        : { rpm: 5,     rpd: 20,    costPerCall: 0.05,    currency: 'USD' },
  'replicate'     : { rpm: 100,   rpd: 5000,  costPerCall: 0.003,   currency: 'USD' },
  'huggingface'   : { rpm: 1000,  rpd: 30000, costPerCall: 0.000,   currency: 'USD' }, // gratuito
};

// ─── QuotaManager ─────────────────────────────────────────────────────────────

class QuotaManager {
  constructor() {
    this.data = this._load();
    this._windows = new Map(); // api → [timestamps] para sliding window
  }

  _load() {
    try {
      if (fs.existsSync(QUOTA_FILE)) {
        return JSON.parse(fs.readFileSync(QUOTA_FILE, 'utf8'));
      }
    } catch {}
    return { apis: {}, lastReset: {} };
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(QUOTA_FILE), { recursive: true });
      fs.writeFileSync(QUOTA_FILE, JSON.stringify(this.data, null, 2));
    } catch (err) {
      logger.warn('[Quota] Falha ao salvar quota-usage.json:', err.message);
    }
  }

  _getApiData(apiId) {
    if (!this.data.apis[apiId]) {
      this.data.apis[apiId] = {
        callsToday   : 0,
        callsThisHour: 0,
        totalCalls   : 0,
        totalCostUSD : 0,
        errors       : 0,
        lastCallAt   : null,
        lastResetDay : new Date().toDateString(),
        lastResetHour: new Date().getHours(),
        history      : [], // últimos 100 registros
      };
    }

    const d = this.data.apis[apiId];

    // Reset diário
    if (d.lastResetDay !== new Date().toDateString()) {
      d.callsToday    = 0;
      d.lastResetDay  = new Date().toDateString();
    }

    // Reset horário
    if (d.lastResetHour !== new Date().getHours()) {
      d.callsThisHour  = 0;
      d.lastResetHour  = new Date().getHours();
    }

    return d;
  }

  /**
   * Verifica se pode fazer uma chamada para a API
   * @returns {{ allowed: boolean, reason?: string, waitMs?: number }}
   */
  checkQuota(apiId) {
    const quota = DEFAULT_QUOTAS[apiId];
    if (!quota) return { allowed: true }; // API sem quota definida

    const d = this._getApiData(apiId);

    // Verifica RPM com sliding window
    const now = Date.now();
    if (!this._windows.has(apiId)) this._windows.set(apiId, []);
    const window = this._windows.get(apiId);

    // Remove timestamps mais velhos que 1 minuto
    const cutoff = now - 60000;
    while (window.length > 0 && window[0] < cutoff) window.shift();

    if (window.length >= quota.rpm) {
      const oldestInWindow = window[0];
      const waitMs = (oldestInWindow + 60000) - now;
      return {
        allowed : false,
        reason  : `Rate limit: ${quota.rpm} rpm para ${apiId}`,
        waitMs  : Math.max(100, waitMs),
      };
    }

    // Verifica RPD
    if (d.callsToday >= quota.rpd) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);
      return {
        allowed : false,
        reason  : `Daily limit: ${quota.rpd} calls/day para ${apiId}`,
        waitMs  : tomorrow.getTime() - now,
      };
    }

    return { allowed: true };
  }

  /**
   * Registra uma chamada bem-sucedida
   */
  recordCall(apiId, meta = {}) {
    const d     = this._getApiData(apiId);
    const quota = DEFAULT_QUOTAS[apiId] || {};
    const cost  = meta.cost || quota.costPerCall || 0;
    const now   = Date.now();

    d.callsToday++;
    d.callsThisHour++;
    d.totalCalls++;
    d.totalCostUSD += cost;
    d.lastCallAt   = new Date().toISOString();

    // Sliding window
    const window = this._windows.get(apiId) || [];
    window.push(now);
    this._windows.set(apiId, window);

    // Histórico (últimos 100)
    d.history.push({ ts: new Date().toISOString(), cost, ...meta });
    if (d.history.length > 100) d.history.shift();

    // Alerta de quota
    const pctDay = (d.callsToday / (quota.rpd || 1)) * 100;
    if (pctDay >= 80 && pctDay < 85) {
      logger.warn(`[Quota] ${apiId}: ${pctDay.toFixed(0)}% da quota diária usada (${d.callsToday}/${quota.rpd})`);
    }

    this._save();
  }

  /**
   * Registra erro de API
   */
  recordError(apiId, errCode) {
    const d = this._getApiData(apiId);
    d.errors++;
    this._save();
  }

  /**
   * Retorna status de quota de uma ou todas as APIs
   */
  getStatus(apiId) {
    if (apiId) {
      const d     = this._getApiData(apiId);
      const quota = DEFAULT_QUOTAS[apiId] || {};
      return {
        apiId,
        callsToday     : d.callsToday,
        callsThisHour  : d.callsThisHour,
        totalCalls     : d.totalCalls,
        totalCostUSD   : d.totalCostUSD.toFixed(4),
        rpmRemaining   : Math.max(0, (quota.rpm || 999) - (this._windows.get(apiId)?.length || 0)),
        rpdRemaining   : Math.max(0, (quota.rpd || 999) - d.callsToday),
        percentDayUsed : quota.rpd ? ((d.callsToday / quota.rpd) * 100).toFixed(1) : 0,
        lastCallAt     : d.lastCallAt,
        errors         : d.errors,
      };
    }

    // Todas as APIs
    const statuses = {};
    for (const id of Object.keys(DEFAULT_QUOTAS)) {
      statuses[id] = this.getStatus(id);
    }
    return statuses;
  }

  /**
   * Estima custo total de um projeto
   * @param {object} projectConfig — { numScenes, duration, audioOptions, animationType }
   */
  estimateProjectCost(projectConfig, selectedApis = {}) {
    const { numScenes, duration, audioOptions = [], animationType } = projectConfig;
    const estimate = [];
    let totalUSD = 0;

    // Prompt expansion + storyboard: 2 calls Gemini
    const textApi = selectedApis.step1 || 'google-gemini';
    const textCost = (DEFAULT_QUOTAS[textApi]?.costPerCall || 0) * 3; // 3 chamadas texto
    estimate.push({ step: 'Texto (prompt + storyboard + script)', api: textApi, cost: textCost });
    totalUSD += textCost;

    // Imagens: 1 call por cena
    const imgApi  = selectedApis.step3 || 'google-imagen';
    const imgCost = (DEFAULT_QUOTAS[imgApi]?.costPerCall || 0) * numScenes;
    estimate.push({ step: `Imagens (${numScenes} cenas)`, api: imgApi, cost: imgCost });
    totalUSD += imgCost;

    // Animação
    if (animationType === 'dynamic') {
      const animApi  = selectedApis.step4 || 'runway';
      const animCost = (DEFAULT_QUOTAS[animApi]?.costPerCall || 0) * numScenes;
      estimate.push({ step: `Animação (${numScenes} cenas)`, api: animApi, cost: animCost });
      totalUSD += animCost;
    }

    // Narração
    if (audioOptions.includes('narration')) {
      const ttsApi  = selectedApis.step5 || 'google-tts';
      const ttsCost = (DEFAULT_QUOTAS[ttsApi]?.costPerCall || 0) * duration; // por segundo approx
      estimate.push({ step: 'Narração TTS', api: ttsApi, cost: ttsCost });
      totalUSD += ttsCost;
    }

    // Música
    if (audioOptions.includes('music')) {
      const musicApi  = selectedApis.step6 || 'mureka';
      const musicCost = DEFAULT_QUOTAS[musicApi]?.costPerCall || 0;
      estimate.push({ step: 'Música instrumental', api: musicApi, cost: musicCost });
      totalUSD += musicCost;
    }

    return {
      breakdown: estimate.map(e => ({ ...e, cost: `$${e.cost.toFixed(4)}` })),
      totalUSD : totalUSD.toFixed(4),
      totalBRL : (totalUSD * 5.0).toFixed(2), // Aproximado
    };
  }
}

module.exports = new QuotaManager();
