/**
 * VideoForge AI — UI Components
 * ================================
 * Biblioteca de componentes visuais reutilizáveis para o frontend VideoForge.
 *
 * Componentes incluídos:
 *   - Toast notifications (success, error, warning, info)
 *   - Modal de aprovação de etapa (Aprovado / Revisar / Refazer / Pular)
 *   - Modal de confirmação de impacto (ao pular etapa)
 *   - Progress bar de pipeline com etapas visuais
 *   - Painel de histórico de tentativas
 *   - Banner de erro com opções de fallback
 *   - Indicador de conexão WebSocket
 *   - Spinner / skeleton loaders
 *   - Drawer lateral de resultado de etapa
 *
 * Sem dependências externas. Puro vanilla JS + CSS injetado.
 */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// CSS INJETADO — estilos de todos os componentes
// (inserido uma única vez no <head>)
// ─────────────────────────────────────────────────────────────────────────────

function _injectComponentStyles() {
  if (document.getElementById('vf-components-css')) return;
  const style = document.createElement('style');
  style.id = 'vf-components-css';
  style.textContent = `
    /* ── TOAST SYSTEM ─────────────────────────────────────────────────── */
    #vf-toast-container {
      position: fixed;
      bottom: 1.5rem;
      right: 1.5rem;
      z-index: 9999;
      display: flex;
      flex-direction: column-reverse;
      gap: 0.5rem;
      pointer-events: none;
    }
    .vf-toast {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.85rem 1.1rem;
      background: #1a1a2e;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 10px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.45);
      min-width: 280px;
      max-width: 400px;
      pointer-events: all;
      animation: toastIn 0.35s cubic-bezier(0.16,1,0.3,1) forwards;
      backdrop-filter: blur(12px);
    }
    .vf-toast.is-leaving { animation: toastOut 0.3s ease forwards; }
    .vf-toast__icon { font-size: 1.1rem; flex-shrink: 0; margin-top: 1px; }
    .vf-toast__body { flex: 1; }
    .vf-toast__title { font-weight: 600; font-size: 0.85rem; color: #f0f0f0; margin-bottom: 2px; }
    .vf-toast__message { font-size: 0.8rem; color: rgba(255,255,255,0.65); line-height: 1.4; }
    .vf-toast__close { background: none; border: none; color: rgba(255,255,255,0.4);
      cursor: pointer; font-size: 0.85rem; padding: 2px 4px; border-radius: 4px;
      transition: color 0.2s; line-height: 1; align-self: flex-start; }
    .vf-toast__close:hover { color: #f0f0f0; }
    .vf-toast--success { border-left: 3px solid #5cf77e; }
    .vf-toast--error   { border-left: 3px solid #f75c5c; }
    .vf-toast--warning { border-left: 3px solid #f7c35c; }
    .vf-toast--info    { border-left: 3px solid #4fa8f7; }
    @keyframes toastIn  { from { opacity:0; transform:translateX(1rem) scale(0.96); } to { opacity:1; transform:none; } }
    @keyframes toastOut { from { opacity:1; transform:none; } to { opacity:0; transform:translateX(1rem) scale(0.96); } }

    /* ── MODAL BASE ───────────────────────────────────────────────────── */
    .vf-modal-overlay {
      position: fixed; inset: 0; z-index: 8000;
      background: rgba(0,0,0,0.7);
      backdrop-filter: blur(6px);
      display: flex; align-items: center; justify-content: center;
      opacity: 0; transition: opacity 0.25s;
      padding: 1rem;
    }
    .vf-modal-overlay.is-visible { opacity: 1; }
    .vf-modal {
      background: #12121e;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 16px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.6);
      max-width: 560px; width: 100%;
      transform: translateY(1.5rem) scale(0.97);
      transition: transform 0.3s cubic-bezier(0.16,1,0.3,1);
      overflow: hidden;
    }
    .vf-modal-overlay.is-visible .vf-modal { transform: none; }
    .vf-modal__header {
      padding: 1.5rem 1.5rem 1rem;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      display: flex; flex-direction: column; gap: 0.4rem;
      position: relative;
    }
    .vf-modal__close {
      position: absolute; top: 1rem; right: 1rem;
      background: rgba(255,255,255,0.06); border: none;
      color: rgba(255,255,255,0.5); cursor: pointer;
      width: 28px; height: 28px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 0.8rem; transition: all 0.2s;
    }
    .vf-modal__close:hover { background: rgba(255,255,255,0.12); color: #fff; }
    .vf-modal__body { padding: 1.25rem 1.5rem; }
    .vf-modal__footer {
      padding: 1rem 1.5rem 1.5rem;
      display: flex; gap: 0.75rem; flex-wrap: wrap;
      border-top: 1px solid rgba(255,255,255,0.06);
    }

    /* ── MODAL DE APROVAÇÃO ────────────────────────────────────────────── */
    .approval-modal__step-tag {
      display: inline-flex; align-items: center; gap: 0.4rem;
      padding: 0.25rem 0.65rem;
      background: rgba(124,106,247,0.15);
      border: 1px solid rgba(124,106,247,0.25);
      border-radius: 6px;
      font-size: 0.75rem; font-weight: 600;
      color: var(--step-color, #7c6af7);
      width: fit-content;
    }
    .approval-modal__title { font-size: 1.15rem; font-weight: 700; color: #f0f0f0; }
    .approval-modal__subtitle { font-size: 0.82rem; color: rgba(255,255,255,0.5); }
    .approval-modal__preview {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 10px;
      padding: 1rem;
      font-size: 0.82rem;
      color: rgba(255,255,255,0.7);
      line-height: 1.6;
      max-height: 200px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .approval-modal__preview::-webkit-scrollbar { width: 4px; }
    .approval-modal__preview::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 2px; }
    .approval-modal__actions { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; width: 100%; }
    .btn-approve  { background: #5cf77e22; border: 1px solid #5cf77e55; color: #5cf77e; }
    .btn-revise   { background: #4fa8f722; border: 1px solid #4fa8f755; color: #4fa8f7; }
    .btn-retry    { background: #f7a35c22; border: 1px solid #f7a35c55; color: #f7a35c; }
    .btn-skip     { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); color: rgba(255,255,255,0.5); }
    .btn-approve:hover { background: #5cf77e33; }
    .btn-revise:hover  { background: #4fa8f733; }
    .btn-retry:hover   { background: #f7a35c33; }
    .btn-skip:hover    { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.7); }

    /* ── BOTÕES BASE ─────────────────────────────────────────────────── */
    .btn {
      padding: 0.6rem 1rem;
      border-radius: 8px;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
      display: inline-flex; align-items: center; justify-content: center;
      gap: 0.4rem; border: 1px solid transparent;
    }
    .btn--primary { background: #7c6af7; border-color: #7c6af7; color: #fff; }
    .btn--primary:hover { background: #9580ff; }
    .btn--primary:disabled { opacity: 0.4; cursor: not-allowed; }
    .btn--secondary { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.7); }
    .btn--secondary:hover { background: rgba(255,255,255,0.1); }

    /* ── PROGRESS PIPELINE ──────────────────────────────────────────── */
    .vf-pipeline {
      display: flex; align-items: flex-start;
      gap: 0; position: relative;
      padding: 1rem 0 0.5rem;
    }
    .vf-pipeline__step {
      display: flex; flex-direction: column; align-items: center;
      flex: 1; position: relative; gap: 0.4rem;
      cursor: default;
    }
    .vf-pipeline__step:not(:last-child)::after {
      content: ''; position: absolute;
      top: 16px; left: calc(50% + 16px);
      width: calc(100% - 32px); height: 2px;
      background: rgba(255,255,255,0.08);
      transition: background 0.4s;
    }
    .vf-pipeline__step.is-done:not(:last-child)::after { background: #7c6af7; }
    .vf-pipeline__dot {
      width: 32px; height: 32px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 0.85rem;
      background: rgba(255,255,255,0.06);
      border: 2px solid rgba(255,255,255,0.1);
      color: rgba(255,255,255,0.4);
      transition: all 0.35s cubic-bezier(0.16,1,0.3,1);
      position: relative; z-index: 1;
    }
    .vf-pipeline__step.is-active .vf-pipeline__dot {
      background: rgba(124,106,247,0.2);
      border-color: #7c6af7;
      color: #7c6af7;
      box-shadow: 0 0 0 4px rgba(124,106,247,0.15);
      animation: dotPulse 2s ease-in-out infinite;
    }
    .vf-pipeline__step.is-done .vf-pipeline__dot {
      background: #7c6af722;
      border-color: #7c6af7;
      color: #7c6af7;
    }
    .vf-pipeline__step.is-skipped .vf-pipeline__dot {
      background: rgba(255,255,255,0.04);
      border-color: rgba(255,255,255,0.12);
      color: rgba(255,255,255,0.25);
    }
    .vf-pipeline__step.is-error .vf-pipeline__dot {
      background: rgba(247,92,92,0.15);
      border-color: #f75c5c;
      color: #f75c5c;
    }
    .vf-pipeline__label {
      font-size: 0.68rem; color: rgba(255,255,255,0.4);
      text-align: center; max-width: 64px;
      line-height: 1.3; transition: color 0.25s;
    }
    .vf-pipeline__step.is-active .vf-pipeline__label { color: #7c6af7; font-weight: 600; }
    .vf-pipeline__step.is-done .vf-pipeline__label  { color: rgba(255,255,255,0.6); }
    @keyframes dotPulse {
      0%, 100% { box-shadow: 0 0 0 4px rgba(124,106,247,0.15); }
      50%       { box-shadow: 0 0 0 8px rgba(124,106,247,0.05); }
    }

    /* ── ERROR BANNER ────────────────────────────────────────────────── */
    .vf-error-banner {
      background: rgba(247,92,92,0.08);
      border: 1px solid rgba(247,92,92,0.25);
      border-radius: 10px;
      padding: 1rem 1.1rem;
      display: flex; gap: 0.85rem; align-items: flex-start;
      animation: errorBannerIn 0.3s ease;
    }
    .vf-error-banner__icon { font-size: 1.2rem; flex-shrink: 0; color: #f75c5c; }
    .vf-error-banner__body { flex: 1; }
    .vf-error-banner__title { font-weight: 700; color: #f75c5c; font-size: 0.9rem; margin-bottom: 0.3rem; }
    .vf-error-banner__message { font-size: 0.8rem; color: rgba(255,255,255,0.6); line-height: 1.5; }
    .vf-error-banner__type { font-size: 0.72rem; color: rgba(247,92,92,0.6);
      font-family: 'DM Mono', monospace; margin-top: 0.25rem; }
    .vf-error-banner__actions { display: flex; gap: 0.5rem; margin-top: 0.75rem; flex-wrap: wrap; }
    .vf-error-action { font-size: 0.78rem; padding: 0.4rem 0.75rem;
      border-radius: 6px; cursor: pointer; border: 1px solid; font-weight: 500;
      transition: all 0.2s; background: transparent; }
    .vf-error-action--retry  { border-color: #f75c5c55; color: #f75c5c; }
    .vf-error-action--switch { border-color: #f7a35c55; color: #f7a35c; }
    .vf-error-action--skip   { border-color: rgba(255,255,255,0.15); color: rgba(255,255,255,0.45); }
    .vf-error-action:hover { filter: brightness(1.2); background: rgba(255,255,255,0.05); }
    @keyframes errorBannerIn { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:none; } }

    /* ── HISTÓRICO DE TENTATIVAS ──────────────────────────────────────── */
    .vf-history-panel {
      background: rgba(255,255,255,0.02);
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 10px;
      overflow: hidden;
    }
    .vf-history-panel__header {
      padding: 0.75rem 1rem;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      display: flex; justify-content: space-between; align-items: center;
    }
    .vf-history-panel__title { font-size: 0.8rem; font-weight: 600; color: rgba(255,255,255,0.7); }
    .vf-history-panel__count { font-size: 0.72rem; color: rgba(255,255,255,0.35); }
    .vf-history-entry {
      display: grid; grid-template-columns: auto 1fr auto auto;
      align-items: center; gap: 0.75rem;
      padding: 0.6rem 1rem;
      border-bottom: 1px solid rgba(255,255,255,0.04);
      font-size: 0.78rem;
      transition: background 0.15s;
    }
    .vf-history-entry:hover { background: rgba(255,255,255,0.03); }
    .vf-history-entry:last-child { border-bottom: none; }
    .vf-history-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
    .vf-history-dot--success  { background: #5cf77e; }
    .vf-history-dot--error    { background: #f75c5c; }
    .vf-history-dot--skipped  { background: rgba(255,255,255,0.25); }
    .vf-history-dot--switched { background: #f7a35c; }
    .vf-history-info { display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
    .vf-history-step { font-weight: 600; color: rgba(255,255,255,0.75); white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; }
    .vf-history-api  { color: rgba(255,255,255,0.35); font-size: 0.72rem; }
    .vf-history-time { color: rgba(255,255,255,0.25); font-size: 0.68rem; white-space: nowrap; }
    .vf-history-duration { color: rgba(255,255,255,0.3); font-size: 0.72rem; white-space: nowrap; }

    /* ── INDICADOR DE CONEXÃO ─────────────────────────────────────────── */
    .vf-connection-indicator {
      display: inline-flex; align-items: center; gap: 0.4rem;
      padding: 0.3rem 0.65rem;
      border-radius: 6px;
      font-size: 0.75rem; font-weight: 600;
      border: 1px solid;
      transition: all 0.3s;
    }
    .vf-connection-indicator__dot {
      width: 6px; height: 6px; border-radius: 50%;
      transition: background 0.3s;
    }
    .vf-connection-indicator--connected {
      background: rgba(92,247,126,0.1); border-color: rgba(92,247,126,0.25); color: #5cf77e;
    }
    .vf-connection-indicator--connected .vf-connection-indicator__dot {
      background: #5cf77e;
      box-shadow: 0 0 0 2px rgba(92,247,126,0.2);
      animation: connPulse 2s ease infinite;
    }
    .vf-connection-indicator--disconnected {
      background: rgba(247,92,92,0.1); border-color: rgba(247,92,92,0.25); color: #f75c5c;
    }
    .vf-connection-indicator--disconnected .vf-connection-indicator__dot { background: #f75c5c; }
    .vf-connection-indicator--connecting {
      background: rgba(247,163,92,0.1); border-color: rgba(247,163,92,0.25); color: #f7a35c;
    }
    .vf-connection-indicator--connecting .vf-connection-indicator__dot {
      background: #f7a35c; animation: connPulse 0.8s ease infinite;
    }
    @keyframes connPulse {
      0%, 100% { opacity: 1; } 50% { opacity: 0.4; }
    }

    /* ── DRAWER DE RESULTADO ─────────────────────────────────────────── */
    .vf-result-drawer {
      position: fixed; right: 0; top: 0; bottom: 0;
      width: min(480px, 100vw);
      background: #0f0f1c;
      border-left: 1px solid rgba(255,255,255,0.08);
      box-shadow: -8px 0 32px rgba(0,0,0,0.4);
      z-index: 7500;
      display: flex; flex-direction: column;
      transform: translateX(100%);
      transition: transform 0.35s cubic-bezier(0.16,1,0.3,1);
    }
    .vf-result-drawer.is-open { transform: translateX(0); }
    .vf-result-drawer__header {
      padding: 1.25rem 1.5rem;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      display: flex; align-items: center; gap: 1rem;
      flex-shrink: 0;
    }
    .vf-result-drawer__title { flex: 1; font-weight: 700; color: #f0f0f0; font-size: 0.95rem; }
    .vf-result-drawer__body { flex: 1; overflow-y: auto; padding: 1.25rem 1.5rem; }
    .vf-result-drawer__footer {
      padding: 1rem 1.5rem;
      border-top: 1px solid rgba(255,255,255,0.06);
      display: flex; gap: 0.6rem;
      flex-shrink: 0;
    }

    /* ── SPINNER ─────────────────────────────────────────────────────── */
    .vf-spinner {
      width: 20px; height: 20px;
      border: 2px solid rgba(124,106,247,0.2);
      border-top-color: #7c6af7;
      border-radius: 50%;
      animation: spin 0.7s linear infinite;
      flex-shrink: 0;
    }
    .vf-spinner--sm { width: 14px; height: 14px; }
    .vf-spinner--lg { width: 32px; height: 32px; border-width: 3px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* ── SKELETON ────────────────────────────────────────────────────── */
    .vf-skeleton {
      background: linear-gradient(90deg, rgba(255,255,255,0.05) 25%, rgba(255,255,255,0.1) 50%, rgba(255,255,255,0.05) 75%);
      background-size: 200% 100%;
      border-radius: 6px;
      animation: skeletonShimmer 1.5s infinite;
    }
    @keyframes skeletonShimmer { to { background-position: -200% 0; } }

    /* ── API CARDS (Selector) ────────────────────────────────────────── */
    .api-modal-overlay {
      position: fixed; inset: 0; z-index: 9000;
      background: rgba(0,0,0,0.75);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      opacity: 0; transition: opacity 0.25s;
      padding: 1rem;
    }
    .api-modal-overlay.is-visible { opacity: 1; }
    .api-modal {
      background: #10101e;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 18px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.7);
      max-width: 680px; width: 100%;
      max-height: 90vh;
      display: flex; flex-direction: column;
      transform: translateY(2rem) scale(0.96);
      transition: transform 0.3s cubic-bezier(0.16,1,0.3,1);
      overflow: hidden;
    }
    .api-modal-overlay.is-visible .api-modal { transform: none; }
    .api-modal__header {
      padding: 1.5rem;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      position: relative;
    }
    .api-modal__step-badge {
      display: inline-flex; align-items: center; gap: 0.4rem;
      padding: 0.25rem 0.65rem;
      background: color-mix(in srgb, var(--step-color, #7c6af7) 15%, transparent);
      border: 1px solid color-mix(in srgb, var(--step-color, #7c6af7) 30%, transparent);
      border-radius: 6px;
      font-size: 0.72rem; font-weight: 600;
      color: var(--step-color, #7c6af7);
      margin-bottom: 0.5rem;
    }
    .api-modal__title { font-size: 1.2rem; font-weight: 800; color: #f0f0f0; margin-bottom: 0.25rem; }
    .api-modal__subtitle { font-size: 0.8rem; color: rgba(255,255,255,0.45); }
    .api-modal__close {
      position: absolute; top: 1.25rem; right: 1.25rem;
      background: rgba(255,255,255,0.06); border: none; cursor: pointer;
      width: 30px; height: 30px; border-radius: 50%; color: rgba(255,255,255,0.5);
      display: flex; align-items: center; justify-content: center;
      font-size: 0.75rem; transition: all 0.2s;
    }
    .api-modal__close:hover { background: rgba(255,255,255,0.12); color: #fff; }
    .api-modal__body { flex: 1; overflow-y: auto; padding: 1.25rem; }
    .api-cards-grid { display: flex; flex-direction: column; gap: 0.65rem; }
    .api-card {
      background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.07);
      border-radius: 12px;
      padding: 1rem;
      cursor: pointer;
      transition: all 0.2s;
      outline: none;
    }
    .api-card:hover { background: rgba(255,255,255,0.06); border-color: rgba(124,106,247,0.3); }
    .api-card:focus-visible { box-shadow: 0 0 0 2px #7c6af7; }
    .api-card--selected {
      background: rgba(124,106,247,0.1);
      border-color: #7c6af7;
    }
    .api-card__header { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.5rem; }
    .api-card__logo { font-size: 1.3rem; flex-shrink: 0; }
    .api-card__title-group { flex: 1; display: flex; flex-direction: column; gap: 1px; }
    .api-card__name { font-weight: 700; color: #f0f0f0; font-size: 0.88rem; }
    .api-card__provider { font-size: 0.72rem; color: rgba(255,255,255,0.4); }
    .api-card__badges { display: flex; gap: 0.4rem; align-items: center; }
    .api-card__checkmark { color: #7c6af7; font-weight: 700; font-size: 1rem; }
    .api-card__notes { font-size: 0.78rem; color: rgba(255,255,255,0.5); line-height: 1.5; margin-bottom: 0.65rem; }
    .api-card__meta { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .api-meta-item { display: flex; flex-direction: column; gap: 2px; }
    .api-meta-label { font-size: 0.65rem; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.05em; }
    .api-meta-value { font-size: 0.75rem; color: rgba(255,255,255,0.65); font-weight: 500; }
    .api-meta-value--cost { color: #f7c35c; }
    .api-status-badge { font-size: 0.65rem; padding: 0.15rem 0.45rem; border-radius: 4px; font-weight: 600; }
    .status--online   { background: rgba(92,247,126,0.12); color: #5cf77e; }
    .status--offline  { background: rgba(247,92,92,0.12);  color: #f75c5c; }
    .status--degraded { background: rgba(247,195,92,0.12); color: #f7c35c; }
    .status--unknown  { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.4); }
    .api-speed-badge { font-size: 0.72rem; font-weight: 600; color: rgba(255,255,255,0.65); }
    .speed--very-fast { color: #5cf77e; }
    .speed--fast      { color: #a0f77e; }
    .speed--medium    { color: #f7c35c; }
    .speed--slow      { color: #f77e7e; }
    .api-quality-stars { color: #f7c35c; font-size: 0.72rem; letter-spacing: 1px; }
    .api-tag { font-size: 0.65rem; padding: 0.15rem 0.4rem; border-radius: 4px; font-weight: 600; }
    .api-tag--free { background: rgba(92,247,126,0.12); color: #5cf77e; }
    .api-modal__footer {
      padding: 1rem 1.25rem;
      border-top: 1px solid rgba(255,255,255,0.06);
      display: flex; justify-content: space-between; align-items: center; gap: 1rem;
    }
    .api-modal__guard-info { display: flex; align-items: center; gap: 0.5rem;
      font-size: 0.75rem; color: rgba(255,255,255,0.4); }
    .guard-icon { font-size: 0.85rem; }
    .api-modal__actions { display: flex; gap: 0.6rem; }
    .api-pill {
      display: inline-flex; align-items: center; gap: 0.4rem;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px;
      padding: 0.3rem 0.6rem;
      font-size: 0.75rem; color: rgba(255,255,255,0.7);
    }
    .api-pill__dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
    .api-pill__change {
      background: rgba(124,106,247,0.15); border: 1px solid rgba(124,106,247,0.25);
      color: #7c6af7; border-radius: 5px; padding: 0.15rem 0.5rem;
      font-size: 0.68rem; font-weight: 600; cursor: pointer;
      transition: all 0.2s; margin-left: 0.25rem;
    }
    .api-pill__change:hover { background: rgba(124,106,247,0.25); }
  `;
  document.head.appendChild(style);
}

// ─────────────────────────────────────────────────────────────────────────────
// TOAST SYSTEM
// ─────────────────────────────────────────────────────────────────────────────

function _ensureToastContainer() {
  let container = document.getElementById('vf-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'vf-toast-container';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');
    document.body.appendChild(container);
  }
  return container;
}

const TOAST_ICONS = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };

function toast(message, type = 'info', options = {}) {
  const { title, duration = 4500, id } = options;
  _ensureToastContainer();
  const container = document.getElementById('vf-toast-container');

  // Remove toast com mesmo id se existir
  if (id) {
    const existing = document.getElementById(`vf-toast-${id}`);
    if (existing) existing.remove();
  }

  const el = document.createElement('div');
  el.className = `vf-toast vf-toast--${type}`;
  if (id) el.id = `vf-toast-${id}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <span class="vf-toast__icon" aria-hidden="true">${TOAST_ICONS[type] || 'ℹ'}</span>
    <div class="vf-toast__body">
      ${title ? `<div class="vf-toast__title">${title}</div>` : ''}
      <div class="vf-toast__message">${message}</div>
    </div>
    <button class="vf-toast__close" aria-label="Fechar notificação">✕</button>
  `;

  container.appendChild(el);

  const dismiss = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 300);
  };

  el.querySelector('.vf-toast__close').addEventListener('click', dismiss);
  if (duration > 0) setTimeout(dismiss, duration);

  return dismiss; // retorna função para descartar programaticamente
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL DE APROVAÇÃO DE ETAPA
// ─────────────────────────────────────────────────────────────────────────────

function showApprovalModal({ step, stepName, stepColor, result, onApprove, onRevise, onRetry, onSkip }) {
  const existingModal = document.getElementById('vf-approval-modal');
  if (existingModal) existingModal.remove();

  // Prepara preview do resultado
  let previewHtml = '';
  if (result) {
    let previewText = '';
    if (typeof result === 'string') previewText = result;
    else if (result.expandedPrompt) previewText = result.expandedPrompt;
    else if (result.scenes) previewText = JSON.stringify(result.scenes, null, 2);
    else if (result.script) previewText = result.script;
    else previewText = JSON.stringify(result, null, 2);
    previewHtml = `<div class="approval-modal__preview">${_escapeHtml(previewText.slice(0, 1200))}${previewText.length > 1200 ? '\n\n[...truncado...]' : ''}</div>`;
  }

  const overlay = document.createElement('div');
  overlay.id = 'vf-approval-modal';
  overlay.className = 'vf-modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'vf-approval-title');
  overlay.innerHTML = `
    <div class="vf-modal">
      <div class="vf-modal__header">
        <div class="approval-modal__step-tag" style="--step-color: ${stepColor || '#7c6af7'}">
          Etapa ${step} — ${stepName}
        </div>
        <h2 class="approval-modal__title" id="vf-approval-title">Resultado Gerado</h2>
        <p class="approval-modal__subtitle">Revise o resultado abaixo e escolha como prosseguir.</p>
        <button class="vf-modal__close" id="vf-approval-close" aria-label="Fechar">✕</button>
      </div>
      <div class="vf-modal__body">
        ${previewHtml}
      </div>
      <div class="vf-modal__footer">
        <div class="approval-modal__actions">
          <button class="btn btn-approve" id="btn-approve">
            ✓ Aprovado — Próxima Etapa
          </button>
          <button class="btn btn-revise" id="btn-revise">
            ✎ Revisar Resultado
          </button>
          <button class="btn btn-retry" id="btn-retry">
            ↺ Refazer com Outra API
          </button>
          <button class="btn btn-skip" id="btn-skip">
            → Pular Esta Etapa
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-visible'));

  const close = () => {
    overlay.classList.remove('is-visible');
    setTimeout(() => overlay.remove(), 250);
  };

  overlay.querySelector('#btn-approve').addEventListener('click', () => { close(); onApprove?.(); });
  overlay.querySelector('#btn-revise').addEventListener('click', () => {
    const feedback = prompt('Descreva o que deseja alterar no resultado:');
    if (feedback !== null) { close(); onRevise?.(feedback); }
  });
  overlay.querySelector('#btn-retry').addEventListener('click', () => {
    close();
    // Abre seletor de API se disponível
    if (window.ApiSelector) {
      const currentApi = window.WorkflowClient?.getApiForStep(step) || null;
      ApiSelector.openSelectionModal(step, currentApi, (newApiId) => {
        onRetry?.(newApiId);
      });
    } else {
      onRetry?.(null);
    }
  });
  overlay.querySelector('#btn-skip').addEventListener('click', () => {
    close();
    showSkipConfirmModal({ step, stepName, onConfirm: onSkip });
  });
  overlay.querySelector('#vf-approval-close').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL DE CONFIRMAÇÃO DE PULAR ETAPA
// ─────────────────────────────────────────────────────────────────────────────

const SKIP_IMPACTS = {
  4: 'O vídeo final usará imagens estáticas (sem animação de câmera ou transições dinâmicas).',
  5: 'O vídeo final não terá narração em voz. A trilha sonora ainda será gerada.',
  6: 'O vídeo final não terá trilha musical. Apenas imagens/animações serão compiladas.'
};

function showSkipConfirmModal({ step, stepName, onConfirm }) {
  const impact = SKIP_IMPACTS[step] || 'Esta etapa será ignorada na compilação final.';

  const overlay = document.createElement('div');
  overlay.className = 'vf-modal-overlay';
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="vf-modal" style="max-width: 440px">
      <div class="vf-modal__header">
        <h2 class="approval-modal__title" style="color: #f7c35c">⚠ Pular Etapa ${step}?</h2>
        <p class="approval-modal__subtitle">${stepName}</p>
      </div>
      <div class="vf-modal__body">
        <div class="vf-error-banner" style="border-color: rgba(247,195,92,0.25); background: rgba(247,195,92,0.06);">
          <span class="vf-error-banner__icon" style="color: #f7c35c">⚠</span>
          <div class="vf-error-banner__body">
            <div class="vf-error-banner__title" style="color: #f7c35c">Impacto no resultado final</div>
            <div class="vf-error-banner__message">${impact}</div>
          </div>
        </div>
      </div>
      <div class="vf-modal__footer" style="justify-content: flex-end">
        <button class="btn btn--secondary" id="skip-cancel">Cancelar</button>
        <button class="btn" style="background: rgba(247,195,92,0.15); border-color: rgba(247,195,92,0.35); color: #f7c35c" id="skip-confirm">
          Confirmar — Pular Etapa
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-visible'));

  const close = () => { overlay.classList.remove('is-visible'); setTimeout(() => overlay.remove(), 250); };
  overlay.querySelector('#skip-cancel').addEventListener('click', close);
  overlay.querySelector('#skip-confirm').addEventListener('click', () => { close(); onConfirm?.(true); });
  overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

// ─────────────────────────────────────────────────────────────────────────────
// PROGRESS PIPELINE
// ─────────────────────────────────────────────────────────────────────────────

function renderPipeline(container, { currentStep, completedSteps, skippedSteps, errorSteps = [] }) {
  if (!container) return;
  const labels = window.STEP_LABELS || {};

  const steps = Array.from({ length: 7 }, (_, i) => {
    const n = i + 1;
    const isDone    = completedSteps.includes(n) && !skippedSteps.includes(n);
    const isSkipped = skippedSteps.includes(n);
    const isActive  = currentStep === n;
    const isError   = errorSteps.includes(n);
    let cls = 'vf-pipeline__step';
    if (isActive)  cls += ' is-active';
    if (isDone)    cls += ' is-done';
    if (isSkipped) cls += ' is-skipped';
    if (isError)   cls += ' is-error';

    const icon = isDone ? '✓' : (isSkipped ? '−' : (labels[n]?.icon || n));
    const labelText = labels[n]?.name?.split(' ').slice(-1)[0] || `Etapa ${n}`;

    return `
      <div class="${cls}" data-step="${n}" title="${labels[n]?.name || `Etapa ${n}`}">
        <div class="vf-pipeline__dot" aria-label="${labels[n]?.name || `Etapa ${n}`}" role="img">${icon}</div>
        <span class="vf-pipeline__label">${labelText}</span>
      </div>
    `;
  }).join('');

  container.innerHTML = `<div class="vf-pipeline" role="list" aria-label="Progresso do pipeline">${steps}</div>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// ERROR BANNER
// ─────────────────────────────────────────────────────────────────────────────

function renderErrorBanner(container, { step, api, errorType, message, fallbackOptions = [], onRetry, onSwitchApi, onSkip }) {
  if (!container) return;

  const fallbackBtns = fallbackOptions.slice(0, 3).map(alt => `
    <button class="vf-error-action vf-error-action--switch"
            data-api="${alt.id}" title="${alt.notes || ''}">
      ${alt.providerLogo || ''} ${alt.name}
    </button>
  `).join('');

  container.innerHTML = `
    <div class="vf-error-banner">
      <span class="vf-error-banner__icon">✕</span>
      <div class="vf-error-banner__body">
        <div class="vf-error-banner__title">Falha na Etapa ${step} — ${api || 'API'}</div>
        <div class="vf-error-banner__message">${_escapeHtml(message || 'Erro desconhecido.')}</div>
        <div class="vf-error-banner__type">${errorType || 'UNKNOWN_ERROR'}</div>
        <div class="vf-error-banner__actions">
          <button class="vf-error-action vf-error-action--retry" id="err-retry">↺ Tentar novamente</button>
          ${fallbackBtns}
          <button class="vf-error-action vf-error-action--skip" id="err-skip">→ Pular etapa</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#err-retry')?.addEventListener('click', () => onRetry?.());
  container.querySelector('#err-skip')?.addEventListener('click', () => {
    showSkipConfirmModal({ step, stepName: window.STEP_LABELS?.[step]?.name || `Etapa ${step}`, onConfirm: onSkip });
  });
  container.querySelectorAll('[data-api]').forEach(btn => {
    btn.addEventListener('click', () => onSwitchApi?.(btn.dataset.api));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAINEL DE HISTÓRICO
// ─────────────────────────────────────────────────────────────────────────────

function renderHistoryPanel(container, entries) {
  if (!container) return;
  if (!entries || entries.length === 0) {
    container.innerHTML = `
      <div class="vf-history-panel">
        <div class="vf-history-panel__header">
          <span class="vf-history-panel__title">Histórico de Tentativas</span>
          <span class="vf-history-panel__count">0 registros</span>
        </div>
        <div style="padding: 1.5rem; text-align: center; color: rgba(255,255,255,0.25); font-size: 0.8rem;">
          Nenhuma tentativa ainda.
        </div>
      </div>
    `;
    return;
  }

  const rows = entries.slice(0, 30).map(e => {
    const dot = `vf-history-dot--${e.status}`;
    const time = new Date(e.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dur = e.duration ? `${(e.duration / 1000).toFixed(1)}s` : '';
    return `
      <div class="vf-history-entry" title="${_escapeHtml(e.errorMessage || '')}">
        <span class="vf-history-dot ${dot}" aria-label="${e.status}"></span>
        <div class="vf-history-info">
          <span class="vf-history-step">${e.stepName}</span>
          <span class="vf-history-api">${e.api}</span>
        </div>
        <span class="vf-history-time">${time}</span>
        <span class="vf-history-duration">${dur}</span>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="vf-history-panel">
      <div class="vf-history-panel__header">
        <span class="vf-history-panel__title">Histórico de Tentativas</span>
        <span class="vf-history-panel__count">${entries.length} registro${entries.length !== 1 ? 's' : ''}</span>
      </div>
      ${rows}
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// INDICADOR DE CONEXÃO
// ─────────────────────────────────────────────────────────────────────────────

function renderConnectionIndicator(container, status) {
  // status: 'connected' | 'disconnected' | 'connecting'
  if (!container) return;
  const labels = { connected: 'Conectado', disconnected: 'Desconectado', connecting: 'Conectando…' };
  container.innerHTML = `
    <div class="vf-connection-indicator vf-connection-indicator--${status}"
         title="Backend: ${window.WorkflowClient?.getConnectionInfo?.()?.backendUrl || 'localhost:3000'}"
         aria-label="Status da conexão: ${labels[status]}">
      <span class="vf-connection-indicator__dot" aria-hidden="true"></span>
      <span>${labels[status] || status}</span>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// DRAWER DE RESULTADO
// ─────────────────────────────────────────────────────────────────────────────

function openResultDrawer({ title, content, onApprove, onClose }) {
  let drawer = document.getElementById('vf-result-drawer');
  if (!drawer) {
    drawer = document.createElement('div');
    drawer.id = 'vf-result-drawer';
    drawer.className = 'vf-result-drawer';
    drawer.setAttribute('role', 'complementary');
    document.body.appendChild(drawer);
  }

  drawer.innerHTML = `
    <div class="vf-result-drawer__header">
      <div class="vf-spinner vf-spinner--sm" style="display:none" id="drawer-spinner"></div>
      <span class="vf-result-drawer__title">${_escapeHtml(title)}</span>
      <button class="vf-modal__close" id="drawer-close" aria-label="Fechar">✕</button>
    </div>
    <div class="vf-result-drawer__body" id="drawer-body"></div>
    <div class="vf-result-drawer__footer">
      ${onApprove ? '<button class="btn btn-approve" id="drawer-approve">✓ Aprovar</button>' : ''}
      <button class="btn btn--secondary" id="drawer-close-footer">Fechar</button>
    </div>
  `;

  const body = drawer.querySelector('#drawer-body');
  if (typeof content === 'string') {
    body.innerHTML = `<pre style="font-size:0.78rem; color: rgba(255,255,255,0.65); white-space: pre-wrap; line-height:1.6">${_escapeHtml(content)}</pre>`;
  } else if (content instanceof HTMLElement) {
    body.appendChild(content);
  }

  const close = () => {
    drawer.classList.remove('is-open');
    onClose?.();
  };
  drawer.querySelector('#drawer-close').addEventListener('click', close);
  drawer.querySelector('#drawer-close-footer').addEventListener('click', close);
  if (onApprove) {
    drawer.querySelector('#drawer-approve')?.addEventListener('click', () => { close(); onApprove(); });
  }

  requestAnimationFrame(() => drawer.classList.add('is-open'));
  return { close };
}

// ─────────────────────────────────────────────────────────────────────────────
// SPINNER / SKELETON
// ─────────────────────────────────────────────────────────────────────────────

function createSpinner(size = 'md') {
  const el = document.createElement('div');
  el.className = `vf-spinner vf-spinner--${size}`;
  el.setAttribute('aria-label', 'Carregando...');
  el.setAttribute('role', 'status');
  return el;
}

function createSkeleton(width = '100%', height = '16px') {
  const el = document.createElement('div');
  el.className = 'vf-skeleton';
  el.style.cssText = `width: ${width}; height: ${height}`;
  return el;
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITÁRIOS
// ─────────────────────────────────────────────────────────────────────────────

function _escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─────────────────────────────────────────────────────────────────────────────
// INICIALIZAÇÃO E EXPORTAÇÃO
// ─────────────────────────────────────────────────────────────────────────────

// Injeta CSS ao carregar o módulo
_injectComponentStyles();

// Escuta eventos do WorkflowClient e atualiza UI automaticamente
document.addEventListener('vf:connection:open',  () => UIComponents._onConnected());
document.addEventListener('vf:connection:lost',  () => UIComponents._onDisconnected());
document.addEventListener('vf:connection:error', () => UIComponents._onConnecting());
document.addEventListener('vf:approval:required', (e) => UIComponents._onApprovalRequired(e.detail));
document.addEventListener('vf:step:error',        (e) => UIComponents._onStepError(e.detail));

// API pública
const UIComponents = {
  toast,
  showApprovalModal,
  showSkipConfirmModal,
  renderPipeline,
  renderErrorBanner,
  renderHistoryPanel,
  renderConnectionIndicator,
  openResultDrawer,
  createSpinner,
  createSkeleton,

  // Handlers automáticos (chamados pelos event listeners acima)
  _onConnected() {
    const el = document.getElementById('vf-connection-indicator');
    if (el) renderConnectionIndicator(el, 'connected');
    toast('Backend conectado com sucesso.', 'success', { id: 'conn', duration: 3000 });
  },
  _onDisconnected() {
    const el = document.getElementById('vf-connection-indicator');
    if (el) renderConnectionIndicator(el, 'disconnected');
    toast('Conexão perdida. Reconectando…', 'warning', { id: 'conn', duration: 0 });
  },
  _onConnecting() {
    const el = document.getElementById('vf-connection-indicator');
    if (el) renderConnectionIndicator(el, 'connecting');
  },
  _onApprovalRequired({ step, stepName, result }) {
    const stepColor = window.STEP_LABELS?.[step]?.color || '#7c6af7';
    showApprovalModal({
      step, stepName, stepColor, result,
      onApprove: () => window.WorkflowClient?.approveStep(),
      onRevise:  (fb) => window.WorkflowClient?.requestRevision(fb),
      onRetry:   (api) => { if (api) window.WorkflowClient?.retryWithApi(api); },
      onSkip:    () => window.WorkflowClient?.skipStep(true)
    });
  },
  _onStepError({ step, stepName, api, errorType, message, fallbackOptions }) {
    const errContainer = document.getElementById('vf-error-container');
    if (errContainer) {
      renderErrorBanner(errContainer, {
        step, api, errorType, message, fallbackOptions,
        onRetry:    () => window.WorkflowClient?.retryWithApi(api),
        onSwitchApi: (newApi) => window.WorkflowClient?.retryWithApi(newApi),
        onSkip:     () => window.WorkflowClient?.skipStep(true)
      });
    } else {
      toast(`Erro na Etapa ${step}: ${message}`, 'error', { title: `Etapa ${step} — ${api}`, duration: 0 });
    }
  }
};

window.UIComponents = UIComponents;
console.log('[UIComponents] ✓ Módulo carregado. UIComponents disponível globalmente.');
