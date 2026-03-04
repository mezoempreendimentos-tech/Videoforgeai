/**
 * VideoForge AI — Real Workflow Executor (Frontend)
 * ===================================================
 * Substitui o workflow-simulation.js — comunica com backend real via:
 *   - HTTP (fetch) para iniciar jobs, aprovações, decisões
 *   - WebSocket (Socket.IO) para eventos em tempo real
 *
 * Eventos emitidos pelo backend e tratados aqui:
 *   workflow:event → { event, stepId, data }
 *   step:start, step:progress, step:complete, step:error
 *   step:approval_required → pausa e mostra botões de ação
 *   workflow:complete, workflow:failed
 */

'use strict';

// ─── Config ───────────────────────────────────────────────────────────────────

const BACKEND_URL  = window.location.origin;
const WS_PATH      = '/socket.io';
let   socket       = null;
let   currentJobId = null;

// ─── Socket.IO Connection ─────────────────────────────────────────────────────

function connectSocket() {
  if (socket?.connected) return socket;

  // Carrega Socket.IO do backend
  if (!window.io) {
    const script = document.createElement('script');
    script.src = '/socket.io/socket.io.js';
    script.onload = () => { socket = initSocket(); };
    document.head.appendChild(script);
    return null;
  }

  return initSocket();
}

function initSocket() {
  const s = window.io(BACKEND_URL, {
    transports       : ['websocket', 'polling'],
    reconnection     : true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 10,
  });

  s.on('connect', () => {
    console.log('[WS] Conectado ao backend:', s.id);
    updateConnectionBadge(true);

    // Reinscreve no job atual (se houver — reconexão)
    if (currentJobId) s.emit('join:job', currentJobId);
  });

  s.on('disconnect', () => {
    console.log('[WS] Desconectado');
    updateConnectionBadge(false);
  });

  s.on('workflow:event', handleWorkflowEvent);
  s.on('job:completed',  handleJobCompleted);
  s.on('job:failed',     handleJobFailed);
  s.on('job:progress',   ({ progress }) => updateGlobalProgress(progress));

  socket = s;
  return s;
}

function updateConnectionBadge(connected) {
  const badge = document.getElementById('ws-status-badge');
  if (!badge) return;
  badge.textContent = connected ? '● Conectado' : '○ Desconectado';
  badge.style.color = connected ? 'var(--success)' : 'var(--danger)';
}

// ─── Workflow API ─────────────────────────────────────────────────────────────

/**
 * Inicia um novo job de geração de vídeo
 * @param {object} projectParams — parâmetros do projeto
 * @param {object} options       — { autoMode, selectedApis }
 * @returns {string}             — jobId
 */
async function startWorkflow(projectParams, options = {}) {
  // Carrega chaves de API do localStorage
  const apiKeys = loadAPIKeysForRequest();

  const res = await fetch(`${BACKEND_URL}/api/workflow/start`, {
    method : 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-VF-Keys'   : JSON.stringify(apiKeys), // Chaves cifradas
    },
    body: JSON.stringify({ params: projectParams, options }),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.message || `HTTP ${res.status}`);
  }

  const { jobId } = await res.json();
  currentJobId = jobId;

  // Inscreve no room do job via WebSocket
  if (socket?.connected) {
    socket.emit('join:job', jobId);
  }

  console.log('[Executor] Job iniciado:', jobId);
  return jobId;
}

/**
 * Aprova etapa (modo manual)
 */
async function approveStep(jobId, stepId) {
  return fetch(`${BACKEND_URL}/api/workflow/${jobId}/approve/${stepId}`, {
    method : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body   : JSON.stringify({ action: 'approved' }),
  });
}

/**
 * Solicita refazer etapa com outra API
 */
async function retryWithApi(jobId, stepId, newApiId) {
  return fetch(`${BACKEND_URL}/api/workflow/${jobId}/retry/${stepId}`, {
    method : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body   : JSON.stringify({ action: 'retry', newApiId }),
  });
}

/**
 * Pula etapa (caso API falhe ou usuário queira)
 */
async function skipStep(jobId, stepId) {
  return fetch(`${BACKEND_URL}/api/workflow/${jobId}/skip/${stepId}`, {
    method : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body   : JSON.stringify({ action: 'skip' }),
  });
}

/**
 * Obtém status atual do job
 */
async function getJobStatus(jobId) {
  const res = await fetch(`${BACKEND_URL}/api/workflow/${jobId}/status`);
  return res.json();
}

/**
 * Cancela job em execução
 */
async function cancelJob(jobId) {
  return fetch(`${BACKEND_URL}/api/workflow/${jobId}/cancel`, { method: 'POST' });
}

// ─── Event Handlers ───────────────────────────────────────────────────────────

function handleWorkflowEvent({ event, data, jobId, timestamp }) {
  if (jobId !== currentJobId) return;

  const handlers = {
    'workflow:start'       : () => onWorkflowStart(data),
    'step:start'           : () => onStepStart(data),
    'step:progress'        : () => onStepProgress(data),
    'step:complete'        : () => onStepComplete(data),
    'step:error'           : () => onStepError(data),
    'step:skipped'         : () => onStepSkipped(data),
    'step:approval_required': () => onApprovalRequired(data),
    'step:retry'           : () => onStepRetry(data),
    'step:fallback'        : () => onStepFallback(data),
    'workflow:complete'    : () => onWorkflowComplete(data),
    'workflow:failed'      : () => onWorkflowFailed(data),
  };

  const handler = handlers[event];
  if (handler) handler();

  // Adiciona ao log em tempo real
  appendToExecutionLog({ event, data, timestamp });
}

function handleJobCompleted({ jobId, result }) {
  if (jobId === currentJobId) onWorkflowComplete(result);
}

function handleJobFailed({ jobId, error }) {
  if (jobId === currentJobId) onWorkflowFailed({ error });
}

// ─── UI Callbacks (implementados pelo app.js) ─────────────────────────────────

function onWorkflowStart(data) {
  console.log('[Executor] Workflow iniciado:', data);
  if (window.WorkflowUI) window.WorkflowUI.onStart(data);
}

function onStepStart({ stepId, label, api }) {
  console.log(`[Executor] Step iniciado: ${label} (${api})`);
  if (window.WorkflowUI) window.WorkflowUI.onStepStart(stepId, label, api);

  // Atualiza pipeline
  const stepEl = document.querySelector(`[data-step="${stepId}"]`);
  if (stepEl) {
    stepEl.classList.add('active');
    stepEl.classList.remove('pending', 'complete', 'error', 'skipped');
    const statusEl = stepEl.querySelector('.step-status');
    if (statusEl) statusEl.textContent = `Executando... (${api})`;
  }
}

function onStepProgress({ stepId, progress, message }) {
  // Barra de progresso do step
  const progressEl = document.querySelector(`[data-step="${stepId}"] .step-progress-bar`);
  if (progressEl) progressEl.style.width = `${progress}%`;

  const msgEl = document.querySelector(`[data-step="${stepId}"] .step-message`);
  if (msgEl) msgEl.textContent = message;

  updateGlobalProgress(progress);
}

function onStepComplete({ stepId, label, result }) {
  console.log(`[Executor] Step completo: ${label}`);
  const stepEl = document.querySelector(`[data-step="${stepId}"]`);
  if (stepEl) {
    stepEl.classList.remove('active', 'pending', 'error');
    stepEl.classList.add('complete');
    const statusEl = stepEl.querySelector('.step-status');
    if (statusEl) statusEl.textContent = '✓ Concluído';
    const progressEl = stepEl.querySelector('.step-progress-bar');
    if (progressEl) progressEl.style.width = '100%';
  }

  showToast(`${label}: concluído`, 'success');
}

function onStepError({ stepId, label, error, fallbackOptions }) {
  console.error(`[Executor] Step falhou: ${label} — ${error}`);
  const stepEl = document.querySelector(`[data-step="${stepId}"]`);
  if (stepEl) {
    stepEl.classList.add('error');
    stepEl.classList.remove('active');
    const statusEl = stepEl.querySelector('.step-status');
    if (statusEl) statusEl.textContent = `✗ Erro: ${error.slice(0, 60)}`;
  }

  // Exibe banner de erro com opções
  showErrorBanner(stepId, label, error, fallbackOptions || []);
}

function onStepSkipped({ stepId, label }) {
  const stepEl = document.querySelector(`[data-step="${stepId}"]`);
  if (stepEl) {
    stepEl.classList.add('skipped');
    const statusEl = stepEl.querySelector('.step-status');
    if (statusEl) statusEl.textContent = '— Ignorado';
  }
}

function onApprovalRequired({ stepId, label, result }) {
  console.log(`[Executor] Aprovação necessária: ${label}`);
  showApprovalModal(stepId, label, result);
}

function onStepRetry({ stepId, attempt, maxRetries, error, waitMs }) {
  showToast(`Tentativa ${attempt}/${maxRetries}: ${error} (aguardando ${waitMs}ms)`, 'warning');
}

function onStepFallback({ stepId, api, reason }) {
  showToast(`Alternativa: tentando ${api}`, 'info');
}

function onWorkflowComplete({ outputFiles, videoPath, narrationPath, musicPath }) {
  console.log('[Executor] Workflow completo!', outputFiles);
  currentJobId = null;

  // Exibe resultado final
  showCompletionPanel(outputFiles);
  showToast('Vídeo gerado com sucesso!', 'success');
}

function onWorkflowFailed({ error }) {
  console.error('[Executor] Workflow falhou:', error);
  currentJobId = null;
  showToast(`Workflow falhou: ${error}`, 'error');
}

// ─── UI Components (stub — implementado pelo real-components.js) ──────────────

function showApprovalModal(stepId, label, result) {
  if (window.UIComponents?.showApprovalModal) {
    window.UIComponents.showApprovalModal(stepId, label, result, {
      onApprove : () => approveStep(currentJobId, stepId),
      onRetry   : (newApi) => retryWithApi(currentJobId, stepId, newApi),
      onSkip    : () => skipStep(currentJobId, stepId),
    });
  }
}

function showErrorBanner(stepId, label, error, fallbackOptions) {
  if (window.UIComponents?.showErrorBanner) {
    window.UIComponents.showErrorBanner(stepId, label, error, fallbackOptions, {
      onRetry : () => retryWithApi(currentJobId, stepId, null),
      onSwitch: (newApi) => retryWithApi(currentJobId, stepId, newApi),
      onSkip  : () => skipStep(currentJobId, stepId),
    });
  }
}

function showCompletionPanel(outputFiles) {
  const panel = document.getElementById('completion-panel');
  if (!panel) return;

  panel.innerHTML = outputFiles.map(f => `
    <div class="output-file">
      <span>${f.type === 'video' ? '🎬' : f.type === 'narration' ? '🎙️' : '🎵'}</span>
      <span>${f.path?.split('/').pop() || f.type}</span>
      <a href="${BACKEND_URL}/api/workflow/${currentJobId}/download/${f.type}" download class="btn-download">⬇ Baixar</a>
    </div>`).join('');

  panel.style.display = 'block';
}

function showToast(message, type = 'info') {
  if (window.UIComponents?.toast) window.UIComponents.toast(message, type);
  else console.log(`[Toast:${type}] ${message}`);
}

function appendToExecutionLog({ event, data, timestamp }) {
  const log = document.getElementById('execution-log');
  if (!log) return;

  const line = document.createElement('div');
  line.className = `log-line log-${event.includes('error') ? 'error' : event.includes('complete') ? 'success' : 'info'}`;
  line.innerHTML = `<span class="log-ts">${new Date(timestamp).toLocaleTimeString('pt-BR')}</span> ${event} ${data?.message || data?.label || ''}`;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}

function updateGlobalProgress(pct) {
  const bar = document.getElementById('global-progress-bar');
  if (bar) bar.style.width = `${Math.min(100, pct)}%`;
}

// ─── Carrega chaves cifradas para enviar ao backend ───────────────────────────

function loadAPIKeysForRequest() {
  const stored = localStorage.getItem('vf_api_keys_v2');
  return stored ? JSON.parse(stored) : {};
}

// ─── Download de arquivos gerados ─────────────────────────────────────────────

async function downloadOutput(jobId, fileType) {
  const url = `${BACKEND_URL}/api/workflow/${jobId}/download/${fileType}`;
  const a   = document.createElement('a');
  a.href    = url;
  a.download= '';
  a.click();
}

// ─── Init ──────────────────────────────────────────────────────────────────────

function init() {
  socket = connectSocket();
}

// Expõe funções
window.RealWorkflow = {
  start      : startWorkflow,
  approve    : approveStep,
  retry      : retryWithApi,
  skip       : skipStep,
  getStatus  : getJobStatus,
  cancel     : cancelJob,
  download   : downloadOutput,
  connect    : connectSocket,
};

document.addEventListener('DOMContentLoaded', init);
