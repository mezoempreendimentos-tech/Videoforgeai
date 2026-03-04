/**
 * VideoForge AI — API Configuration Routes
 * CRUD for API keys and default selections
 */
'use strict';
const express = require('express');
const router  = express.Router();
const { ApiMapping, TASK_TYPES } = require('../api-mapping');

// GET /api/config — List all API configs (masked keys)
router.get('/', (req, res) => {
  const allApis   = ApiMapping.getAllApis();
  const allConfig = req.db.getAllApiConfigs();
  const defaults  = req.db.getDefaults();
  const health    = req.db.getAllHealthStatuses();

  const apis = allApis.map(api => ({
    ...api,
    configured: !!allConfig[api.id]?.encryptedKey,
    maskedKey:  allConfig[api.id]?.encryptedKey
      ? `...${req.apiManager.getApiInfo(api.id).maskedKey}` : null,
    settings:   allConfig[api.id]?.settings || {},
    updatedAt:  allConfig[api.id]?.updatedAt || null,
    health:     health[api.id] || { status: 'unknown' },
  }));

  res.json({ apis, defaults, taskTypes: Object.values(TASK_TYPES) });
});

// PUT /api/config/:apiId — Save or update an API key
router.put('/:apiId', (req, res) => {
  const { apiId } = req.params;
  const { apiKey, settings = {} } = req.body;
  if (!apiKey?.trim()) return res.status(400).json({ error: 'apiKey is required' });
  req.apiManager.saveApiKey(apiId, apiKey.trim(), settings);
  res.json({ apiId, saved: true, maskedKey: '...' + apiKey.slice(-4) });
});

// DELETE /api/config/:apiId — Remove an API key
router.delete('/:apiId', (req, res) => {
  req.db.deleteApiConfig(req.params.apiId);
  res.json({ apiId: req.params.apiId, deleted: true });
});

// PUT /api/config/defaults/:task — Set default API for a task
router.put('/defaults/:task', (req, res) => {
  const { task }  = req.params;
  const { apiId } = req.body;
  if (!ApiMapping.isValidForTask(apiId, task)) {
    return res.status(400).json({ error: 'INVALID_API_FOR_TASK', message: `API "${apiId}" is not valid for task "${task}"` });
  }
  req.db.setDefaultApi(task, apiId);
  res.json({ task, defaultApi: apiId });
});

// GET /api/config/task/:task — Get available APIs for a task
router.get('/task/:task', (req, res) => {
  try {
    const apis = ApiMapping.getTaskApis(req.params.task);
    const configured = req.db.getAllApiConfigs();
    res.json({ task: req.params.task, apis: apis.map(a => ({ ...a, configured: !!configured[a.id]?.encryptedKey })) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// GET /api/config/usage/:apiId — Usage statistics
router.get('/usage/:apiId', (req, res) => {
  const since = req.query.since || null;
  const stats = req.db.getApiUsageStats(req.params.apiId, since);
  res.json({ apiId: req.params.apiId, stats });
});

module.exports = router;

