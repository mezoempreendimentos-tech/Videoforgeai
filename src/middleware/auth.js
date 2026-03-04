/**
 * VideoForge AI — Auth Middleware
 * =================================
 * Valida API keys do VideoForge por request.
 * As chaves das APIs externas (Google, OpenAI, etc.) são
 * gerenciadas pelo database.js e injetadas nos serviços.
 *
 * Autenticação da aplicação em si:
 *   - Header: X-VideoForge-Key: <app_key>
 *   - Ou: Cookie: vf_session=<token>
 *   - Modo development: sem autenticação (APP_AUTH_REQUIRED=false)
 */

'use strict';

const crypto = require('crypto');
const { logger } = require('../utils/logger');

// ─── Session Store em memória ─────────────────────────────────────────────────

const sessions = new Map(); // token → { createdAt, expiresAt, metadata }
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24h

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function isValidToken(token) {
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

// ─── Middleware: requer autenticação ─────────────────────────────────────────

function requireAuth(req, res, next) {
  // Modo desenvolvimento sem auth
  if (process.env.APP_AUTH_REQUIRED === 'false' || process.env.NODE_ENV === 'development') {
    req.authenticated = true;
    return next();
  }

  // Verifica header X-VideoForge-Key
  const headerKey  = req.headers['x-videoforge-key'];
  const cookieToken= req.cookies?.vf_session;

  const appKey = process.env.APP_MASTER_KEY;

  // Master key direto
  if (headerKey && appKey && headerKey === appKey) {
    req.authenticated = true;
    req.authMethod    = 'master_key';
    return next();
  }

  // Session token
  if (cookieToken && isValidToken(cookieToken)) {
    req.authenticated = true;
    req.authMethod    = 'session';
    req.sessionToken  = cookieToken;
    return next();
  }

  logger.warn(`[Auth] Acesso não autorizado: ${req.method} ${req.path} de ${req.ip}`);
  res.status(401).json({
    error  : 'Unauthorized',
    message: 'API key ou sessão inválida. Configure APP_MASTER_KEY no .env.',
    hint   : 'Envie o header X-VideoForge-Key com a chave configurada',
  });
}

// ─── Middleware: rate limiting por IP ────────────────────────────────────────

const rateLimitStore = new Map();

function rateLimit(opts = {}) {
  const { windowMs = 60000, max = 100, message = 'Too many requests' } = opts;

  return (req, res, next) => {
    if (process.env.NODE_ENV === 'development') return next();

    const key = req.ip;
    const now = Date.now();

    if (!rateLimitStore.has(key)) {
      rateLimitStore.set(key, { count: 0, resetAt: now + windowMs });
    }

    const record = rateLimitStore.get(key);

    if (now > record.resetAt) {
      record.count   = 0;
      record.resetAt = now + windowMs;
    }

    record.count++;

    res.set('X-RateLimit-Limit',     max);
    res.set('X-RateLimit-Remaining', Math.max(0, max - record.count));
    res.set('X-RateLimit-Reset',     Math.ceil(record.resetAt / 1000));

    if (record.count > max) {
      return res.status(429).json({ error: 'TooManyRequests', message });
    }

    next();
  };
}

// ─── Endpoints de auth ────────────────────────────────────────────────────────

/**
 * POST /api/auth/login
 * Body: { masterKey: string }
 * Returns: { token, expiresAt }
 */
function handleLogin(req, res) {
  const { masterKey } = req.body;
  const appKey = process.env.APP_MASTER_KEY;

  if (!appKey) {
    // Sem chave configurada — cria sessão livre
    const token = generateToken();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    sessions.set(token, { createdAt: Date.now(), expiresAt, metadata: { ip: req.ip } });
    res.cookie('vf_session', token, { httpOnly: true, maxAge: SESSION_TTL_MS, sameSite: 'strict' });
    return res.json({ ok: true, token, expiresAt: new Date(expiresAt), mode: 'open' });
  }

  if (masterKey !== appKey) {
    logger.warn(`[Auth] Login falhou de ${req.ip}`);
    return res.status(401).json({ error: 'InvalidKey', message: 'Chave incorreta' });
  }

  const token     = generateToken();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, { createdAt: Date.now(), expiresAt, metadata: { ip: req.ip } });

  res.cookie('vf_session', token, {
    httpOnly: true,
    maxAge  : SESSION_TTL_MS,
    sameSite: 'strict',
    secure  : process.env.NODE_ENV === 'production',
  });

  logger.info(`[Auth] Login bem-sucedido de ${req.ip}`);
  res.json({ ok: true, token, expiresAt: new Date(expiresAt) });
}

/**
 * POST /api/auth/logout
 */
function handleLogout(req, res) {
  const token = req.cookies?.vf_session || req.headers['x-videoforge-key'];
  if (token) sessions.delete(token);
  res.clearCookie('vf_session');
  res.json({ ok: true });
}

/**
 * GET /api/auth/status
 */
function handleStatus(req, res) {
  res.json({
    authenticated : req.authenticated || false,
    authRequired  : process.env.APP_AUTH_REQUIRED !== 'false',
    mode          : process.env.NODE_ENV || 'development',
  });
}

module.exports = { requireAuth, rateLimit, handleLogin, handleLogout, handleStatus };
