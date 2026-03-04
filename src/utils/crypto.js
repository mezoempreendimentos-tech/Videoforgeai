/**
 * VideoForge AI — Crypto Utility
 * ================================
 * Criptografia AES-256-GCM para armazenamento seguro de API keys.
 *
 * Características:
 *   - AES-256-GCM (authenticated encryption)
 *   - IV aleatório de 16 bytes por operação
 *   - Auth tag de 16 bytes para integridade
 *   - Chave derivada via PBKDF2 a partir de ENCRYPTION_SECRET
 *   - Formato de saída: base64url (safe para localStorage e JSON)
 */

'use strict';

const crypto = require('crypto');

const ALGORITHM   = 'aes-256-gcm';
const KEY_LEN     = 32; // 256 bits
const IV_LEN      = 16; // 128 bits
const TAG_LEN     = 16; // 128 bits
const SALT        = 'videoforge-ai-v1'; // salt estático para PBKDF2

/**
 * Deriva chave de 256 bits a partir de ENCRYPTION_SECRET
 */
function deriveKey(secret) {
  if (!secret) throw new Error('ENCRYPTION_SECRET não configurado no .env');
  return crypto.pbkdf2Sync(secret, SALT, 100000, KEY_LEN, 'sha256');
}

/**
 * Criptografa texto plano
 * @param {string} plaintext — string a criptografar
 * @returns {string}         — formato: iv:authTag:ciphertext (base64url separado por :)
 */
function encrypt(plaintext) {
  const secret = process.env.ENCRYPTION_SECRET;
  const key    = deriveKey(secret);
  const iv     = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

/**
 * Descriptografa texto cifrado
 * @param {string} ciphertext — formato iv:authTag:ciphertext
 * @returns {string}          — texto original
 */
function decrypt(ciphertext) {
  const secret = process.env.ENCRYPTION_SECRET;
  const key    = deriveKey(secret);

  const parts = ciphertext.split(':');
  if (parts.length !== 3) throw new Error('Formato de ciphertext inválido');

  const iv         = Buffer.from(parts[0], 'base64url');
  const authTag    = Buffer.from(parts[1], 'base64url');
  const encrypted  = Buffer.from(parts[2], 'base64url');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

/**
 * Verifica se uma string parece ser um ciphertext válido do VideoForge
 */
function isCiphertext(value) {
  if (typeof value !== 'string') return false;
  const parts = value.split(':');
  return parts.length === 3 && parts.every(p => /^[A-Za-z0-9_-]+$/.test(p));
}

/**
 * Criptografa objeto (objeto com valores de API keys)
 * Criptografa apenas valores de string não vazios
 */
function encryptObject(obj) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === 'string' && !isCiphertext(value)) {
      result[key] = encrypt(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Descriptografa objeto
 */
function decryptObject(obj) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (isCiphertext(value)) {
      try { result[key] = decrypt(value); }
      catch { result[key] = ''; } // Chave corrompida ou ENCRYPTION_SECRET mudou
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Gera ENCRYPTION_SECRET aleatório seguro (para setup inicial)
 */
function generateSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Mascara API key para exibição (mostra apenas início e fim)
 */
function maskKey(key) {
  if (!key || key.length < 8) return '***';
  const start = key.slice(0, 6);
  const end   = key.slice(-4);
  return `${start}...${end}`;
}

module.exports = { encrypt, decrypt, encryptObject, decryptObject, isCiphertext, generateSecret, maskKey };
