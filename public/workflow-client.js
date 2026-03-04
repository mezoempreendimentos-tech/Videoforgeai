/**
 * VideoForge AI — Workflow Client
 * =================================
 * Orquestra as 7 etapas do pipeline de geração de vídeo via WebSocket.
 * Conecta ao backend Express/Socket.IO e gerencia todo o fluxo:
 *   - Estado local do projeto
 *   - Envio e recebimento de eventos em tempo real
 *   - Fila de aprovações pendentes
 *   - Histórico de tentativas por etapa
 *   - Persistência em localStorage
 *
 * Dependências: socket.io-client (CDN), api-selector.js, ui-components.js
 */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTES E CONFIGURAÇÃO
// ─────────────────────────────────────────────────────────────────────────────

const WF_CONFIG = {
  BACKEND_URL: 'http://localhost:3000',
  RECONNECT_ATTEMPTS: 5,
  RECONNECT_DELAY: 2000,
  STORAGE_KEY: 'videoforge_workflow_state',
  HISTORY_KEY: 'videoforge_attempt_history',
  MAX_HISTORY_ENTRIES: 100
};

const STEP_LABELS = {
  1: { name: 'Processamento do Prompt', icon: '✦', color: '#7c6af7' },
  2: { name: 'Geração do Storyboard',   icon: '◈', color: '#3ecfb2' },
  3: { name: 'Geração de Imagens',      icon: '◉', color: '#f7a35c' },
  4: { name: 'Animação',                icon: '▷', color: '#e05c94' },
  5: { name: 'Narração',                icon: '♪', color: '#4fa8f7' },
  6: { name: 'Música',                  icon: '♫', color: '#f7c35c' },
  7: { name: 'Compilação Final',        icon: '◆', color: '#5cf77e' }
};

const STEP_EVENTS = {
  1: { start: 'step:prompt:start',    progress: 'step:prompt:progress',    done: 'step:prompt:done',    error: 'step:prompt:error'    },
  2: { start: 'step:storyboard:start',progress: 'step:storyboard:progress',done: 'step:storyboard:done',error: 'step:storyboard:error' },
  3: { start: 'step:images:start',    progress: 'step:images:progress',    done: 'step:images:done',    error: 'step:images:error'    },
  4: { start: 'step:animation:start', progress: 'step:animation:progress', done: 'step:animation:done', error: 'step:animation:error' },
  5: { start: 'step:narration:start', progress: 'step:narration:progress', done: 'step:narration:done', error: 'step:narration:error' },
  6: { start: 'step:music:start',     progress: 'step:music:progress',     done: 'step:music:done',     error: 'step:music:error'     },
  7: { start: 'step:compile:start',   progress: 'step:compile:progress',   done: 'step:compile:done',   error: 'step:compile:error'   }
};

// ─────────────────────────────────────────────────────────────────────────────
// ESTADO GLOBAL DO WORKFLOW
// ─────────────────────────────────────────────────────────────────────────────

class WorkflowState {
  constructor() {
    this._state = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(WF_CONFIG.STORAGE_KEY);
      return raw ? JSON.parse(raw) : this._defaultState();
    } catch {
      return this._defaultState();
    }
  }

  _defaultState() {
    return {
      projectId: null,
      projectName: '',
      userPrompt: '',
      config: {
        format: '16:9',
        duration: 60,
        animation: 'static',
        audio: 'both',
        autoMode: false,
        language: 'pt-BR'
      },
      currentStep: 0,
      completedSteps: [],
      skippedSteps: [],
      stepResults: {},
      selectedApis: {},
      isRunning: false,
      startedAt: null,
      completedAt: null,
      version: 3
    };
  }

  save() {
    localStorage.setItem(WF_CONFIG.STORAGE_KEY, JSON.stringify(this._state));
  }

  reset() {
    this._state = this._defaultState();
    this.save();
  }

  get(key) { return key ? this._state[key] : this._state; }

  set(key, value) {
    this._state[key] = value;
    this.save();
  }

  setStepResult(step, result) {
    this._state.stepResults[step] = { ...result, savedAt: new Date().toISOString() };
    if (!this._state.completedSteps.includes(step)) {
      this._state.completedSteps.push(step);
    }
    this.save();
  }

  markSkipped(step) {
    if (!this._state.skippedSteps.includes(step)) {
      this._state.skippedSteps.push(step);
    }
    if (!this._state.completedSteps.includes(step)) {
      this._state.completedSteps.push(step);
    }
    this.save();
  }

  isStepDone(step) {
    return this._state.completedSteps.includes(step) || this._state.skippedSteps.includes(step);
  }

  isStepSkipped(step) { return this._state.skippedSteps.includes(step); }
}

// ─────────────────────────────────────────────────────────────────────────────
// GERENCIADOR DE HISTÓRICO DE TENTATIVAS
// ─────────────────────────────────────────────────────────────────────────────

class AttemptHistory {
  constructor() {
    this._history = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(WF_CONFIG.HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  _save() {
    // Mantém apenas as últimas MAX_HISTORY_ENTRIES entradas
    if (this._history.length > WF_CONFIG.MAX_HISTORY_ENTRIES) {
      this._history = this._history.slice(-WF_CONFIG.MAX_HISTORY_ENTRIES);
    }
    localStorage.setItem(WF_CONFIG.HISTORY_KEY, JSON.stringify(this._history));
  }

  record({ step, api, status, duration, errorType, errorMessage }) {
    const entry = {
      id: `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      step,
      stepName: STEP_LABELS[step]?.name || `Etapa ${step}`,
      api,
      status, // 'success' | 'error' | 'skipped' | 'switched'
      duration: duration || null,
      errorType: errorType || null,
      errorMessage: errorMessage || null
    };
    this._history.unshift(entry); // mais recente primeiro
    this._save();
    return entry;
  }

  getForStep(step) {
    return this._history.filter(e => e.step === step);
  }

  getAll() { return [...this._history]; }

  clear() {
    this._history = [];
    this._save();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CLIENTE PRINCIPAL DO WORKFLOW
// ─────────────────────────────────────────────────────────────────────────────

class WorkflowClient {
  constructor() {
    this.socket = null;
    this.state = new WorkflowState();
    this.history = new AttemptHistory();
    this.connected = false;
    this.pendingApproval = null;
    this._listeners = new Map();
    this._stepTimers = {};
    this._connectAttempts = 0;
  }

  // ── CONEXÃO ────────────────────────────────────────────────────────────────

  connect() {
    if (typeof io === 'undefined') {
      console.error('[WorkflowClient] socket.io-client não carregado.');
      this.emit('connection:error', { message: 'socket.io-client não encontrado. Verifique se o CDN está carregado.' });
      return;
    }

    this.socket = io(WF_CONFIG.BACKEND_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: WF_CONFIG.RECONNECT_ATTEMPTS,
      reconnectionDelay: WF_CONFIG.RECONNECT_DELAY,
      timeout: 10000
    });

    this._bindSocketEvents();
    return this;
  }

  _bindSocketEvents() {
    const s = this.socket;

    s.on('connect', () => {
      this.connected = true;
      this._connectAttempts = 0;
      console.log('[WorkflowClient] ✓ Conectado ao backend:', s.id);
      this.emit('connection:open', { socketId: s.id });

      // Restaurar projeto ativo se existir
      const projectId = this.state.get('projectId');
      if (projectId) {
        s.emit('project:resume', { projectId });
      }
    });

    s.on('disconnect', (reason) => {
      this.connected = false;
      console.warn('[WorkflowClient] Desconectado:', reason);
      this.emit('connection:lost', { reason });
    });

    s.on('connect_error', (err) => {
      this._connectAttempts++;
      console.error('[WorkflowClient] Erro de conexão:', err.message);
      this.emit('connection:error', {
        message: err.message,
        attempt: this._connectAttempts,
        maxAttempts: WF_CONFIG.RECONNECT_ATTEMPTS,
        backendUrl: WF_CONFIG.BACKEND_URL
      });
    });

    // ── Eventos de projeto ──────────────────────────────────────────────────
    s.on('project:created', (data) => {
      this.state.set('projectId', data.projectId);
      this.state.set('projectName', data.name);
      this.emit('project:ready', data);
    });

    s.on('project:resumed', (data) => {
      this.emit('project:resumed', data);
    });

    // ── Eventos de progresso por etapa ──────────────────────────────────────
    Object.keys(STEP_EVENTS).forEach(step => {
      const n = parseInt(step);
      const events = STEP_EVENTS[n];

      s.on(events.start, (data) => {
        this._stepTimers[n] = Date.now();
        this.state.set('currentStep', n);
        this.state.set('isRunning', true);
        this.emit('step:started', { step: n, stepName: STEP_LABELS[n].name, api: data.api, ...data });
      });

      s.on(events.progress, (data) => {
        this.emit('step:progress', { step: n, ...data });
      });

      s.on(events.done, (data) => {
        const duration = this._stepTimers[n] ? Date.now() - this._stepTimers[n] : null;
        this.history.record({ step: n, api: data.api, status: 'success', duration });
        this.state.setStepResult(n, data);

        this.emit('step:completed', { step: n, stepName: STEP_LABELS[n].name, duration, ...data });

        // Modo automático: avança sem pausa
        if (this.state.get('config').autoMode) {
          this._autoAdvance(n, data);
        } else {
          // Modo manual: emite evento de aprovação pendente
          this.pendingApproval = { step: n, data };
          this.emit('approval:required', { step: n, stepName: STEP_LABELS[n].name, result: data });
        }
      });

      s.on(events.error, (data) => {
        const duration = this._stepTimers[n] ? Date.now() - this._stepTimers[n] : null;
        this.history.record({
          step: n,
          api: data.api,
          status: 'error',
          duration,
          errorType: data.errorType,
          errorMessage: data.message
        });
        this.emit('step:error', {
          step: n,
          stepName: STEP_LABELS[n].name,
          ...data,
          fallbackOptions: this._buildFallbackOptions(n, data)
        });
      });
    });

    // ── Eventos globais do workflow ─────────────────────────────────────────
    s.on('workflow:complete', (data) => {
      this.state.set('isRunning', false);
      this.state.set('completedAt', new Date().toISOString());
      this.emit('workflow:complete', data);
    });

    s.on('workflow:aborted', (data) => {
      this.state.set('isRunning', false);
      this.emit('workflow:aborted', data);
    });

    s.on('api:switched', (data) => {
      this.history.record({
        step: data.step,
        api: data.fromApi,
        status: 'switched',
        errorMessage: `Trocado para ${data.toApi}`
      });
      this.emit('api:switched', data);
    });

    s.on('api:status:update', (data) => {
      this.emit('api:status:update', data);
    });
  }

  // ── CONTROLE DO WORKFLOW ───────────────────────────────────────────────────

  /**
   * Inicia um novo projeto de vídeo.
   * @param {Object} projectConfig — configurações do usuário
   */
  startProject(projectConfig) {
    if (!this.connected) {
      this.emit('connection:error', { message: 'Não conectado ao backend. Verifique se o servidor está rodando em localhost:3000.' });
      return false;
    }

    const config = {
      name: projectConfig.name || `Vídeo ${new Date().toLocaleDateString('pt-BR')}`,
      prompt: projectConfig.prompt,
      format: projectConfig.format || '16:9',
      duration: projectConfig.duration || 60,
      animation: projectConfig.animation || 'static',
      audio: projectConfig.audio || 'both',
      autoMode: projectConfig.autoMode || false,
      language: projectConfig.language || 'pt-BR',
      selectedApis: projectConfig.selectedApis || {},
      startedAt: new Date().toISOString()
    };

    // Atualiza estado local
    this.state.set('config', config);
    this.state.set('userPrompt', config.prompt);
    this.state.set('projectName', config.name);
    this.state.set('isRunning', true);
    this.state.set('startedAt', config.startedAt);
    this.state.set('currentStep', 1);
    this.state.set('completedSteps', []);
    this.state.set('skippedSteps', []);
    this.state.set('stepResults', {});

    // Envia ao backend
    this.socket.emit('project:create', config);
    return true;
  }

  /**
   * Aprova o resultado da etapa atual e avança.
   */
  approveStep() {
    if (!this.pendingApproval) return;
    const { step } = this.pendingApproval;
    this.pendingApproval = null;

    this.emit('approval:resolved', { step, action: 'approved' });
    this.socket.emit('step:approve', {
      projectId: this.state.get('projectId'),
      step
    });
  }

  /**
   * Solicita revisão da etapa atual (sem avançar).
   * @param {string} feedback — comentário do usuário
   */
  requestRevision(feedback = '') {
    if (!this.pendingApproval) return;
    const { step } = this.pendingApproval;

    this.emit('approval:resolved', { step, action: 'revision', feedback });
    this.socket.emit('step:revise', {
      projectId: this.state.get('projectId'),
      step,
      feedback
    });
  }

  /**
   * Refaz a etapa atual com uma API diferente.
   * @param {string} newApi — ID da nova API a usar
   */
  retryWithApi(newApi) {
    if (!this.pendingApproval && this.state.get('currentStep') === 0) return;
    const step = this.pendingApproval?.step || this.state.get('currentStep');
    this.pendingApproval = null;

    // Registra troca no estado local
    const selectedApis = { ...this.state.get('selectedApis') };
    const prevApi = selectedApis[step] || 'padrão';
    selectedApis[step] = newApi;
    this.state.set('selectedApis', selectedApis);

    this.history.record({
      step,
      api: prevApi,
      status: 'switched',
      errorMessage: `Trocado manualmente para ${newApi}`
    });

    this.emit('api:switching', { step, fromApi: prevApi, toApi: newApi });
    this.socket.emit('step:retry', {
      projectId: this.state.get('projectId'),
      step,
      api: newApi
    });
  }

  /**
   * Pula a etapa atual (para etapas condicionais).
   * @param {boolean} confirmed — usuário confirmou o impacto
   */
  skipStep(confirmed = false) {
    if (!this.pendingApproval) return;
    const { step } = this.pendingApproval;
    this.pendingApproval = null;

    this.state.markSkipped(step);
    this.history.record({ step, api: 'none', status: 'skipped' });

    this.emit('step:skipped', { step, stepName: STEP_LABELS[step].name });
    this.socket.emit('step:skip', {
      projectId: this.state.get('projectId'),
      step,
      confirmed
    });
  }

  /**
   * Aborta o workflow em andamento.
   */
  abortWorkflow() {
    this.state.set('isRunning', false);
    this.socket.emit('workflow:abort', {
      projectId: this.state.get('projectId')
    });
    this.emit('workflow:aborting', {});
  }

  /**
   * Avança automaticamente para a próxima etapa no modo auto.
   */
  _autoAdvance(completedStep, data) {
    const nextStep = completedStep + 1;
    if (nextStep > 7) {
      this.socket.emit('workflow:finalize', {
        projectId: this.state.get('projectId')
      });
      return;
    }
    // Pequeno delay para feedback visual
    setTimeout(() => {
      this.socket.emit('step:approve', {
        projectId: this.state.get('projectId'),
        step: completedStep
      });
    }, 800);
  }

  /**
   * Constrói as opções de fallback para erros de API.
   */
  _buildFallbackOptions(step, errorData) {
    if (window.ApiSelector) {
      return ApiSelector.getAlternatives(step, errorData.api);
    }
    return [];
  }

  // ── SELEÇÃO DE API ─────────────────────────────────────────────────────────

  /**
   * Define a API a usar para uma etapa específica antes de iniciar.
   */
  setApiForStep(step, apiId) {
    const selectedApis = { ...this.state.get('selectedApis') };
    selectedApis[step] = apiId;
    this.state.set('selectedApis', selectedApis);
    return this;
  }

  getApiForStep(step) {
    return this.state.get('selectedApis')[step] || null;
  }

  // ── CONSULTAS DE ESTADO ────────────────────────────────────────────────────

  getProgress() {
    const completedSteps = this.state.get('completedSteps');
    const currentStep = this.state.get('currentStep');
    const skippedSteps = this.state.get('skippedSteps');
    return {
      currentStep,
      completedSteps,
      skippedSteps,
      totalSteps: 7,
      percentage: Math.round((completedSteps.length / 7) * 100),
      isRunning: this.state.get('isRunning'),
      stepLabels: STEP_LABELS
    };
  }

  getStepResult(step) {
    return this.state.get('stepResults')[step] || null;
  }

  getAttemptHistory(step = null) {
    return step ? this.history.getForStep(step) : this.history.getAll();
  }

  isConnected() { return this.connected; }

  getConnectionInfo() {
    return {
      connected: this.connected,
      socketId: this.socket?.id || null,
      backendUrl: WF_CONFIG.BACKEND_URL,
      reconnectAttempts: this._connectAttempts
    };
  }

  // ── SISTEMA DE EVENTOS (pub/sub interno) ───────────────────────────────────

  on(event, callback) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, []);
    }
    this._listeners.get(event).push(callback);
    return () => this.off(event, callback); // retorna unsubscribe
  }

  off(event, callback) {
    if (!this._listeners.has(event)) return;
    const handlers = this._listeners.get(event).filter(cb => cb !== callback);
    this._listeners.set(event, handlers);
  }

  emit(event, data) {
    if (this._listeners.has(event)) {
      this._listeners.get(event).forEach(cb => {
        try { cb(data); } catch(e) { console.error(`[WorkflowClient] Erro no listener "${event}":`, e); }
      });
    }
    // Também emite um evento DOM para integração com código externo
    document.dispatchEvent(new CustomEvent(`vf:${event}`, { detail: data }));
  }

  // ── CONFIGURAÇÃO ───────────────────────────────────────────────────────────

  setAutoMode(enabled) {
    const config = { ...this.state.get('config'), autoMode: enabled };
    this.state.set('config', config);
    if (this.socket && this.connected) {
      this.socket.emit('config:update', { autoMode: enabled });
    }
  }

  updateBackendUrl(url) {
    WF_CONFIG.BACKEND_URL = url.replace(/\/$/, ''); // remove trailing slash
    localStorage.setItem('videoforge_backend_url', WF_CONFIG.BACKEND_URL);
  }

  // ── PERSISTÊNCIA ───────────────────────────────────────────────────────────

  exportState() {
    return JSON.stringify({
      state: this.state.get(),
      history: this.history.getAll(),
      exportedAt: new Date().toISOString()
    }, null, 2);
  }

  importState(jsonString) {
    try {
      const { state, history } = JSON.parse(jsonString);
      localStorage.setItem(WF_CONFIG.STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(WF_CONFIG.HISTORY_KEY, JSON.stringify(history));
      this.state = new WorkflowState();
      this.history = new AttemptHistory();
      return true;
    } catch (e) {
      console.error('[WorkflowClient] Falha ao importar estado:', e);
      return false;
    }
  }

  resetAll() {
    this.state.reset();
    this.history.clear();
    this.pendingApproval = null;
    this.emit('state:reset', {});
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORTAÇÃO GLOBAL
// ─────────────────────────────────────────────────────────────────────────────

const WorkflowClientInstance = new WorkflowClient();
window.WorkflowClient = WorkflowClientInstance;
window.STEP_LABELS = STEP_LABELS;
window.STEP_EVENTS = STEP_EVENTS;

// Inicializa URL do backend salva anteriormente (se houver)
const savedUrl = localStorage.getItem('videoforge_backend_url');
if (savedUrl) WF_CONFIG.BACKEND_URL = savedUrl;

console.log('[WorkflowClient] ✓ Módulo carregado. WorkflowClient disponível globalmente.');
