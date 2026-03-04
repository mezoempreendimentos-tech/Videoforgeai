/**
 * VideoForge AI — API Status Routes
 */
'use strict';
const express       = require('express');
const router        = express.Router();
const StatusMonitor = require('../api-status-monitor');

// GET /api/status — All APIs status
router.get('/', (req, res) => {
  const statuses = req.db.getAllHealthStatuses();
  res.json({ statuses, checkedAt: new Date().toISOString() });
});

// POST /api/status/:apiId/check — Trigger immediate health check
router.post('/:apiId/check', async (req, res, next) => {
  try {
    const monitor = new StatusMonitor(req.db, global.io);
    const result  = await monitor.checkApi(req.params.apiId);
    res.json(result);
  } catch (e) { next(e); }
});

// POST /api/status/check-all — Trigger all health checks
router.post('/check-all', async (req, res, next) => {
  try {
    const monitor = new StatusMonitor(req.db, global.io);
    const { ApiMapping } = require('../api-mapping');
    const allIds = ApiMapping.getAllApis().map(a => a.id);
    const results = await Promise.allSettled(allIds.map(id => monitor.checkApi(id)));
    res.json({ results: results.map((r, i) => ({ apiId: allIds[i], ...(r.value || { status: 'error', message: r.reason?.message }) })) });
  } catch (e) { next(e); }
});

module.exports = router;

