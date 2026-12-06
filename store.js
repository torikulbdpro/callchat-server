'use strict';
/*
 * CallChat server - JSON file store.
 * One file: { users: [], messages: [], sessions: [] }
 * Writes are atomic (write tmp file, then rename) and serialized through a
 * promise chain so concurrent requests never interleave a half-written file.
 * DATA_DIR env var controls the location (point it at a Render persistent
 * disk path in production, e.g. /var/data).
 *
 * STORAGE ADAPTER (v6.7): this Store class IS the storage adapter - server.js
 * only ever talks to these methods (findUser*, addUser, removeUser, sessions,
 * messages, peerIds, otps). createStore() below picks the backend from the
 * DB_BACKEND env var; today only 'json' exists. A future Atlas/Supabase
 * backend only has to implement the same method surface and be returned from
 * createStore() - no server.js changes. Until a persistent backend/disk is
 * configured, the JSON file still lives on the host's local disk (on free
 * Render that disk is wiped on restart/redeploy - see README).
 */
const fs = require('fs');
const path = require('path');

class Store {
  constructor(dataDir) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'callchat-db.json');
    this.tmp = this.file + '.tmp';
    this.data = { users: [], messages: [], sessions: [], peerIds: {}, otps: [] };
    this._chain = Promise.resolve();
    fs.mkdirSync(dataDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (parsed && Array.isArray(parsed.users)) this.data = Object.assign(this.data, parsed);
      } catch (e) {
        // Corrupt file: keep a copy for inspection, start empty rather than crash.
        try { fs.renameSync(this.file, this.file + '.corrupt-' + Date.now()); } catch (_) {}
      }
    }
  }

  save() {
    const snapshot = JSON.stringify(this.data);
    this._chain = this._chain.then(() => {
      fs.writeFileSync(this.tmp, snapshot);
      fs.renameSync(this.tmp, this.file);
    }).catch(err => console.error('[store] save failed:', err.message));
    return this._chain;
  }

  // ---- users ----
  addUser(u) { this.data.users.push(u); return this.save(); }
  findUserById(id) { return this.data.users.find(u => u.id === id) || null; }
  findUserByCcid(ccid) {
    if (!ccid) return null;
    const q = String(ccid).toUpperCase();
    return this.data.users.find(u => u.ccid.toUpperCase() === q) || null;
  }
  findUserByUsername(username) {
    if (!username) return null;
    const q = String(username).toLowerCase();
    return this.data.users.find(u => u.username === q) || null;
  }
  findUserByEmail(email) {
    if (!email) return null;
    const q = String(email).toLowerCase();
    return this.data.users.find(u => u.email && u.email === q) || null;
  }
  findUserByPhone(phone) {
    if (!phone) return null;
    const q = String(phone).replace(/\D/g, '');
    if (!q) return null;
    return this.data.users.find(u => u.phone && u.phone === q) || null;
  }
  /* identifier may be username, email, phone or CC-ID */
  findByIdentifier(identifier) {
    if (!identifier) return null;
    const raw = String(identifier).trim();
    return this.findUserByUsername(raw.replace(/^@/, ''))
        || this.findUserByEmail(raw)
        || this.findUserByPhone(raw)
        || this.findUserByCcid(raw);
  }
  searchUsers(q, excludeId, limit) {
    const raw = String(q || '').trim();
    if (!raw) return [];
    const low = raw.toLowerCase().replace(/^@/, '');
    const digs = raw.replace(/\D/g, '');
    const out = [];
    for (const u of this.data.users) {
      if (u.id === excludeId) continue;
      const hit =
        (u.username && u.username.includes(low)) ||
        (u.email && u.email === low) ||
        (u.name && u.name.toLowerCase().includes(low)) ||
        (u.ccid && u.ccid.toLowerCase() === low) ||
        (digs.length >= 7 && u.phone && u.phone === digs);
      if (hit) out.push(u);
      if (out.length >= (limit || 20)) break;
    }
    return out;
  }
  touchUser(u) { return this.save(); }

  /* Remove a user completely (v6.7 account deletion): the user record, all
   * of their sessions, their peer-id directory entry, any pending OTP codes
   * for their email, and the server-side copies of messages they sent or
   * received. Returns true when a user was removed. */
  removeUser(id) {
    const u = this.findUserById(id);
    if (!u) return Promise.resolve(false);
    this.data.users = this.data.users.filter(x => x.id !== id);
    this.data.sessions = this.data.sessions.filter(s => s.userId !== id);
    this.data.messages = this.data.messages.filter(m => m.fromId !== id && m.toId !== id);
    if (this.data.peerIds) delete this.data.peerIds[this.peerKeyFor(u)];
    if (u.email && Array.isArray(this.data.otps)) this.data.otps = this.data.otps.filter(o => o.email !== u.email);
    return this.save().then(() => true);
  }
  removeSessionsForUser(userId) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.userId !== userId);
    if (this.data.sessions.length !== before) return this.save();
    return Promise.resolve();
  }

  // ---- one-time codes (v6.7: password reset + optional signup verify) ----
  // Records: { email, purpose: 'reset'|'signup', codeHash, expiresAt,
  //            attempts, createdAt }. Only the SHA-256 hash of a code is
  // stored. One active code per (email, purpose): setting a new one
  // replaces the old.
  _otps() { if (!Array.isArray(this.data.otps)) this.data.otps = []; return this.data.otps; }
  setOtp(rec) {
    const list = this._otps().filter(o => !(o.email === rec.email && o.purpose === rec.purpose));
    list.push(rec);
    this.data.otps = list;
    return this.save();
  }
  getOtp(email, purpose) {
    return this._otps().find(o => o.email === email && o.purpose === purpose) || null;
  }
  bumpOtpAttempts(email, purpose) {
    const rec = this.getOtp(email, purpose);
    if (rec) { rec.attempts = (rec.attempts || 0) + 1; return this.save().then(() => rec); }
    return Promise.resolve(null);
  }
  clearOtp(email, purpose) {
    const before = this._otps().length;
    this.data.otps = this._otps().filter(o => !(o.email === email && o.purpose === purpose));
    if (this.data.otps.length !== before) return this.save();
    return Promise.resolve();
  }

  // ---- messages ----
  addMessage(m) { this.data.messages.push(m); return this.save(); }
  historyFor(userId, limit) {
    const lim = limit || 500;
    return this.data.messages
      .filter(m => m.fromId === userId || m.toId === userId)
      .slice(-lim);
  }
  undeliveredFor(userId) {
    return this.data.messages.filter(m => m.toId === userId && !m.delivered);
  }
  markDelivered(ids) {
    if (!ids.length) return Promise.resolve();
    const set = new Set(ids);
    for (const m of this.data.messages) if (set.has(m.id)) m.delivered = true;
    return this.save();
  }

  // ---- peer id directory (v6.4) ----
  // Maps a user's directory key (username, or CC-ID lowercased when the
  // account has no username) to the PeerJS peer ID their app most recently
  // registered with. Lets a caller resolve a contact's CURRENT peer id
  // (e.g. a device-tagged id after a ghost-session takeover) instead of
  // assuming the legacy bare id.
  peerKeyFor(u) { return u.username || String(u.ccid || '').toLowerCase(); }
  setPeerId(key, peerId) {
    if (!key || !peerId) return Promise.resolve(null);
    if (!this.data.peerIds || typeof this.data.peerIds !== 'object') this.data.peerIds = {};
    const rec = { peerId: String(peerId), updatedAt: Date.now() };
    this.data.peerIds[String(key).toLowerCase()] = rec;
    return this.save().then(() => rec);
  }
  getPeerId(key) {
    if (!key || !this.data.peerIds) return null;
    return this.data.peerIds[String(key).toLowerCase()] || null;
  }
  /* When a username changes, the directory entry follows it. */
  movePeerKey(oldKey, newKey) {
    if (!oldKey || !newKey || !this.data.peerIds) return Promise.resolve();
    const o = String(oldKey).toLowerCase(), n = String(newKey).toLowerCase();
    if (o === n || !this.data.peerIds[o]) return Promise.resolve();
    this.data.peerIds[n] = this.data.peerIds[o];
    delete this.data.peerIds[o];
    return this.save();
  }

  // ---- sessions ----
  addSession(s) { this.data.sessions.push(s); return this.save(); }
  findSession(tokenHash) { return this.data.sessions.find(s => s.tokenHash === tokenHash) || null; }
  removeSession(tokenHash) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.tokenHash !== tokenHash);
    if (this.data.sessions.length !== before) return this.save();
    return Promise.resolve();
  }
  pruneSessions(now) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.expiresAt > now);
    if (this.data.sessions.length !== before) return this.save();
    return Promise.resolve();
  }
}

module.exports = Store;
/* Storage backend factory (v6.7 adapter): DB_BACKEND selects the backend.
 * Only 'json' is implemented; anything else logs a warning and falls back
 * to json rather than crashing the boot. */
module.exports.createStore = function createStore(dataDir) {
  const backend = String(process.env.DB_BACKEND || 'json').toLowerCase();
  if (backend !== 'json') console.error('[store] DB_BACKEND=' + backend + ' is not implemented yet - falling back to json');
  return new Store(dataDir);
};
