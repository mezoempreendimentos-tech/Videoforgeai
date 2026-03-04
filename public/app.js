/**
 * VideoForge AI — App Controller
 * ================================
 * Inicializa a interface, gerencia a navegação entre páginas,
 * conecta ao WorkflowClient, e orquestra todos os componentes de UI.
 *
 * Dependências (carregadas antes deste arquivo):
 *   - socket.io-client (CDN)
 *   - workflow-client.js
 *   - api-selector.js
 *   - ui-components.js
 */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// INICIALIZAÇÃO PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

const App = {

  // Estado da UI
  currentPage: 'new-project',
  currentFormat: '16:9',
  currentDuration: 60,
  currentAnimation: 'static',
  currentAudio: 'both',
  currentLanguage: 'pt-BR',
  autoMode: false,
  logStartTime: null,

  // ── INICIALIZAÇÃO ──────────────────────────────────────────────────────────

  init() {
    this._initNavigation();
    this._initFormControls();
    this._initApiStepsGrid();
    this._initStepsList();
    this._initWorkflowEvents();
    this._initSettingsPage();
    this._updateSummary();
    this._renderApiStatusGrid();

    // Conecta ao backend via WebSocket
    WorkflowClient.connect();
    UIComponents.renderConnectionIndicator(
      document.getElementById('vf-connection-indicator'), 'connecting'
    );

    // Restaura projeto em andamento se existir
    const isRunning = WorkflowClient.state.get('isRunning');
    if (isRunning) {
      UIComponents.toast('Projeto em andamento detectado.', 'info', {
        title: 'Sessão restaurada',
        duration: 5000
      });
      this._navigateTo('pipeline');
      this._renderPipelineProgress();
    }

    console.log('[App] ✓ VideoForge AI inicializado.');
  },

  // ── NAVEGAÇÃO ──────────────────────────────────────────────────────────────

  _initNavigation() {
    document.querySelectorAll('[data-page]').forEach(btn => {
      btn.addEventListener('click', () => this._navigateTo(btn.dataset.page));
    });
  },

  _navigateTo(pageId) {
    if (this.currentPage === pageId) return;
    this.currentPage = pageId;

    // Atualiza botões de navegação
    document.querySelectorAll('.nav-item').forEach(b => {
      const active = b.dataset.page === pageId;
      b.classList.toggle('nav-item--active', active);
      b.setAttribute('aria-current', active ? 'page' : 'false');
    });

    // Atualiza páginas
    document.querySelectorAll('.page').forEach(p => {
      p.classList.toggle('page--active', p.id === `page-${pageId}`);
    });

    // Atualiza topbar
    const titles = {
      'new-project': ['Novo Projeto', 'Configure e inicie a geração de vídeo com IA'],
      'pipeline':    ['Pipeline', 'Acompanhe a geração em tempo real'],
      'projects':    ['Projetos', 'Seus vídeos gerados'],
      'apis':        ['Status das APIs', 'Monitor de saúde e latência'],
      'history':     ['Histórico de Tentativas', 'Registro de todas as chamadas de API'],
      'settings':    ['Configurações', 'Backend, preferências e dados']
    };
    const [title, subtitle] = titles[pageId] || ['VideoForge AI', ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;

    // Ações específicas por página
    if (pageId === 'history') this._renderHistoryPage();
    if (pageId === 'apis')    this._refreshApiStatus();
    if (pageId === 'projects') this._renderProjectsPage();
  },

  // ── FORMULÁRIO DO PROJETO ─────────────────────────────────────────────────

  _initFormControls() {
    // Contador de caracteres do prompt
    const promptField = document.getElementById('field-prompt');
    const promptCount = document.getElementById('prompt-count');
    promptField?.addEventListener('input', () => {
      promptCount.textContent = promptField.value.length;
      this._updateSummary();
    });

    // Formato de vídeo
    document.querySelectorAll('.format-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.format-btn').forEach(b => {
          b.classList.remove('format-btn--active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('format-btn--active');
        btn.setAttribute('aria-checked', 'true');
        this.currentFormat = btn.dataset.format;
        this._updateSummary();
      });
    });

    // Duração
    document.getElementById('field-duration')?.addEventListener('change', (e) => {
      this.currentDuration = parseInt(e.target.value);
      this._updateSummary();
      this._updateSceneCount();
    });

    // Animação
    document.querySelectorAll('[data-animation]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-animation]').forEach(b => {
          b.classList.remove('toggle-btn--active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('toggle-btn--active');
        btn.setAttribute('aria-checked', 'true');
        this.currentAnimation = btn.dataset.animation;
        this._updateSummary();
        this._updateApiStepsGrid();
      });
    });

    // Áudio
    document.querySelectorAll('[data-audio]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-audio]').forEach(b => {
          b.classList.remove('toggle-btn--active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('toggle-btn--active');
        btn.setAttribute('aria-checked', 'true');
        this.currentAudio = btn.dataset.audio;
        this._updateSummary();
        this._updateApiStepsGrid();
      });
    });

    // Idioma
    document.getElementById('field-lang')?.addEventListener('change', (e) => {
      this.currentLanguage = e.target.value;
    });

    // Modo automático
    const autoToggle = document.getElementById('auto-mode-toggle');
    autoToggle?.addEventListener('change', () => {
      this.autoMode = autoToggle.checked;
      autoToggle.setAttribute('aria-checked', this.autoMode ? 'true' : 'false');
      document.getElementById('auto-mode-label').textContent = this.autoMode ? '100% Automático' : 'Manual';
      document.querySelector('.switch-hint').textContent = this.autoMode
        ? 'Etapas aprovadas automaticamente'
        : 'Revisar cada etapa individualmente';
      this._updateSummary();
      WorkflowClient.setAutoMode(this.autoMode);
    });

    // Botões de gerar vídeo
    document.getElementById('btn-generate')?.addEventListener('click', () => this._startGeneration());
    document.getElementById('btn-generate-bottom')?.addEventListener('click', () => this._startGeneration());
    document.getElementById('btn-abort')?.addEventListener('click', () => this._abortWorkflow());
    document.getElementById('btn-clear-log')?.addEventListener('click', () => this._clearLog());
  },

  // ── GRID DE SELEÇÃO DE APIs POR ETAPA ─────────────────────────────────────

  _initApiStepsGrid() {
    this._updateApiStepsGrid();
  },

  _updateApiStepsGrid() {
    const grid = document.getElementById('api-steps-grid');
    if (!grid) return;

    // Determina quais etapas são ativas baseado nas configurações
    const activeSteps = this._getActiveSteps();

    grid.innerHTML = activeSteps.map(step => {
      const label = window.STEP_LABELS?.[step] || { name: `Etapa ${step}`, icon: '◈', color: '#7c6af7' };
      const defaultApi = ApiSelector.getDefaultApi(step);
      const currentApiId = WorkflowClient.getApiForStep(step) || defaultApi?.id;

      return `
        <div class="api-step-row" data-step="${step}">
          <div class="api-step-row__label">
            <span class="api-step-icon" style="color: ${label.color}" aria-hidden="true">${label.icon}</span>
            <span class="api-step-name">${label.name}</span>
          </div>
          <div class="api-step-row__selector" id="api-pill-${step}">
            <!-- Preenchido por ApiSelector.renderApiPill() -->
          </div>
        </div>
      `;
    }).join('');

    // Renderiza pills de API para cada etapa
    activeSteps.forEach(step => {
      const container = document.getElementById(`api-pill-${step}`);
      const defaultApi = ApiSelector.getDefaultApi(step);
      const currentApiId = WorkflowClient.getApiForStep(step) || defaultApi?.id;
      if (container && currentApiId) {
        ApiSelector.renderApiPill(currentApiId, step, container);
      }
    });
  },

  _getActiveSteps() {
    // Etapas 1, 2, 3 sempre ativas
    const steps = [1, 2, 3];
    // Etapa 4 só se animação dinâmica
    if (this.currentAnimation === 'dynamic') steps.push(4);
    // Etapas de áudio conforme seleção
    if (this.currentAudio === 'narration' || this.currentAudio === 'both') steps.push(5);
    if (this.currentAudio === 'music' || this.currentAudio === 'both') steps.push(6);
    // Compilação sempre ativa
    steps.push(7);
    return steps;
  },

  // ── LISTA DE ETAPAS (Coluna direita) ──────────────────────────────────────

  _initStepsList() {
    this._updateStepsList();
  },

  _updateStepsList() {
    const list = document.getElementById('steps-list');
    if (!list) return;

    const activeSteps = this._getActiveSteps();
    const allLabels = window.STEP_LABELS || {};

    const items = Array.from({ length: 7 }, (_, i) => {
      const n = i + 1;
      const label = allLabels[n] || { name: `Etapa ${n}`, icon: '◈', color: '#7c6af7' };
      const isActive = activeSteps.includes(n);

      return `
        <div class="step-list-item ${isActive ? '' : 'step-list-item--skipped'}">
          <span class="step-list-icon" style="color: ${isActive ? label.color : 'rgba(255,255,255,0.2)'}"
                aria-hidden="true">${label.icon}</span>
          <span class="step-list-name" style="${isActive ? '' : 'color: rgba(255,255,255,0.25)'}">${label.name}</span>
          <span class="step-list-status ${isActive ? 'step-list-status--on' : 'step-list-status--off'}">
            ${isActive ? 'Ativa' : 'Pulada'}
          </span>
        </div>
      `;
    }).join('');

    list.innerHTML = items;
  },

  // ── RESUMO DO PROJETO ──────────────────────────────────────────────────────

  _updateSummary() {
    const scenes = Math.ceil(this.currentDuration / 8);
    const audioLabels = { both: 'Narração + Música', narration: 'Narração', music: 'Música', none: 'Nenhum' };
    const animLabels = { static: 'Estática', dynamic: 'Dinâmica' };

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    set('sum-format', this.currentFormat);
    set('sum-duration', `${this.currentDuration}s`);
    set('sum-scenes', `~${scenes}`);
    set('sum-animation', animLabels[this.currentAnimation] || this.currentAnimation);
    set('sum-audio', audioLabels[this.currentAudio] || this.currentAudio);
    set('sum-mode', this.autoMode ? '100% Automático' : 'Manual');

    // Estimativa de custo
    const baseCost = scenes * 0.04; // imagens
    const animCost = this.currentAnimation === 'dynamic' ? scenes * 0.05 : 0;
    const narrationCost = (this.currentAudio === 'narration' || this.currentAudio === 'both') ? 0.30 : 0;
    const musicCost = (this.currentAudio === 'music' || this.currentAudio === 'both') ? 0.20 : 0;
    const llmCost = 0.05; // prompt + storyboard
    const total = baseCost + animCost + narrationCost + musicCost + llmCost;

    set('sum-cost', `~$${total.toFixed(2)}`);

    // Estimativa de tempo
    const baseTime = scenes * 15; // ~15s por imagem
    const animTime = this.currentAnimation === 'dynamic' ? scenes * 30 : 0;
    const audioTime = this.currentAudio !== 'none' ? 60 : 0;
    const compileTime = 30;
    const totalSecs = baseTime + animTime + audioTime + compileTime;
    const mins = Math.ceil(totalSecs / 60);
    set('sum-time', `~${mins} min`);

    this._updateStepsList();
    this._updateSceneCount();
  },

  _updateSceneCount() {
    const scenes = Math.ceil(this.currentDuration / 8);
    const hint = document.getElementById('scene-count-hint');
    if (hint) hint.textContent = `${scenes} cenas`;
  },

  // ── INICIAR GERAÇÃO ────────────────────────────────────────────────────────

  _startGeneration() {
    const prompt = document.getElementById('field-prompt')?.value?.trim();
    const name = document.getElementById('field-name')?.value?.trim();

    if (!prompt) {
      UIComponents.toast('Por favor, preencha o prompt do projeto.', 'warning', { title: 'Campo obrigatório' });
      document.getElementById('field-prompt')?.focus();
      return;
    }

    if (!WorkflowClient.isConnected()) {
      UIComponents.toast(
        'Backend não conectado. Verifique se o servidor está rodando em localhost:3000.',
        'error',
        { title: 'Sem conexão', duration: 0 }
      );
      return;
    }

    // Monta configuração selecionada de APIs
    const selectedApis = {};
    this._getActiveSteps().forEach(step => {
      const apiId = WorkflowClient.getApiForStep(step);
      if (apiId) selectedApis[step] = apiId;
    });

    const config = {
      name: name || 'Novo Projeto',
      prompt,
      format: this.currentFormat,
      duration: this.currentDuration,
      animation: this.currentAnimation,
      audio: this.currentAudio,
      autoMode: this.autoMode,
      language: this.currentLanguage,
      selectedApis
    };

    const started = WorkflowClient.startProject(config);
    if (started) {
      this.logStartTime = Date.now();
      this._navigateTo('pipeline');
      this._clearLog();
      this._addLog(`Projeto "${config.name}" iniciado.`, 'info');
      this._showAbortButton(true);
      this._updatePipelineBadge(0);

      // Mostra pipeline mini no topbar
      document.getElementById('vf-pipeline-mini').style.display = 'flex';
    }
  },

  _abortWorkflow() {
    if (!confirm('Abortar o workflow em andamento?')) return;
    WorkflowClient.abortWorkflow();
    this._showAbortButton(false);
    UIComponents.toast('Workflow abortado.', 'warning');
  },

  // ── EVENTOS DO WORKFLOW CLIENT ─────────────────────────────────────────────

  _initWorkflowEvents() {
    const wf = WorkflowClient;

    // Conexão
    wf.on('connection:open', ({ socketId }) => {
      UIComponents.renderConnectionIndicator(document.getElementById('vf-connection-indicator'), 'connected');
      this._addLog(`Conectado ao backend (${socketId}).`, 'success');
    });

    wf.on('connection:lost', ({ reason }) => {
      UIComponents.renderConnectionIndicator(document.getElementById('vf-connection-indicator'), 'disconnected');
      this._addLog(`Conexão perdida: ${reason}. Reconectando…`, 'warning');
    });

    wf.on('connection:error', ({ message, attempt, maxAttempts }) => {
      if (attempt) this._addLog(`Tentativa ${attempt}/${maxAttempts} de conexão falhou: ${message}`, 'error');
    });

    // Projeto
    wf.on('project:ready', ({ projectId, name }) => {
      this._addLog(`Projeto criado: "${name}" (ID: ${projectId}).`, 'info');
    });

    // Etapa iniciada
    wf.on('step:started', ({ step, stepName, api }) => {
      this._addLog(`[Etapa ${step}] ${stepName} — iniciando com ${api || 'API padrão'}…`, 'info');
      this._updatePipelineProgress();
    });

    // Progresso
    wf.on('step:progress', ({ step, message, percentage }) => {
      if (message) this._addLog(`[Etapa ${step}] ${message}`, 'info');
      this._updatePipelineProgress();
    });

    // Etapa concluída
    wf.on('step:completed', ({ step, stepName, duration }) => {
      const durStr = duration ? ` em ${(duration / 1000).toFixed(1)}s` : '';
      this._addLog(`[Etapa ${step}] ${stepName} — concluída${durStr}.`, 'success');
      this._updatePipelineProgress();
      this._updatePipelineBadge(step);
      this._clearErrorContainer();
    });

    // Aprovação manual
    wf.on('approval:required', ({ step, stepName, result }) => {
      this._addLog(`[Etapa ${step}] Aguardando aprovação…`, 'warning');
    });

    // Etapa pulada
    wf.on('step:skipped', ({ step, stepName }) => {
      this._addLog(`[Etapa ${step}] ${stepName} — pulada.`, 'warning');
      this._updatePipelineProgress();
    });

    // Erro de etapa
    wf.on('step:error', ({ step, stepName, api, errorType, message }) => {
      this._addLog(`[Etapa ${step}] ERRO — ${api}: ${message}`, 'error');
    });

    // API trocada
    wf.on('api:switched', ({ step, fromApi, toApi }) => {
      this._addLog(`[Etapa ${step}] API trocada: ${fromApi} → ${toApi}.`, 'warning');
      UIComponents.toast(`Trocando para ${toApi}…`, 'warning', { duration: 3000 });
    });

    // Workflow completo
    wf.on('workflow:complete', ({ projectId, outputFiles }) => {
      this._addLog('🎉 Workflow concluído! Vídeo gerado com sucesso.', 'success');
      this._showAbortButton(false);
      document.getElementById('vf-pipeline-mini').style.display = 'none';
      this._updatePipelineBadge(7);

      UIComponents.toast('Vídeo gerado com sucesso!', 'success', {
        title: 'Projeto Concluído',
        duration: 8000
      });

      if (outputFiles) {
        this._showOutputFiles(outputFiles);
      }
    });

    // Workflow abortado
    wf.on('workflow:aborted', () => {
      this._addLog('Workflow abortado pelo usuário.', 'warning');
      this._showAbortButton(false);
      this._updatePipelineProgress();
    });

    // Atualização de status das APIs
    wf.on('api:status:update', ({ apis }) => {
      if (apis) ApiSelector.updateAllStatuses(apis);
      this._renderApiStatusGrid();
    });
  },

  // ── PIPELINE PROGRESS ──────────────────────────────────────────────────────

  _updatePipelineProgress() {
    const progress = WorkflowClient.getProgress();

    // Progress bar
    const fill = document.getElementById('pipeline-progress-fill');
    if (fill) {
      fill.style.width = `${progress.percentage}%`;
      fill.setAttribute('aria-valuenow', progress.percentage);
    }

    const pct = document.getElementById('pipeline-percent');
    if (pct) pct.textContent = `${progress.percentage}%`;

    const statusText = document.getElementById('pipeline-status-text');
    if (statusText) {
      if (progress.isRunning) {
        const label = window.STEP_LABELS?.[progress.currentStep]?.name || `Etapa ${progress.currentStep}`;
        statusText.textContent = `Executando: ${label}…`;
      } else if (progress.completedSteps.length === 7) {
        statusText.textContent = 'Concluído!';
      } else {
        statusText.textContent = 'Aguardando início…';
      }
    }

    // Pipeline steps visual
    const container = document.getElementById('vf-pipeline-steps');
    if (container) {
      UIComponents.renderPipeline(container, {
        currentStep: progress.currentStep,
        completedSteps: progress.completedSteps,
        skippedSteps: progress.skippedSteps
      });
    }

    // Mini pipeline no topbar
    const mini = document.getElementById('vf-pipeline-mini');
    if (mini && progress.isRunning) {
      UIComponents.renderPipeline(mini, {
        currentStep: progress.currentStep,
        completedSteps: progress.completedSteps,
        skippedSteps: progress.skippedSteps
      });
    }
  },

  _renderPipelineProgress() {
    this._updatePipelineProgress();
  },

  _updatePipelineBadge(step) {
    const badge = document.getElementById('nav-badge-pipeline');
    if (badge) {
      badge.textContent = step;
      badge.style.display = step > 0 ? 'inline-flex' : 'none';
    }
  },

  _clearErrorContainer() {
    const el = document.getElementById('vf-error-container');
    if (el) el.innerHTML = '';
  },

  // ── LOG ────────────────────────────────────────────────────────────────────

  _addLog(message, type = 'info') {
    const container = document.getElementById('log-container');
    if (!container) return;

    const elapsed = this.logStartTime
      ? this._formatDuration(Date.now() - this.logStartTime)
      : new Date().toLocaleTimeString('pt-BR');

    const entry = document.createElement('div');
    entry.className = `log-entry log-entry--${type}`;
    entry.innerHTML = `
      <span class="log-time">${elapsed}</span>
      <span class="log-msg">${message}</span>
    `;
    container.appendChild(entry);

    // Limita a 200 entradas
    const entries = container.querySelectorAll('.log-entry');
    if (entries.length > 200) entries[0].remove();

    // Scroll automático
    container.scrollTop = container.scrollHeight;
  },

  _clearLog() {
    const container = document.getElementById('log-container');
    if (container) {
      container.innerHTML = `
        <div class="log-entry log-entry--info">
          <span class="log-time">00:00:00</span>
          <span class="log-msg">Log limpo.</span>
        </div>
      `;
    }
    this.logStartTime = Date.now();
  },

  _formatDuration(ms) {
    const s = Math.floor(ms / 1000);
    const mins = Math.floor(s / 60).toString().padStart(2, '0');
    const secs = (s % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  },

  // ── ARQUIVOS DE SAÍDA ──────────────────────────────────────────────────────

  _showOutputFiles(outputFiles) {
    const resultSection = document.getElementById('current-result-section');
    const resultTitle = document.getElementById('current-result-title');
    const resultBody = document.getElementById('current-result-body');

    if (!resultSection || !resultTitle || !resultBody) return;
    resultSection.style.display = 'block';
    resultTitle.textContent = 'Arquivos de Saída';

    const files = Array.isArray(outputFiles) ? outputFiles : Object.entries(outputFiles).map(([k, v]) => ({ name: k, path: v }));

    resultBody.innerHTML = `
      <div class="output-files">
        ${files.map(f => `
          <div class="output-file">
            <span class="output-file__icon" aria-hidden="true">${f.name?.includes('.mp4') ? '🎬' : f.name?.includes('.mp3') ? '🎵' : '📄'}</span>
            <span class="output-file__name">${f.name || f.path}</span>
            <a class="output-file__download btn btn--secondary btn--xs" href="${f.path}" download>
              ↓ Baixar
            </a>
          </div>
        `).join('')}
      </div>
    `;
  },

  // ── STATUS DE APIS ──────────────────────────────────────────────────────────

  _renderApiStatusGrid() {
    const grid = document.getElementById('api-status-grid');
    if (!grid) return;

    const apis = Object.values(window.API_CATALOG || {});
    if (apis.length === 0) {
      grid.innerHTML = '<p style="color: rgba(255,255,255,0.4); font-size: 0.85rem">Carregando catálogo de APIs…</p>';
      return;
    }

    // Agrupa por categoria
    const byCategory = {};
    apis.forEach(api => {
      if (!byCategory[api.category]) byCategory[api.category] = [];
      byCategory[api.category].push(api);
    });

    grid.innerHTML = Object.entries(byCategory).map(([cat, catApis]) => `
      <div class="api-status-category">
        <h4 class="api-status-category__title">${cat}</h4>
        <div class="api-status-list">
          ${catApis.map(api => {
            const status = 'unknown'; // atualizado via WebSocket
            const dotColors = { online: '#5cf77e', offline: '#f75c5c', degraded: '#f7c35c', unknown: '#888' };
            return `
              <div class="api-status-item" data-api="${api.id}">
                <span class="api-status-item__logo" aria-hidden="true">${api.providerLogo}</span>
                <div class="api-status-item__info">
                  <span class="api-status-item__name">${api.name}</span>
                  <span class="api-status-item__cost">${api.costLabel}</span>
                </div>
                <span class="api-status-item__dot" style="background: ${dotColors[status]}"
                      title="${status}" aria-label="Status: ${status}"></span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');
  },

  _refreshApiStatus() {
    if (WorkflowClient.isConnected()) {
      WorkflowClient.socket?.emit('api:status:check');
    }
  },

  // ── HISTÓRICO ──────────────────────────────────────────────────────────────

  _renderHistoryPage() {
    const container = document.getElementById('history-panel-container');
    const history = WorkflowClient.getAttemptHistory();
    UIComponents.renderHistoryPanel(container, history);
  },

  // ── PROJETOS ───────────────────────────────────────────────────────────────

  _renderProjectsPage() {
    // Carrega projetos do backend via HTTP
    fetch('http://localhost:3000/api/projects')
      .then(r => r.json())
      .then(data => {
        const grid = document.getElementById('projects-grid');
        const empty = document.getElementById('projects-empty');
        const projects = data.projects || [];

        if (projects.length === 0) {
          empty.style.display = 'flex';
          grid.style.display = 'none';
          return;
        }

        empty.style.display = 'none';
        grid.style.display = 'grid';
        grid.innerHTML = projects.map(p => `
          <div class="project-card">
            <div class="project-card__header">
              <span class="project-card__status project-card__status--${p.status || 'pending'}">
                ${p.status || 'pendente'}
              </span>
              <span class="project-card__date">${new Date(p.createdAt).toLocaleDateString('pt-BR')}</span>
            </div>
            <h4 class="project-card__name">${p.name}</h4>
            <p class="project-card__prompt">${(p.prompt || '').slice(0, 100)}…</p>
            <div class="project-card__meta">
              <span>${p.config?.format || '16:9'}</span>
              <span>${p.config?.duration || 60}s</span>
              <span>${p.config?.animation || 'static'}</span>
            </div>
          </div>
        `).join('');
      })
      .catch(() => {
        document.getElementById('projects-empty').style.display = 'flex';
      });
  },

  // ── CONFIGURAÇÕES ──────────────────────────────────────────────────────────

  _initSettingsPage() {
    // URL do backend
    const urlInput = document.getElementById('setting-backend-url');
    if (urlInput) {
      const saved = localStorage.getItem('videoforge_backend_url');
      if (saved) urlInput.value = saved;
    }

    document.getElementById('btn-save-backend')?.addEventListener('click', () => {
      const url = document.getElementById('setting-backend-url')?.value?.trim();
      if (!url) return;
      WorkflowClient.updateBackendUrl(url);
      WorkflowClient.disconnect();
      setTimeout(() => WorkflowClient.connect(), 500);
      UIComponents.toast(`Backend atualizado para ${url}. Reconectando…`, 'info');
    });

    document.getElementById('btn-export-state')?.addEventListener('click', () => {
      const data = WorkflowClient.exportState();
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `videoforge-state-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      UIComponents.toast('Estado exportado.', 'success');
    });

    document.getElementById('btn-import-state')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const ok = WorkflowClient.importState(ev.target.result);
          UIComponents.toast(ok ? 'Estado importado com sucesso.' : 'Falha ao importar estado.', ok ? 'success' : 'error');
        };
        reader.readAsText(file);
      };
      input.click();
    });

    document.getElementById('btn-reset-all')?.addEventListener('click', () => {
      if (!confirm('Resetar todos os dados locais? Esta ação não pode ser desfeita.')) return;
      WorkflowClient.resetAll();
      UIComponents.toast('Dados resetados.', 'info');
      this._navigateTo('new-project');
    });
  },

  // ── UTILITÁRIOS DE UI ─────────────────────────────────────────────────────

  _showAbortButton(show) {
    const btn = document.getElementById('btn-abort');
    if (btn) btn.style.display = show ? 'inline-flex' : 'none';
  }
};
