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
const { canonPhone, phoneHash } = require('./auth');

class Store {
  constructor(dataDir) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'callchat-db.json');
    this.tmp = this.file + '.tmp';
    this.data = { users: [], messages: [], sessions: [], peerIds: {}, otps: [], meta: { nextNumId: 100000 }, invites: [], pendingAdds: [], connections: [], disputes: [], waCodes: [] };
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
    if (this._migrate71()) this.save();
  }

  /* v7.1 boot migration (idempotent): canonicalize stored phone numbers +
   * compute their hashes, and give every account that lacks one a numeric
   * public ID in account-creation order starting at 100000. The counter is
   * persisted in data.meta so it survives restarts. */
  _migrate71() {
    let changed = false;
    if (!this.data.meta || typeof this.data.meta.nextNumId !== 'number') { this.data.meta = { nextNumId: 100000 }; changed = true; }
    if (!Array.isArray(this.data.invites)) { this.data.invites = []; changed = true; }
    if (!Array.isArray(this.data.pendingAdds)) { this.data.pendingAdds = []; changed = true; }
    if (!Array.isArray(this.data.connections)) { this.data.connections = []; changed = true; }
    if (!Array.isArray(this.data.disputes)) { this.data.disputes = []; changed = true; }
    if (!Array.isArray(this.data.waCodes)) { this.data.waCodes = []; changed = true; }
    for (const u of this.data.users) if (typeof u.numTrust !== 'number') { u.numTrust = 0; changed = true; }
    let maxId = 99999;
    for (const u of this.data.users) if (typeof u.numId === 'number' && u.numId > maxId) maxId = u.numId;
    if (this.data.meta.nextNumId <= maxId) { this.data.meta.nextNumId = maxId + 1; changed = true; }
    const ordered = this.data.users.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const u of ordered) {
      if (typeof u.numId !== 'number') { u.numId = this.data.meta.nextNumId++; changed = true; }
      if (u.phone) {
        const canon = canonPhone(u.phone);
        const dig = canon ? canon.slice(1) : '';
        if (canon && (u.phone !== dig || u.phoneHash !== phoneHash(canon))) { u.phone = dig; u.phoneHash = phoneHash(canon); changed = true; }
      }
    }
    return changed;
  }
  /* Synchronous allocation - addUser runs to completion before any other
   * request handler can interleave, so concurrent registrations can never
   * receive the same ID. */
  _allocNumId() {
    if (!this.data.meta || typeof this.data.meta.nextNumId !== 'number') this.data.meta = { nextNumId: 100000 };
    return this.data.meta.nextNumId++;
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
  addUser(u) {
    if (typeof u.numId !== 'number') u.numId = this._allocNumId(); // v7.1: atomic (sync) sequential public ID
    if (typeof u.numTrust !== 'number') u.numTrust = 0;
    if (u.phone) { const c = canonPhone(u.phone); if (c) { u.phone = c.slice(1); u.phoneHash = phoneHash(c); } }
    this.data.users.push(u); return this.save();
  }
  findUserByNumId(n) {
    const v = parseInt(n, 10);
    if (!Number.isFinite(v)) return null;
    return this.data.users.find(u => u.numId === v) || null;
  }
  findUserByPhoneHash(h) {
    if (!h) return null;
    return this.data.users.find(u => u.phoneHash && u.phoneHash === h) || null;
  }
  /* Set/change a user's phone: stores the canonical digit form + hash.
   * Clears the disputed flag when the number itself changes, and resets
   * the trust level (v7.1b): a NEW number always starts at Level 0
   * ("যাচাই ছাড়া"); re-setting the same number keeps its level. */
  setUserPhone(u, canon) {
    const dig = canon ? canon.slice(1) : '';
    if ((u.phone || '') !== dig) { u.phoneDisputed = false; u.numTrust = 0; }
    u.phone = dig;
    u.phoneHash = canon ? phoneHash(canon) : '';
    return this.save();
  }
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
    const canon = canonPhone(phone);
    if (canon) { const byHash = this.findUserByPhoneHash(phoneHash(canon)); if (byHash) return byHash; }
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
    const canon = canonPhone(raw);
    const canonDigs = canon ? canon.slice(1) : '';
    const out = [];
    for (const u of this.data.users) {
      if (u.id === excludeId) continue;
      const hit =
        (u.username && u.username.includes(low)) ||
        (u.email && u.email === low) ||
        (u.name && u.name.toLowerCase().includes(low)) ||
        (u.ccid && u.ccid.toLowerCase() === low) ||
        (digs.length >= 7 && u.phone && (u.phone === digs || (canonDigs && u.phone === canonDigs)));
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
    // v7.1: social records follow the account.
    if (Array.isArray(this.data.invites)) this.data.invites = this.data.invites.filter(i => i.fromId !== id && !(u.email && i.email === u.email));
    if (Array.isArray(this.data.pendingAdds)) this.data.pendingAdds = this.data.pendingAdds.filter(p => p.adderId !== id && !(u.phoneHash && p.numberHash === u.phoneHash));
    if (Array.isArray(this.data.connections)) this.data.connections = this.data.connections.filter(c => c.aId !== id && c.bId !== id);
    if (Array.isArray(this.data.disputes)) this.data.disputes = this.data.disputes.filter(d => d.claimantId !== id && d.holderId !== id);
    if (Array.isArray(this.data.waCodes)) this.data.waCodes = this.data.waCodes.filter(c => c.userId !== id);
    return this.save().then(() => true);
  }
  removeSessionsForUser(userId) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.userId !== userId);
    if (this.data.sessions.length !== before) return this.save();
    return Promise.resolve();
  }

  // ---- service master switch (v7.8.2, admin only) ----
  // The flag lives in data.meta so it is persisted with the rest of the
  // store. Honest limit: on the free plan the store file itself does not
  // survive a full redeploy/restart wipe, so the flag resets with it.
  // Turning the service OFF also kills EVERY session at once; user
  // accounts and their data are never touched.
  serviceOff() { return !!(this.data.meta && this.data.meta.serviceOff); }
  setServiceOff(off) {
    if (!this.data.meta || typeof this.data.meta !== 'object') this.data.meta = { nextNumId: 100000 };
    this.data.meta.serviceOff = !!off;
    if (off) this.data.sessions = [];
    return this.save();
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

  // ---- v7.1: email invites ----
  // { id, fromId, email, createdAt, status: 'pending'|'accepted'|'declined',
  //   sendStatus: 'sent'|'queued'|'no_transport', respondedAt, ackByInviter }
  _invites() { if (!Array.isArray(this.data.invites)) this.data.invites = []; return this.data.invites; }
  addInvite(inv) { this._invites().push(inv); return this.save(); }
  findInvite(id) { return this._invites().find(i => i.id === id) || null; }
  findPendingInvite(fromId, email) { return this._invites().find(i => i.fromId === fromId && i.email === email && i.status === 'pending') || null; }
  invitesForEmail(email) { return this._invites().filter(i => i.email === email && i.status === 'pending'); }
  invitesSentBy(userId) { return this._invites().filter(i => i.fromId === userId); }
  invitesAcceptedFor(userId) { return this._invites().filter(i => i.fromId === userId && i.status === 'accepted' && !i.ackByInviter); }
  invitesCreatedSince(userId, since) { return this._invites().filter(i => i.fromId === userId && i.createdAt >= since).length; }

  // ---- v7.1: pending adds (privacy-preserving, keyed by number HASH) ----
  // { adderId, numberHash, createdAt } - the raw number never reaches the server.
  _pending() { if (!Array.isArray(this.data.pendingAdds)) this.data.pendingAdds = []; return this.data.pendingAdds; }
  addPendingAdd(adderId, numberHash) {
    if (this._pending().some(p => p.adderId === adderId && p.numberHash === numberHash)) return Promise.resolve(false);
    this.data.pendingAdds.push({ adderId, numberHash, createdAt: Date.now() });
    return this.save().then(() => true);
  }
  pendingAddsForHash(numberHash) { return this._pending().filter(p => p.numberHash === numberHash); }
  pendingAddsByUser(adderId) { return this._pending().filter(p => p.adderId === adderId); }
  removePendingAdd(adderId, numberHash) {
    const before = this._pending().length;
    this.data.pendingAdds = this._pending().filter(p => !(p.adderId === adderId && p.numberHash === numberHash));
    if (this.data.pendingAdds.length !== before) return this.save();
    return Promise.resolve();
  }
  consumePendingForHash(numberHash) {
    const taken = this.pendingAddsForHash(numberHash);
    if (taken.length) { this.data.pendingAdds = this._pending().filter(p => p.numberHash !== numberHash); }
    return taken;
  }
  /* Removing a connection also clears any pending state between the pair. */
  removePendingBetween(a, b) {
    if (!a || !b) return Promise.resolve();
    const before = this._pending().length;
    this.data.pendingAdds = this._pending().filter(p =>
      !((p.adderId === a.id && b.phoneHash && p.numberHash === b.phoneHash) ||
        (p.adderId === b.id && a.phoneHash && p.numberHash === a.phoneHash)));
    if (this.data.pendingAdds.length !== before) return this.save();
    return Promise.resolve();
  }

  // ---- v7.1: connections (completed two-way contact links) ----
  // { id, aId (adder/inviter), bId (joiner/accepter), via: 'pending'|'invite',
  //   numberHash (pending only), createdAt, aSeen, bSeen }
  _conns() { if (!Array.isArray(this.data.connections)) this.data.connections = []; return this.data.connections; }
  findConnection(xId, yId) { return this._conns().find(c => (c.aId === xId && c.bId === yId) || (c.aId === yId && c.bId === xId)) || null; }
  addConnection(rec) {
    if (this.findConnection(rec.aId, rec.bId)) return Promise.resolve(null);
    this._conns().push(rec);
    return this.save().then(() => rec);
  }
  connectionsForUser(userId) { return this._conns().filter(c => c.aId === userId || c.bId === userId); }
  removeConnectionBetween(xId, yId) {
    const before = this._conns().length;
    this.data.connections = this._conns().filter(c => !((c.aId === xId && c.bId === yId) || (c.aId === yId && c.bId === xId)));
    if (this.data.connections.length !== before) return this.save().then(() => true);
    return Promise.resolve(false);
  }

  // ---- v7.1: number disputes ----
  // { id, numberHash, claimantId, holderId, state: 'open'|'defended'|
  //   'released'|'transferred', createdAt, deadlineAt, resolvedAt }
  _disputes() { if (!Array.isArray(this.data.disputes)) this.data.disputes = []; return this.data.disputes; }
  addDispute(d) { this._disputes().push(d); return this.save(); }
  findDispute(id) { return this._disputes().find(d => d.id === id) || null; }
  openDisputeForHash(numberHash) { return this._disputes().find(d => d.numberHash === numberHash && d.state === 'open') || null; }
  disputesForUser(userId) { return this._disputes().filter(d => d.claimantId === userId || d.holderId === userId); }
  disputesFiledSince(userId, since) { return this._disputes().filter(d => d.claimantId === userId && d.createdAt >= since).length; }
  openDisputes() { return this._disputes().filter(d => d.state === 'open'); }

  // ---- v7.1b: WhatsApp verification codes (Level 2) ----
  // { code, userId, numberHash, createdAt, expiresAt, state: 'pending'|'used'|'expired' }
  _waCodes() { if (!Array.isArray(this.data.waCodes)) this.data.waCodes = []; return this.data.waCodes; }
  setWaCode(rec) {
    this.data.waCodes = this._waCodes().filter(c => c.userId !== rec.userId || c.state !== 'pending');
    this.data.waCodes.push(rec);
    return this.save();
  }
  findWaCode(code) { return this._waCodes().find(c => c.code === code) || null; }
  pendingWaCodes() { return this._waCodes().filter(c => c.state === 'pending'); }
  waCodeForUser(userId) { return this._waCodes().find(c => c.userId === userId && c.state === 'pending') || null; }

  // ---- sessions ----
  addSession(s) { this.data.sessions.push(s); return this.save(); }
  findSession(tokenHash) { return this.data.sessions.find(s => s.tokenHash === tokenHash) || null; }
  sessionsForUser(userId) { return this.data.sessions.filter(s => s.userId === userId); }
  findSessionById(id) { return this.data.sessions.find(s => s.id === id) || null; }
  removeSessionById(id) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.id !== id);
    if (this.data.sessions.length !== before) return this.save();
    return Promise.resolve();
  }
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
