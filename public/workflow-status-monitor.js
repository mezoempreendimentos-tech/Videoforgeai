/**
 * VideoForge AI — Workflow Status Monitor (Frontend)
 * ════════════════════════════════════════════════════
 * Handles real-time status polling for Steps 4 (Animation) and 6 (Music).
 *
 * Features:
 *   • Polls backend status endpoints at configurable interval
 *   • ETA estimation from attempt history
 *   • Visual progress bar updates
 *   • Provider badge display (Runway / Pika / Mureka / static)
 *   • Attempt history timeline
 *   • Manual controls: [Retry] [Change Provider] [Skip]
 *   • Socket.IO integration for real-time pushes
 *   • localStorage persistence for session continuity
 */

/* global io */

class WorkflowStatusMonitor {
  /**
   * @param {object} opts
   * @param {string} opts.backendUrl        Base URL of the backend
   * @param {object} [opts.socket]          Socket.IO client instance
   * @param {Function} [opts.onStepUpdate]  ({ step, projectId, status, data }) callback
   */
  constructor({ backendUrl = 'http://localhost:3000', socket, onStepUpdate } = {}) {
    this._backendUrl    = backendUrl;
    this._socket        = socket || null;
    this._onStepUpdate  = onStepUpdate || (() => {});

    this._polls = new Map();     // projectId+step → timer reference
    this._state = new Map();     // projectId+step → state object

    this._POLL_INTERVAL  = 4000;  // 4 seconds between REST polls
    this._HISTORY_TTL_MS = 3600000; // 1 hour retention in localStorage

    this._initSocketListeners();
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC API
  // ════════════════════════════════════════════════════════

  /**
   * Start monitoring a step for a project.
   *
   * @param {object} p
   * @param {string}  p.projectId
   * @param {number}  p.step        4 or 6
   * @param {string}  p.containerId DOM element ID to render progress into
   * @param {object}  [p.options]   Overrides
   */
  startMonitoring({ projectId, step, containerId, options = {} }) {
    const key = `${projectId}_${step}`;

    if (this._polls.has(key)) {
      console.warn(`[Monitor] Already monitoring step ${step} for ${projectId}`);
      return;
    }

    const container = document.getElementById(containerId);
    if (!container) {
      console.error(`[Monitor] Container #${containerId} not found`);
      return;
    }

    const state = {
      projectId,
      step,
      containerId,
      status:       'starting',
      startTime:    Date.now(),
      attemptLog:   [],
      lastData:     null,
      pollCount:    0,
      etaHistory:   [],
    };

    this._state.set(key, state);
    this._renderProgress(state);

    // First poll immediately, then at interval
    this._poll(key);
    const timer = setInterval(() => this._poll(key), this._POLL_INTERVAL);
    this._polls.set(key, timer);

    console.log(`[Monitor] Started monitoring step ${step} for project ${projectId}`);
  }

  /**
   * Stop monitoring.
   */
  stopMonitoring(projectId, step) {
    const key = `${projectId}_${step}`;
    const timer = this._polls.get(key);
    if (timer) {
      clearInterval(timer);
      this._polls.delete(key);
    }
  }

  /**
   * Get current state for a project step.
   */
  getState(projectId, step) {
    return this._state.get(`${projectId}_${step}`) || null;
  }

  // ════════════════════════════════════════════════════════
  // POLLING
  // ════════════════════════════════════════════════════════

  async _poll(key) {
    const state = this._state.get(key);
    if (!state) return;

    const { projectId, step } = state;
    state.pollCount++;

    try {
      const resp = await fetch(
        `${this._backendUrl}/api/workflow/step${step}/${projectId}/status`,
        { signal: AbortSignal.timeout(10000) }
      );

      if (!resp.ok) {
        console.warn(`[Monitor] Step ${step} status HTTP ${resp.status}`);
        return;
      }

      const data = await resp.json();
      state.lastData = data;

      // Update attempt log
      if (data.attemptLog?.length) {
        state.attemptLog = data.attemptLog;
      }

      // ETA estimation
      if (data.status === 'running') {
        const elapsed = Date.now() - state.startTime;
        state.etaHistory.push(elapsed);
        state.estimatedTotalMs = this._estimateEta(state.etaHistory, state.pollCount);
      }

      // Handle terminal states
      if (data.status === 'completed' || data.status === 'failed' ||
          data.status === 'cancelled' || data.status === 'skipped') {
        this.stopMonitoring(projectId, step);
      }

      this._renderProgress(state);
      this._onStepUpdate({ step, projectId, status: data.status, data });
      this._persistState(key, state);

    } catch (err) {
      console.warn(`[Monitor] Poll error step ${step}: ${err.message}`);
    }
  }

  // ════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════

  _renderProgress(state) {
    const container = document.getElementById(state.containerId);
    if (!container) return;

    const data = state.lastData || {};

    container.innerHTML = `
      <div class="step-monitor" data-step="${state.step}" data-status="${state.lastData?.status || 'starting'}">

        <!-- Header row -->
        <div class="step-monitor__header">
          <div class="step-monitor__title">
            ${state.step === 4 ? '🎬 Animação' : '🎵 Música'}
            <span class="step-monitor__step-label">Etapa ${state.step}</span>
          </div>
          <span class="step-monitor__status-badge status-${data.status || 'starting'}">
            ${this._statusLabel(data.status)}
          </span>
        </div>

        <!-- Provider info -->
        ${data.provider ? `
          <div class="step-monitor__provider">
            ${this._providerIcon(data.provider)}
            <span>${this._providerLabel(data.provider)}</span>
            ${data.fallback ? '<span class="step-monitor__fallback-badge">Fallback</span>' : ''}
          </div>
        ` : ''}

        <!-- Progress bar -->
        <div class="step-monitor__progress-bar">
          <div class="step-monitor__progress-fill" style="width: ${this._calcProgress(state)}%"></div>
        </div>

        <!-- ETA -->
        ${state.estimatedTotalMs && data.status === 'running' ? `
          <div class="step-monitor__eta">
            ⏱️ ETA estimado: ~${this._formatMs(state.estimatedTotalMs - (Date.now() - state.startTime))}
          </div>
        ` : ''}

        <!-- Result -->
        ${data.status === 'completed' && data.result ? `
          <div class="step-monitor__result">
            ${this._renderResult(state.step, data.result)}
          </div>
        ` : ''}

        <!-- Error state -->
        ${data.status === 'failed' ? `
          <div class="step-monitor__error">
            <span class="step-monitor__error-icon">⚠️</span>
            <span>${data.error?.message || 'Erro desconhecido'}</span>
            <div class="step-monitor__error-actions">
              <button class="btn btn--sm btn--primary" onclick="window.__videoforge?.retryStep(${state.step}, '${state.projectId}')">
                🔄 Tentar novamente
              </button>
              <button class="btn btn--sm btn--secondary" onclick="window.__videoforge?.changeProvider(${state.step}, '${state.projectId}')">
                🔀 Trocar API
              </button>
              <button class="btn btn--sm btn--ghost" onclick="window.__videoforge?.skipStep(${state.step}, '${state.projectId}')">
                ⏭️ Pular etapa
              </button>
            </div>
          </div>
        ` : ''}

        <!-- Attempt history timeline -->
        ${state.attemptLog?.length ? `
          <details class="step-monitor__history">
            <summary>📋 Histórico de tentativas (${state.attemptLog.length})</summary>
            <div class="step-monitor__timeline">
              ${state.attemptLog.map(a => `
                <div class="step-monitor__timeline-item status-${a.status}">
                  <span class="step-monitor__timeline-icon">${this._attemptIcon(a.status)}</span>
                  <span class="step-monitor__timeline-provider">${this._providerLabel(a.provider)}</span>
                  <span class="step-monitor__timeline-status">${this._statusLabel(a.status)}</span>
                  ${a.elapsedMs ? `<span class="step-monitor__timeline-time">${Math.round(a.elapsedMs / 1000)}s</span>` : ''}
                  ${a.message ? `<span class="step-monitor__timeline-msg">${a.message}</span>` : ''}
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}

        <!-- Poll counter (debug) -->
        <div class="step-monitor__footer">
          <span>Atualizações: ${state.pollCount}</span>
          <span>${new Date().toLocaleTimeString('pt-BR')}</span>
        </div>

      </div>
    `;
  }

  _renderResult(step, result) {
    if (step === 4) {
      return `
        <div class="step-monitor__result-animations">
          <strong>✅ ${result.sceneCount || result.animations?.length || 0} cenas animadas</strong>
          <span>via ${this._providerLabel(result.provider)}</span>
        </div>
      `;
    }
    if (step === 6) {
      if (result.skipped) return '<span class="step-monitor__result-skipped">⏭️ Música ignorada</span>';
      return `
        <div class="step-monitor__result-music">
          <strong>✅ Música gerada</strong>
          ${result.trackCount ? `<span>${result.trackCount} faixa(s)</span>` : ''}
          ${result.duration ? `<span>${result.duration}s</span>` : ''}
          ${result.musicFile ? `
            <audio controls class="step-monitor__audio-player">
              <source src="${this._backendUrl}/api/files/${encodeURIComponent(result.musicFile)}" type="audio/mpeg">
            </audio>
          ` : ''}
        </div>
      `;
    }
    return '';
  }

  // ════════════════════════════════════════════════════════
  // SOCKET.IO — Real-time pushes (faster than polling)
  // ════════════════════════════════════════════════════════

  _initSocketListeners() {
    if (!this._socket) return;

    const events = [
      'step4:attempt', 'step4:completed', 'step4:failed',
      'step4:fallback', 'step4:skipped', 'step4:cancelled',
      'step6:attempt', 'step6:completed', 'step6:failed',
      'step6:fallback', 'step6:skipped', 'step6:cancelled',
      'animation:chain', 'animation:success', 'animation:fallback',
    ];

    events.forEach(event => {
      this._socket.on(event, (data) => {
        const step      = event.startsWith('step4') ? 4 : 6;
        const projectId = data.projectId;
        if (!projectId) return;

        const key   = `${projectId}_${step}`;
        const state = this._state.get(key);

        if (state) {
          // Force an immediate poll to get fresh data
          this._poll(key);
        }

        this._onStepUpdate({ step, projectId, event, data });
      });
    });
  }

  // ════════════════════════════════════════════════════════
  // HELPERS
  // ════════════════════════════════════════════════════════

  _calcProgress(state) {
    const data = state.lastData;
    if (!data) return 5;
    switch (data.status) {
      case 'completed': return 100;
      case 'failed':    return 100;
      case 'cancelled': return 100;
      case 'skipped':   return 100;
      case 'running': {
        const elapsed    = Date.now() - state.startTime;
        const estimated  = state.estimatedTotalMs || 120000; // default 2min
        return Math.min(95, Math.round((elapsed / estimated) * 100));
      }
      default: return 5;
    }
  }

  _estimateEta(history, pollCount) {
    if (history.length < 3) return null;
    // Moving average of last 5 data points
    const recent = history.slice(-5);
    const avg    = recent.reduce((a, b) => a + b, 0) / recent.length;
    // Crude extrapolation — step completes when elapsed stops growing
    // Use 3x current avg as rough total estimate
    return avg * 3;
  }

  _statusLabel(status) {
    const labels = {
      starting:    '⏳ Iniciando',
      running:     '🔄 Em execução',
      completed:   '✅ Concluído',
      failed:      '❌ Falhou',
      cancelled:   '⛔ Cancelado',
      skipped:     '⏭️ Ignorado',
      cancelling:  '⏸️ Cancelando',
    };
    return labels[status] || status || '—';
  }

  _providerLabel(provider) {
    const labels = {
      runway:  'Runway Gen-3',
      pika:    'Pika Labs',
      mureka:  'Mureka',
      udio:    'Udio',
      static:  'Imagens Estáticas',
      static_images: 'Imagens Estáticas',
      none:    'Sem música',
    };
    return labels[provider] || provider || 'Desconhecido';
  }

  _providerIcon(provider) {
    const icons = {
      runway: '🎬',
      pika:   '⚡',
      mureka: '🎵',
      udio:   '🎶',
      static: '🖼️',
      none:   '🔇',
    };
    return `<span class="step-monitor__provider-icon">${icons[provider] || '🤖'}</span>`;
  }

  _attemptIcon(status) {
    return { success: '✅', failed: '❌', skipped: '⏭️', running: '🔄' }[status] || '•';
  }

  _formatMs(ms) {
    if (!ms || ms < 0) return '0s';
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  _persistState(key, state) {
    try {
      const toSave = {
        ...state,
        savedAt: Date.now(),
        // Don't persist DOM references
        containerId: state.containerId,
      };
      localStorage.setItem(`vf_monitor_${key}`, JSON.stringify(toSave));
    } catch {}
  }
}

// ── CSS for the monitor component ──────────────────────
(function injectStyles() {
  if (document.getElementById('vf-monitor-styles')) return;
  const style = document.createElement('style');
  style.id    = 'vf-monitor-styles';
  style.textContent = `
    .step-monitor {
      background: var(--surface, #1a1a2e);
      border: 1px solid var(--border, #333);
      border-radius: 12px;
      padding: 16px;
      font-family: var(--font-body, sans-serif);
      margin-bottom: 12px;
    }
    .step-monitor__header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }
    .step-monitor__title {
      font-weight: 600;
      font-size: 14px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .step-monitor__step-label {
      font-size: 11px;
      opacity: 0.5;
      font-weight: 400;
    }
    .step-monitor__status-badge {
      padding: 3px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
    }
    .status-running    { background: #1a3a5c; color: #60a5fa; }
    .status-completed  { background: #1a3a2c; color: #34d399; }
    .status-failed     { background: #3a1a1a; color: #f87171; }
    .status-skipped    { background: #2a2a2a; color: #9ca3af; }
    .status-cancelled  { background: #2a1a2a; color: #c084fc; }
    .status-starting   { background: #2a2a1a; color: #fbbf24; }
    .step-monitor__provider {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      margin-bottom: 8px;
      opacity: 0.8;
    }
    .step-monitor__fallback-badge {
      background: #3a2a1a;
      color: #fb923c;
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 10px;
    }
    .step-monitor__progress-bar {
      height: 4px;
      background: rgba(255,255,255,0.1);
      border-radius: 2px;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .step-monitor__progress-fill {
      height: 100%;
      background: var(--accent, #6366f1);
      border-radius: 2px;
      transition: width 0.5s ease;
    }
    .step-monitor__eta {
      font-size: 12px;
      opacity: 0.6;
      margin-bottom: 8px;
    }
    .step-monitor__error {
      background: rgba(239,68,68,0.1);
      border: 1px solid rgba(239,68,68,0.3);
      border-radius: 8px;
      padding: 10px 12px;
      margin-top: 8px;
    }
    .step-monitor__error-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .step-monitor__audio-player {
      width: 100%;
      margin-top: 8px;
      height: 36px;
    }
    .step-monitor__history {
      margin-top: 10px;
      font-size: 12px;
    }
    .step-monitor__history summary {
      cursor: pointer;
      opacity: 0.6;
      margin-bottom: 6px;
    }
    .step-monitor__timeline {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 150px;
      overflow-y: auto;
    }
    .step-monitor__timeline-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 0;
      border-bottom: 1px solid rgba(255,255,255,0.05);
    }
    .step-monitor__timeline-msg {
      opacity: 0.5;
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .step-monitor__footer {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      opacity: 0.4;
      margin-top: 8px;
    }
    .step-monitor__result-music audio { width: 100%; }
  `;
  document.head.appendChild(style);
})();

// ── Global export ─────────────────────────────────────
window.WorkflowStatusMonitor = WorkflowStatusMonitor;
