/**
 * VideoForge AI — Job Queue System
 * ==================================
 * Fila de jobs com duas estratégias:
 *   - Primária: Bull + Redis (produção)
 *   - Fallback: Fila em memória (desenvolvimento sem Redis)
 *
 * Cada job representa um projeto completo de geração de vídeo.
 * Suporta: prioridade, retry, concorrência configurável, histórico.
 */

'use strict';

const { EventEmitter } = require('events');
const { logger } = require('../utils/logger');
const workflowExecutor = require('./workflow-executor');

// ─── In-Memory Queue (fallback sem Redis) ────────────────────────────────────

class InMemoryQueue extends EventEmitter {
  constructor(name, options = {}) {
    super();
    this.name       = name;
    this.concurrency= options.concurrency || 2;
    this.jobs       = new Map();
    this.queue      = [];
    this.running    = 0;
    this.jobCounter = 0;
    this._processor = null;
    this._paused    = false;
  }

  /**
   * Adiciona job à fila
   * @param {object} data     — dados do job
   * @param {object} opts     — { priority, attempts, delay }
   * @returns {object}        — job com id
   */
  async add(data, opts = {}) {
    const id = `job_${Date.now()}_${++this.jobCounter}`;
    const job = {
      id,
      data,
      opts,
      status    : 'waiting',
      progress  : 0,
      attempts  : 0,
      maxAttempts: opts.attempts || 3,
      createdAt : new Date(),
      startedAt : null,
      finishedAt: null,
      result    : null,
      error     : null,
    };

    this.jobs.set(id, job);

    // Insere respeitando prioridade (menor número = mais urgente)
    const priority = opts.priority || 10;
    const insertAt = this.queue.findIndex(j => (j.opts.priority || 10) > priority);
    if (insertAt === -1) this.queue.push(job);
    else this.queue.splice(insertAt, 0, job);

    logger.info(`[Queue:${this.name}] Job ${id} adicionado (prioridade: ${priority})`);
    this.emit('waiting', job);
    this._processNext();
    return job;
  }

  /**
   * Define função processadora
   */
  process(concurrency, fn) {
    if (typeof concurrency === 'function') { fn = concurrency; concurrency = this.concurrency; }
    this.concurrency = concurrency;
    this._processor  = fn;
    this._processNext();
  }

  async _processNext() {
    if (this._paused || !this._processor) return;
    while (this.running < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      if (!job) break;
      this.running++;
      this._runJob(job).finally(() => {
        this.running--;
        this._processNext();
      });
    }
  }

  async _runJob(job) {
    job.status    = 'active';
    job.startedAt = new Date();
    job.attempts++;
    this.emit('active', job);
    logger.info(`[Queue:${this.name}] Job ${job.id} iniciado (tentativa ${job.attempts})`);

    try {
      // Wrapper que expõe job.progress() e job.log()
      const jobProxy = {
        ...job,
        progress : (pct) => { job.progress = pct; this.emit('progress', job, pct); },
        log      : (msg) => logger.info(`[Job ${job.id}] ${msg}`),
        update   : (data) => { Object.assign(job.data, data); },
      };

      const result   = await this._processor(jobProxy);
      job.status     = 'completed';
      job.result     = result;
      job.finishedAt = new Date();
      this.emit('completed', job, result);
      logger.info(`[Queue:${this.name}] Job ${job.id} concluído em ${job.finishedAt - job.startedAt}ms`);

    } catch (err) {
      logger.error(`[Queue:${this.name}] Job ${job.id} falhou:`, err.message);

      if (job.attempts < job.maxAttempts) {
        const delay = Math.min(1000 * Math.pow(2, job.attempts), 30000); // Backoff exponencial
        job.status = 'waiting';
        logger.info(`[Queue:${this.name}] Reagendando ${job.id} em ${delay}ms...`);
        setTimeout(() => {
          this.queue.unshift(job); // Volta ao início da fila
          this._processNext();
        }, delay);
      } else {
        job.status     = 'failed';
        job.error      = err.message;
        job.finishedAt = new Date();
        this.emit('failed', job, err);
      }
    }
  }

  async getJob(id)       { return this.jobs.get(id) || null; }
  async getJobCounts()   {
    const counts = { waiting: 0, active: 0, completed: 0, failed: 0 };
    for (const job of this.jobs.values()) {
      if (counts[job.status] !== undefined) counts[job.status]++;
    }
    return counts;
  }
  async getWaiting(start = 0, end = 10)   { return [...this.jobs.values()].filter(j => j.status === 'waiting').slice(start, end); }
  async getActive()                        { return [...this.jobs.values()].filter(j => j.status === 'active'); }
  async getCompleted(start = 0, end = 100) { return [...this.jobs.values()].filter(j => j.status === 'completed').slice(start, end); }
  async getFailed()                        { return [...this.jobs.values()].filter(j => j.status === 'failed'); }

  pause()  { this._paused = true; logger.info(`[Queue:${this.name}] Pausada`); }
  resume() { this._paused = false; this._processNext(); logger.info(`[Queue:${this.name}] Retomada`); }

  async close() { this.pause(); logger.info(`[Queue:${this.name}] Fechada`); }
}

// ─── Queue Manager ────────────────────────────────────────────────────────────

class QueueManager {
  constructor() {
    this.queues  = {};
    this.useBull = false;
    this._io     = null;
  }

  /**
   * Inicializa o sistema de filas
   * Tenta Bull+Redis; fallback para InMemory
   */
  async initialize(io) {
    this._io = io;

    // Tenta conectar ao Redis / Bull
    if (process.env.REDIS_URL) {
      try {
        const Bull = require('bull');
        const testQ = new Bull('__test__', process.env.REDIS_URL);
        await testQ.isReady();
        await testQ.close();
        this.useBull = true;
        logger.info('[Queue] Bull+Redis inicializado com sucesso');
      } catch (err) {
        logger.warn('[Queue] Redis não disponível, usando fila em memória:', err.message);
      }
    }

    this.queues.videoGeneration = this._createQueue('video-generation', { concurrency: 2 });
    this._attachEventHandlers(this.queues.videoGeneration);

    return this;
  }

  _createQueue(name, opts) {
    if (this.useBull) {
      const Bull = require('bull');
      const q = new Bull(name, process.env.REDIS_URL, {
        defaultJobOptions: {
          attempts       : 3,
          backoff        : { type: 'exponential', delay: 2000 },
          removeOnComplete: 50,
          removeOnFail   : 20,
        },
        ...opts,
      });
      return q;
    }
    return new InMemoryQueue(name, opts);
  }

  _attachEventHandlers(queue) {
    queue.process(parseInt(process.env.QUEUE_CONCURRENCY || '2'), async (job) => {
      const { jobId, params, options } = job.data;

      job.progress(0);
      logger.info(`[Queue] Processando job ${jobId}`);

      // Propaga eventos do executor para o job
      const onEvent = (payload) => {
        if (payload.jobId === jobId) {
          job.progress(Math.min(99, (job.progress?.() || 0) + 2));
          if (this._io) {
            this._io.to(`job:${jobId}`).emit('workflow:event', payload);
          }
        }
      };
      workflowExecutor.on('step:progress', onEvent);

      try {
        const result = await workflowExecutor.execute(jobId, params, options);
        workflowExecutor.off('step:progress', onEvent);
        job.progress(100);
        return result;
      } catch (err) {
        workflowExecutor.off('step:progress', onEvent);
        throw err;
      }
    });

    queue.on('completed', (job, result) => {
      logger.info(`[Queue] Job ${job.id} completado`);
      if (this._io) this._io.emit('job:completed', { jobId: job.data.jobId, result });
    });

    queue.on('failed', (job, err) => {
      logger.error(`[Queue] Job ${job.id} falhou:`, err.message);
      if (this._io) this._io.emit('job:failed', { jobId: job.data.jobId, error: err.message });
    });

    queue.on('progress', (job, progress) => {
      if (this._io) this._io.to(`job:${job.data.jobId}`).emit('job:progress', { progress });
    });
  }

  /**
   * Adiciona novo job de geração de vídeo
   */
  async addVideoJob(jobId, params, options = {}) {
    const job = await this.queues.videoGeneration.add(
      { jobId, params, options },
      { priority: options.priority || 10, attempts: 3 }
    );
    logger.info(`[Queue] Video job ${jobId} adicionado (queue id: ${job.id})`);
    return job;
  }

  /**
   * Retorna status de um job específico
   */
  async getJobStatus(queueJobId) {
    const queue = this.queues.videoGeneration;
    const job = await queue.getJob(queueJobId);
    if (!job) return null;

    return {
      id         : job.id,
      status     : job.status || await job.getState?.() || 'unknown',
      progress   : job.progress || 0,
      data       : job.data,
      createdAt  : job.createdAt || job.timestamp,
      startedAt  : job.startedAt || job.processedOn,
      finishedAt : job.finishedAt || job.finishedOn,
      result     : job.result || job.returnvalue,
      error      : job.error || job.failedReason,
    };
  }

  /**
   * Retorna contagens de jobs por status
   */
  async getQueueStats() {
    const counts = await this.queues.videoGeneration.getJobCounts();
    return {
      ...counts,
      mode  : this.useBull ? 'bull+redis' : 'in-memory',
      queues: Object.keys(this.queues),
    };
  }

  async shutdown() {
    for (const q of Object.values(this.queues)) {
      await q.close();
    }
    logger.info('[Queue] Todas as filas encerradas');
  }
}

// Singleton
const queueManager = new QueueManager();
module.exports = queueManager;
