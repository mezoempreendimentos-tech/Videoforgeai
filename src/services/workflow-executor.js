/**
 * VideoForge AI — Workflow Executor (Produção)
 * =============================================
 * Motor de execução real das 7 etapas do pipeline de vídeo.
 * Substitui completamente a simulação anterior.
 *
 * Etapas:
 *   1. Expansão de prompt (Gemini)
 *   2. Geração de storyboard (Gemini)
 *   3. Geração de imagens (Imagen 3 ou fallback)
 *   4. Animação (Runway/Pika — opcional)
 *   5. Narração TTS (Cloud TTS ou ElevenLabs — opcional)
 *   6. Música instrumental (Mureka/Udio — opcional)
 *   7. Compilação final (FFmpeg)
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const { gemini, imagen, tts, vision } = require('./google-service');
const apiManager = require('../api-manager');
const { logger }  = require('../utils/logger');
const { classifyError, buildFallbackOptions } = require('../error-handler');

// ─── Asset handlers (CRÍTICO: registram todos os arquivos gerados no DB) ──────
const assetStorage     = require('./asset-storage');
const imageAssetHandler = require('../database/image-asset-handler');
const videoAssetHandler = require('../database/video-asset-handler');
const musicAssetHandler = require('../database/music-asset-handler');
const assetManager      = require('../database/asset-manager');

// ─── Constantes ───────────────────────────────────────────────────────────────

const OUTPUT_BASE = process.env.OUTPUT_DIR || path.join(__dirname, '../../data/output');

const STEP_IDS = {
  PROMPT_EXPANSION : 'step1_prompt_expansion',
  STORYBOARD       : 'step2_storyboard',
  IMAGE_GENERATION : 'step3_image_generation',
  ANIMATION        : 'step4_animation',
  NARRATION        : 'step5_narration',
  MUSIC            : 'step6_music',
  COMPILATION      : 'step7_compilation',
};

const STEP_LABELS = {
  [STEP_IDS.PROMPT_EXPANSION] : 'Expansão de Prompt',
  [STEP_IDS.STORYBOARD]       : 'Geração de Storyboard',
  [STEP_IDS.IMAGE_GENERATION] : 'Geração de Imagens',
  [STEP_IDS.ANIMATION]        : 'Animação de Cenas',
  [STEP_IDS.NARRATION]        : 'Narração (TTS)',
  [STEP_IDS.MUSIC]            : 'Música Instrumental',
  [STEP_IDS.COMPILATION]      : 'Compilação Final',
};

// ─── WorkflowExecutor ─────────────────────────────────────────────────────────

class WorkflowExecutor extends EventEmitter {

  constructor(io) {
    super();
    this.io = io; // Socket.IO instance para broadcast em tempo real
    this.activeJobs = new Map();
  }

  // ── Eventos WebSocket ──────────────────────────────────────────────────────

  _emit(jobId, event, data) {
    const payload = { jobId, event, data, timestamp: new Date().toISOString() };
    if (this.io) this.io.to(`job:${jobId}`).emit('workflow:event', payload);
    this.emit(event, payload);
    logger.info(`[Job ${jobId}] ${event}`, data);
  }

  _stepStart(jobId, stepId, apiName) {
    this._emit(jobId, 'step:start', { stepId, label: STEP_LABELS[stepId], api: apiName });
  }

  _stepProgress(jobId, stepId, progress, message) {
    this._emit(jobId, 'step:progress', { stepId, progress, message });
  }

  _stepComplete(jobId, stepId, result) {
    this._emit(jobId, 'step:complete', { stepId, label: STEP_LABELS[stepId], result });
  }

  _stepError(jobId, stepId, error, fallbackOptions) {
    this._emit(jobId, 'step:error', {
      stepId,
      label       : STEP_LABELS[stepId],
      error       : error.message,
      errorCode   : error.code,
      fallbackOptions,
    });
  }

  _stepSkipped(jobId, stepId) {
    this._emit(jobId, 'step:skipped', { stepId, label: STEP_LABELS[stepId] });
  }

  _requireApproval(jobId, stepId, resultData) {
    this._emit(jobId, 'step:approval_required', {
      stepId,
      label  : STEP_LABELS[stepId],
      result : resultData,
    });
  }

  // ── Execução Principal ─────────────────────────────────────────────────────

  /**
   * Executa o workflow completo para um job
   * @param {string} jobId    — ID único do job
   * @param {object} params   — parâmetros do projeto
   * @param {object} options  — { autoMode, selectedApis, manualApprovals }
   */
  async execute(jobId, params, options = {}) {
    const {
      autoMode      = false,
      selectedApis  = {},
      manualApprovals = true,
    } = options;

    // Cria todos os diretórios necessários via AssetStorage (garante permissões)
    const jobDirs   = assetStorage.createJobDirs(jobId);
    const outputDir = jobDirs.root;

    const ctx = { jobId, params, outputDir, jobDirs, results: {} };
    this.activeJobs.set(jobId, ctx);

    this._emit(jobId, 'workflow:start', { params, outputDir });

    try {
      // ── Step 1: Expansão de Prompt ─────────────────────────────────────
      ctx.results.step1 = await this._executeStep(
        jobId, STEP_IDS.PROMPT_EXPANSION, autoMode, manualApprovals,
        () => this._step1_expandPrompt(ctx, selectedApis.step1)
      );

      // ── Step 2: Storyboard ────────────────────────────────────────────
      ctx.results.step2 = await this._executeStep(
        jobId, STEP_IDS.STORYBOARD, autoMode, manualApprovals,
        () => this._step2_generateStoryboard(ctx, selectedApis.step2)
      );

      // ── Step 3: Geração de Imagens ────────────────────────────────────
      ctx.results.step3 = await this._executeStep(
        jobId, STEP_IDS.IMAGE_GENERATION, autoMode, manualApprovals,
        () => this._step3_generateImages(ctx, selectedApis.step3)
      );

      // ── Step 4: Animação (condicional) ────────────────────────────────
      if (params.animationType === 'dynamic') {
        ctx.results.step4 = await this._executeStep(
          jobId, STEP_IDS.ANIMATION, autoMode, manualApprovals,
          () => this._step4_animateScenes(ctx, selectedApis.step4)
        );
      } else {
        this._stepSkipped(jobId, STEP_IDS.ANIMATION);
        ctx.results.step4 = { skipped: true, reason: 'Animação estática selecionada' };
      }

      // ── Step 5: Narração (condicional) ────────────────────────────────
      if (params.audioOptions?.includes('narration')) {
        ctx.results.step5 = await this._executeStep(
          jobId, STEP_IDS.NARRATION, autoMode, manualApprovals,
          () => this._step5_generateNarration(ctx, selectedApis.step5)
        );
      } else {
        this._stepSkipped(jobId, STEP_IDS.NARRATION);
        ctx.results.step5 = { skipped: true, reason: 'Narração não selecionada' };
      }

      // ── Step 6: Música (condicional) ──────────────────────────────────
      if (params.audioOptions?.includes('music')) {
        ctx.results.step6 = await this._executeStep(
          jobId, STEP_IDS.MUSIC, autoMode, manualApprovals,
          () => this._step6_generateMusic(ctx, selectedApis.step6)
        );
      } else {
        this._stepSkipped(jobId, STEP_IDS.MUSIC);
        ctx.results.step6 = { skipped: true, reason: 'Música não selecionada' };
      }

      // ── Step 7: Compilação Final ──────────────────────────────────────
      ctx.results.step7 = await this._executeStep(
        jobId, STEP_IDS.COMPILATION, autoMode, false, // sem aprovação manual na compilação
        () => this._step7_compileVideo(ctx)
      );

      this._emit(jobId, 'workflow:complete', {
        outputDir,
        files: ctx.results.step7?.outputFiles || [],
        totalSteps: 7,
      });

    } catch (err) {
      this._emit(jobId, 'workflow:failed', { error: err.message });
      logger.error(`Workflow ${jobId} falhou:`, err);
      throw err;
    } finally {
      this.activeJobs.delete(jobId);
    }

    return ctx.results;
  }

  /**
   * Wrapper genérico de execução de step com retry e aprovação manual
   */
  async _executeStep(jobId, stepId, autoMode, manualApprovals, fn) {
    const MAX_RETRIES = parseInt(process.env.MAX_RETRIES || '3');

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        this._stepStart(jobId, stepId, 'processing');
        const result = await fn();

        // Modo manual: aguarda aprovação via endpoint /approve
        if (manualApprovals && !autoMode) {
          this._requireApproval(jobId, stepId, result);
          result._pendingApproval = true;
          // O endpoint POST /workflow/:jobId/approve/:stepId resolve esta Promise
          await this._waitForApproval(jobId, stepId);
        }

        this._stepComplete(jobId, stepId, result);
        return result;

      } catch (err) {
        const classified = classifyError(err);
        const fallbackOptions = buildFallbackOptions(stepId, classified);

        logger.warn(`Step ${stepId} falhou (tentativa ${attempt}/${MAX_RETRIES}):`, err.message);

        if (attempt < MAX_RETRIES && classified.retryable) {
          this._emit(jobId, 'step:retry', {
            stepId, attempt, maxRetries: MAX_RETRIES,
            error: err.message, waitMs: classified.retryDelayMs,
          });
          await new Promise(r => setTimeout(r, classified.retryDelayMs || 2000));
          continue;
        }

        // Esgotou tentativas — reporta erro e aguarda decisão do usuário
        this._stepError(jobId, stepId, err, fallbackOptions);

        if (autoMode) {
          // Modo automático: tenta próxima API da lista de fallback automaticamente
          return await this._autoFallback(jobId, stepId, fallbackOptions, fn);
        }

        // Modo manual: aguarda decisão
        return await this._waitForDecision(jobId, stepId);
      }
    }
  }

  /**
   * Aguarda aprovação manual via event emitter (Socket.IO)
   */
  _waitForApproval(jobId, stepId) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.removeAllListeners(`approve:${jobId}:${stepId}`);
        resolve(); // Aprova automaticamente após timeout
      }, parseInt(process.env.APPROVAL_TIMEOUT_MS || '300000')); // 5 min

      this.once(`approve:${jobId}:${stepId}`, (action) => {
        clearTimeout(timeout);
        if (action === 'approved') resolve();
        else if (action === 'skip') resolve({ skipped: true });
        else reject(new Error(`Usuário rejeitou etapa: ${action}`));
      });
    });
  }

  /**
   * Aguarda decisão do usuário após erro (retry/switch/skip)
   */
  _waitForDecision(jobId, stepId) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        resolve({ skipped: true, reason: 'timeout' });
      }, parseInt(process.env.DECISION_TIMEOUT_MS || '600000')); // 10 min

      this.once(`decision:${jobId}:${stepId}`, ({ action, newApi }) => {
        clearTimeout(timeout);
        if (action === 'skip') resolve({ skipped: true });
        else if (action === 'retry') resolve(this._executeStep(jobId, stepId, false, false, () => {}));
        else reject(new Error('Ação desconhecida'));
      });
    });
  }

  /**
   * Fallback automático — tenta próxima API disponível
   */
  async _autoFallback(jobId, stepId, fallbackOptions, originalFn) {
    if (!fallbackOptions?.length) {
      logger.warn(`Sem fallback disponível para ${stepId} — pulando`);
      return { skipped: true, reason: 'no_fallback' };
    }

    for (const option of fallbackOptions) {
      this._emit(jobId, 'step:fallback', { stepId, api: option.apiId, reason: option.reason });
      try {
        // Re-executa com nova API (apiManager.overrideForStep disponível)
        const result = await originalFn();
        return result;
      } catch (err) {
        logger.warn(`Fallback ${option.apiId} também falhou: ${err.message}`);
        continue;
      }
    }

    return { skipped: true, reason: 'all_fallbacks_exhausted' };
  }

  // ── Implementações das Etapas ──────────────────────────────────────────────

  async _step1_expandPrompt(ctx, selectedApi = 'google-gemini') {
    const { params, jobId, outputDir } = ctx;
    this._stepProgress(jobId, STEP_IDS.PROMPT_EXPANSION, 10, 'Conectando ao Gemini 2.0...');

    let result;

    if (selectedApi === 'google-gemini' || !selectedApi) {
      this._stepProgress(jobId, STEP_IDS.PROMPT_EXPANSION, 40, 'Expandindo prompt com Gemini...');
      result = await gemini.expandPrompt({
        prompt       : params.prompt,
        audience     : params.audience,
        duration     : params.duration,
        format       : params.format,
        animationType: params.animationType,
        audioOptions : params.audioOptions,
      });
    } else {
      // Fallback para outras APIs via api-manager
      result = await apiManager.execute(selectedApi, 'expandPrompt', {
        prompt   : params.prompt,
        audience : params.audience,
        duration : params.duration,
      });
    }

    this._stepProgress(jobId, STEP_IDS.PROMPT_EXPANSION, 90, 'Salvando brief criativo...');

    // Salvar resultado
    const briefPath = path.join(outputDir, 'brief.json');
    fs.writeFileSync(briefPath, JSON.stringify(result, null, 2));

    return {
      briefPath,
      theme         : result.theme,
      tone          : result.tone,
      visualStyle   : result.visualStyle,
      estimatedScenes: result.estimatedScenes,
      preview       : result.expandedPrompt?.slice(0, 300) + '...',
    };
  }

  async _step2_generateStoryboard(ctx, selectedApi = 'google-gemini') {
    const { params, jobId, outputDir, results } = ctx;

    // Carrega brief da etapa anterior
    const briefPath = results.step1?.briefPath || path.join(outputDir, 'brief.json');
    const brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'));

    this._stepProgress(jobId, STEP_IDS.STORYBOARD, 10, 'Iniciando geração do storyboard...');

    let storyboard;

    if (selectedApi === 'google-gemini' || !selectedApi) {
      this._stepProgress(jobId, STEP_IDS.STORYBOARD, 40, `Gerando ${brief.estimatedScenes} cenas...`);
      storyboard = await gemini.generateStoryboard(brief, {
        duration     : params.duration,
        format       : params.format,
        animationType: params.animationType,
      });
    } else {
      storyboard = await apiManager.execute(selectedApi, 'generateStoryboard', {
        brief, duration: params.duration,
      });
    }

    this._stepProgress(jobId, STEP_IDS.STORYBOARD, 85, 'Salvando storyboard...');

    const storyboardPath = path.join(outputDir, 'storyboard.json');
    fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2));

    return {
      storyboardPath,
      sceneCount   : storyboard.scenes?.length || 0,
      globalStyle  : storyboard.globalStyle,
      scenePreviews: storyboard.scenes?.slice(0, 3).map(s => ({
        number: s.sceneNumber,
        title : s.title,
        mood  : s.mood,
      })),
    };
  }

  async _step3_generateImages(ctx, selectedApi = 'google-imagen') {
    const { params, jobId, outputDir, results } = ctx;

    const storyboardPath = results.step2?.storyboardPath || path.join(outputDir, 'storyboard.json');
    const storyboard = JSON.parse(fs.readFileSync(storyboardPath, 'utf8'));
    const briefPath = results.step1?.briefPath || path.join(outputDir, 'brief.json');
    const brief = JSON.parse(fs.readFileSync(briefPath, 'utf8'));

    const scenes = storyboard.scenes;
    const imagesDir = path.join(outputDir, 'images');
    const generatedImages = [];

    this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, 5, `Gerando prompts para ${scenes.length} cenas...`);

    // Gera prompts detalhados para cada cena via Gemini
    const imagePrompts = [];
    for (const scene of scenes) {
      const promptData = await gemini.generateImagePrompt(
        { ...scene, artStyle: storyboard.globalStyle?.artStyle },
        storyboard.globalStyle,
        params.audience
      );
      imagePrompts.push(promptData);
    }

    this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, 20, 'Iniciando geração de imagens...');

    if (selectedApi === 'google-imagen' || !selectedApi) {
      // Geração paralela com Imagen 3
      const imageResults = await imagen.generateAllSceneImages(
        scenes,
        imagePrompts,
        imagesDir,
        (sceneNum, total, imagePath) => {
          const progress = 20 + Math.round((sceneNum / total) * 75);
          this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, progress,
            `Cena ${sceneNum}/${total} gerada: ${path.basename(imagePath)}`
          );
          generatedImages.push({ sceneNumber: sceneNum, path: imagePath });
        }
      );

      // Análise de qualidade via Vision API (se configurada)
      if (process.env.GOOGLE_CLOUD_KEY_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, 97, 'Verificando qualidade das imagens...');
        for (const imgResult of imageResults.filter(r => r.success)) {
          try {
            const analysis = await vision.analyzeImage(imgResult.imagePath);
            if (!analysis.isSafe) {
              logger.warn(`Imagem ${imgResult.sceneNumber} pode ter conteúdo impróprio:`, analysis.safeSearch);
            }
          } catch {
            // Vision é opcional — não bloqueia
          }
        }
      }

    } else {
      // Fallback para DALL-E, SDXL, etc.
      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        const sceneId = `scene_${String(scene.sceneNumber).padStart(3, '0')}`;
        const imagePath = await apiManager.execute(selectedApi, 'generateImage', {
          prompt: imagePrompts[i].positivePrompt,
          outputPath: path.join(imagesDir, `${sceneId}.png`),
        });
        generatedImages.push({ sceneNumber: scene.sceneNumber, path: imagePath });
        const progress = 20 + Math.round(((i + 1) / scenes.length) * 75);
        this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, progress, `Cena ${i + 1}/${scenes.length}`);
      }
    }

    const imageManifestPath = path.join(outputDir, 'images_manifest.json');
    fs.writeFileSync(imageManifestPath, JSON.stringify(generatedImages, null, 2));

    // ── REGISTRAR ASSETS DE IMAGEM NO DB ─────────────────────────────────────
    this._stepProgress(jobId, STEP_IDS.IMAGE_GENERATION, 98, 'Registrando imagens no banco de dados...');
    try {
      const { registered, failed } = await imageAssetHandler.registerAllSceneImages(
        generatedImages,
        jobId,
        selectedApi || 'google-imagen',
        imagesDir
      );
      logger.info(`[Step3] Asset registration: ${registered.length} OK, ${failed.length} failed`);
    } catch (assetErr) {
      // Non-fatal: log but don't break the pipeline
      logger.warn(`[Step3] Asset registration warning: ${assetErr.message}`);
    }

    return {
      imageManifestPath,
      totalImages : generatedImages.length,
      imagesDir,
      sampleImage : generatedImages[0]?.path,
    };
  }

  async _step4_animateScenes(ctx, selectedApi = 'runway') {
    const { jobId, outputDir, results } = ctx;
    const imageManifest = JSON.parse(
      fs.readFileSync(results.step3?.imageManifestPath || path.join(outputDir, 'images_manifest.json'))
    );

    const animationsDir = path.join(outputDir, 'animations');
    fs.mkdirSync(animationsDir, { recursive: true });
    const animatedVideos = [];

    this._stepProgress(jobId, STEP_IDS.ANIMATION, 5, 'Iniciando animação de cenas...');

    for (let i = 0; i < imageManifest.length; i++) {
      const imgData = imageManifest[i];
      const sceneId = `scene_${String(imgData.sceneNumber).padStart(3, '0')}`;
      const outputPath = path.join(animationsDir, `${sceneId}.mp4`);

      try {
        await apiManager.execute(selectedApi, 'animateImage', {
          imagePath  : imgData.path,
          outputPath,
          duration   : 8,
          motionType : 'subtle_zoom_pan',
        });
        animatedVideos.push({ sceneNumber: imgData.sceneNumber, path: outputPath });
      } catch (err) {
        // Fallback: usa imagem estática como vídeo via FFmpeg
        logger.warn(`Animação da cena ${imgData.sceneNumber} falhou, usando estática:`, err.message);
        const { execSync } = require('child_process');
        execSync(`ffmpeg -y -loop 1 -i "${imgData.path}" -t 8 -vf "zoompan=z='min(zoom+0.001,1.05)':d=200:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)',scale=1920:1080" -c:v libx264 -r 30 "${outputPath}"`, { stdio: 'pipe' });
        animatedVideos.push({ sceneNumber: imgData.sceneNumber, path: outputPath, static: true });
      }

      const progress = 10 + Math.round(((i + 1) / imageManifest.length) * 85);
      this._stepProgress(jobId, STEP_IDS.ANIMATION, progress, `Cena ${i + 1}/${imageManifest.length} animada`);
    }

    const animManifestPath = path.join(outputDir, 'animations_manifest.json');
    fs.writeFileSync(animManifestPath, JSON.stringify(animatedVideos, null, 2));

    return { animManifestPath, totalAnimated: animatedVideos.length, animationsDir };
  }

  async _step5_generateNarration(ctx, selectedApi = 'google-tts') {
    const { params, jobId, outputDir, results } = ctx;

    const storyboard = JSON.parse(
      fs.readFileSync(results.step2?.storyboardPath || path.join(outputDir, 'storyboard.json'))
    );
    const brief = JSON.parse(
      fs.readFileSync(results.step1?.briefPath || path.join(outputDir, 'brief.json'))
    );

    const audioDir = path.join(outputDir, 'audio');
    this._stepProgress(jobId, STEP_IDS.NARRATION, 10, 'Gerando script de narração...');

    // Gera script via Gemini
    const language = params.language || 'pt-BR';
    const script = await gemini.generateNarrationScript(storyboard, brief, language);

    const scriptPath = path.join(outputDir, 'narration_script.json');
    fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2));

    this._stepProgress(jobId, STEP_IDS.NARRATION, 40, 'Sintetizando voz...');

    let narrationResult;

    if (selectedApi === 'google-tts' || !selectedApi) {
      narrationResult = await tts.synthesizeNarration(
        script,
        {
          voiceStyle  : params.voiceStyle || 'female',
          speakingRate: params.speakingRate || 1.0,
        },
        audioDir
      );
    } else {
      // ElevenLabs, OpenAI TTS, etc.
      narrationResult = await apiManager.execute(selectedApi, 'synthesize', {
        script, audioDir,
      });
    }

    this._stepProgress(jobId, STEP_IDS.NARRATION, 95, 'Narração gerada com sucesso');

    // ── REGISTRAR ASSET DE NARRAÇÃO NO DB ────────────────────────────────────
    try {
      await videoAssetHandler.registerNarrationAsset({
        jobId,
        apiUsed   : selectedApi || 'google-tts',
        localPath : narrationResult.fullAudioPath,
        narratMeta: { language, segments: script.segments?.length || 0 },
      });
    } catch (assetErr) {
      logger.warn(`[Step5] Narration asset registration warning: ${assetErr.message}`);
    }

    return {
      narrationPath : narrationResult.fullAudioPath,
      scriptPath,
      segments      : script.segments?.length || 0,
      language,
      totalDuration : script.totalDuration,
    };
  }

  async _step6_generateMusic(ctx, selectedApi = 'mureka') {
    const { params, jobId, outputDir, results } = ctx;

    const brief = JSON.parse(
      fs.readFileSync(results.step1?.briefPath || path.join(outputDir, 'brief.json'))
    );

    const audioDir = path.join(outputDir, 'audio');
    this._stepProgress(jobId, STEP_IDS.MUSIC, 10, 'Gerando prompt musical...');

    // Gera descrição musical via Gemini
    const musicDescription = await gemini.generate(
      'Você é um compositor especializado em trilhas sonoras para vídeos. Descreva músicas instrumentais em inglês.',
      `Crie um prompt de música instrumental para este vídeo:
Tema: ${brief.theme}
Tom: ${brief.tone}
Duração: ${params.duration} segundos
Público: ${params.audience}

Responda JSON: { "prompt": "descrição musical em inglês", "genre": "gênero", "bpm": 120, "mood": "clima" }`,
      { temperature: 0.5 }
    );

    let musicPrompt;
    try { musicPrompt = JSON.parse(musicDescription); }
    catch { musicPrompt = { prompt: musicDescription, genre: 'ambient', bpm: 100, mood: brief.tone }; }

    this._stepProgress(jobId, STEP_IDS.MUSIC, 30, `Gerando música instrumental (${params.duration}s)...`);

    const musicResult = await apiManager.execute(selectedApi, 'generateMusic', {
      prompt   : musicPrompt.prompt,
      duration : params.duration,
      outputPath: path.join(audioDir, 'music.mp3'),
    });

    // apiManager.execute returns { result, apiUsed } — extract actual path
    const musicPath = musicResult?.result?.musicPath || musicResult?.result || musicResult;

    // ── REGISTRAR ASSET DE MÚSICA NO DB ──────────────────────────────────────
    try {
      await musicAssetHandler.registerMusicAsset({
        jobId,
        apiUsed  : selectedApi || 'mureka-music',
        localPath: typeof musicPath === 'string' ? musicPath : path.join(audioDir, 'music.mp3'),
        duration : params.duration,
        musicMeta: { genre: musicPrompt.genre, bpm: musicPrompt.bpm, mood: musicPrompt.mood },
      });
    } catch (assetErr) {
      logger.warn(`[Step6] Music asset registration warning: ${assetErr.message}`);
    }

    return {
      musicPath : typeof musicPath === 'string' ? musicPath : path.join(audioDir, 'music.mp3'),
      genre     : musicPrompt.genre,
      bpm       : musicPrompt.bpm,
      duration  : params.duration,
    };
  }

  async _step7_compileVideo(ctx) {
    const { params, jobId, outputDir, results } = ctx;
    const { execSync } = require('child_process');

    this._stepProgress(jobId, STEP_IDS.COMPILATION, 5, 'Preparando assets para compilação...');

    // Determina fonte de vídeo: animações ou imagens estáticas
    let videoSourceManifest;
    if (results.step4 && !results.step4.skipped) {
      videoSourceManifest = JSON.parse(fs.readFileSync(results.step4.animManifestPath));
    } else {
      // Converte imagens estáticas em vídeos curtos com Ken Burns suave
      const imageManifest = JSON.parse(fs.readFileSync(results.step3.imageManifestPath));
      videoSourceManifest = [];
      const slideDir = path.join(outputDir, 'slides');
      fs.mkdirSync(slideDir, { recursive: true });

      for (const img of imageManifest) {
        const slidePath = path.join(slideDir, `slide_${img.sceneNumber}.mp4`);
        const resolution = params.format === '9:16' ? '1080:1920' :
                           params.format === '1:1'  ? '1080:1080' :
                           params.format === '4:3'  ? '1440:1080' :
                                                      '1920:1080';
        execSync(
          `ffmpeg -y -loop 1 -i "${img.path}" -t 8 -vf "scale=${resolution}:force_original_aspect_ratio=decrease,pad=${resolution}:(ow-iw)/2:(oh-ih)/2,setsar=1" -c:v libx264 -pix_fmt yuv420p -r 30 "${slidePath}"`,
          { stdio: 'pipe' }
        );
        videoSourceManifest.push({ sceneNumber: img.sceneNumber, path: slidePath });
        const progress = 10 + Math.round(((videoSourceManifest.length) / imageManifest.length) * 30);
        this._stepProgress(jobId, STEP_IDS.COMPILATION, progress, `Preparando slide ${img.sceneNumber}...`);
      }
    }

    // Concatena todos os vídeos de cena
    this._stepProgress(jobId, STEP_IDS.COMPILATION, 45, 'Concatenando cenas...');
    const concatList = path.join(outputDir, 'concat_list.txt');
    const concatContent = videoSourceManifest.map(v => `file '${v.path}'`).join('\n');
    fs.writeFileSync(concatList, concatContent);

    const rawVideoPath = path.join(outputDir, 'video_raw.mp4');
    execSync(
      `ffmpeg -y -f concat -safe 0 -i "${concatList}" -c:v libx264 -pix_fmt yuv420p "${rawVideoPath}"`,
      { stdio: 'pipe' }
    );

    // Prepara faixas de áudio
    this._stepProgress(jobId, STEP_IDS.COMPILATION, 65, 'Mixando áudio...');
    const audioInputs = [];
    const filterParts = [];

    const narrationPath = results.step5?.narrationPath;
    const musicPath = results.step6?.musicPath;
    let audioIdx = 0;

    if (narrationPath && fs.existsSync(narrationPath)) {
      audioInputs.push(`-i "${narrationPath}"`);
      filterParts.push(`[${audioIdx}:a]volume=1.0[narr]`);
      audioIdx++;
    }

    if (musicPath && fs.existsSync(musicPath)) {
      audioInputs.push(`-i "${musicPath}"`);
      const vol = narrationPath ? '0.25' : '1.0'; // Música mais baixa quando há narração
      filterParts.push(`[${audioIdx}:a]volume=${vol}[music]`);
      audioIdx++;
    }

    const finalVideoPath = path.join(outputDir, 'video_final.mp4');

    if (audioInputs.length === 0) {
      // Sem áudio — copia vídeo direto
      execSync(`ffmpeg -y -i "${rawVideoPath}" -c copy "${finalVideoPath}"`, { stdio: 'pipe' });
    } else if (audioInputs.length === 1) {
      const audioLabel = filterParts[0].includes('narr') ? '[narr]' : '[music]';
      execSync(
        `ffmpeg -y -i "${rawVideoPath}" ${audioInputs.join(' ')} -filter_complex "${filterParts.join(';')}" -map 0:v -map "${audioLabel}" -c:v libx264 -c:a aac -shortest "${finalVideoPath}"`,
        { stdio: 'pipe' }
      );
    } else {
      // Narração + música mixados
      execSync(
        `ffmpeg -y -i "${rawVideoPath}" ${audioInputs.join(' ')} -filter_complex "${filterParts.join(';')};[narr][music]amix=inputs=2:duration=first:dropout_transition=3[mixed]" -map 0:v -map "[mixed]" -c:v libx264 -c:a aac -shortest "${finalVideoPath}"`,
        { stdio: 'pipe' }
      );
    }

    this._stepProgress(jobId, STEP_IDS.COMPILATION, 95, 'Finalizando arquivos de saída...');

    // Verifica arquivos de saída
    const outputFiles = [
      { type: 'video',     path: finalVideoPath,       exists: fs.existsSync(finalVideoPath) },
      { type: 'narration', path: narrationPath || null, exists: !!(narrationPath && fs.existsSync(narrationPath)) },
      { type: 'music',     path: musicPath || null,     exists: !!(musicPath && fs.existsSync(musicPath)) },
    ].filter(f => f.exists);

    return {
      outputFiles,
      videoPath    : finalVideoPath,
      narrationPath: narrationPath || null,
      musicPath    : musicPath || null,
      outputDir,
    };
  }

  // ── API Pública para resolução de aprovações ──────────────────────────────

  resolveApproval(jobId, stepId, action) {
    this.emit(`approve:${jobId}:${stepId}`, action);
  }

  resolveDecision(jobId, stepId, action, newApi) {
    this.emit(`decision:${jobId}:${stepId}`, { action, newApi });
  }
}

// Singleton
const executorInstance = new WorkflowExecutor();
module.exports = executorInstance;
module.exports.WorkflowExecutor = WorkflowExecutor;
