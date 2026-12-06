'use strict';
/*
 * CallChat server - password hashing and session tokens.
 * Passwords: Node crypto scrypt with a per-user random salt. Never stored
 * or logged in plain text. Stored format: scrypt$N$r$p$saltB64$hashB64
 * Tokens: 32 random bytes, hex. Only the SHA-256 hash of a token is kept
 * server-side, so a leaked data file does not leak usable tokens.
 */
const crypto = require('crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(String(password), salt, SCRYPT.keylen, SCRYPT, (err, key) => {
      if (err) return reject(err);
      resolve(['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p,
        salt.toString('base64'), key.toString('base64')].join('$'));
    });
  });
}

function verifyPassword(password, stored) {
  return new Promise(resolve => {
    try {
      const parts = String(stored || '').split('$');
      if (parts.length !== 6 || parts[0] !== 'scrypt') return resolve(false);
      const opts = { N: +parts[1], r: +parts[2], p: +parts[3] };
      const salt = Buffer.from(parts[4], 'base64');
      const expected = Buffer.from(parts[5], 'base64');
      crypto.scrypt(String(password), salt, expected.length, opts, (err, key) => {
        if (err) return resolve(false);
        resolve(key.length === expected.length && crypto.timingSafeEqual(key, expected));
      });
    } catch (e) { resolve(false); }
  });
}

function newToken() { return crypto.randomBytes(32).toString('hex'); }
function tokenHash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function newId(prefix) { return prefix + crypto.randomBytes(9).toString('hex'); }
function newCcid(store) {
  let ccid;
  do { ccid = 'CC-' + Math.floor(100000 + Math.random() * 900000); }
  while (store.findUserByCcid(ccid));
  return ccid;
}

const USERNAME_RE = /^[a-z0-9_]{4,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function digits(s) { return String(s || '').replace(/\D/g, ''); }

/* v7.1: canonical phone form for matching. BD numbers in any written form
 * (01…, 8801…, +8801…) normalize to '+8801XXXXXXXXX'; other international
 * numbers keep their country code. Returns null when too short to be a
 * real number. The client implements the identical function - pending-add
 * hashes are computed over this exact string on both sides. */
function canonPhone(raw) {
  const d = digits(raw);
  if (!d) return null;
  if (d.startsWith('880') && d.length === 13) return '+' + d;
  if (d.startsWith('0') && d.length === 11) return '+88' + d;
  if (d.startsWith('1') && d.length === 10) return '+880' + d;
  if (d.length >= 11 && d.length <= 15) return '+' + d;
  return null;
}
function phoneHash(canon) {
  if (!canon) return '';
  return require('crypto').createHash('sha256').update(String(canon)).digest('hex');
}

/* Classify a register identifier: username | email | phone. Returns null when invalid. */
function classifyIdentifier(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (EMAIL_RE.test(v)) return { kind: 'email', value: v.toLowerCase() };
  const d = digits(v);
  if (d.length >= 10 && d.length <= 15 && /^[+\d][\d\s-]*$/.test(v)) return { kind: 'phone', value: d };
  const u = v.replace(/^@/, '').toLowerCase();
  if (USERNAME_RE.test(u)) return { kind: 'username', value: u };
  return null;
}

module.exports = { hashPassword, verifyPassword, newToken, tokenHash, newId, newCcid, classifyIdentifier, digits, canonPhone, phoneHash, USERNAME_RE, EMAIL_RE };
