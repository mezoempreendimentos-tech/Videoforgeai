/**
 * VideoForge AI — Workflow Routes (7 Steps)
 * ────────────────────────────────────────────
 * Each route handles one step of the workflow.
 * Routes emit WebSocket events for real-time UI feedback.
 */
'use strict';

const express     = require('express');
const { v4: uuid} = require('uuid');
const path        = require('path');
const fs          = require('fs');
const router      = express.Router();
const { TASK_TYPES } = require('../api-mapping');
const logger         = require('../utils/logger');

const OUTPUT_BASE = process.env.OUTPUT_BASE_PATH || './data/output';

// ── Helper: get or create project ────────────────────────
function getProject(db, projectId) {
  const p = db.getProject(projectId);
  if (!p) throw Object.assign(new Error('Project not found'), { status: 404 });
  return p;
}

function saveAndEmit(db, io, project) {
  db.saveProject(project);
  if (io) io.to(`project:${project.id}`).emit('project:updated', {
    id: project.id, status: project.status, currentStep: project.currentStep,
  });
  return project;
}

// ── POST /api/workflow/start ──────────────────────────────
router.post('/start', async (req, res, next) => {
  try {
    const { prompt, format = '16:9', durationSec = 60, animationType = 'static',
            audioType = 'both', language = 'pt-BR', autoMode = false } = req.body;

    if (!prompt?.trim()) return res.status(400).json({ error: 'MISSING_PROMPT', message: 'prompt is required' });

    const projectId = uuid();
    const outputDir = path.resolve(OUTPUT_BASE, projectId);
    fs.mkdirSync(outputDir, { recursive: true });

    const project = {
      id: projectId, title: 'Novo Projeto', status: 'processing', currentStep: 1,
      config: { prompt, format, durationSec, animationType, audioType, language, autoMode },
      outputDir,
      steps:   { 1: 'pending', 2: 'pending', 3: 'pending', 4: 'pending', 5: 'pending', 6: 'pending', 7: 'pending' },
      results: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    req.db.saveProject(project);
    req.apiManager.registerSession(projectId, { preferredApis: {} });

    res.status(201).json({ projectId, message: 'Project created. Run Step 1 to begin.' });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/1 — Prompt Expansion
router.post('/:projectId/step/1', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);
    project.steps[1] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.PROMPT_EXPANSION,
      payload: { ...project.config },
      projectId, step: 1,
    });

    project.results.step1    = result;
    project.title            = result.metadata?.title || 'Projeto VideoForge';
    project.steps[1]         = 'awaiting_approval';
    project.currentStep      = 1;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 1, status: 'awaiting_approval', result: result.metadata, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/2 — Storyboard
router.post('/:projectId/step/2', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);
    if (!project.results.step1) return res.status(400).json({ error: 'Step 1 must be completed first' });

    project.steps[2] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.STORYBOARD,
      payload: {
        metadata:      project.results.step1.metadata,
        durationSec:   project.config.durationSec,
        secPerScene:   project.config.secPerScene || 8,
        animationType: project.config.animationType,
        audioType:     project.config.audioType,
      },
      projectId, step: 2,
    });

    // Save storyboard.json alongside project
    const sbFile = path.join(project.outputDir, 'storyboard.json');
    fs.writeFileSync(sbFile, JSON.stringify(result.storyboard, null, 2));

    project.results.step2    = result;
    project.steps[2]         = 'awaiting_approval';
    project.currentStep      = 2;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 2, status: 'awaiting_approval', totalScenes: result.totalScenes, storyboardFile: sbFile, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/3 — Image Generation
router.post('/:projectId/step/3', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);
    if (!project.results.step2) return res.status(400).json({ error: 'Step 2 must be completed first' });

    project.steps[3] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.IMAGE_GENERATION,
      payload: {
        scenes:           project.results.step2.scenes,
        consistencyGuide: project.results.step2.storyboard?.consistencyGuide || {},
        outputDir:        project.outputDir,
        format:           project.config.format,
      },
      projectId, step: 3,
    });

    project.results.step3    = result;
    project.steps[3]         = 'awaiting_approval';
    project.currentStep      = 3;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 3, status: 'awaiting_approval', imageCount: result.images.length, images: result.images.map(i => ({ sceneNumber: i.sceneNumber, file: i.file })), projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/4 — Animation (conditional)
router.post('/:projectId/step/4', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);

    if (project.config.animationType === 'static') {
      project.steps[4] = 'skipped';
      project.currentStep = 4;
      project.updatedAt = new Date().toISOString();
      saveAndEmit(req.db, global.io, project);
      return res.json({ step: 4, status: 'skipped', reason: 'Animation type is static', projectId });
    }

    if (!project.results.step3) return res.status(400).json({ error: 'Step 3 must be completed first' });

    project.steps[4] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.VIDEO_ANIMATION,
      payload: {
        images:      project.results.step3.images,
        scenes:      project.results.step2.scenes,
        outputDir:   project.outputDir,
        secPerScene: project.config.secPerScene || 8,
      },
      projectId, step: 4,
    });

    project.results.step4    = result;
    project.steps[4]         = 'awaiting_approval';
    project.currentStep      = 4;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 4, status: 'awaiting_approval', animationCount: result.animations.length, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/5 — Narration (conditional)
router.post('/:projectId/step/5', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);
    const audio = project.config.audioType;

    if (audio === 'music' || audio === 'none') {
      project.steps[5] = 'skipped';
      project.currentStep = 5;
      project.updatedAt = new Date().toISOString();
      saveAndEmit(req.db, global.io, project);
      return res.json({ step: 5, status: 'skipped', reason: `Audio type is "${audio}"`, projectId });
    }

    if (!project.results.step2) return res.status(400).json({ error: 'Step 2 (storyboard) must be completed first' });

    project.steps[5] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.TEXT_TO_SPEECH,
      payload: {
        scenes:    project.results.step2.scenes,
        outputDir: project.outputDir,
        language:  project.config.language,
        style:     'narrative',
      },
      projectId, step: 5,
    });

    project.results.step5    = result;
    project.steps[5]         = 'awaiting_approval';
    project.currentStep      = 5;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 5, status: 'awaiting_approval', narrationFile: result.narrationFile, totalDuration: result.totalDuration, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/6 — Music Generation (conditional)
router.post('/:projectId/step/6', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);
    const audio = project.config.audioType;

    if (audio === 'narration' || audio === 'none') {
      project.steps[6] = 'skipped';
      project.currentStep = 6;
      project.updatedAt = new Date().toISOString();
      saveAndEmit(req.db, global.io, project);
      return res.json({ step: 6, status: 'skipped', reason: `Audio type is "${audio}"`, projectId });
    }

    if (!project.results.step1) return res.status(400).json({ error: 'Step 1 must be completed first' });

    project.steps[6] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.MUSIC_GENERATION,
      payload: {
        metadata:   project.results.step1.metadata,
        durationSec: project.config.durationSec,
        outputDir:  project.outputDir,
      },
      projectId, step: 6,
    });

    project.results.step6    = result;
    project.steps[6]         = 'awaiting_approval';
    project.currentStep      = 6;
    project.updatedAt        = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    res.json({ step: 6, status: 'awaiting_approval', musicFile: result.musicFile, trackCount: result.tracks.length, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/step/7 — Final Compilation
router.post('/:projectId/step/7', async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = getProject(req.db, projectId);

    project.steps[7] = 'running';
    saveAndEmit(req.db, global.io, project);

    const { result } = await req.apiManager.execute({
      task: TASK_TYPES.VIDEO_COMPILATION,
      payload: {
        outputDir:     project.outputDir,
        scenes:        project.results.step2?.scenes || [],
        images:        project.results.step3?.images || [],
        animations:    project.results.step4?.animations || [],
        narrationFile: project.results.step5?.narrationFile || null,
        musicFile:     project.results.step6?.musicFile || null,
        animationType: project.config.animationType,
        format:        project.config.format,
        durationSec:   project.config.durationSec,
        secPerScene:   project.config.secPerScene || 8,
      },
      projectId, step: 7,
    });

    project.results.step7 = result;
    project.steps[7]      = 'completed';
    project.status        = 'completed';
    project.currentStep   = 7;
    project.updatedAt     = new Date().toISOString();
    saveAndEmit(req.db, global.io, project);

    global.io?.to(`project:${projectId}`).emit('workflow:completed', {
      projectId,
      files: { video: result.videoFile, narration: result.narrationFile, music: result.musicFile },
      duration: result.duration,
    });

    res.json({ step: 7, status: 'completed', files: { video: result.videoFile, narration: result.narrationFile, music: result.musicFile }, duration: result.duration, projectId });
  } catch (e) { next(e); }
});

// ── POST /api/workflow/:projectId/approve/:step ───────────
router.post('/:projectId/approve/:step', (req, res) => {
  const { projectId, step } = req.params;
  const project = req.db.getProject(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  project.steps[step] = 'approved';
  project.updatedAt   = new Date().toISOString();
  req.db.saveProject(project);
  req.apiManager.resumeFromApproval(projectId, parseInt(step));
  res.json({ projectId, step: parseInt(step), status: 'approved' });
});

// ── POST /api/workflow/:projectId/skip/:step ──────────────
router.post('/:projectId/skip/:step', (req, res) => {
  const { projectId, step } = req.params;
  const project = req.db.getProject(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  project.steps[step] = 'skipped';
  project.updatedAt   = new Date().toISOString();
  req.db.saveProject(project);
  req.apiManager.skipStep(projectId, parseInt(step));
  res.json({ projectId, step: parseInt(step), status: 'skipped' });
});

module.exports = router;

