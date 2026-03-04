/**
 * VideoForge AI — Projects Routes
 */
'use strict';
const express = require('express');
const router  = express.Router();
const path    = require('path');
const fs      = require('fs');

// GET /api/projects — List all projects
router.get('/', (req, res) => {
  res.json({ projects: req.db.listProjects() });
});

// GET /api/projects/:id — Get project details
router.get('/:id', (req, res) => {
  const p = req.db.getProject(req.params.id);
  if (!p) return res.status(404).json({ error: 'Project not found' });
  res.json({ project: p });
});

// DELETE /api/projects/:id — Delete project
router.delete('/:id', (req, res) => {
  req.db.deleteProject(req.params.id);
  req.apiManager.deregisterSession(req.params.id);
  res.json({ deleted: true });
});

// GET /api/projects/:id/download/:file — Download output file
router.get('/:id/download/:file', (req, res) => {
  const project = req.db.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const allowedFiles = ['video_final.mp4', 'narration.mp3', 'music.mp3', 'storyboard.json'];
  if (!allowedFiles.includes(req.params.file)) return res.status(400).json({ error: 'Invalid file name' });
  const filePath = path.join(project.outputDir, 'final', req.params.file);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found' });
  res.download(filePath);
});

module.exports = router;

