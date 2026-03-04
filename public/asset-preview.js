/**
 * VideoForge AI — Asset Preview Component (Frontend)
 * ════════════════════════════════════════════════════
 * Renders inline audio and video players for generated assets.
 *
 * Features:
 *   • Audio player with waveform-style progress bar
 *   • Video player with scene navigation
 *   • Timeline showing all scene clips
 *   • Download links for all asset types
 *   • Responsive for mobile + desktop
 *   • Supports: .mp3, .mp4, .wav, .png, .jpg
 */

class AssetPreviewManager {
  /**
   * @param {object} opts
   * @param {string} opts.backendUrl
   */
  constructor({ backendUrl = 'http://localhost:3000' } = {}) {
    this._backendUrl = backendUrl;
    this._players    = new Map(); // containerId → player instance
  }

  // ════════════════════════════════════════════════════════
  // PUBLIC
  // ════════════════════════════════════════════════════════

  /**
   * Render an audio player for narration or music files.
   *
   * @param {object} p
   * @param {string}  p.containerId   Target DOM element ID
   * @param {string}  p.filePath      Absolute file path (backend serves it)
   * @param {string}  p.label         Display label
   * @param {string}  [p.type]        'music' | 'narration'
   * @param {object}  [p.metadata]    { duration, bitrate, trackCount... }
   */
  renderAudioPlayer({ containerId, filePath, label, type = 'music', metadata = {} }) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const fileUrl   = this._resolveFileUrl(filePath);
    const fileExt   = filePath?.split('.').pop() || 'mp3';
    const mimeType  = fileExt === 'wav' ? 'audio/wav' : 'audio/mpeg';

    container.innerHTML = `
      <div class="asset-preview asset-preview--audio" data-type="${type}">
        <div class="asset-preview__header">
          <span class="asset-preview__icon">${type === 'music' ? '🎵' : '🎤'}</span>
          <span class="asset-preview__label">${label}</span>
          <span class="asset-preview__type-badge">${type === 'music' ? 'Música' : 'Narração'}</span>
        </div>

        ${metadata.duration ? `
          <div class="asset-preview__meta">
            <span>⏱️ ${this._formatDuration(metadata.duration)}</span>
            ${metadata.bitrate ? `<span>🎚️ ${Math.round(metadata.bitrate / 1000)}kbps</span>` : ''}
            ${metadata.trackCount > 1 ? `<span>🎵 ${metadata.trackCount} faixas</span>` : ''}
          </div>
        ` : ''}

        <audio
          class="asset-preview__player"
          controls
          preload="metadata"
          id="audio-${containerId}"
        >
          <source src="${fileUrl}" type="${mimeType}">
          Seu navegador não suporta o elemento de áudio.
        </audio>

        <div class="asset-preview__actions">
          <a href="${fileUrl}" download="${this._basename(filePath)}" class="btn btn--sm btn--secondary">
            ⬇️ Download ${fileExt.toUpperCase()}
          </a>
          <button class="btn btn--sm btn--ghost" onclick="this.closest('.asset-preview__actions').querySelector('audio')?.load()">
            🔄 Recarregar
          </button>
        </div>

        ${metadata.prompt ? `
          <details class="asset-preview__prompt">
            <summary>Ver prompt usado</summary>
            <pre class="asset-preview__prompt-text">${this._escapeHtml(metadata.prompt)}</pre>
          </details>
        ` : ''}
      </div>
    `;
  }

  /**
   * Render a video player for a single scene animation.
   *
   * @param {object} p
   * @param {string}  p.containerId
   * @param {string}  p.filePath
   * @param {number}  p.sceneNumber
   * @param {object}  [p.metadata]   { width, height, fps, duration, provider }
   */
  renderSceneVideoPlayer({ containerId, filePath, sceneNumber, metadata = {} }) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const fileUrl  = this._resolveFileUrl(filePath);
    const provider = metadata.provider || 'runway';

    container.innerHTML = `
      <div class="asset-preview asset-preview--video">
        <div class="asset-preview__header">
          <span class="asset-preview__icon">🎬</span>
          <span class="asset-preview__label">Cena ${sceneNumber}</span>
          <span class="asset-preview__provider-badge provider-${provider}">
            ${this._providerLabel(provider)}
          </span>
        </div>

        <video
          class="asset-preview__video-player"
          controls
          loop
          preload="metadata"
          playsinline
        >
          <source src="${fileUrl}" type="video/mp4">
        </video>

        ${metadata.width ? `
          <div class="asset-preview__meta">
            <span>📐 ${metadata.width}×${metadata.height}</span>
            ${metadata.fps ? `<span>🎞️ ${metadata.fps}fps</span>` : ''}
            ${metadata.duration ? `<span>⏱️ ${this._formatDuration(metadata.duration)}</span>` : ''}
            ${metadata.fileSizeBytes ? `<span>💾 ${Math.round(metadata.fileSizeBytes / 1024)}KB</span>` : ''}
          </div>
        ` : ''}

        <div class="asset-preview__actions">
          <a href="${fileUrl}" download="cena_${sceneNumber}.mp4" class="btn btn--sm btn--secondary">
            ⬇️ Download
          </a>
        </div>
      </div>
    `;
  }

  /**
   * Render a full scene gallery with all animations.
   *
   * @param {object} p
   * @param {string}  p.containerId
   * @param {Array}   p.animations   [{sceneNumber, file, metadata}]
   */
  renderSceneGallery({ containerId, animations = [] }) {
    const container = document.getElementById(containerId);
    if (!container || !animations.length) return;

    container.innerHTML = `
      <div class="asset-gallery">
        <div class="asset-gallery__header">
          <h3>🎬 ${animations.length} Cenas Animadas</h3>
          <button class="btn btn--sm btn--primary" onclick="document.getElementById('${containerId}').querySelectorAll('video').forEach(v => v.play())">
            ▶️ Reproduzir todas
          </button>
        </div>

        <div class="asset-gallery__grid">
          ${animations.map((anim, i) => `
            <div class="asset-gallery__item" id="${containerId}-scene-${anim.sceneNumber}">
              ${anim.isStatic ? `
                <div class="asset-gallery__static">
                  <img src="${this._resolveFileUrl(anim.file)}" alt="Cena ${anim.sceneNumber}" loading="lazy">
                  <span class="asset-gallery__static-badge">Estático</span>
                </div>
              ` : `
                <video
                  class="asset-gallery__video"
                  controls
                  loop
                  preload="none"
                  playsinline
                  loading="lazy"
                >
                  <source src="${this._resolveFileUrl(anim.file)}" type="video/mp4">
                </video>
              `}
              <div class="asset-gallery__scene-info">
                <span class="asset-gallery__scene-num">Cena ${anim.sceneNumber}</span>
                ${anim.provider ? `
                  <span class="asset-gallery__provider provider-${anim.provider}">
                    ${this._providerLabel(anim.provider)}
                  </span>
                ` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  /**
   * Render final video player (the compiled video_final.mp4).
   *
   * @param {object} p
   * @param {string}  p.containerId
   * @param {string}  p.filePath
   * @param {object}  [p.metadata]
   * @param {object}  [p.assets]      { musicFile, narrationFile }
   */
  renderFinalVideoPlayer({ containerId, filePath, metadata = {}, assets = {} }) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const fileUrl = this._resolveFileUrl(filePath);

    container.innerHTML = `
      <div class="asset-preview asset-preview--final">
        <div class="asset-preview__header">
          <span class="asset-preview__icon">🎥</span>
          <span class="asset-preview__label">Vídeo Final</span>
          ${metadata.duration ? `<span class="asset-preview__duration">${this._formatDuration(metadata.duration)}</span>` : ''}
        </div>

        <video
          class="asset-preview__final-video"
          controls
          preload="metadata"
          playsinline
        >
          <source src="${fileUrl}" type="video/mp4">
        </video>

        ${metadata.width ? `
          <div class="asset-preview__meta">
            <span>📐 ${metadata.width}×${metadata.height}</span>
            ${metadata.fps ? `<span>🎞️ ${metadata.fps}fps</span>` : ''}
            ${metadata.bitrate ? `<span>📊 ${Math.round(metadata.bitrate / 1000)}kbps</span>` : ''}
            ${metadata.codec ? `<span>🔧 ${metadata.codec}</span>` : ''}
          </div>
        ` : ''}

        <!-- Download all assets -->
        <div class="asset-preview__download-section">
          <h4>📦 Downloads</h4>
          <div class="asset-preview__download-grid">
            <a href="${fileUrl}" download="${this._basename(filePath)}" class="btn btn--primary">
              🎥 Vídeo Final (MP4)
            </a>
            ${assets.narrationFile ? `
              <a href="${this._resolveFileUrl(assets.narrationFile)}" download="narration.mp3" class="btn btn--secondary">
                🎤 Narração (MP3)
              </a>
            ` : ''}
            ${assets.musicFile ? `
              <a href="${this._resolveFileUrl(assets.musicFile)}" download="music.mp3" class="btn btn--secondary">
                🎵 Música (MP3)
              </a>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  // ════════════════════════════════════════════════════════
  // HELPERS
  // ════════════════════════════════════════════════════════

  _resolveFileUrl(filePath) {
    if (!filePath) return '#';
    // If it's an absolute path, use backend file serving endpoint
    if (filePath.startsWith('/') || filePath.match(/^[A-Z]:\\/)) {
      return `${this._backendUrl}/api/files/${encodeURIComponent(filePath)}`;
    }
    return filePath;
  }

  _basename(filePath) {
    return (filePath || '').split('/').pop().split('\\').pop() || 'download';
  }

  _formatDuration(sec) {
    if (!sec) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  _providerLabel(provider) {
    const labels = {
      runway: 'Runway', pika: 'Pika', mureka: 'Mureka',
      udio: 'Udio', static: 'Estático', static_images: 'Estático',
    };
    return labels[provider] || provider || '—';
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

// ── Inject component styles ───────────────────────────
(function injectAssetPreviewStyles() {
  if (document.getElementById('vf-asset-preview-styles')) return;
  const style = document.createElement('style');
  style.id    = 'vf-asset-preview-styles';
  style.textContent = `
    .asset-preview {
      background: var(--surface, #1a1a2e);
      border: 1px solid var(--border, #333);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 16px;
    }
    .asset-preview__header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }
    .asset-preview__label {
      font-weight: 600;
      font-size: 14px;
      flex: 1;
    }
    .asset-preview__type-badge, .asset-preview__provider-badge, .asset-preview__duration {
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(255,255,255,0.1);
    }
    .asset-preview__meta {
      display: flex;
      gap: 12px;
      font-size: 12px;
      opacity: 0.6;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    .asset-preview__player {
      width: 100%;
      border-radius: 8px;
      margin-bottom: 8px;
    }
    .asset-preview__video-player,
    .asset-preview__final-video {
      width: 100%;
      border-radius: 8px;
      background: #000;
      max-height: 400px;
      margin-bottom: 8px;
    }
    .asset-preview__actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .asset-preview__prompt {
      margin-top: 8px;
      font-size: 12px;
    }
    .asset-preview__prompt-text {
      background: rgba(0,0,0,0.3);
      border-radius: 6px;
      padding: 8px;
      font-size: 11px;
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .asset-preview__download-section {
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid var(--border, #333);
    }
    .asset-preview__download-section h4 {
      margin: 0 0 8px 0;
      font-size: 13px;
      opacity: 0.7;
    }
    .asset-preview__download-grid {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .asset-gallery { margin-bottom: 16px; }
    .asset-gallery__header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .asset-gallery__header h3 { margin: 0; font-size: 15px; }
    .asset-gallery__grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 10px;
    }
    .asset-gallery__item {
      border: 1px solid var(--border, #333);
      border-radius: 8px;
      overflow: hidden;
    }
    .asset-gallery__video,
    .asset-gallery__static img {
      width: 100%;
      display: block;
      aspect-ratio: 16/9;
      object-fit: cover;
    }
    .asset-gallery__static { position: relative; }
    .asset-gallery__static-badge {
      position: absolute;
      top: 4px;
      right: 4px;
      background: rgba(0,0,0,0.7);
      color: #fff;
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 4px;
    }
    .asset-gallery__scene-info {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 8px;
      font-size: 12px;
    }
    .asset-gallery__scene-num { font-weight: 600; }
    .asset-gallery__provider {
      font-size: 10px;
      opacity: 0.6;
    }
    .provider-runway  { color: #818cf8; }
    .provider-pika    { color: #34d399; }
    .provider-mureka  { color: #fb923c; }
    .provider-static  { color: #9ca3af; }
    @media (max-width: 640px) {
      .asset-gallery__grid { grid-template-columns: repeat(2, 1fr); }
      .asset-preview__download-grid { flex-direction: column; }
    }
  `;
  document.head.appendChild(style);
})();

// ── Global export ─────────────────────────────────────
window.AssetPreviewManager = AssetPreviewManager;
