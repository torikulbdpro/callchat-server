'use strict';
/*
 * CallChat server edition (v6) - single-file HTTP + WebSocket server.
 *
 * What it does:
 *  - Serves the CallChat client from ./public
 *  - REST accounts: register / login / logout / me / user search.
 *    Login identifier = username OR email OR phone OR CC-ID, plus password.
 *    Passwords are scrypt-hashed (see auth.js). Sessions are random tokens;
 *    only their SHA-256 hash is stored.
 *  - WebSocket: presence, 1-1 message relay, offline message delivery,
 *    message history, and WebRTC signaling relay (offer/answer/ICE and
 *    call invite/accept/reject/hangup) - this replaces the PeerJS cloud
 *    broker. Media itself still flows peer-to-peer over WebRTC.
 *  - Data: JSON file store in DATA_DIR (see store.js), atomic writes.
 *
 * Env: PORT (default 10000), DATA_DIR (default ./data),
 *      TOKEN_SECRET (reserved for future signed tokens; sessions are
 *      server-side, so it is accepted but not required in this version).
 *
 * v6.7 account system v2:
 *  - Registration leads with email + password (username is set later from
 *    the profile; the legacy identifier forms keep working). An email can
 *    never be registered twice.
 *  - Password reset lives on email OTP: POST /api/password/forgot sends a
 *    6-digit code (10-min expiry, hashed, attempt-capped, rate-limited) and
 *    POST /api/password/reset sets a new password and kills all sessions.
 *    Whoever controls the inbox can reclaim the account - including legacy
 *    username accounts that added an email. Email sending needs a transport
 *    (see mailer.js: SMTP_USER/SMTP_PASS or RESEND_API_KEY); without one the
 *    reset honestly reports itself unavailable - nothing is faked.
 *  - Optional signup email-verification OTP exists but is OFF unless
 *    SIGNUP_OTP=on AND a mail transport is configured.
 *  - Google sign-in: POST /api/auth/google, active only when
 *    GOOGLE_CLIENT_ID is set.
 *  - DELETE /api/account removes the account after password confirmation.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const Store = require('./store');
const auth = require('./auth');
const mailer = require('./mailer');

const PORT = parseInt(process.env.PORT || '10000', 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000; // 30 days
const MAX_BODY = 2 * 1024 * 1024;

const store = Store.createStore(DATA_DIR);

/* ---------------- helpers ---------------- */
class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
function publicUser(u, onlineMap) {
  return {
    id: u.id, ccid: u.ccid, name: u.name,
    username: u.username || '', email: u.email || '',
    phoneLast4: u.phone ? u.phone.slice(-4) : '',
    hasPhone: !!u.phone,
    online: onlineMap ? !!onlineMap.get(u.id) : false,
    lastSeen: u.lastSeen || 0,
    createdAt: u.createdAt
  };
}
function contactInfo(u) {
  // What a peer needs to open a 1-1 chat / call with this user (client key scheme).
  return { key: 'u:' + (u.username || u.ccid.toLowerCase()), name: u.name, username: u.username || '', ccid: u.ccid, userId: u.id };
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new ApiError(413, 'too_large', 'Request body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new ApiError(400, 'bad_json', 'Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}
async function requireAuth(req) {
  const token = bearer(req);
  if (!token) throw new ApiError(401, 'no_token', 'Login required');
  const sess = store.findSession(auth.tokenHash(token));
  if (!sess || sess.expiresAt < Date.now()) throw new ApiError(401, 'bad_token', 'Session expired or invalid');
  const user = store.findUserById(sess.userId);
  if (!user) throw new ApiError(401, 'bad_token', 'Session user missing');
  return { user, token };
}

/* Rate limiting (CC-SEC-001) - in-memory, per-IP + per-account.
 * Single-instance note: on a multi-instance deployment these maps must move
 * to a shared store - see README. Normal users never notice any of this:
 *  - login: max 30 attempts / 10 min per (identifier, IP) pair;
 *  - login lockout: after RATE_FAIL_MAX (default 5) consecutive failures for
 *    one identifier, that identifier is locked with exponential backoff
 *    (30s, 60s, 120s, ... capped at RATE_LOCK_MAX_S) - even a correct
 *    password is refused while locked. A successful login clears the record.
 *  - register: max RATE_REG_IP_MAX (default 20) attempts / hour per IP and
 *    RATE_REG_ID_MAX (default 5) / hour per identifier. */
const RL_FAIL_MAX = parseInt(process.env.RATE_FAIL_MAX || '5', 10);
const RL_LOCK_BASE_S = parseInt(process.env.RATE_LOCK_BASE_S || '30', 10);
const RL_LOCK_MAX_S = parseInt(process.env.RATE_LOCK_MAX_S || '900', 10);
const RL_REG_IP_MAX = parseInt(process.env.RATE_REG_IP_MAX || '20', 10);
const RL_REG_ID_MAX = parseInt(process.env.RATE_REG_ID_MAX || '5', 10);

const loginHits = new Map();
function throttle(key) {
  const now = Date.now(), win = 10 * 60 * 1000, max = 30;
  const arr = (loginHits.get(key) || []).filter(ts => now - ts < win);
  arr.push(now); loginHits.set(key, arr);
  if (arr.length > max) throw new ApiError(429, 'too_many', 'Too many login attempts, try again later');
}

const loginFails = new Map(); // identifierKey -> { fails, lockedUntil }
function idKey(identifier) { return String(identifier || '').trim().toLowerCase().replace(/^@/, ''); }
function loginLocked(identifier) {
  const rec = loginFails.get(idKey(identifier));
  if (rec && rec.lockedUntil > Date.now()) {
    const err = new ApiError(429, 'locked', 'Too many failed login attempts - this account is briefly locked');
    err.retryAfter = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
    throw err;
  }
}
function loginFailed(identifier) {
  const k = idKey(identifier); if (!k) return;
  const rec = loginFails.get(k) || { fails: 0, lockedUntil: 0 };
  rec.fails += 1;
  if (rec.fails >= RL_FAIL_MAX) {
    const secs = Math.min(RL_LOCK_MAX_S, RL_LOCK_BASE_S * Math.pow(2, rec.fails - RL_FAIL_MAX));
    rec.lockedUntil = Date.now() + secs * 1000;
  }
  loginFails.set(k, rec);
}
function loginSucceeded(identifier) { loginFails.delete(idKey(identifier)); }

const regHits = new Map();
function regThrottle(key, max) {
  const now = Date.now(), win = 3600 * 1000;
  const arr = (regHits.get(key) || []).filter(ts => now - ts < win);
  arr.push(now); regHits.set(key, arr);
  if (arr.length > max) throw new ApiError(429, 'too_many', 'Too many registration attempts, try again later');
}
function registerThrottle(req, identifier) {
  regThrottle('ip:' + (req.socket.remoteAddress || ''), RL_REG_IP_MAX);
  regThrottle('id:' + idKey(identifier), RL_REG_ID_MAX);
}

/* ---------------- presence ---------------- */
const clients = new Map(); // userId -> Set<WebSocket>
function isOnline(userId) { const s = clients.get(userId); return !!(s && s.size); }
function sendToUser(userId, obj) {
  const set = clients.get(userId);
  if (!set) return false;
  const data = JSON.stringify(obj);
  let sent = false;
  for (const ws of set) { if (ws.readyState === 1) { try { ws.send(data); sent = true; } catch (e) {} } }
  return sent;
}
function broadcastPresence(user) {
  const note = { type: 'presence', user: publicUser(user, clients) };
  for (const uid of clients.keys()) { if (uid !== user.id) sendToUser(uid, note); }
}

/* ---------------- ICE config (CC-CALL-002 groundwork) ----------------
 * GET /api/ice returns the ICE server list clients should use for WebRTC.
 * If CF_TURN_TOKEN_ID + CF_TURN_API_TOKEN are set in the environment, the
 * server mints short-lived Cloudflare Realtime TURN credentials server-side
 * (the API token never leaves the server; clients only receive the ephemeral
 * username/credential pair) and caches them for 50 minutes. Without those env
 * vars - or if Cloudflare errors - it returns the built-in defaults, which
 * mirror the client's own fallbacks. No auth on this route: the defaults are
 * public anyway and the Cloudflare credentials are short-lived by design. */
const DEFAULT_ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:80?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
];
let cfIceCache = null; // { at, iceServers }
async function getIceServers() {
  const tid = process.env.CF_TURN_TOKEN_ID, tok = process.env.CF_TURN_API_TOKEN;
  if (!tid || !tok) return { iceServers: DEFAULT_ICE, source: 'default' };
  if (cfIceCache && Date.now() - cfIceCache.at < 50 * 60 * 1000) return { iceServers: cfIceCache.iceServers, source: 'cloudflare' };
  try {
    const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(tid) + '/credentials/generate', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 3600 })
    });
    if (!r.ok) throw new Error('cloudflare status ' + r.status);
    const j = await r.json();
    let list = null;
    if (j && Array.isArray(j.iceServers)) list = j.iceServers;
    else if (j && j.iceServers && typeof j.iceServers === 'object') list = [j.iceServers];
    if (!list || !list.length || !list[0].urls) throw new Error('unexpected cloudflare response shape');
    cfIceCache = { at: Date.now(), iceServers: list };
    return { iceServers: list, source: 'cloudflare' };
  } catch (e) {
    console.error('[ice] cloudflare credential mint failed, serving defaults:', e.message);
    return { iceServers: DEFAULT_ICE, source: 'default' };
  }
}

/* ---------------- v6.7: email codes (reset + optional signup OTP) ---------------- */
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
function signupOtpActive() { return process.env.SIGNUP_OTP === 'on' && mailer.configured(); }
function codeHash(email, purpose, code) {
  return require('crypto').createHash('sha256').update(email + '|' + purpose + '|' + String(code)).digest('hex');
}
function codeMatches(a, b) {
  try {
    const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
    return ba.length === bb.length && require('crypto').timingSafeEqual(ba, bb);
  } catch (e) { return false; }
}
async function issueCode(email, purpose) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await store.setOtp({ email, purpose, codeHash: codeHash(email, purpose, code), expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, createdAt: Date.now() });
  const isReset = purpose === 'reset';
  await mailer.sendMail({
    to: email,
    subject: isReset ? 'Call All — পাসওয়ার্ড রিসেট কোড' : 'Call All — যাচাই কোড',
    text: (isReset
      ? 'আপনার Call All পাসওয়ার্ড রিসেটের কোড: '
      : 'আপনার Call All অ্যাকাউন্ট যাচাইয়ের কোড: ') + code +
      '\nকোডটি ১০ মিনিটের মধ্যে ব্যবহার করুন। আপনি এই অনুরোধ না করে থাকলে এই ইমেইল উপেক্ষা করুন।'
  });
  return code;
}
/* Verify + consume a code. Throws ApiError with a generic bad_code so the
 * caller never learns whether the email/code pair partially matched. */
async function consumeCode(email, purpose, code) {
  const rec = store.getOtp(email, purpose);
  if (!rec) throw new ApiError(400, 'bad_code', 'কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে');
  if (rec.expiresAt < Date.now()) { await store.clearOtp(email, purpose); throw new ApiError(400, 'bad_code', 'কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে'); }
  if ((rec.attempts || 0) >= OTP_MAX_ATTEMPTS) { await store.clearOtp(email, purpose); throw new ApiError(429, 'too_many', 'অনেকবার ভুল কোড দেওয়া হয়েছে — নতুন কোড নিন'); }
  if (!codeMatches(rec.codeHash, codeHash(email, purpose, code))) {
    await store.bumpOtpAttempts(email, purpose);
    throw new ApiError(400, 'bad_code', 'কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে');
  }
  await store.clearOtp(email, purpose);
}

const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'support', 'help', 'official', 'callall', 'call_all', 'system', 'root', 'moderator', 'staff', 'team', 'info', 'contact', 'null', 'undefined', 'me', 'you']);
async function issueSession(user) {
  const token = auth.newToken();
  await store.addSession({ tokenHash: auth.tokenHash(token), userId: user.id, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

/* ---------------- REST ---------------- */
async function handleRegister(req, res) {
  const b = await readBody(req);
  // v6.7: the v2 flow posts {email, password, name?} with no identifier.
  if (!b.identifier && b.email) b.identifier = b.email;
  registerThrottle(req, b.identifier);
  let name = String(b.name || '').trim();
  const password = String(b.password || '');
  const cls = auth.classifyIdentifier(b.identifier);
  if (!name && cls && cls.kind === 'email') name = cls.value.split('@')[0].slice(0, 60); // display name defaults to the email's local part
  if (!name || name.length > 60) throw new ApiError(400, 'bad_name', 'Name is required (max 60 chars)');
  if (!cls) throw new ApiError(400, 'bad_identifier', 'Identifier must be a username (4-20, a-z 0-9 _), an email, or a mobile number (10-15 digits)');
  if (password.length < 6 || password.length > 128) throw new ApiError(400, 'bad_password', 'Password must be 6-128 characters');
  // Optional extra identifiers, validated when given.
  let username = '', email = '', phone = '';
  if (cls.kind === 'username') username = cls.value;
  if (cls.kind === 'email') email = cls.value;
  if (cls.kind === 'phone') phone = cls.value;
  if (b.username) {
    const u = String(b.username).trim().replace(/^@/, '').toLowerCase();
    if (!auth.USERNAME_RE.test(u)) throw new ApiError(400, 'bad_username', 'Invalid username');
    username = u;
  }
  if (b.email) {
    const e = String(b.email).trim().toLowerCase();
    if (!auth.EMAIL_RE.test(e)) throw new ApiError(400, 'bad_email', 'Invalid email');
    email = e;
  }
  if (b.phone) {
    const p = auth.digits(b.phone);
    if (p.length < 10 || p.length > 15) throw new ApiError(400, 'bad_phone', 'Invalid phone number');
    phone = p;
  }
  if (!username && !email && !phone) throw new ApiError(400, 'bad_identifier', 'At least one identifier is required');
  if (username && store.findUserByUsername(username)) throw new ApiError(409, 'username_taken', 'This username is already taken');
  if (email && store.findUserByEmail(email)) throw new ApiError(409, 'email_taken', 'এই ইমেইলে ইতিমধ্যে অ্যাকাউন্ট আছে — লগইন করুন বা পাসওয়ার্ড রিসেট করুন');
  if (phone && store.findUserByPhone(phone)) throw new ApiError(409, 'phone_taken', 'This number is already registered');
  // v6.7 optional signup verification (OFF unless SIGNUP_OTP=on + mailer):
  // an email registration must then carry a valid code from /api/otp/request.
  if (signupOtpActive() && email) {
    if (!b.otp) throw new ApiError(400, 'otp_required', 'ইমেইলে পাঠানো ৬-সংখ্যার কোডটি দিন');
    await consumeCode(email, 'signup', String(b.otp).trim());
  }
  const user = {
    id: auth.newId('usr_'), ccid: auth.newCcid(store), name,
    username, email, phone,
    passHash: await auth.hashPassword(password),
    createdAt: Date.now(), lastSeen: Date.now()
  };
  await store.addUser(user);
  const token = auth.newToken();
  await store.addSession({ tokenHash: auth.tokenHash(token), userId: user.id, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS });
  sendJson(res, 201, { token, user: publicUser(user, clients) });
}

async function handleLogin(req, res) {
  const b = await readBody(req);
  throttle(String(b.identifier || '') + '|' + (req.socket.remoteAddress || ''));
  loginLocked(b.identifier); // 429 while this identifier is in backoff lockout
  const user = store.findByIdentifier(b.identifier);
  // Same error for unknown user and wrong password (no account enumeration).
  if (!user) { loginFailed(b.identifier); throw new ApiError(401, 'bad_credentials', 'Wrong identifier or password'); }
  const ok = await auth.verifyPassword(String(b.password || ''), user.passHash);
  if (!ok) { loginFailed(b.identifier); throw new ApiError(401, 'bad_credentials', 'Wrong identifier or password'); }
  loginSucceeded(b.identifier);
  user.lastSeen = Date.now(); await store.touchUser(user);
  const token = auth.newToken();
  await store.addSession({ tokenHash: auth.tokenHash(token), userId: user.id, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS });
  sendJson(res, 200, { token, user: publicUser(user, clients) });
}

/* v6.7: request a signup-verification code (only when that feature is on). */
async function handleOtpRequest(req, res) {
  if (!signupOtpActive()) throw new ApiError(503, 'otp_unavailable', 'ইমেইল যাচাইকরণ এখন চালু নেই');
  const b = await readBody(req);
  const email = String(b.email || '').trim().toLowerCase();
  if (!auth.EMAIL_RE.test(email)) throw new ApiError(400, 'bad_email', 'সঠিক ইমেইল দিন');
  registerThrottle(req, email);
  if (store.findUserByEmail(email)) throw new ApiError(409, 'email_taken', 'এই ইমেইলে ইতিমধ্যে অ্যাকাউন্ট আছে — লগইন করুন বা পাসওয়ার্ড রিসেট করুন');
  await issueCode(email, 'signup');
  sendJson(res, 200, { ok: true });
}

/* v6.7: forgot password. Generic success whenever the service is active -
 * the response never reveals whether the email has an account. When no
 * email transport is configured the endpoint honestly says so (that state
 * is global, so it leaks nothing about any account). */
async function handleForgot(req, res) {
  if (!mailer.configured()) throw new ApiError(503, 'reset_unavailable', 'ইমেইল সেবা যুক্ত হলেই এই সুবিধা চালু হবে');
  const b = await readBody(req);
  const email = String(b.email || '').trim().toLowerCase();
  registerThrottle(req, email);
  if (auth.EMAIL_RE.test(email)) {
    const user = store.findUserByEmail(email);
    if (user) {
      try { await issueCode(email, 'reset'); }
      catch (e) { console.error('[forgot] send failed:', e.message); }
    }
  }
  sendJson(res, 200, { ok: true });
}

/* v6.7: complete a password reset. On success ALL existing sessions of the
 * user are invalidated - whoever controls the inbox reclaims the account. */
async function handleReset(req, res) {
  if (!mailer.configured()) throw new ApiError(503, 'reset_unavailable', 'ইমেইল সেবা যুক্ত হলেই এই সুবিধা চালু হবে');
  const b = await readBody(req);
  const email = String(b.email || '').trim().toLowerCase();
  const code = String(b.code || '').trim();
  const newPassword = String(b.newPassword || '');
  if (newPassword.length < 6 || newPassword.length > 128) throw new ApiError(400, 'bad_password', 'Password must be 6-128 characters');
  const user = store.findUserByEmail(email);
  if (!user) throw new ApiError(400, 'bad_code', 'কোডটি সঠিক নয় বা মেয়াদ শেষ হয়ে গেছে'); // same generic error
  await consumeCode(email, 'reset', code);
  user.passHash = await auth.hashPassword(newPassword);
  user.lastSeen = Date.now();
  await store.touchUser(user);
  await store.removeSessionsForUser(user.id);
  const set = clients.get(user.id);
  if (set) for (const ws of set) { try { ws.close(4003, 'password-reset'); } catch (e) {} }
  sendJson(res, 200, { ok: true });
}

/* v6.7: set/change the account username from inside the profile. */
async function handleSetUsername(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const u = String(b.username || '').trim().replace(/^@/, '').toLowerCase();
  if (!auth.USERNAME_RE.test(u)) throw new ApiError(400, 'bad_username', 'ইউজারনেম ৪–২০ অক্ষর হতে হবে (a-z, 0-9, _)');
  if (RESERVED_USERNAMES.has(u)) throw new ApiError(400, 'reserved_username', 'এই ইউজারনেমটি সংরক্ষিত — অন্য নাম বেছে নিন');
  const taken = store.findUserByUsername(u);
  if (taken && taken.id !== user.id) throw new ApiError(409, 'username_taken', 'এই ইউজারনেমটি অন্য কেউ নিয়েছে — অন্য নাম বেছে নিন');
  const oldKey = store.peerKeyFor(user);
  user.username = u;
  await store.touchUser(user);
  await store.movePeerKey(oldKey, store.peerKeyFor(user));
  sendJson(res, 200, { user: publicUser(user, clients) });
}

/* v6.7: add/change the account email (lets legacy username accounts gain
 * the email reset path). Uniqueness is a hard rule. */
async function handleSetEmail(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const e = String(b.email || '').trim().toLowerCase();
  if (!auth.EMAIL_RE.test(e)) throw new ApiError(400, 'bad_email', 'সঠিক ইমেইল দিন');
  const taken = store.findUserByEmail(e);
  if (taken && taken.id !== user.id) throw new ApiError(409, 'email_taken', 'এই ইমেইলে ইতিমধ্যে অ্যাকাউন্ট আছে — লগইন করুন বা পাসওয়ার্ড রিসেট করুন');
  user.email = e;
  await store.touchUser(user);
  sendJson(res, 200, { user: publicUser(user, clients) });
}

/* v6.7: delete the account (password confirmation required). */
async function handleDeleteAccount(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const ok = await auth.verifyPassword(String(b.password || ''), user.passHash);
  if (!ok) throw new ApiError(401, 'bad_credentials', 'পাসওয়ার্ড মেলেনি — অ্যাকাউন্ট মোছা হয়নি');
  const set = clients.get(user.id);
  if (set) for (const ws of set) { try { ws.close(4004, 'account-deleted'); } catch (e) {} }
  await store.removeUser(user.id);
  sendJson(res, 200, { ok: true });
}

/* v6.7: Google sign-in. Active only when GOOGLE_CLIENT_ID is configured.
 * The ID token is verified against Google's tokeninfo endpoint and its
 * audience must equal our client id. Finds the account by verified email
 * or creates one (no username yet - set later from the profile, exactly
 * like email registrations). */
async function handleGoogle(req, res) {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  if (!clientId) throw new ApiError(503, 'google_not_configured', 'Google সাইন-ইন এখনো চালু করা হয়নি');
  const b = await readBody(req);
  const idToken = String(b.idToken || '');
  if (!idToken) throw new ApiError(400, 'bad_token', 'idToken required');
  let info;
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
    if (!r.ok) throw new Error('tokeninfo ' + r.status);
    info = await r.json();
  } catch (e) { throw new ApiError(401, 'bad_token', 'Google টোকেন যাচাই করা যায়নি'); }
  if (info.aud !== clientId) throw new ApiError(401, 'bad_token', 'Google টোকেন এই অ্যাপের জন্য নয়');
  const email = String(info.email || '').toLowerCase();
  if (!email || !(info.email_verified === true || info.email_verified === 'true')) throw new ApiError(401, 'bad_token', 'Google ইমেইল যাচাইকৃত নয়');
  let user = store.findUserByEmail(email);
  if (!user) {
    user = {
      id: auth.newId('usr_'), ccid: auth.newCcid(store),
      name: String(info.name || email.split('@')[0]).slice(0, 60),
      username: '', email, phone: '',
      passHash: await auth.hashPassword(auth.newToken()), // unusable random password; reset-by-email can set a real one
      createdAt: Date.now(), lastSeen: Date.now()
    };
    await store.addUser(user);
  }
  user.lastSeen = Date.now(); await store.touchUser(user);
  const token = await issueSession(user);
  sendJson(res, 200, { token, user: publicUser(user, clients) });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.apk': 'application/vnd.android.package-archive' };
function serveStatic(req, res, urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, users: store.data.users.length, uptime: Math.round(process.uptime()), emailService: mailer.configured(), version: '6.7' });
    if (req.method === 'GET' && url.pathname === '/api/config') return sendJson(res, 200, {
      emailService: mailer.configured(),                       // any email transport configured
      resetActive: mailer.configured(),                        // forgot-password reset can actually send
      otpActive: signupOtpActive(),                            // signup verification OTP (built, OFF by default)
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',      // '' -> client hides the Google button
      version: '6.7'
    });
    if (req.method === 'GET' && url.pathname === '/api/ice') { const ice = await getIceServers(); return sendJson(res, 200, ice); }
    if (req.method === 'POST' && url.pathname === '/api/register') return await handleRegister(req, res);
    if (req.method === 'POST' && url.pathname === '/api/login') return await handleLogin(req, res);
    if (req.method === 'POST' && url.pathname === '/api/otp/request') return await handleOtpRequest(req, res);
    if (req.method === 'POST' && url.pathname === '/api/password/forgot') return await handleForgot(req, res);
    if (req.method === 'POST' && url.pathname === '/api/password/reset') return await handleReset(req, res);
    if (req.method === 'POST' && url.pathname === '/api/profile/username') return await handleSetUsername(req, res);
    if (req.method === 'POST' && url.pathname === '/api/profile/email') return await handleSetEmail(req, res);
    if (req.method === 'DELETE' && url.pathname === '/api/account') return await handleDeleteAccount(req, res);
    if (req.method === 'POST' && url.pathname === '/api/auth/google') return await handleGoogle(req, res);
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const t = bearer(req); if (t) await store.removeSession(auth.tokenHash(t));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/me') {
      const { user } = await requireAuth(req);
      return sendJson(res, 200, { user: publicUser(user, clients) });
    }
    if (req.method === 'GET' && url.pathname === '/api/search') {
      const { user } = await requireAuth(req);
      const q = url.searchParams.get('q') || '';
      const found = store.searchUsers(q, user.id, 20).map(u => Object.assign(publicUser(u, clients), { contact: contactInfo(u) }));
      return sendJson(res, 200, { users: found });
    }
    // v6.4 peer-id directory: a client reports the PeerJS peer ID it just
    // registered (bare legacy id, or a device-tagged id after a ghost-session
    // takeover) so friends can resolve its CURRENT id instead of assuming
    // the bare one. Both routes require a server-account token.
    if (req.method === 'POST' && url.pathname === '/api/peer-id') {
      const { user } = await requireAuth(req);
      const b = await readBody(req);
      const peerId = String(b.peerId || '').trim();
      if (!peerId || peerId.length > 80 || !/^[A-Za-z0-9_\-:.]+$/.test(peerId)) throw new ApiError(400, 'bad_peer_id', 'peerId must be 1-80 chars of [A-Za-z0-9_-.:]');
      const rec = await store.setPeerId(store.peerKeyFor(user), peerId);
      return sendJson(res, 200, { ok: true, peerId: rec.peerId, updatedAt: rec.updatedAt });
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/peer-id/')) {
      await requireAuth(req);
      const name = decodeURIComponent(url.pathname.slice('/api/peer-id/'.length));
      const target = store.findByIdentifier(name);
      if (!target) throw new ApiError(404, 'unknown_user', 'No such user');
      const rec = store.getPeerId(store.peerKeyFor(target));
      if (!rec) throw new ApiError(404, 'no_peer_id', 'This user has not reported a peer id yet');
      return sendJson(res, 200, { username: target.username || '', ccid: target.ccid, peerId: rec.peerId, updatedAt: rec.updatedAt });
    }
    if (req.method === 'GET' && url.pathname === '/api/history') {
      const { user } = await requireAuth(req);
      return sendJson(res, 200, { messages: store.historyFor(user.id, 500) });
    }
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, req.url);
    return sendJson(res, 404, { error: 'not_found', message: 'Route not found' });
  } catch (err) {
    if (err instanceof ApiError) { const body = { error: err.code, message: err.message }; if (err.retryAfter) body.retryAfter = err.retryAfter; return sendJson(res, err.status, body); }
    console.error('[http]', err);
    return sendJson(res, 500, { error: 'server_error', message: 'Internal server error' });
  }
});

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

wss.on('connection', async (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token') || '';
  const sess = token ? store.findSession(auth.tokenHash(token)) : null;
  const user = sess && sess.expiresAt > Date.now() ? store.findUserById(sess.userId) : null;
  if (!user) { try { ws.send(JSON.stringify({ type: 'error', code: 'unauthorized' })); } catch (e) {} ws.close(4001, 'unauthorized'); return; }

  ws.userId = user.id;
  if (!clients.has(user.id)) clients.set(user.id, new Set());
  clients.get(user.id).add(ws);
  user.lastSeen = Date.now(); await store.touchUser(user);
  broadcastPresence(user);

  // Welcome: own public profile + any messages that arrived while offline.
  const pending = store.undeliveredFor(user.id);
  ws.send(JSON.stringify({ type: 'welcome', user: publicUser(user, clients), offlineCount: pending.length }));
  if (pending.length) {
    const withFrom = pending.map(m => {
      const sender = store.findUserById(m.fromId);
      return sender ? Object.assign({}, m, { from: contactInfo(sender) }) : m;
    });
    ws.send(JSON.stringify({ type: 'offline', messages: withFrom }));
    await store.markDelivered(pending.map(m => m.id));
  }

  ws.on('message', async raw => {
    let d; try { d = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!d || typeof d.type !== 'string') return;
    try {
      if (d.type === 'ping') { ws.send(JSON.stringify({ type: 'pong', ts: Date.now() })); return; }

      if (d.type === 'msg') {
        const target = store.findByIdentifier(d.to) || store.findUserById(d.toUserId || '');
        if (!target) { ws.send(JSON.stringify({ type: 'error', code: 'no_such_user', for: d.to || '' })); return; }
        if (target.id === user.id) { ws.send(JSON.stringify({ type: 'error', code: 'self_message' })); return; }
        const kind = ['text', 'image', 'audio'].includes(d.kind) ? d.kind : 'text';
        const text = String(d.text || '').slice(0, kind === 'text' ? 8000 : 1500000);
        if (!text) return;
        const msg = { id: auth.newId('msg_'), fromId: user.id, toId: target.id, kind, text, ts: d.ts || Date.now(), delivered: false };
        await store.addMessage(msg);
        const payload = { type: 'msg', msg, from: contactInfo(user), fromUser: publicUser(user, clients) };
        const delivered = sendToUser(target.id, payload);
        if (delivered) { msg.delivered = true; await store.markDelivered([msg.id]); }
        ws.send(JSON.stringify({ type: 'msg-ack', id: msg.id, delivered, ts: msg.ts }));
        return;
      }

      if (d.type === 'typing') {
        const target = store.findByIdentifier(d.to) || store.findUserById(d.toUserId || '');
        if (target && target.id !== user.id) sendToUser(target.id, { type: 'typing', from: contactInfo(user) });
        return;
      }

      // WebRTC signaling relay (v6.1 call flow): call-invite -> call-accept ->
      // sdp (offer/answer) -> ice -> call-end / call-reject. Legacy generic
      // types (offer/answer/candidate/hangup) stay accepted for older clients.
      if (d.type === 'signal') {
        const SIGNAL_TYPES = ['call-invite', 'call-accept', 'call-reject', 'call-end', 'call-offline', 'sdp', 'ice', 'offer', 'answer', 'candidate', 'hangup', 'rec66'];
        const signalType = String(d.signalType || '');
        if (!SIGNAL_TYPES.includes(signalType)) { ws.send(JSON.stringify({ type: 'signal-error', code: 'bad_signal_type', for: signalType })); return; }
        const target = store.findByIdentifier(d.to) || store.findUserById(d.toUserId || '');
        if (!target) { ws.send(JSON.stringify({ type: 'signal-error', code: 'no_such_user', for: d.to || '' })); return; }
        const delivered = sendToUser(target.id, {
          type: 'signal', signalType, data: d.data || null,
          video: !!d.video, group: d.group || null,
          kind: d.kind || (d.data && d.data.kind) || '',
          from: contactInfo(user), fromUser: publicUser(user, clients)
        });
        // A call invite to an offline user must not ring into the void:
        // tell the caller right away so the UI can show "offline".
        if (!delivered && signalType === 'call-invite') {
          ws.send(JSON.stringify({
            type: 'signal', signalType: 'call-offline', data: { to: d.to || '' },
            from: contactInfo(target), fromUser: publicUser(target, clients)
          }));
        }
        ws.send(JSON.stringify({ type: 'signal-ack', signalType, delivered }));
        return;
      }
    } catch (err) { console.error('[ws]', err); }
  });

  const cleanup = async () => {
    const set = clients.get(user.id);
    if (set) { set.delete(ws); if (!set.size) clients.delete(user.id); }
    user.lastSeen = Date.now(); await store.touchUser(user);
    if (!isOnline(user.id)) broadcastPresence(user);
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
});

/* ---------------- boot ---------------- */
store.pruneSessions(Date.now()).catch(() => {});
if (require.main === module) {
  server.listen(PORT, () => console.log(`CallChat server listening on :${PORT} (data: ${DATA_DIR})`));
}
module.exports = { server, store };
