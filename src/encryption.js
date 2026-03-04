/**
 * VideoForge AI — Encryption Module
 * ───────────────────────────────────
 * AES-256-GCM authenticated encryption for API keys at rest.
 * Each encryption produces a unique IV + auth tag → ciphertext.
 *
 * Storage format (base64): IV(16) || AuthTag(16) || Ciphertext
 *
 * Security properties:
 *   - AES-256-GCM provides confidentiality + integrity
 *   - Random IV per encryption (no IV reuse)
 *   - Authentication tag prevents tampering
 *   - ENCRYPTION_KEY from env — never hardcoded
 */

'use strict';

const crypto = require('crypto');

const ALGORITHM  = 'aes-256-gcm';
const IV_LENGTH  = 16;   // bytes
const TAG_LENGTH = 16;   // bytes (GCM auth tag)
const KEY_LENGTH = 32;   // bytes (256-bit)

class Encryption {
  constructor() {
    this._key = this._loadKey();
  }

  /**
   * Loads the 256-bit encryption key from environment.
   * Accepts hex string or base64 string.
   * @private
   */
  _loadKey() {
    const raw = process.env.ENCRYPTION_KEY;

    if (!raw) {
      // ⚠ Development fallback — NOT safe for production
      const devKey = crypto.createHash('sha256').update('videoforge-dev-key').digest();
      if (process.env.NODE_ENV === 'production') {
        throw new Error('ENCRYPTION_KEY must be set in production. Run: node -e "require(\'crypto\').randomBytes(32).toString(\'hex\')" to generate one.');
      }
      return devKey;
    }

    // Accept hex or base64
    const keyBuf = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : Buffer.from(raw, 'base64');

    if (keyBuf.length !== KEY_LENGTH) {
      throw new Error(`ENCRYPTION_KEY must be ${KEY_LENGTH} bytes (got ${keyBuf.length}). Generate with: node -e "require('crypto').randomBytes(32).toString('hex')"`);
    }

    return keyBuf;
  }

  /**
   * Encrypts a plaintext string.
   * @param {string} plaintext
   * @returns {string} base64-encoded IV + AuthTag + Ciphertext
   */
  encrypt(plaintext) {
    if (typeof plaintext !== 'string' || !plaintext) {
      throw new TypeError('Encryption input must be a non-empty string');
    }

    const iv      = crypto.randomBytes(IV_LENGTH);
    const cipher  = crypto.createCipheriv(ALGORITHM, this._key, iv, { authTagLength: TAG_LENGTH });
    const enc1    = cipher.update(plaintext, 'utf8');
    const enc2    = cipher.final();
    const authTag = cipher.getAuthTag();

    // Concatenate: IV || AuthTag || Ciphertext
    const combined = Buffer.concat([iv, authTag, enc1, enc2]);
    return combined.toString('base64');
  }

  /**
   * Decrypts a previously encrypted string.
   * @param {string} ciphertext  base64-encoded blob from encrypt()
   * @returns {string} original plaintext
   * @throws {Error} if authentication fails (tampering detected)
   */
  decrypt(ciphertext) {
    if (typeof ciphertext !== 'string' || !ciphertext) {
      throw new TypeError('Decryption input must be a non-empty string');
    }

    const combined = Buffer.from(ciphertext, 'base64');
    const minLen   = IV_LENGTH + TAG_LENGTH + 1;

    if (combined.length < minLen) {
      throw new Error(`Ciphertext too short to be valid (${combined.length} < ${minLen} bytes)`);
    }

    const iv       = combined.subarray(0, IV_LENGTH);
    const authTag  = combined.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const payload  = combined.subarray(IV_LENGTH + TAG_LENGTH);

    const decipher = crypto.createDecipheriv(ALGORITHM, this._key, iv, { authTagLength: TAG_LENGTH });
    decipher.setAuthTag(authTag);

    try {
      const dec1 = decipher.update(payload);
      const dec2 = decipher.final();
      return Buffer.concat([dec1, dec2]).toString('utf8');
    } catch {
      throw new Error('Decryption failed — data may be tampered or key is incorrect.');
    }
  }

  /**
   * Returns true if the string appears to be an encrypted blob.
   * Heuristic check: base64, length > minLen, no whitespace.
   */
  isEncrypted(value) {
    if (typeof value !== 'string') return false;
    if (value.length < Math.ceil((IV_LENGTH + TAG_LENGTH + 1) * 4 / 3)) return false;
    return /^[A-Za-z0-9+/]+=*$/.test(value);
  }

  /**
   * Re-encrypts a value (useful for key rotation).
   * @param {string} ciphertext  existing encrypted value
   * @param {Buffer} oldKey      the previous encryption key
   * @returns {string}  new ciphertext encrypted with current key
   */
  reEncrypt(ciphertext, oldKey) {
    const oldEnc  = new Encryption();
    oldEnc._key   = oldKey;
    const plain   = oldEnc.decrypt(ciphertext);
    return this.encrypt(plain);
  }

  /**
   * Masks a plaintext key for safe display (shows last 4 chars).
   * Never masks the ciphertext — always decrypts first.
   * @param {string} value  raw API key
   */
  static mask(value) {
    if (!value || value.length < 8) return '****';
    return '*'.repeat(value.length - 4) + value.slice(-4);
  }
}

module.exports = { Encryption };

