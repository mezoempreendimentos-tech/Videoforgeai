/**
 * VideoForge AI — Database Module
 * ─────────────────────────────────
 * Lightweight JSON-file persistence layer.
 * No external DB required — works offline, zero config.
 *
 * Schema:
 *   data/config.json      → API keys (encrypted) + settings
 *   data/projects/*.json  → Individual project files
 *   data/logs/usage.jsonl → API usage log (append-only)
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const DATA_DIR     = path.resolve(process.env.PROJECTS_PATH || './data');
const CONFIG_FILE  = path.join(DATA_DIR, 'config.json');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const LOGS_DIR     = path.join(process.env.LOGS_PATH || path.join(DATA_DIR, 'logs'));
const USAGE_LOG    = path.join(LOGS_DIR, 'usage.jsonl');

class Database {
  constructor() {
    this._config = null;   // in-memory cache
  }

  // ── Bootstrap ──────────────────────────────────────────

  initialize() {
    [DATA_DIR, PROJECTS_DIR, LOGS_DIR].forEach(dir => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    });

    if (!fs.existsSync(CONFIG_FILE)) {
      this._writeConfig({ apis: {}, defaults: {}, settings: {} });
    }

    this._config = this._readConfig();
  }

  close() {
    // Flush in-memory config to disk
    if (this._config) this._writeConfig(this._config);
  }

  // ── API Config (keys & settings) ───────────────────────

  getApiConfig(apiId) {
    return this._config?.apis?.[apiId] || null;
  }

  saveApiConfig(apiId, data) {
    if (!this._config.apis) this._config.apis = {};
    this._config.apis[apiId] = { ...this._config.apis[apiId], ...data };
    this._writeConfig(this._config);
  }

  deleteApiConfig(apiId) {
    if (this._config.apis?.[apiId]) {
      delete this._config.apis[apiId];
      this._writeConfig(this._config);
    }
  }

  getAllApiConfigs() {
    return this._config?.apis || {};
  }

  countConfiguredApis() {
    return Object.values(this._config?.apis || {})
      .filter(v => v?.encryptedKey).length;
  }

  // ── Default API selections per task ───────────────────

  getDefaultApi(task) {
    return this._config?.defaults?.[task] || null;
  }

  setDefaultApi(task, apiId) {
    if (!this._config.defaults) this._config.defaults = {};
    this._config.defaults[task] = apiId;
    this._writeConfig(this._config);
  }

  getDefaults() {
    return this._config?.defaults || {};
  }

  // ── App settings ───────────────────────────────────────

  getSetting(key) {
    return this._config?.settings?.[key];
  }

  setSetting(key, value) {
    if (!this._config.settings) this._config.settings = {};
    this._config.settings[key] = value;
    this._writeConfig(this._config);
  }

  // ── Projects ───────────────────────────────────────────

  saveProject(project) {
    const id   = project.id;
    const file = path.join(PROJECTS_DIR, `${id}.json`);
    this._atomicWrite(file, JSON.stringify(project, null, 2));
  }

  getProject(id) {
    const file = path.join(PROJECTS_DIR, `${id}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  listProjects() {
    if (!fs.existsSync(PROJECTS_DIR)) return [];
    return fs.readdirSync(PROJECTS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf8'));
          // Return summary only (not full storyboard data) for listing performance
          return {
            id:        data.id,
            title:     data.title,
            status:    data.status,
            step:      data.currentStep,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  deleteProject(id) {
    const file = path.join(PROJECTS_DIR, `${id}.json`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }

  // ── API Usage Logging ──────────────────────────────────

  logApiUsage(entry) {
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(USAGE_LOG, line, 'utf8');
  }

  getApiUsageStats(apiId, since = null) {
    if (!fs.existsSync(USAGE_LOG)) return { calls: 0, successes: 0, failures: 0, avgDuration: 0 };

    const lines = fs.readFileSync(USAGE_LOG, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(l => { try { return JSON.parse(l); } catch { return null; } })
      .filter(Boolean);

    const filtered = lines.filter(l => {
      if (apiId && l.apiId !== apiId) return false;
      if (since && new Date(l.timestamp) < new Date(since)) return false;
      return true;
    });

    const successes = filtered.filter(l => l.success);
    const failures  = filtered.filter(l => !l.success);
    const durations = filtered.map(l => l.duration || 0);
    const avgDuration = durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : 0;

    return { calls: filtered.length, successes: successes.length, failures: failures.length, avgDuration };
  }

  // ── Health ping store ──────────────────────────────────

  saveHealthStatus(apiId, status) {
    if (!this._config.health) this._config.health = {};
    this._config.health[apiId] = { ...status, checkedAt: new Date().toISOString() };
    this._writeConfig(this._config);
  }

  getHealthStatus(apiId) {
    return this._config?.health?.[apiId] || null;
  }

  getAllHealthStatuses() {
    return this._config?.health || {};
  }

  // ── Private helpers ────────────────────────────────────

  _readConfig() {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
      return { apis: {}, defaults: {}, settings: {}, health: {} };
    }
  }

  _writeConfig(data) {
    this._atomicWrite(CONFIG_FILE, JSON.stringify(data, null, 2));
  }

  /**
   * Atomic write: write to temp file, then rename.
   * Prevents data corruption on crash during write.
   */
  _atomicWrite(filePath, content) {
    const tmp = filePath + '.tmp';
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, filePath);
  }
}

module.exports = { Database };

