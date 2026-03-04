/**
 * VideoForge AI — Main Express Server
 * ─────────────────────────────────────
 * Orchestrates all workflow steps, API routing, real-time
 * progress via WebSocket, and serves the frontend.
 *
 * Architecture:
 *   ┌─────────────────────────────────────────────────────┐
 *   │  Express Server (this file)                         │
 *   │  ├── /api/workflow   → Workflow 7 steps             │
 *   │  ├── /api/config     → API key CRUD                 │
 *   │  ├── /api/status     → API health monitoring        │
 *   │  ├── /api/projects   → Project CRUD                 │
 *   │  └── static          → Frontend (public/)           │
 *   │  WebSocket → real-time progress events              │
 *   └─────────────────────────────────────────────────────┘
 */

'use strict';

require('dotenv').config();
const express      = require('express');
const http         = require('http');
const path         = require('path');
const cors         = require('cors');
const helmet       = require('helmet');
const compression  = require('compression');
const morgan       = require('morgan');
const rateLimit    = require('express-rate-limit');
const { Server }   = require('socket.io');

const logger        = require('./src/utils/logger');
const { Database }  = require('./src/database');
const ApiManager    = require('./src/api-manager');
const ErrorHandler  = require('./src/error-handler');
const StatusMonitor = require('./src/api-status-monitor');

// ── Routes ────────────────────────────────────────────────
const workflowRoutes   = require('./src/routes/workflow');
const apiConfigRoutes  = require('./src/routes/api-config');
const apiStatusRoutes  = require('./src/routes/api-status');
const projectsRoutes   = require('./src/routes/projects');

// ── Init ──────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || 'localhost';

// ── Database bootstrap ────────────────────────────────────
const db = new Database();
db.initialize();

// ── API Manager (singleton) ───────────────────────────────
const apiManager = new ApiManager(db, io);
global.apiManager = apiManager;   // accessible from routes
global.io = io;                   // accessible from routes

// ── Security middleware ───────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'", 'cdn.socket.io'],
      styleSrc:   ["'self'", "'unsafe-inline'", 'fonts.googleapis.com'],
      fontSrc:    ["'self'", 'fonts.gstatic.com'],
      imgSrc:     ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
    },
  },
}));

app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  credentials: true,
}));

// ── Rate limiting ─────────────────────────────────────────
if (process.env.ENABLE_RATE_LIMITING !== 'false') {
  const limiter = rateLimit({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max:      Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please slow down.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000),
    }),
  });
  app.use('/api/', limiter);
}

// ── General middleware ────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(morgan('combined', { stream: { write: msg => logger.info(msg.trim()) } }));

// ── Static frontend ───────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── Health endpoint ───────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    version: require('./package.json').version,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// ── API routes ────────────────────────────────────────────
// Inject shared dependencies into all route handlers
app.use((req, _res, next) => {
  req.db         = db;
  req.apiManager = apiManager;
  next();
});

app.use('/api/workflow', workflowRoutes);
app.use('/api/config',   apiConfigRoutes);
app.use('/api/status',   apiStatusRoutes);
app.use('/api/projects', projectsRoutes);

// ── SPA fallback (serve index.html for non-API routes) ────
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api/')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

// ── Global error handler ──────────────────────────────────
app.use((err, req, res, _next) => {
  const handled = ErrorHandler.handle(err, req);
  logger.error(`[${handled.code}] ${handled.message}`, {
    path: req.path,
    stack: err.stack,
  });
  res.status(handled.httpStatus).json({
    error: handled.code,
    message: handled.message,
    details: handled.details || null,
    requestId: req.requestId,
  });
});

// ── WebSocket — real-time workflow progress ───────────────
io.on('connection', (socket) => {
  logger.info(`WebSocket connected: ${socket.id}`);

  // Client subscribes to a specific project's events
  socket.on('subscribe:project', (projectId) => {
    socket.join(`project:${projectId}`);
    logger.debug(`Socket ${socket.id} joined project:${projectId}`);
  });

  socket.on('unsubscribe:project', (projectId) => {
    socket.leave(`project:${projectId}`);
  });

  // Manual approval / skip signals from UI
  socket.on('workflow:approve', ({ projectId, step }) => {
    io.to(`project:${projectId}`).emit('workflow:step_approved', { step });
    apiManager.resumeFromApproval(projectId, step);
  });

  socket.on('workflow:skip', ({ projectId, step }) => {
    io.to(`project:${projectId}`).emit('workflow:step_skipped', { step });
    apiManager.skipStep(projectId, step);
  });

  socket.on('workflow:swap_api', ({ projectId, step, newApiId }) => {
    io.to(`project:${projectId}`).emit('workflow:api_swapped', { step, newApiId });
    apiManager.swapApiForStep(projectId, step, newApiId);
  });

  socket.on('disconnect', () => {
    logger.debug(`WebSocket disconnected: ${socket.id}`);
  });
});

// ── Status Monitor — periodic health checks ───────────────
const monitor = new StatusMonitor(db, io);
monitor.start();   // polls APIs every 5 minutes

// ── Start server ──────────────────────────────────────────
server.listen(PORT, HOST, () => {
  logger.info(`╔════════════════════════════════════════╗`);
  logger.info(`║   VideoForge AI  ·  Backend Server     ║`);
  logger.info(`╠════════════════════════════════════════╣`);
  logger.info(`║  URL:   http://${HOST}:${PORT}${''.padEnd(22 - HOST.length - String(PORT).length)}║`);
  logger.info(`║  Env:   ${(process.env.NODE_ENV || 'development').padEnd(31)}║`);
  logger.info(`║  APIs:  ${String(db.countConfiguredApis()).padEnd(31)}║`);
  logger.info(`╚════════════════════════════════════════╝`);
});

// ── Graceful shutdown ─────────────────────────────────────
const shutdown = (signal) => {
  logger.info(`${signal} received — shutting down gracefully...`);
  monitor.stop();
  server.close(() => {
    db.close();
    logger.info('Server closed. Goodbye.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('uncaughtException',  (err) => { logger.error('Uncaught Exception:', err); });
process.on('unhandledRejection', (err) => { logger.error('Unhandled Rejection:', err); });

module.exports = { app, server, io };

