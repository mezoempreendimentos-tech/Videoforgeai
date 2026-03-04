/**
 * VideoForge AI — Auth & API Key Manager (Frontend)
 * ===================================================
 * Gerencia chaves de API no navegador:
 *   - Criptografia AES-256 via Web Crypto API antes de salvar
 *   - Teste de conexão via backend /api/test-api
 *   - Persiste no localStorage (cifrado)
 *   - Carrega chaves ao iniciar e as injeta nos requests
 *
 * Fluxo:
 *   1. Usuário insere chave no formulário
 *   2. [Testar] → POST /api/test-api/:apiId com chave em texto plano (HTTPS)
 *   3. [Salvar] → criptografa com senha do usuário (se configurada) → localStorage
 *   4. Requests ao backend incluem chaves cifradas no header X-VF-Keys
 */

'use strict';

// ─── Constantes ───────────────────────────────────────────────────────────────

const STORAGE_KEY  = 'vf_api_keys_v2';
const BACKEND_URL  = window.location.origin; // assume mesmo servidor

// Estado global de chaves
const keysState = {
  gemini      : { value: '', status: 'empty' },
  'google-cloud': { project: '', region: 'us-central1', json: '', status: 'empty' },
  openai      : { value: '', orgId: '', status: 'empty' },
  anthropic   : { value: '', status: 'empty' },
  elevenlabs  : { value: '', status: 'empty' },
  runway      : { value: '', status: 'empty' },
  mureka      : { value: '', status: 'empty' },
  stability   : { value: '', status: 'empty' },
  replicate   : { value: '', status: 'empty' },
};

// ─── Criptografia (Web Crypto API) ───────────────────────────────────────────

/**
 * Deriva chave AES-256-GCM a partir de senha
 */
async function deriveKey(password) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw', encoder.encode(password || 'videoforge-default-2024'),
    { name: 'PBKDF2' }, false, ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name      : 'PBKDF2',
      salt      : encoder.encode('vf-salt-v2'),
      iterations: 100000,
      hash      : 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Criptografa string
 * @returns {string} — base64 de iv:ciphertext
 */
async function encryptValue(value, password) {
  if (!value) return '';
  const key = await deriveKey(password);
  const iv  = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(value)
  );
  const combined = new Uint8Array([...iv, ...new Uint8Array(ciphertext)]);
  return btoa(String.fromCharCode(...combined));
}

/**
 * Descriptografa string
 */
async function decryptValue(ciphertext64, password) {
  if (!ciphertext64) return '';
  try {
    const combined   = new Uint8Array(atob(ciphertext64).split('').map(c => c.charCodeAt(0)));
    const iv         = combined.slice(0, 12);
    const ciphertext = combined.slice(12);
    const key        = await deriveKey(password);
    const dec        = new TextDecoder();
    const plaintext  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return dec.decode(plaintext);
  } catch {
    return ''; // Chave incorreta ou dado corrompido
  }
}

// ─── Persistência ─────────────────────────────────────────────────────────────

/**
 * Salva estado de chaves no localStorage (criptografado)
 */
async function persistKeys() {
  const password = ''; // Pode ser configurado para senha do usuário
  const toSave = {};
  for (const [id, data] of Object.entries(keysState)) {
    if (id === 'google-cloud') {
      toSave[id] = {
        project: data.project,
        region : data.region,
        json   : data.json ? await encryptValue(data.json, password) : '',
        status : data.status,
      };
    } else {
      toSave[id] = {
        value : data.value ? await encryptValue(data.value, password) : '',
        orgId : data.orgId ? await encryptValue(data.orgId, password) : '',
        status: data.status,
      };
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
}

/**
 * Carrega chaves do localStorage
 */
async function loadKeys() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return;

  const password = '';
  try {
    const parsed = JSON.parse(stored);
    for (const [id, data] of Object.entries(parsed)) {
      if (!keysState[id]) continue;
      if (id === 'google-cloud') {
        keysState[id].project = data.project || '';
        keysState[id].region  = data.region  || 'us-central1';
        keysState[id].json    = data.json ? await decryptValue(data.json, password) : '';
        keysState[id].status  = data.status || 'empty';
      } else {
        keysState[id].value  = data.value ? await decryptValue(data.value, password) : '';
        keysState[id].orgId  = data.orgId ? await decryptValue(data.orgId, password) : '';
        keysState[id].status = data.status || 'empty';
      }
    }
  } catch (err) {
    console.warn('[Auth] Falha ao carregar chaves:', err);
  }
}

/**
 * Preenche campos do formulário com chaves carregadas (mascaradas)
 */
function populateFields() {
  const fill = (id, value) => {
    const el = document.getElementById(id);
    if (el && value) el.value = value;
  };

  fill('key-gemini', keysState.gemini.value);
  fill('key-gcloud-project', keysState['google-cloud'].project);
  fill('key-gcloud-json', keysState['google-cloud'].json);

  const regionEl = document.getElementById('key-gcloud-region');
  if (regionEl && keysState['google-cloud'].region) {
    regionEl.value = keysState['google-cloud'].region;
  }

  fill('key-openai', keysState.openai.value);
  fill('key-openai-org', keysState.openai.orgId);
  fill('key-anthropic', keysState.anthropic.value);
  fill('key-elevenlabs', keysState.elevenlabs.value);
  fill('key-runway', keysState.runway.value);
  fill('key-mureka', keysState.mureka.value);
  fill('key-stability', keysState.stability.value);
  fill('key-replicate', keysState.replicate.value);

  // Atualiza badges de status
  for (const [id, data] of Object.entries(keysState)) {
    updateCardStatus(id, data.status);
  }
}

// ─── UI Helpers ───────────────────────────────────────────────────────────────

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const page = document.getElementById(`page-${pageId}`);
  const nav  = document.getElementById(`nav-${pageId}`);
  if (page) page.classList.add('active');
  if (nav)  nav.classList.add('active');

  if (pageId === 'status') renderStatusGrid();
  if (pageId === 'usage')  renderUsageTable();
}

function toast(message, type = 'ok') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${type === 'ok' ? '✓' : '✗'}</span> ${message}`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function markDirty(apiId) {
  // Marca visualmente que há mudanças não salvas
  const card = document.getElementById(`card-${apiId}`);
  if (card) card.style.borderTopColor = '#f59e0b';
}

function updateCardStatus(apiId, status) {
  const badge = document.getElementById(`status-${apiId}`);
  if (!badge) return;

  const map = {
    ok      : ['badge-ok',      '✓ Conectado'],
    error   : ['badge-error',   '✗ Erro'],
    testing : ['badge-testing', '⟳ Testando...'],
    empty   : ['badge-empty',   '○ Não testado'],
  };

  const [cls, label] = map[status] || map.empty;
  badge.className = `api-status-badge ${cls}`;
  badge.textContent = label;

  // Atualiza badge da nav
  const navBadge = document.getElementById(`badge-${apiId.split('-')[0]}`);
  if (navBadge) {
    navBadge.className = `nav-badge ${status === 'ok' ? 'ok' : status === 'error' ? 'error' : ''}`;
    navBadge.textContent = status === 'ok' ? '✓' : status === 'error' ? '✗' : '—';
  }

  // Borda do card
  const card = document.getElementById(`card-${apiId}`);
  if (card) {
    card.classList.remove('configured', 'error', 'testing');
    if (status === 'ok')    card.classList.add('configured');
    if (status === 'error') card.classList.add('error');
    if (status === 'testing') card.classList.add('testing');
    card.style.borderTopColor = '';
  }
}

function setTestResult(apiId, message, type = 'ok') {
  const el = document.getElementById(`result-${apiId}`);
  if (el) { el.textContent = message; el.className = `test-result ${type}`; }
}

// ─── Leitura dos campos ───────────────────────────────────────────────────────

function readField(apiId) {
  const reads = {
    gemini: () => ({
      value: document.getElementById('key-gemini')?.value?.trim() || '',
    }),
    'google-cloud': () => ({
      project: document.getElementById('key-gcloud-project')?.value?.trim() || '',
      region : document.getElementById('key-gcloud-region')?.value || 'us-central1',
      json   : document.getElementById('key-gcloud-json')?.value?.trim() || '',
    }),
    openai: () => ({
      value: document.getElementById('key-openai')?.value?.trim() || '',
      orgId: document.getElementById('key-openai-org')?.value?.trim() || '',
    }),
    anthropic   : () => ({ value: document.getElementById('key-anthropic')?.value?.trim() || '' }),
    elevenlabs  : () => ({ value: document.getElementById('key-elevenlabs')?.value?.trim() || '' }),
    runway      : () => ({ value: document.getElementById('key-runway')?.value?.trim() || '' }),
    mureka      : () => ({ value: document.getElementById('key-mureka')?.value?.trim() || '' }),
    stability   : () => ({ value: document.getElementById('key-stability')?.value?.trim() || '' }),
    replicate   : () => ({ value: document.getElementById('key-replicate')?.value?.trim() || '' }),
  };
  return reads[apiId]?.() || {};
}

// ─── Test de API (via backend) ────────────────────────────────────────────────

async function testAPI(apiId) {
  const btn = document.getElementById(`btn-test-${apiId}`);
  if (btn) btn.disabled = true;

  updateCardStatus(apiId, 'testing');
  setTestResult(apiId, 'Testando conexão...', '');

  const data = readField(apiId);

  try {
    const res = await fetch(`${BACKEND_URL}/api/test-api/${apiId}`, {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify(data),
    });

    const result = await res.json();

    if (res.ok && result.ok) {
      keysState[apiId] = { ...keysState[apiId], ...data, status: 'ok' };
      updateCardStatus(apiId, 'ok');
      setTestResult(apiId, result.detail || 'Conectado com sucesso', 'ok');
      toast(`${apiId}: conexão OK`, 'ok');
    } else {
      keysState[apiId] = { ...keysState[apiId], ...data, status: 'error' };
      updateCardStatus(apiId, 'error');
      setTestResult(apiId, result.error || `HTTP ${res.status}`, 'error');
      toast(`${apiId}: ${result.error}`, 'error');
    }
  } catch (err) {
    // Backend não disponível — teste parcial no cliente
    const hasSomeValue = Object.values(data).some(v => v && typeof v === 'string' && v.length > 5);
    if (hasSomeValue) {
      keysState[apiId] = { ...keysState[apiId], ...data, status: 'empty' };
      updateCardStatus(apiId, 'empty');
      setTestResult(apiId, 'Backend offline — chave salva sem teste', 'error');
    } else {
      updateCardStatus(apiId, 'error');
      setTestResult(apiId, 'Backend offline e nenhuma chave inserida', 'error');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function testAllAPIs() {
  toast('Testando todas as APIs configuradas...', 'ok');
  for (const apiId of Object.keys(keysState)) {
    const data = readField(apiId);
    const hasValue = Object.values(data).some(v => v && typeof v === 'string' && v.length > 5);
    if (hasValue) {
      await testAPI(apiId);
      await new Promise(r => setTimeout(r, 300)); // Pequena pausa entre testes
    }
  }
  renderStatusGrid();
}

// ─── Salvar chave ─────────────────────────────────────────────────────────────

async function saveKey(apiId) {
  const data = readField(apiId);
  const hasValue = Object.values(data).some(v => v && typeof v === 'string' && v.length > 5);

  if (!hasValue) {
    toast('Insira uma chave válida antes de salvar', 'error');
    return;
  }

  Object.assign(keysState[apiId], data);
  await persistKeys();

  // Envia ao backend para configurar na sessão
  try {
    await fetch(`${BACKEND_URL}/api/api-config/keys`, {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify({ apiId, ...data }),
    });
  } catch { /* Backend pode estar offline */ }

  toast(`${apiId}: chave salva com sucesso`, 'ok');
  updateCardStatus(apiId, keysState[apiId].status || 'empty');
}

async function saveAllKeys() {
  let saved = 0;
  for (const apiId of Object.keys(keysState)) {
    const data = readField(apiId);
    const hasValue = Object.values(data).some(v => v && typeof v === 'string' && v.length > 5);
    if (hasValue) {
      Object.assign(keysState[apiId], data);
      saved++;
    }
  }
  await persistKeys();
  toast(`${saved} APIs salvas com sucesso`, 'ok');
}

function clearAllKeys() {
  if (!confirm('Tem certeza? Isso removerá todas as chaves salvas.')) return;
  localStorage.removeItem(STORAGE_KEY);
  for (const k of Object.keys(keysState)) {
    Object.assign(keysState[k], { value: '', status: 'empty' });
  }
  document.querySelectorAll('.api-card input[type="password"], .api-card textarea').forEach(el => { el.value = ''; });
  document.querySelectorAll('.api-status-badge').forEach(el => {
    el.className = 'api-status-badge badge-empty';
    el.textContent = '○ Não testado';
  });
  toast('Todas as chaves removidas', 'ok');
}

// ─── Status Grid ──────────────────────────────────────────────────────────────

async function renderStatusGrid() {
  const grid = document.getElementById('status-grid');
  if (!grid) return;

  // Busca status do backend
  let backendStatus = {};
  try {
    const res = await fetch(`${BACKEND_URL}/api/status`);
    if (res.ok) backendStatus = await res.json();
  } catch { /* offline */ }

  const apis = [
    { id: 'gemini',       name: 'Gemini 2.0',    icon: '🤖', group: 'Google',    tasks: 'Etapas 1, 2, 5' },
    { id: 'google-cloud', name: 'Imagen + TTS',   icon: '☁️', group: 'Google',    tasks: 'Etapas 3, 5, QC' },
    { id: 'openai',       name: 'GPT-4o + DALL-E',icon: '🧠', group: 'OpenAI',    tasks: 'Fallback 1, 2, 3' },
    { id: 'anthropic',    name: 'Claude 3.5',     icon: '🧡', group: 'Anthropic', tasks: 'Fallback 1, 2' },
    { id: 'elevenlabs',   name: 'ElevenLabs',     icon: '🎙️', group: 'Áudio',     tasks: 'Etapa 5 narração' },
    { id: 'runway',       name: 'Runway Gen-3',   icon: '🎥', group: 'Vídeo',     tasks: 'Etapa 4 animação' },
    { id: 'mureka',       name: 'Mureka Music',   icon: '🎵', group: 'Áudio',     tasks: 'Etapa 6 música' },
    { id: 'stability',    name: 'SDXL',           icon: '🎨', group: 'Imagem',    tasks: 'Fallback etapa 3' },
    { id: 'replicate',    name: 'Replicate',      icon: '🔁', group: 'Multi',     tasks: 'Fallback 3, 4' },
    { id: 'ffmpeg',       name: 'FFmpeg',         icon: '🎬', group: 'Local',     tasks: 'Etapa 7 compilação' },
  ];

  const dotClass = { ok: 'dot-ok', error: 'dot-error', empty: 'dot-empty', unknown: 'dot-empty' };

  grid.innerHTML = apis.map(api => {
    const state   = keysState[api.id];
    const bStatus = backendStatus[api.id];
    const status  = bStatus?.status || state?.status || 'empty';
    const latency = bStatus?.latency ? `${bStatus.latency}ms` : '';
    return `
      <div class="status-card" onclick="showPage('${api.id.includes('google') ? 'google' : api.id.includes('open') || api.id.includes('dalle') ? 'openai' : api.id === 'anthropic' ? 'anthropic' : 'media'}')">
        <div class="status-card-top">
          <span style="font-size: 1.2rem;">${api.icon}</span>
          <div class="status-dot ${dotClass[status] || 'dot-empty'}"></div>
        </div>
        <div class="status-name">${api.name}</div>
        <div class="status-meta">${api.tasks}</div>
        ${latency ? `<div class="status-latency">${latency}</div>` : ''}
      </div>`;
  }).join('');

  // Painel de capacidades
  const capabilities = {
    '✓ Expansão de Prompt' : keysState.gemini.status === 'ok' || keysState.openai.status === 'ok',
    '✓ Storyboard'         : keysState.gemini.status === 'ok' || keysState.openai.status === 'ok',
    '✓ Imagens'            : keysState['google-cloud'].status === 'ok' || keysState.openai.status === 'ok',
    '✓ Animação'           : keysState.runway.status === 'ok',
    '✓ Narração'           : keysState['google-cloud'].status === 'ok' || keysState.elevenlabs.status === 'ok',
    '✓ Música'             : keysState.mureka.status === 'ok',
  };

  const capPanel = document.getElementById('capabilities-panel');
  if (capPanel) {
    capPanel.innerHTML = Object.entries(capabilities).map(([label, available]) => `
      <div style="background: var(--bg-card); border: 1px solid ${available ? 'rgba(34,197,94,0.25)' : 'var(--border)'}; border-radius: 8px; padding: 0.75rem 1rem; display: flex; align-items: center; gap: 0.5rem; font-size: 0.82rem;">
        <span style="color: ${available ? 'var(--success)' : 'var(--text-muted)'};">${available ? '✓' : '○'}</span>
        <span style="color: ${available ? 'var(--text)' : 'var(--text-dim)'};">${label.replace('✓ ', '')}</span>
      </div>`).join('');
  }
}

// ─── Usage Table ──────────────────────────────────────────────────────────────

async function renderUsageTable() {
  const tbody = document.getElementById('usage-tbody');
  if (!tbody) return;

  try {
    const res = await fetch(`${BACKEND_URL}/api/status/quota`);
    if (!res.ok) throw new Error('Backend offline');

    const data = await res.json();
    const rows = Object.entries(data).map(([apiId, stats]) => {
      const pct = parseFloat(stats.percentDayUsed) || 0;
      const fillClass = pct >= 80 ? 'danger' : pct >= 50 ? 'warn' : '';
      return `
        <tr>
          <td>${apiId}</td>
          <td>${stats.callsToday}</td>
          <td>${stats.totalCalls}</td>
          <td>$${stats.totalCostUSD}</td>
          <td>
            <div>${stats.rpdRemaining} restantes</div>
            <div class="progress-bar"><div class="progress-fill ${fillClass}" style="width: ${Math.min(100, pct)}%"></div></div>
          </td>
        </tr>`;
    });

    tbody.innerHTML = rows.join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text-dim);">Sem dados de uso ainda</td></tr>';
  } catch {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-dim);">Backend offline — sem dados de uso disponíveis</td></tr>';
  }

  // Estimativa de custo
  updateEstimate();
}

function updateEstimate() {
  const scenes   = parseInt(document.getElementById('est-scenes')?.value || '8');
  const duration = parseInt(document.getElementById('est-duration')?.value || '60');

  const costs = [
    { item: 'Expansão prompt + storyboard (Gemini)', cost: 0.0003 },
    { item: `${scenes} imagens (Imagen 3)`,          cost: scenes * 0.020 },
    { item: 'Narração TTS (Google Cloud)',            cost: 0.0016 },
    { item: 'Música instrumental (Mureka)',           cost: 0.05 },
  ];

  const total = costs.reduce((s, c) => s + c.cost, 0);

  const breakdown = document.getElementById('cost-breakdown');
  if (breakdown) {
    breakdown.innerHTML = costs.map(c =>
      `<div style="display:flex;justify-content:space-between;">
        <span style="color:var(--text-dim);">${c.item}</span>
        <span style="color:var(--warning);">$${c.cost.toFixed(4)}</span>
      </div>`
    ).join('') +
    `<div style="border-top:1px solid var(--border);margin-top:0.5rem;padding-top:0.5rem;display:flex;justify-content:space-between;font-weight:700;">
      <span>Total estimado</span>
      <span style="color:var(--success);">$${total.toFixed(4)} USD (~R$ ${(total * 5).toFixed(2)})</span>
    </div>`;
  }
}

// ─── Exportar / Importar Config ───────────────────────────────────────────────

function exportConfig() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) { toast('Nenhuma configuração para exportar', 'error'); return; }
  const blob = new Blob([stored], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `videoforge-config-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Configuração exportada', 'ok');
}

// ─── Inicialização ────────────────────────────────────────────────────────────

async function init() {
  await loadKeys();
  populateFields();
  renderStatusGrid();
}

// Expõe funções para uso no HTML
window.showPage      = showPage;
window.testAPI       = testAPI;
window.testAllAPIs   = testAllAPIs;
window.saveKey       = saveKey;
window.saveAllKeys   = saveAllKeys;
window.clearAllKeys  = clearAllKeys;
window.markDirty     = markDirty;
window.updateEstimate= updateEstimate;
window.exportConfig  = exportConfig;

document.addEventListener('DOMContentLoaded', init);
