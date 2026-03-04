/**
 * VideoForge AI — API Selector
 * ==============================
 * Sistema de seleção inteligente de APIs por tarefa.
 *
 * Funcionalidades:
 *   - Catálogo completo de APIs com metadados (custo, velocidade, qualidade)
 *   - Type guards por tarefa (NUNCA sugere API incompatível)
 *   - Renderização de modal de seleção com badges visuais
 *   - Integração com WorkflowClient para atualizações em tempo real
 *   - Cache de status de APIs (online/offline/degraded)
 *
 * Dependências: ui-components.js, workflow-client.js
 */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// CATÁLOGO DE APIs
// ─────────────────────────────────────────────────────────────────────────────

const API_CATALOG = {
  // ── TEXTO / LLM ────────────────────────────────────────────────────────────
  'gemini-2.0': {
    id: 'gemini-2.0',
    name: 'Gemini 2.0 Flash',
    provider: 'Google',
    providerLogo: '🔵',
    type: 'text',
    capabilities: ['text', 'storyboard', 'research'],
    costPer1k: 0.00015,
    costUnit: 'tokens',
    costLabel: '$0.00015 / 1k tokens',
    speed: 'fast',       // fast | medium | slow
    quality: 'high',     // high | very-high | best
    reliability: 98,     // %
    contextWindow: '1M tokens',
    notes: 'Maior janela de contexto disponível. Ideal para storyboards longos.',
    docsUrl: 'https://ai.google.dev/gemini-api',
    category: 'Texto / LLM',
    free_tier: true
  },
  'gemini-1.5-pro': {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    provider: 'Google',
    providerLogo: '🔵',
    type: 'text',
    capabilities: ['text', 'storyboard', 'research'],
    costPer1k: 0.00125,
    costUnit: 'tokens',
    costLabel: '$0.00125 / 1k tokens',
    speed: 'medium',
    quality: 'best',
    reliability: 97,
    contextWindow: '2M tokens',
    notes: 'Melhor qualidade narrativa da família Gemini.',
    docsUrl: 'https://ai.google.dev/gemini-api',
    category: 'Texto / LLM',
    free_tier: false
  },
  'gpt-4o': {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    providerLogo: '⚫',
    type: 'text',
    capabilities: ['text', 'storyboard', 'research'],
    costPer1k: 0.005,
    costUnit: 'tokens',
    costLabel: '$0.005 / 1k tokens',
    speed: 'medium',
    quality: 'best',
    reliability: 99,
    contextWindow: '128k tokens',
    notes: 'Excelente raciocínio criativo e consistência narrativa.',
    docsUrl: 'https://platform.openai.com/docs',
    category: 'Texto / LLM',
    free_tier: false
  },
  'claude-3.5-sonnet': {
    id: 'claude-3.5-sonnet',
    name: 'Claude 3.5 Sonnet',
    provider: 'Anthropic',
    providerLogo: '🟠',
    type: 'text',
    capabilities: ['text', 'storyboard', 'research'],
    costPer1k: 0.003,
    costUnit: 'tokens',
    costLabel: '$0.003 / 1k tokens',
    speed: 'fast',
    quality: 'best',
    reliability: 98,
    contextWindow: '200k tokens',
    notes: 'Superior em coerência e escrita criativa detalhada.',
    docsUrl: 'https://docs.anthropic.com',
    category: 'Texto / LLM',
    free_tier: false
  },
  'perplexity-sonar': {
    id: 'perplexity-sonar',
    name: 'Perplexity Sonar',
    provider: 'Perplexity',
    providerLogo: '🟣',
    type: 'text',
    capabilities: ['text', 'research'],
    costPer1k: 0.001,
    costUnit: 'tokens',
    costLabel: '$0.001 / 1k tokens',
    speed: 'fast',
    quality: 'high',
    reliability: 95,
    contextWindow: '128k tokens',
    notes: 'Acesso à web em tempo real. Útil para pesquisa de contexto.',
    docsUrl: 'https://docs.perplexity.ai',
    category: 'Texto / LLM',
    free_tier: false
  },

  // ── GERAÇÃO DE IMAGENS ─────────────────────────────────────────────────────
  'imagen-3': {
    id: 'imagen-3',
    name: 'Imagen 3',
    provider: 'Google',
    providerLogo: '🔵',
    type: 'image',
    capabilities: ['image'],
    costPer1k: 0.04,
    costUnit: 'imagem',
    costLabel: '$0.04 / imagem',
    speed: 'medium',
    quality: 'best',
    reliability: 96,
    resolution: 'Até 1024×1024',
    notes: 'Fidelidade fotorrealista excepcional. Melhor custo-benefício para imagens.',
    docsUrl: 'https://cloud.google.com/vertex-ai/docs/generative-ai/image/generate-images',
    category: 'Geração de Imagens',
    free_tier: false
  },
  'dall-e-3': {
    id: 'dall-e-3',
    name: 'DALL-E 3',
    provider: 'OpenAI',
    providerLogo: '⚫',
    type: 'image',
    capabilities: ['image'],
    costPer1k: 0.04,
    costUnit: 'imagem',
    costLabel: '$0.04 / imagem (1024px)',
    speed: 'medium',
    quality: 'best',
    reliability: 99,
    resolution: '1024×1024 / 1792×1024',
    notes: 'Alta fidelidade a prompts complexos. Revisions internas automáticas.',
    docsUrl: 'https://platform.openai.com/docs/guides/images',
    category: 'Geração de Imagens',
    free_tier: false
  },
  'stable-diffusion-xl': {
    id: 'stable-diffusion-xl',
    name: 'Stable Diffusion XL',
    provider: 'Stability AI',
    providerLogo: '🟤',
    type: 'image',
    capabilities: ['image'],
    costPer1k: 0.008,
    costUnit: 'imagem',
    costLabel: '$0.008 / imagem',
    speed: 'fast',
    quality: 'high',
    reliability: 94,
    resolution: '1024×1024',
    notes: 'Opção econômica com excelente customização de estilo.',
    docsUrl: 'https://platform.stability.ai/docs/api-reference',
    category: 'Geração de Imagens',
    free_tier: false
  },
  'flux-replicate': {
    id: 'flux-replicate',
    name: 'Flux 1.1 Pro (Replicate)',
    provider: 'Replicate',
    providerLogo: '🟡',
    type: 'image',
    capabilities: ['image'],
    costPer1k: 0.04,
    costUnit: 'imagem',
    costLabel: '$0.04 / imagem',
    speed: 'medium',
    quality: 'best',
    reliability: 93,
    resolution: 'Até 2048×2048',
    notes: 'Modelo Flux mais recente. Qualidade excepcional em texturas e rostos.',
    docsUrl: 'https://replicate.com/black-forest-labs/flux-1.1-pro',
    category: 'Geração de Imagens',
    free_tier: false
  },
  'huggingface-sdxl': {
    id: 'huggingface-sdxl',
    name: 'SDXL (HuggingFace)',
    provider: 'HuggingFace',
    providerLogo: '🤗',
    type: 'image',
    capabilities: ['image'],
    costPer1k: 0,
    costUnit: 'imagem',
    costLabel: 'Gratuito (com limites)',
    speed: 'slow',
    quality: 'high',
    reliability: 85,
    resolution: '1024×1024',
    notes: 'Opção gratuita. Latência maior (cold starts). Bom para testes.',
    docsUrl: 'https://huggingface.co/docs/inference-endpoints',
    category: 'Geração de Imagens',
    free_tier: true
  },

  // ── ANIMAÇÃO DE VÍDEO ──────────────────────────────────────────────────────
  'runway-gen3': {
    id: 'runway-gen3',
    name: 'Runway Gen-3 Turbo',
    provider: 'Runway',
    providerLogo: '⚡',
    type: 'video',
    capabilities: ['animation'],
    costPer1k: 0.05,
    costUnit: 'seg',
    costLabel: '$0.05 / segundo de vídeo',
    speed: 'medium',
    quality: 'best',
    reliability: 95,
    maxDuration: '10s',
    notes: 'Referência do mercado para image-to-video. Movimentos cinematográficos.',
    docsUrl: 'https://docs.dev.runwayml.com',
    category: 'Animação de Vídeo',
    free_tier: false
  },
  'pika-labs': {
    id: 'pika-labs',
    name: 'Pika 2.1',
    provider: 'Pika Labs',
    providerLogo: '🌸',
    type: 'video',
    capabilities: ['animation'],
    costPer1k: 0.08,
    costUnit: 'geração',
    costLabel: '$0.08 / geração',
    speed: 'medium',
    quality: 'high',
    reliability: 92,
    maxDuration: '5s',
    notes: 'Excelente para animações com personagens e efeitos estilizados.',
    docsUrl: 'https://pika.art/api',
    category: 'Animação de Vídeo',
    free_tier: false
  },
  'stability-svd': {
    id: 'stability-svd',
    name: 'Stable Video Diffusion',
    provider: 'Stability AI',
    providerLogo: '🟤',
    type: 'video',
    capabilities: ['animation'],
    costPer1k: 0.03,
    costUnit: 'geração',
    costLabel: '$0.03 / geração',
    speed: 'fast',
    quality: 'high',
    reliability: 90,
    maxDuration: '4s',
    notes: 'Opção econômica. Melhor para loops e fundos animados.',
    docsUrl: 'https://platform.stability.ai',
    category: 'Animação de Vídeo',
    free_tier: false
  },

  // ── TEXT-TO-SPEECH ─────────────────────────────────────────────────────────
  'elevenlabs': {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    provider: 'ElevenLabs',
    providerLogo: '🎙️',
    type: 'tts',
    capabilities: ['narration'],
    costPer1k: 0.30,
    costUnit: 'chars',
    costLabel: '$0.30 / 1k caracteres',
    speed: 'fast',
    quality: 'best',
    reliability: 98,
    voices: '3000+ vozes, 29 idiomas',
    notes: 'Referência em naturalidade de voz. Multilíngue expressivo.',
    docsUrl: 'https://docs.elevenlabs.io',
    category: 'Text-to-Speech',
    free_tier: true
  },
  'google-tts': {
    id: 'google-tts',
    name: 'Google Cloud TTS',
    provider: 'Google',
    providerLogo: '🔵',
    type: 'tts',
    capabilities: ['narration'],
    costPer1k: 0.016,
    costUnit: 'chars',
    costLabel: '$0.016 / 1k caracteres',
    speed: 'very-fast',
    quality: 'high',
    reliability: 99,
    voices: '380+ vozes, 50+ idiomas',
    notes: 'Excelente para pt-BR (Wavenet). Muito econômico.',
    docsUrl: 'https://cloud.google.com/text-to-speech/docs',
    category: 'Text-to-Speech',
    free_tier: true
  },
  'openai-tts': {
    id: 'openai-tts',
    name: 'OpenAI TTS',
    provider: 'OpenAI',
    providerLogo: '⚫',
    type: 'tts',
    capabilities: ['narration'],
    costPer1k: 0.015,
    costUnit: 'chars',
    costLabel: '$0.015 / 1k caracteres',
    speed: 'fast',
    quality: 'high',
    reliability: 99,
    voices: '6 vozes (alloy, echo, fable, onyx, nova, shimmer)',
    notes: 'Vozes neutras e profissionais. Ótimo para narrações documentais.',
    docsUrl: 'https://platform.openai.com/docs/guides/text-to-speech',
    category: 'Text-to-Speech',
    free_tier: false
  },

  // ── MÚSICA ─────────────────────────────────────────────────────────────────
  'mureka': {
    id: 'mureka',
    name: 'Mureka',
    provider: 'Mureka',
    providerLogo: '🎵',
    type: 'music',
    capabilities: ['music'],
    costPer1k: 0.10,
    costUnit: 'faixa',
    costLabel: '$0.10 / faixa gerada',
    speed: 'medium',
    quality: 'best',
    reliability: 92,
    maxDuration: '4 min',
    notes: 'Especializado em música instrumental. Extensões infinitas para longas-metragens.',
    docsUrl: 'https://mureka.ai/api',
    category: 'Música Instrumental',
    free_tier: false
  },
  'udio': {
    id: 'udio',
    name: 'Udio',
    provider: 'Udio',
    providerLogo: '🎶',
    type: 'music',
    capabilities: ['music'],
    costPer1k: 0.08,
    costUnit: 'geração',
    costLabel: '$0.08 / geração (32s)',
    speed: 'medium',
    quality: 'high',
    reliability: 88,
    maxDuration: '32s (extensível)',
    notes: 'Ótimo para trilhas experimentais e gêneros variados.',
    docsUrl: 'https://www.udio.com/api',
    category: 'Música Instrumental',
    free_tier: false
  },
  'stability-audio': {
    id: 'stability-audio',
    name: 'Stability Audio',
    provider: 'Stability AI',
    providerLogo: '🟤',
    type: 'music',
    capabilities: ['music'],
    costPer1k: 0.05,
    costUnit: 'geração',
    costLabel: '$0.05 / geração',
    speed: 'fast',
    quality: 'high',
    reliability: 90,
    maxDuration: '3 min',
    notes: 'Baseado em Stable Audio 2.0. Boa qualidade para trilhas ambientes.',
    docsUrl: 'https://platform.stability.ai/docs/api-reference#tag/Generate/Audio',
    category: 'Música Instrumental',
    free_tier: false
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// TYPE GUARDS — MAPEAMENTO TAREFA → APIs PERMITIDAS
// ─────────────────────────────────────────────────────────────────────────────

const TASK_TYPE_MAP = {
  1: { // Processamento do Prompt
    allowed: ['text'],
    priority: ['gemini-2.0', 'claude-3.5-sonnet', 'gpt-4o', 'gemini-1.5-pro', 'perplexity-sonar'],
    forbidden: ['image', 'video', 'tts', 'music'],
    label: 'Processamento do Prompt',
    rationale: 'Esta etapa requer um LLM para expandir o prompt criativo.'
  },
  2: { // Geração do Storyboard
    allowed: ['text'],
    priority: ['gemini-2.0', 'claude-3.5-sonnet', 'gpt-4o', 'gemini-1.5-pro'],
    forbidden: ['image', 'video', 'tts', 'music'],
    label: 'Geração do Storyboard',
    rationale: 'Storyboard requer um LLM com grande janela de contexto.'
  },
  3: { // Geração de Imagens
    allowed: ['image'],
    priority: ['imagen-3', 'dall-e-3', 'flux-replicate', 'stable-diffusion-xl', 'huggingface-sdxl'],
    forbidden: ['text', 'video', 'tts', 'music'],
    label: 'Geração de Imagens',
    rationale: 'Apenas APIs de geração de imagem são compatíveis com esta etapa.'
  },
  4: { // Animação
    allowed: ['video'],
    priority: ['runway-gen3', 'pika-labs', 'stability-svd'],
    forbidden: ['text', 'image', 'tts', 'music'],
    label: 'Animação de Vídeo',
    rationale: 'Apenas APIs de video-diffusion são compatíveis com animação.'
  },
  5: { // Narração
    allowed: ['tts'],
    priority: ['elevenlabs', 'google-tts', 'openai-tts'],
    forbidden: ['text', 'image', 'video', 'music'],
    label: 'Narração (TTS)',
    rationale: 'Apenas APIs de Text-to-Speech geram faixas de narração em áudio.'
  },
  6: { // Música
    allowed: ['music'],
    priority: ['mureka', 'udio', 'stability-audio'],
    forbidden: ['text', 'image', 'video', 'tts'],
    label: 'Música Instrumental',
    rationale: 'Apenas APIs de geração musical criam trilhas instrumentais.'
  },
  7: { // Compilação
    allowed: ['local'],
    priority: ['ffmpeg-local'],
    forbidden: [],
    label: 'Compilação Final',
    rationale: 'A compilação é feita localmente pelo FFmpeg.'
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// CLASSE ApiSelector
// ─────────────────────────────────────────────────────────────────────────────

class ApiSelectorClass {
  constructor() {
    this._statusCache = new Map(); // apiId → { status, latency, checkedAt }
    this._onSelectCallbacks = new Map(); // step → callback
  }

  // ── CONSULTAS ──────────────────────────────────────────────────────────────

  /**
   * Retorna APIs compatíveis com uma etapa, ordenadas por prioridade.
   * Aplica type guard (nunca retorna APIs proibidas).
   */
  getCompatibleApis(step) {
    const taskMap = TASK_TYPE_MAP[step];
    if (!taskMap) return [];

    return taskMap.priority
      .map(apiId => API_CATALOG[apiId])
      .filter(Boolean)
      .map(api => ({
        ...api,
        status: this._statusCache.get(api.id)?.status || 'unknown',
        latency: this._statusCache.get(api.id)?.latency || null,
        isCompatible: true,
        isForbidden: false
      }));
  }

  /**
   * Retorna alternativas para uma API que falhou em uma etapa.
   * Exclui a API que falhou e a retorna após as demais.
   */
  getAlternatives(step, failedApiId) {
    return this.getCompatibleApis(step).filter(api => api.id !== failedApiId);
  }

  /**
   * Verifica se uma API é compatível com uma etapa (type guard).
   */
  isCompatible(apiId, step) {
    const api = API_CATALOG[apiId];
    const taskMap = TASK_TYPE_MAP[step];
    if (!api || !taskMap) return false;
    return taskMap.allowed.some(type => api.capabilities.includes(type) || api.type === type);
  }

  /**
   * Retorna o custo estimado para uma API em uma etapa.
   */
  estimateCost(apiId, step, units = 1) {
    const api = API_CATALOG[apiId];
    if (!api) return null;
    const cost = (api.costPer1k || 0) * units;
    return { cost, formatted: cost < 0.01 ? '< $0.01' : `$${cost.toFixed(3)}` };
  }

  /**
   * Retorna a API padrão (primeira prioridade) para uma etapa.
   */
  getDefaultApi(step) {
    const taskMap = TASK_TYPE_MAP[step];
    if (!taskMap) return null;
    const firstId = taskMap.priority[0];
    return API_CATALOG[firstId] || null;
  }

  // ── ATUALIZAÇÃO DE STATUS ──────────────────────────────────────────────────

  updateStatus(apiId, status, latency) {
    this._statusCache.set(apiId, {
      status, // 'online' | 'offline' | 'degraded' | 'unknown'
      latency,
      checkedAt: new Date().toISOString()
    });
  }

  updateAllStatuses(statusMap) {
    Object.entries(statusMap).forEach(([apiId, info]) => {
      this._statusCache.set(apiId, { ...info, checkedAt: new Date().toISOString() });
    });
  }

  // ── RENDERIZAÇÃO DO MODAL ─────────────────────────────────────────────────

  /**
   * Abre o modal de seleção de API para uma etapa.
   * Chama callback(apiId) quando o usuário confirmar.
   */
  openSelectionModal(step, currentApiId, onSelect) {
    this._onSelectCallbacks.set(step, onSelect);
    const apis = this.getCompatibleApis(step);
    const taskMap = TASK_TYPE_MAP[step];

    const modalHtml = this._buildModalHtml(step, taskMap, apis, currentApiId);

    // Remove modal existente
    const existingModal = document.getElementById('api-selector-modal');
    if (existingModal) existingModal.remove();

    // Insere modal no DOM
    const wrapper = document.createElement('div');
    wrapper.innerHTML = modalHtml;
    document.body.appendChild(wrapper.firstElementChild);

    // Eventos
    this._bindModalEvents(step);

    // Anima entrada
    requestAnimationFrame(() => {
      const modal = document.getElementById('api-selector-modal');
      if (modal) modal.classList.add('is-visible');
    });
  }

  _buildModalHtml(step, taskMap, apis, currentApiId) {
    const stepInfo = window.STEP_LABELS?.[step] || { name: `Etapa ${step}`, color: '#7c6af7' };

    const apiCards = apis.map(api => {
      const isSelected = api.id === currentApiId;
      const statusBadge = this._buildStatusBadge(api.status, api.latency);
      const speedBadge = this._buildSpeedBadge(api.speed);
      const qualityStars = this._buildQualityStars(api.quality);
      const freeBadge = api.free_tier ? '<span class="api-tag api-tag--free">Gratuito</span>' : '';

      return `
        <div class="api-card ${isSelected ? 'api-card--selected' : ''}"
             data-api-id="${api.id}"
             data-step="${step}"
             role="radio"
             aria-checked="${isSelected}"
             tabindex="0">
          <div class="api-card__header">
            <span class="api-card__logo" aria-hidden="true">${api.providerLogo}</span>
            <div class="api-card__title-group">
              <span class="api-card__name">${api.name}</span>
              <span class="api-card__provider">${api.provider}</span>
            </div>
            <div class="api-card__badges">
              ${statusBadge}
              ${freeBadge}
            </div>
            ${isSelected ? '<span class="api-card__checkmark" aria-hidden="true">✓</span>' : ''}
          </div>
          <div class="api-card__body">
            <p class="api-card__notes">${api.notes}</p>
            <div class="api-card__meta">
              <span class="api-meta-item">
                <span class="api-meta-label">Velocidade</span>
                ${speedBadge}
              </span>
              <span class="api-meta-item">
                <span class="api-meta-label">Qualidade</span>
                ${qualityStars}
              </span>
              <span class="api-meta-item">
                <span class="api-meta-label">Confiabilidade</span>
                <span class="api-meta-value">${api.reliability}%</span>
              </span>
              <span class="api-meta-item">
                <span class="api-meta-label">Custo</span>
                <span class="api-meta-value api-meta-value--cost">${api.costLabel}</span>
              </span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div id="api-selector-modal" class="api-modal-overlay" role="dialog" aria-modal="true"
           aria-labelledby="api-modal-title">
        <div class="api-modal">
          <div class="api-modal__header">
            <div class="api-modal__step-badge" style="--step-color: ${stepInfo.color}">
              <span>${stepInfo.icon || '◈'}</span>
              <span>${taskMap.label}</span>
            </div>
            <h2 class="api-modal__title" id="api-modal-title">Selecionar API</h2>
            <p class="api-modal__subtitle">${taskMap.rationale}</p>
            <button class="api-modal__close" id="api-modal-close" aria-label="Fechar">✕</button>
          </div>
          <div class="api-modal__body">
            <div class="api-cards-grid" role="radiogroup" aria-label="APIs disponíveis">
              ${apiCards}
            </div>
          </div>
          <div class="api-modal__footer">
            <div class="api-modal__guard-info">
              <span class="guard-icon" aria-hidden="true">🔒</span>
              <span>Apenas APIs compatíveis com <strong>${taskMap.label}</strong> são exibidas.</span>
            </div>
            <div class="api-modal__actions">
              <button class="btn btn--secondary" id="api-modal-cancel">Cancelar</button>
              <button class="btn btn--primary" id="api-modal-confirm" disabled>Confirmar Seleção</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _buildStatusBadge(status, latency) {
    const map = {
      online:   { label: 'Online',   css: 'status--online'   },
      offline:  { label: 'Offline',  css: 'status--offline'  },
      degraded: { label: 'Lento',    css: 'status--degraded' },
      unknown:  { label: '?',        css: 'status--unknown'  }
    };
    const s = map[status] || map.unknown;
    const latencyStr = latency ? ` · ${latency}ms` : '';
    return `<span class="api-status-badge ${s.css}" title="${s.label}${latencyStr}">${s.label}</span>`;
  }

  _buildSpeedBadge(speed) {
    const map = {
      'very-fast': { label: 'Muito Rápido', css: 'speed--very-fast' },
      'fast':      { label: 'Rápido',       css: 'speed--fast'      },
      'medium':    { label: 'Médio',        css: 'speed--medium'    },
      'slow':      { label: 'Lento',        css: 'speed--slow'      }
    };
    const s = map[speed] || map.medium;
    return `<span class="api-speed-badge ${s.css}">${s.label}</span>`;
  }

  _buildQualityStars(quality) {
    const map = { 'high': 3, 'very-high': 4, 'best': 5 };
    const count = map[quality] || 3;
    const stars = '★'.repeat(count) + '☆'.repeat(5 - count);
    return `<span class="api-quality-stars" title="${quality}">${stars}</span>`;
  }

  _bindModalEvents(step) {
    const modal = document.getElementById('api-selector-modal');
    const confirmBtn = document.getElementById('api-modal-confirm');
    const cancelBtn = document.getElementById('api-modal-cancel');
    const closeBtn = document.getElementById('api-modal-close');
    let selectedApiId = null;

    // Seleção de card
    modal.querySelectorAll('.api-card').forEach(card => {
      const handleSelect = () => {
        modal.querySelectorAll('.api-card').forEach(c => {
          c.classList.remove('api-card--selected');
          c.setAttribute('aria-checked', 'false');
        });
        card.classList.add('api-card--selected');
        card.setAttribute('aria-checked', 'true');
        selectedApiId = card.dataset.apiId;
        confirmBtn.disabled = false;
        confirmBtn.textContent = `Usar ${API_CATALOG[selectedApiId]?.name || selectedApiId}`;
      };

      card.addEventListener('click', handleSelect);
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSelect(); }
      });
    });

    // Confirmar
    confirmBtn.addEventListener('click', () => {
      if (selectedApiId) {
        this._closeModal();
        const cb = this._onSelectCallbacks.get(step);
        if (cb) cb(selectedApiId);
        this._onSelectCallbacks.delete(step);
      }
    });

    // Fechar
    const close = () => this._closeModal();
    cancelBtn.addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });

    // Teclado
    modal.addEventListener('keydown', e => {
      if (e.key === 'Escape') close();
    });

    // Focus trap
    modal.querySelector('.api-modal').focus?.();
  }

  _closeModal() {
    const modal = document.getElementById('api-selector-modal');
    if (!modal) return;
    modal.classList.remove('is-visible');
    modal.classList.add('is-hiding');
    setTimeout(() => modal.remove(), 300);
  }

  // ── RENDERIZAÇÃO DO BADGE INLINE ───────────────────────────────────────────

  /**
   * Renderiza um badge compacto de API para exibir no cabeçalho de cada etapa.
   */
  renderApiPill(apiId, step, container) {
    const api = API_CATALOG[apiId] || this.getDefaultApi(step);
    if (!api || !container) return;

    const status = this._statusCache.get(api.id)?.status || 'unknown';
    const dotColor = { online: '#5cf77e', offline: '#f75c5c', degraded: '#f7c35c', unknown: '#888' }[status];

    container.innerHTML = `
      <div class="api-pill" title="${api.name} — ${api.costLabel}">
        <span class="api-pill__dot" style="background: ${dotColor}" aria-hidden="true"></span>
        <span class="api-pill__logo" aria-hidden="true">${api.providerLogo}</span>
        <span class="api-pill__name">${api.name}</span>
        <button class="api-pill__change" data-step="${step}" aria-label="Trocar API para ${api.name}">
          Trocar API ↕
        </button>
      </div>
    `;

    container.querySelector('.api-pill__change').addEventListener('click', () => {
      this.openSelectionModal(step, api.id, (newApiId) => {
        if (window.WorkflowClient) {
          WorkflowClient.setApiForStep(step, newApiId);
        }
        this.renderApiPill(newApiId, step, container);
        if (window.UIComponents) {
          UIComponents.toast(`API trocada para ${API_CATALOG[newApiId]?.name}`, 'success');
        }
      });
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORTAÇÃO GLOBAL
// ─────────────────────────────────────────────────────────────────────────────

window.ApiSelector = new ApiSelectorClass();
window.API_CATALOG = API_CATALOG;
window.TASK_TYPE_MAP = TASK_TYPE_MAP;

// Escuta atualizações de status do backend via WorkflowClient
document.addEventListener('vf:api:status:update', (e) => {
  if (e.detail?.apis) {
    window.ApiSelector.updateAllStatuses(e.detail.apis);
  }
});

console.log('[ApiSelector] ✓ Módulo carregado. ApiSelector disponível globalmente.');
