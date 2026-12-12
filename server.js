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
    id: u.id, ccid: u.ccid, name: u.name, numId: typeof u.numId === 'number' ? u.numId : null,
    numTrust: typeof u.numTrust === 'number' ? u.numTrust : 0,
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
  return { key: 'u:' + (u.username || u.ccid.toLowerCase()), name: u.name, username: u.username || '', ccid: u.ccid, userId: u.id, numId: typeof u.numId === 'number' ? u.numId : null };
}
/* v7.1: the directory view of a user - never carries email or phone. */
function directoryUser(u) {
  return { name: u.name, numId: typeof u.numId === 'number' ? u.numId : null, numTrust: typeof u.numTrust === 'number' ? u.numTrust : 0, username: u.username || '', ccid: u.ccid, contact: contactInfo(u) };
}
function readBody(req, maxBytes) {
  const limit = maxBytes || MAX_BODY;
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new ApiError(413, 'too_large', 'Request body too large')); req.destroy(); } else chunks.push(c); });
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

/* v7.8: Reels (server feed + uploads + rights-verified seeds) — reels.js */
const reels = require('./reels').createReels({
  dataDir: DATA_DIR, requireAuth, sendJson, ApiError,
  findUserById: (id) => store.findUserById(id)
});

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
/* v7.6.1 anti-flap: a sid that just LOST a takeover may not win it back for
 * REPLACE_GRACE_MS — a flapping old socket (auto-reconnect every ~5s) must
 * not keep killing the fresh winner. The newest connection still wins
 * instantly; only the loser's immediate retries are turned away (4001). */
const REPLACE_GRACE_MS = parseInt(process.env.SESSION_REPLACE_GRACE_MS || '30000', 10);
const sessLosers76 = new Map(); // userId -> Map<sid, loseTimestamp>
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

/* ---------------- v7.8.3: ওয়েব সার্চ (অ্যাপের ভেতরে গুগল-স্টাইল রেজাল্ট) ----------------
 * GET /api/websearch?q=... — কোনো API key লাগে না। প্রথমে DuckDuckGo
 * (html + lite) চেষ্টা, না পেলে Bing HTML ফলব্যাক। দুটোই ব্যর্থ হলে
 * সৎ এরর — ভুয়া রেজাল্ট কখনো নয়। একই কোয়েরি ৫ মিনিট ক্যাশে থাকে। */
const WS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const wsCache = new Map(); // q -> { at, data }
function wsStripTags(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
function wsDecEnt(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}
function wsRealUrl(href) {
  try {
    const u = new URL(href.startsWith('//') ? 'https:' + href : href);
    const ud = u.searchParams.get('uddg');
    if (ud && /^https?:\/\//.test(ud)) return ud;
  } catch (e) {}
  return href;
}
function wsBingReal(u) {
  try {
    const x = new URL(u);
    if (/bing\.com$/.test(x.hostname) && x.pathname.indexOf('/ck/a') === 0) {
      const p = x.searchParams.get('u');
      if (p) {
        const dec = Buffer.from(p.replace(/^a1/, '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        if (/^https?:\/\//.test(dec)) return dec;
      }
    }
  } catch (e) {}
  return u;
}
function wsParseDDG(html) {
  const out = [];
  const snips = [];
  let m;
  const sre = /class=["']result__snippet["'][^>]*>([\s\S]*?)<\/a>/g;
  while ((m = sre.exec(html))) snips.push(wsDecEnt(wsStripTags(m[1])));
  const re = /<a[^>]*class=["']result__a["'][^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let i = 0;
  while ((m = re.exec(html)) && out.length < 10) {
    out.push({ title: wsDecEnt(wsStripTags(m[2])), url: wsRealUrl(wsDecEnt(m[1])), snippet: snips[i] || '' });
    i++;
  }
  if (out.length) return out;
  // lite.duckduckgo.com ফরম্যাট
  const snips2 = [];
  const sre2 = /class=["']result-snippet["'][^>]*>([\s\S]*?)<\/td>/g;
  while ((m = sre2.exec(html))) snips2.push(wsDecEnt(wsStripTags(m[1])));
  const re2 = /<a[^>]*class=["']result-link["'][^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  i = 0;
  while ((m = re2.exec(html)) && out.length < 10) {
    out.push({ title: wsDecEnt(wsStripTags(m[2])), url: wsRealUrl(wsDecEnt(m[1])), snippet: snips2[i] || '' });
    i++;
  }
  return out;
}
function wsParseBing(html) {
  const out = [];
  const blocks = String(html || '').split('class="b_algo"');
  for (let i = 1; i < blocks.length && out.length < 10; i++) {
    const b = blocks[i].slice(0, 6000);
    const am = b.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!am) continue;
    const pm = b.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    out.push({ title: wsDecEnt(wsStripTags(am[2])), url: wsBingReal(wsDecEnt(am[1])), snippet: pm ? wsDecEnt(wsStripTags(pm[1])) : '' });
  }
  return out;
}
async function wsFetch(url) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 9000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': WS_UA, 'Accept': 'text/html', 'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8' }, signal: ac.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}
async function handleWebSearch(req, res, url) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
  if (!q) throw new ApiError(400, 'bad_query', 'সার্চের লেখা (q) লাগবে');
  const key = q.toLowerCase();
  const hit = wsCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return sendJson(res, 200, hit.data);
  const enc = encodeURIComponent(q);
  // DDG মাঝে মাঝে বট-চ্যালেঞ্জ পেজ দেয় (202/ফাঁকা) — তাই DDG-তে রিট্রাই রাখা হয়েছে।
  const tries = [
    ['duckduckgo', 'https://duckduckgo.com/html/?q=' + enc, wsParseDDG, 2],
    ['duckduckgo-html', 'https://html.duckduckgo.com/html/?q=' + enc, wsParseDDG, 1],
    ['duckduckgo-lite', 'https://lite.duckduckgo.com/lite/?q=' + enc, wsParseDDG, 1],
    ['bing', 'https://www.bing.com/search?q=' + enc + '&count=10', wsParseBing, 1]
  ];
  // Bing কখনো কখনো সম্পূর্ণ অপ্রাসঙ্গিক "ডিকয়" রেজাল্ট দেয় — কোয়েরির
  // উল্লেখযোগ্য শব্দের কোনোটাই কোনো রেজাল্টে না থাকলে সেটা ব্যর্থ ধরা হবে।
  const tokens = q.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
  let lastErr = '';
  for (const [name, u, parse, attempts] of tries) {
    for (let a = 0; a < attempts; a++) {
      try {
        const html = await wsFetch(u);
        let results = parse(html).filter(r => r.title && /^https?:\/\//.test(r.url));
        if (results.length && name === 'bing' && tokens.length) {
          const rel = results.filter(r => tokens.some(t => (r.title + ' ' + r.snippet + ' ' + r.url).toLowerCase().includes(t)));
          if (!rel.length) { lastErr = 'bing: irrelevant results'; results = []; }
          else results = rel;
        }
        if (results.length) {
          const data = { ok: true, q, source: name, results };
          wsCache.set(key, { at: Date.now(), data });
          if (wsCache.size > 200) wsCache.clear();
          return sendJson(res, 200, data);
        }
        lastErr = name + ': 0 results';
      } catch (e) { lastErr = name + ': ' + e.message; }
      if (a + 1 < attempts) await new Promise(r => setTimeout(r, 700));
    }
  }
  console.error('[websearch] all providers failed for', JSON.stringify(q), lastErr);
  return sendJson(res, 502, { ok: false, error: 'search_failed', message: 'এখন ওয়েব সার্চ পাওয়া যাচ্ছে না — একটু পরে আবার চেষ্টা করুন', results: [] });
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
/* v7.15 (IB-49): device label for a new session - the client may send a
 * short label (browser/OS guess from its own navigator); otherwise derive
 * one from User-Agent. The label is shown back to the account owner only
 * and is never used for identity. */
function deviceLabel715(req, b) {
  let d = b && typeof b.device === 'string' ? b.device.trim() : '';
  if (d) return d.slice(0, 80);
  const ua = String((req.headers && req.headers['user-agent']) || '');
  let os = 'অজানা ডিভাইস';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iPhone/iPad';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';
  let br = '';
  if (/Edg\//i.test(ua)) br = 'Edge';
  else if (/Chrome\//i.test(ua)) br = 'Chrome';
  else if (/Firefox\//i.test(ua)) br = 'Firefox';
  else if (/Safari\//i.test(ua)) br = 'Safari';
  return br ? os + ' • ' + br : os;
}
function newSession715(user, req, b) {
  const token = auth.newToken();
  const sess = { id: auth.newId('ses_'), tokenHash: auth.tokenHash(token), userId: user.id, device: deviceLabel715(req, b), createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };
  return { token, sess };
}
async function issueSession(user, req, b) {
  const { token, sess } = newSession715(user, req, b);
  await store.addSession(sess);
  return token;
}

/* ---------------- REST ---------------- */
async function handleRegister(req, res) {
  const b = await readBody(req);
  if (store.serviceOff()) throw new ApiError(503, 'service_off', 'সার্ভিস সাময়িক বন্ধ আছে'); // v7.8.2 master switch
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
  const { token, sess } = newSession715(user, req, b);
  await store.addSession(sess);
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
  // v7.8.2 master switch: while the service is OFF, only the admin may
  // log in (so the switch can be turned back on); everyone else is held.
  if (store.serviceOff() && !isAdminUser(user)) throw new ApiError(503, 'service_off', 'সার্ভিস সাময়িক বন্ধ আছে');
  user.lastSeen = Date.now(); await store.touchUser(user);
  const { token, sess } = newSession715(user, req, b);
  await store.addSession(sess);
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

/* ================= v7.1: numeric ID directory, phone claim + pending adds,
 * email invites, connections, number disputes =================
 * Privacy model: pending adds are keyed by the SHA-256 HASH of the
 * canonical number - raw contact numbers never reach the server. A profile
 * number is a self-declared, UNVERIFIED claim ("যাচাই ছাড়া দাবি"): it is a
 * discovery aid only and never a login credential (login stays
 * email+password). One account per number; disputes resolve conflicts. */
const HASH_RE = /^[0-9a-f]{64}$/;
const APP_LINK = 'https://callchat-grmc.onrender.com';
const DISPUTE_WINDOW_MS = 7 * 24 * 3600 * 1000;
const DISPUTE_DORMANT_MS = 90 * 24 * 3600 * 1000;

/* Complete every pending add waiting on this user's number: the adder and
 * this user become connected both ways. Paused while the number is flagged
 * disputed (defended) - neither side gains auto-connections from it. */
async function matchPendingFor(user) {
  const made = [];
  if (!user.phoneHash || user.phoneDisputed) return made;
  const waiting = store.consumePendingForHash(user.phoneHash);
  for (const p of waiting) {
    if (p.adderId === user.id) continue;
    const adder = store.findUserById(p.adderId);
    if (!adder) continue;
    const conn = await store.addConnection({
      id: auth.newId('con_'), aId: adder.id, bId: user.id, via: 'pending',
      numberHash: user.phoneHash, createdAt: Date.now(), aSeen: false, bSeen: false
    });
    if (conn) made.push(adder);
  }
  if (waiting.length) await store.save();
  return made;
}

/* Move a disputed number from holder to claimant, then run the pending-add
 * match for the new holder (adds waiting on that number now complete). */
async function transferNumber(dispute, newState) {
  const holder = store.findUserById(dispute.holderId);
  const claimant = store.findUserById(dispute.claimantId);
  dispute.state = newState; dispute.resolvedAt = Date.now();
  if (holder && holder.phoneHash === dispute.numberHash) {
    holder.phone = ''; holder.phoneHash = ''; holder.phoneDisputed = false; holder.numTrust = 0;
  }
  if (claimant) {
    claimant.phone = dispute.canonDigits; claimant.phoneHash = dispute.numberHash; claimant.phoneDisputed = false;
  }
  await store.save();
  if (claimant) await matchPendingFor(claimant);
  return dispute;
}

/* Lazy sweep: open disputes whose 7-day window has passed transfer
 * automatically. Runs whenever disputes are read or a phone is set. */
async function sweepDisputes() {
  const now = Date.now();
  for (const d of store.openDisputes()) {
    if (d.deadlineAt && d.deadlineAt <= now) await transferNumber(d, 'transferred');
  }
}

/* Profile: set/change the mobile number (self-declared, unverified). */
async function handleSetPhone(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const raw = String(b.phone || '').trim();
  if (!raw) { // clearing the number is always allowed
    await store.setUserPhone(user, null);
    return sendJson(res, 200, { user: publicUser(user, clients), autoConnected: [] });
  }
  const canon = auth.canonPhone(raw);
  if (!canon) throw new ApiError(400, 'bad_phone', 'সঠিক মোবাইল নম্বর দিন (যেমন 01XXXXXXXXX)');
  const holder = store.findUserByPhoneHash(auth.phoneHash(canon));
  if (holder && holder.id !== user.id) {
    // Not a dead end: the claimant may file a dispute (see /api/disputes).
    throw new ApiError(409, 'phone_taken', 'এই নম্বরটি অন্য একটি অ্যাকাউন্টে বসানো আছে (যাচাই ছাড়া দাবি)। নম্বরটি আপনার হলে দাবি পাঠাতে পারেন।');
  }
  await sweepDisputes();
  await store.setUserPhone(user, canon);
  // v7.1b Level 1: the number came from the SIM hint picker (native bridge)
  // - the user could not type it, so it is marked "সিম-যাচাই". (Setting a
  // CHANGED number already reset the level to 0 inside setUserPhone.)
  if (b.simHint === true && (user.numTrust || 0) < 1) { user.numTrust = 1; await store.save(); }
  const made = await matchPendingFor(user);
  sendJson(res, 200, { user: publicUser(user, clients), autoConnected: made.map(u => directoryUser(u)) });
}

/* Directory lookup - exact match only, by numeric ID / email / username /
 * phone. The response never carries the target's email or phone. */
async function handleLookup(req, res, url) {
  await requireAuth(req);
  const by = String(url.searchParams.get('by') || '');
  const value = String(url.searchParams.get('value') || '').trim();
  let target = null;
  if (by === 'id') target = store.findUserByNumId(value);
  else if (by === 'email') target = store.findUserByEmail(value.toLowerCase());
  else if (by === 'username') target = store.findUserByUsername(value.replace(/^@/, '').toLowerCase());
  else if (by === 'phone') { const c = auth.canonPhone(value); target = c ? store.findUserByPhoneHash(auth.phoneHash(c)) : null; }
  else throw new ApiError(400, 'bad_by', 'by must be id, email, username or phone');
  if (!target) return sendJson(res, 404, { found: false });
  sendJson(res, 200, { found: true, user: directoryUser(target) });
}

/* Batch match for the contacts hub: number hashes (privacy-preserving) and
 * exact emails. Returns only the entries that match a registered account. */
async function handleLookupBatch(req, res) {
  await requireAuth(req);
  const b = await readBody(req);
  const hashes = Array.isArray(b.hashes) ? b.hashes.slice(0, 500) : [];
  const emails = Array.isArray(b.emails) ? b.emails.slice(0, 200) : [];
  const matches = {};
  for (const h of hashes) {
    if (!HASH_RE.test(String(h || ''))) continue;
    const u = store.findUserByPhoneHash(String(h));
    if (u) matches[String(h)] = directoryUser(u);
  }
  for (const e of emails) {
    const em = String(e || '').trim().toLowerCase();
    if (!auth.EMAIL_RE.test(em)) continue;
    const u = store.findUserByEmail(em);
    if (u) matches[em] = directoryUser(u);
  }
  sendJson(res, 200, { matches });
}

/* ---- email invites (optional accelerator; the record works even when
 * the email itself cannot be sent yet) ---- */
async function handleInvitesCreate(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const emails = (Array.isArray(b.emails) ? b.emails : []).map(e => String(e || '').trim().toLowerCase()).filter(e => auth.EMAIL_RE.test(e)).slice(0, 50);
  if (!emails.length) throw new ApiError(400, 'bad_email', 'কমপক্ষে একটি সঠিক ইমেইল দিন');
  if (store.invitesCreatedSince(user.id, Date.now() - 24 * 3600 * 1000) + emails.length > 100) {
    throw new ApiError(429, 'too_many', 'আজকের আমন্ত্রণের সীমা শেষ — আগামীকাল আবার চেষ্টা করুন');
  }
  const results = [];
  for (const email of emails) {
    if (user.email && email === user.email) { results.push({ email, status: 'self' }); continue; }
    const existing = store.findUserByEmail(email);
    if (existing) { results.push({ email, status: 'has_account', user: directoryUser(existing) }); continue; }
    if (store.findPendingInvite(user.id, email)) { results.push({ email, status: 'already_invited' }); continue; }
    const inv = { id: auth.newId('inv_'), fromId: user.id, email, createdAt: Date.now(), status: 'pending', sendStatus: 'no_transport', respondedAt: 0, ackByInviter: false };
    if (mailer.configured()) {
      try {
        await mailer.sendMail({
          to: email,
          subject: 'Call All (কল অল) — ' + user.name + ' আপনাকে আমন্ত্রণ জানিয়েছেন',
          text: user.name + ' আপনাকে Call All (কল অল) অ্যাপে আমন্ত্রণ জানিয়েছেন।\n' +
            'Call All — ফ্রি কল ও মেসেজের অ্যাপ। যোগ দিন: ' + APP_LINK + '\n' +
            'যোগ দেওয়ার পর ' + user.name + '-এর সঙ্গে আপনি স্বয়ংক্রিয়ভাবে যুক্ত হবেন (আপনার সম্মতিতে)।'
        });
        inv.sendStatus = 'sent';
      } catch (e) { inv.sendStatus = 'queued'; console.error('[invite] send failed:', e.message); }
    }
    await store.addInvite(inv);
    results.push({ email, status: 'invited', sendStatus: inv.sendStatus });
  }
  sendJson(res, 200, { results });
}

async function handleInvitesIncoming(req, res) {
  const { user } = await requireAuth(req);
  if (!user.email) return sendJson(res, 200, { invites: [] });
  const list = store.invitesForEmail(user.email).map(inv => {
    const from = store.findUserById(inv.fromId);
    return from ? { id: inv.id, createdAt: inv.createdAt, from: directoryUser(from) } : null;
  }).filter(Boolean);
  sendJson(res, 200, { invites: list });
}

async function handleInvitesRespond(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const inv = store.findInvite(String(b.id || ''));
  if (!inv || inv.status !== 'pending' || !user.email || inv.email !== user.email) throw new ApiError(404, 'not_found', 'আমন্ত্রণটি পাওয়া যায়নি');
  inv.status = b.accept ? 'accepted' : 'declined';
  inv.respondedAt = Date.now();
  let connection = null;
  if (b.accept) {
    connection = await store.addConnection({ id: auth.newId('con_'), aId: inv.fromId, bId: user.id, via: 'invite', numberHash: '', createdAt: Date.now(), aSeen: false, bSeen: true });
  }
  await store.save();
  const from = store.findUserById(inv.fromId);
  sendJson(res, 200, { ok: true, connected: !!connection, user: from ? directoryUser(from) : null });
}

async function handleInvitesAccepted(req, res) {
  const { user } = await requireAuth(req);
  const list = store.invitesAcceptedFor(user.id).map(inv => {
    const other = store.findUserByEmail(inv.email);
    return other ? { id: inv.id, createdAt: inv.respondedAt || inv.createdAt, user: directoryUser(other) } : null;
  }).filter(Boolean);
  sendJson(res, 200, { accepted: list });
}

async function handleInvitesAck(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const ids = Array.isArray(b.ids) ? b.ids : [];
  let changed = false;
  for (const id of ids) { const inv = store.findInvite(String(id)); if (inv && inv.fromId === user.id && !inv.ackByInviter) { inv.ackByInviter = true; changed = true; } }
  if (changed) await store.save();
  sendJson(res, 200, { ok: true });
}

/* ---- pending adds (hash only) ---- */
async function handlePendingAdd(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const list = Array.isArray(b.numberHashes) ? b.numberHashes : (b.numberHash ? [b.numberHash] : []);
  const results = [];
  for (const raw of list.slice(0, 500)) {
    const h = String(raw || '').toLowerCase();
    if (!HASH_RE.test(h)) { results.push({ numberHash: h, status: 'bad_hash' }); continue; }
    if (user.phoneHash && h === user.phoneHash) { results.push({ numberHash: h, status: 'self' }); continue; }
    const member = store.findUserByPhoneHash(h);
    if (member) { results.push({ numberHash: h, status: 'already_member', user: directoryUser(member) }); continue; }
    const added = await store.addPendingAdd(user.id, h);
    results.push({ numberHash: h, status: added ? 'pending' : 'already_pending' });
  }
  sendJson(res, 200, { results });
}

async function handlePendingList(req, res) {
  const { user } = await requireAuth(req);
  sendJson(res, 200, { pending: store.pendingAddsByUser(user.id).map(p => ({ numberHash: p.numberHash, createdAt: p.createdAt })) });
}

async function handlePendingDelete(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  await store.removePendingAdd(user.id, String(b.numberHash || '').toLowerCase());
  sendJson(res, 200, { ok: true });
}

/* ---- connections ---- */
async function handleConnectionsList(req, res) {
  const { user } = await requireAuth(req);
  const list = store.connectionsForUser(user.id).map(c => {
    const iAmAdder = c.aId === user.id;
    const partner = store.findUserById(iAmAdder ? c.bId : c.aId);
    if (!partner) return null;
    return {
      id: c.id, via: c.via, createdAt: c.createdAt, numberHash: c.numberHash || '',
      role: iAmAdder ? 'adder' : 'joined',
      seen: iAmAdder ? !!c.aSeen : !!c.bSeen,
      partner: directoryUser(partner), partnerUserId: partner.id
    };
  }).filter(Boolean);
  sendJson(res, 200, { connections: list });
}

async function handleConnectionsSeen(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const ids = Array.isArray(b.ids) ? b.ids : [];
  let changed = false;
  for (const c of store.connectionsForUser(user.id)) {
    if (!ids.includes(c.id)) continue;
    if (c.aId === user.id && !c.aSeen) { c.aSeen = true; changed = true; }
    if (c.bId === user.id && !c.bSeen) { c.bSeen = true; changed = true; }
  }
  if (changed) await store.save();
  sendJson(res, 200, { ok: true });
}

async function handleConnectionsRemove(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const other = store.findUserById(String(b.userId || ''));
  if (!other) throw new ApiError(404, 'not_found', 'ব্যবহারকারী পাওয়া যায়নি');
  await store.removeConnectionBetween(user.id, other.id);
  await store.removePendingBetween(user, other);
  sendJson(res, 200, { ok: true });
}

/* ---- number disputes ---- */
async function handleDisputeFile(req, res) {
  const { user } = await requireAuth(req);
  if (Date.now() - (user.createdAt || 0) < 24 * 3600 * 1000) {
    throw new ApiError(403, 'too_new', 'দাবি পাঠাতে অ্যাকাউন্টের বয়স কমপক্ষে ২৪ ঘণ্টা হতে হবে');
  }
  if (store.disputesFiledSince(user.id, Date.now() - 30 * 24 * 3600 * 1000) >= 3) {
    throw new ApiError(429, 'too_many', 'আপনি গত ৩০ দিনে সর্বোচ্চ ৩টি দাবি পাঠিয়েছেন — পরে আবার চেষ্টা করুন');
  }
  const b = await readBody(req);
  const canon = auth.canonPhone(String(b.phone || ''));
  if (!canon) throw new ApiError(400, 'bad_phone', 'সঠিক মোবাইল নম্বর দিন');
  const hash = auth.phoneHash(canon);
  const holder = store.findUserByPhoneHash(hash);
  if (!holder) throw new ApiError(404, 'not_claimed', 'এই নম্বরটি এখন কারো অ্যাকাউন্টে বসানো নেই — সরাসরি বসাতে পারেন');
  if (holder.id === user.id) throw new ApiError(400, 'self', 'নম্বরটি আপনার অ্যাকাউন্টেই আছে');
  if (store.openDisputeForHash(hash)) throw new ApiError(409, 'already_open', 'এই নম্বর নিয়ে ইতিমধ্যে একটি দাবি চলমান আছে');
  const dispute = {
    id: auth.newId('dsp_'), numberHash: hash, canonDigits: canon.slice(1),
    claimantId: user.id, holderId: holder.id, state: 'open',
    createdAt: Date.now(), deadlineAt: Date.now() + DISPUTE_WINDOW_MS, resolvedAt: 0
  };
  await store.addDispute(dispute);
  // v7.1b trust priority: a claimant verified at Level >=1 (SIM / WhatsApp)
  // against a Level-0 holder wins INSTANTLY - no 7-day wait.
  if ((user.numTrust || 0) >= 1 && (holder.numTrust || 0) === 0) {
    await transferNumber(dispute, 'transferred');
    return sendJson(res, 200, { dispute: disputeView(dispute, user), transferred: true, reason: 'trust' });
  }
  // Dormancy fast-path: a holder inactive for 90+ days loses the number now.
  if (Date.now() - (holder.lastSeen || 0) > DISPUTE_DORMANT_MS) {
    await transferNumber(dispute, 'transferred');
    return sendJson(res, 200, { dispute: disputeView(dispute, user), transferred: true });
  }
  sendJson(res, 200, { dispute: disputeView(dispute, user), transferred: false });
}

function disputeView(d, me) {
  const other = store.findUserById(d.claimantId === me.id ? d.holderId : d.claimantId);
  return {
    id: d.id, state: d.state, createdAt: d.createdAt, deadlineAt: d.deadlineAt, resolvedAt: d.resolvedAt || 0,
    role: d.claimantId === me.id ? 'claimant' : 'holder',
    otherName: other ? other.name : '', otherNumId: other && typeof other.numId === 'number' ? other.numId : null,
    numberLast4: d.canonDigits ? d.canonDigits.slice(-4) : ''
  };
}

async function handleDisputeMine(req, res) {
  const { user } = await requireAuth(req);
  await sweepDisputes();
  const list = store.disputesForUser(user.id).slice().sort((a, b) => b.createdAt - a.createdAt).map(d => disputeView(d, user));
  sendJson(res, 200, { disputes: list, myPhoneDisputed: !!user.phoneDisputed });
}

async function handleDisputeRespond(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const d = store.findDispute(String(b.id || ''));
  if (!d || d.holderId !== user.id || d.state !== 'open') throw new ApiError(404, 'not_found', 'দাবিটি পাওয়া যায়নি বা ইতিমধ্যে নিষ্পত্তি হয়েছে');
  if (b.action === 'release') {
    await transferNumber(d, 'released');
  } else if (b.action === 'defend') {
    d.state = 'defended'; d.resolvedAt = Date.now();
    const holder = store.findUserById(d.holderId);
    if (holder && holder.phoneHash === d.numberHash) holder.phoneDisputed = true; // auto-connect via this number pauses
    await store.save();
  } else {
    throw new ApiError(400, 'bad_action', 'action must be defend or release');
  }
  sendJson(res, 200, { dispute: disputeView(d, user) });
}

/* ---- v7.1b: number trust levels - WhatsApp verification (Level 2) ----
 * Flow: the user requests a one-time code bound to (user, claimed number);
 * the app opens a wa.me deep link to the official Call All WhatsApp number
 * with the code prefilled; the user sends it FROM the claimed number's
 * WhatsApp. An admin then confirms in the admin view: they enter the sender
 * number they saw in WhatsApp and the server matches code+number. Nothing
 * auto-completes - no fake verification. */
const WA_VERIFY_NUMBER = String(process.env.WA_VERIFY_NUMBER || '8801400724141').replace(/\D/g, '');
const WA_CODE_TTL_MS = 30 * 60 * 1000;
function isAdminUser(u) {
  const list = String(process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return !!u.email && list.includes(u.email.toLowerCase());
}
async function requireAdmin(req) {
  const { user } = await requireAuth(req);
  if (!isAdminUser(user)) throw new ApiError(403, 'not_admin', 'শুধুমাত্র অ্যাডমিনের জন্য');
  return user;
}
async function handleWaRequest(req, res) {
  const { user } = await requireAuth(req);
  if (!user.phone || !user.phoneHash) throw new ApiError(400, 'no_number', 'আগে প্রোফাইলে মোবাইল নম্বর বসান, তারপর যাচাই করুন');
  if ((user.numTrust || 0) >= 2) return sendJson(res, 200, { ok: true, alreadyVerified: true, numTrust: 2 });
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let suffix = ''; const bytes = require('crypto').randomBytes(6);
  for (let i = 0; i < 6; i++) suffix += alphabet[bytes[i] % alphabet.length];
  const code = 'CALLALL-' + suffix;
  const rec = { code, userId: user.id, numberHash: user.phoneHash, createdAt: Date.now(), expiresAt: Date.now() + WA_CODE_TTL_MS, state: 'pending' };
  await store.setWaCode(rec);
  const text = 'আমার Call All নম্বর যাচাই কোড: ' + code;
  sendJson(res, 200, { ok: true, code, expiresAt: rec.expiresAt, waNumber: WA_VERIFY_NUMBER, waLink: 'https://wa.me/' + WA_VERIFY_NUMBER + '?text=' + encodeURIComponent(text) });
}
async function handleWaStatus(req, res) {
  const { user } = await requireAuth(req);
  const pending = store.waCodeForUser(user.id);
  sendJson(res, 200, { numTrust: user.numTrust || 0, pending: pending ? { code: pending.code, expiresAt: pending.expiresAt } : null });
}
async function handleWaAdminList(req, res) {
  await requireAdmin(req);
  const now = Date.now();
  const list = store.pendingWaCodes().map(c => {
    const u = store.findUserById(c.userId);
    return { code: c.code, userName: u ? u.name : '', userNumId: u && typeof u.numId === 'number' ? u.numId : null, numberLast4: u && u.phone ? u.phone.slice(-4) : '', expiresAt: c.expiresAt, expired: c.expiresAt <= now };
  });
  sendJson(res, 200, { pending: list });
}
/* ---- v7.8.2: admin master service switch ----
 * POST /api/admin/service {off:true|false} — admin only (requireAdmin
 * throws 403 for everyone else). Turning OFF sets the persisted flag and
 * kills every session at once; accounts/data are never deleted. While
 * OFF, /api/config reports serviceOff:true and login/register refuse
 * with 'service_off' (admin login stays open so it can be re-enabled). */
async function handleAdminService(req, res) {
  await requireAdmin(req);
  const b = await readBody(req);
  const off = !!(b && b.off);
  await store.setServiceOff(off);
  sendJson(res, 200, { ok: true, serviceOff: store.serviceOff(), sessionsActive: store.data.sessions.length });
}

async function handleWaAdminConfirm(req, res) {
  await requireAdmin(req);
  const b = await readBody(req);
  const code = String(b.code || '').trim().toUpperCase();
  const rec = store.findWaCode(code);
  if (!rec || rec.state !== 'pending') throw new ApiError(404, 'code_not_found', 'কোডটি পাওয়া যায়নি বা ইতিমধ্যে ব্যবহৃত হয়েছে');
  if (rec.expiresAt <= Date.now()) { rec.state = 'expired'; await store.save(); throw new ApiError(400, 'code_expired', 'কোডটির মেয়াদ শেষ (৩০ মিনিট) — ব্যবহারকারীকে নতুন কোড নিতে বলুন'); }
  const canon = auth.canonPhone(String(b.senderPhone || ''));
  if (!canon || auth.phoneHash(canon) !== rec.numberHash) {
    throw new ApiError(400, 'number_mismatch', 'প্রেরকের নম্বরটি দাবি করা নম্বরের সঙ্গে মেলেনি — যাচাই হয়নি');
  }
  const target = store.findUserById(rec.userId);
  if (!target || target.phoneHash !== rec.numberHash) throw new ApiError(400, 'number_changed', 'ব্যবহারকারী এর মধ্যে নম্বর বদলে ফেলেছেন — যাচাই বাতিল');
  target.numTrust = 2;
  rec.state = 'used'; rec.confirmedAt = Date.now();
  await store.save();
  sendJson(res, 200, { ok: true, user: directoryUser(target) });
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

/* v7.13 (IB-44): log out from ALL devices — kills every session of the
 * account and closes all its live sockets, so other devices are signed
 * out immediately (their next request gets 401). The caller's own token
 * is included, so the caller is logged out too and must sign in again. */
async function handleLogoutAll(req, res) {
  const { user } = await requireAuth(req);
  const set = clients.get(user.id);
  if (set) for (const ws of set) { try { ws.close(4004, 'logout-all'); } catch (e) {} }
  await store.removeSessionsForUser(user.id);
  sendJson(res, 200, { ok: true });
}

/* v7.15 (IB-49): list the account's live sessions (devices) - the caller
 * sees only their own sessions, with the current one flagged. Expired
 * sessions are never listed. */
async function handleSessionsList(req, res) {
  const { user, token } = await requireAuth(req);
  const now = Date.now();
  const mine = store.sessionsForUser(user.id).filter(s => s.expiresAt > now);
  const cur = store.findSession(auth.tokenHash(token));
  sendJson(res, 200, { ok: true, sessions: mine.map(s => ({ id: s.id || ('hash:' + String(s.tokenHash || '').slice(0, 12)), device: s.device || 'অজানা ডিভাইস', createdAt: s.createdAt, expiresAt: s.expiresAt, current: !!(cur && cur.tokenHash === s.tokenHash) })) });
}

/* v7.15 (IB-49): log out ONE device - removes only that session of the
 * caller's own account; its live socket (if any) is closed too, so the
 * other device is signed out at once. The caller may log out their own
 * current device as well (then they must sign in again). */
async function handleLogoutDevice(req, res) {
  const { user } = await requireAuth(req);
  const b = await readBody(req);
  const sid = String((b && b.sessionId) || '').trim();
  if (!sid) throw new ApiError(400, 'bad_session', 'sessionId required');
  let target = null;
  if (sid.startsWith('hash:')) {
    const pfx = sid.slice(5);
    target = store.sessionsForUser(user.id).find(s => String(s.tokenHash || '').startsWith(pfx)) || null;
  } else {
    target = store.findSessionById(sid);
  }
  if (!target || target.userId !== user.id) throw new ApiError(404, 'session_not_found', 'ওই ডিভাইসের সেশন পাওয়া যায়নি');
  const set = clients.get(user.id);
  if (set) for (const ws of [...set]) { if (ws.sessHash && ws.sessHash === target.tokenHash) { try { ws.close(4004, 'logout-device'); } catch (e) {} } }
  if (target.id) await store.removeSessionById(target.id);
  else await store.removeSession(target.tokenHash);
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
  if (store.serviceOff() && !isAdminUser({ email })) throw new ApiError(503, 'service_off', 'সার্ভিস সাময়িক বন্ধ আছে'); // v7.8.2 master switch (admin exempt)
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
  const token = await issueSession(user, req, b);
  sendJson(res, 200, { token, user: publicUser(user, clients) });
}

/* v7.2: voice-message transcription, proxied through THIS server.
 * The Gemini API key lives ONLY in the server env (GEMINI_API_KEY) - no
 * client ever sees a key or is asked for one. If the env var is absent the
 * feature honestly reports itself off via /api/config (transcribe:false)
 * and this endpoint answers 503 not_configured.
 * A modest per-user daily cap (TRANSCRIBE_DAILY_CAP, default 30) keeps one
 * user from draining the shared free Gemini quota; the counter is in-memory
 * (like the login rate limiters above) and resets on restart. */
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
/* v7.6.3: every Gemini call is built from GEMINI_BASE_URL. Google
 * geo-blocks this service's region outright (HTTP 400 "User location is
 * not supported for the API use" on every call from here, while the same
 * key works from other locations), so production points GEMINI_BASE_URL
 * at the Oregon relay (callchat-gemini-relay), which forwards the call
 * verbatim and adds the key from its own env. When the base differs from
 * the Google default, requests also carry X-Relay-Secret (RELAY_SECRET
 * env) so the relay can reject strangers. Default stays Google direct. */
const GEMINI_BASE_URL = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
const GEMINI_VIA_RELAY = GEMINI_BASE_URL !== 'https://generativelanguage.googleapis.com';
function geminiHeaders() {
  const h = { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY };
  if (GEMINI_VIA_RELAY && process.env.RELAY_SECRET) h['X-Relay-Secret'] = process.env.RELAY_SECRET;
  return h;
}
/* ~90s ceiling per Gemini fetch: a sleeping relay's cold start must not
 * fail the call, but a hung upstream must not hang the request forever. */
async function geminiFetch(url, opts) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try { return await fetch(url, Object.assign({}, opts || {}, { signal: ctrl.signal })); }
  finally { clearTimeout(timer); }
}
/* v7.6 (Addition A): the current key's project is a "new user" project for
 * Google — gemini-2.5-flash / gemini-2.0-flash return 404 "no longer
 * available to new users" there, and open-ended discovery can surface
 * models that then fail. The parent verified LIVE (real key + real Bangla
 * audio → correct transcript) that exactly these models work:
 * gemini-3.5-transcribe (purpose-built; returns raw text, not JSON — the
 * parser in geminiTranscribe already handles that), gemini-flash-latest,
 * gemini-3.8-flash. So the allowlist below is authoritative: discovery may
 * only CONFIRM members of it, never add or reorder beyond it. */
const TRANSCRIBE_MODELS = ['gemini-3.5-transcribe', 'gemini-flash-latest', 'gemini-3.8-flash'];
const AI_CHAT_MODELS = ['gemini-flash-latest', 'gemini-3.8-flash'];
/* v7.6.2: the SAME key + same v1beta requests succeed from other origins
 * but every allowlist model lands in the not-found branch when the request
 * originates from the Render service — the API-version rollout for these
 * models evidently differs by origin. So every Gemini call now walks API
 * versions in this order per model before giving up on the model. */
const GEMINI_API_VERSIONS = ['v1', 'v1beta'];
function geminiNotFound(status, msg) {
  return status === 404 || /not found|not supported/i.test(msg || '');
}
function logGeminiFail(where, model, version, status, msg) {
  // Raw upstream truth in the server logs (status + first ~200 chars of the
  // upstream message) — user-facing Bangla errors stay as they are.
  console.error('[gemini] ' + where + ' model=' + model + ' api=' + version + ' HTTP ' + status + ': ' + String(msg || '').slice(0, 200));
}
let transcribeModelCache = null; // { at, models: [names] }
async function discoverTranscribeModels(key) {
  if (transcribeModelCache && Date.now() - transcribeModelCache.at < 3600e3) return transcribeModelCache.models;
  let lastErr = null;
  for (const version of GEMINI_API_VERSIONS) {
    let r;
    try {
      r = await geminiFetch(GEMINI_BASE_URL + '/' + version + '/models?key=' + encodeURIComponent(key), { headers: geminiHeaders() });
    } catch (e) { lastErr = e; logGeminiFail('models-list', '-', version, 0, e && e.message); continue; }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      let hint = '';
      let rawMsg = '';
      try {
        const ej = await r.json();
        rawMsg = (ej.error && ej.error.message) || '';
        const reason = (ej.error && ej.error.details && ej.error.details[0] && ej.error.details[0].reason) || (ej.error && ej.error.status) || '';
        if (reason) hint = ' [' + String(reason).slice(0, 60) + ']';
      } catch (e) { /* body unreadable — status alone is enough */ }
      logGeminiFail('models-list', '-', version, r.status, rawMsg);
      lastErr = new ApiError(502, 'upstream_config', 'সার্ভারের Gemini কনফিগারেশনে সমস্যা হয়েছে (HTTP ' + r.status + hint + ') — অ্যাডমিনকে জানান');
      continue; // the other API version may still answer for this origin
    }
    if (!r.ok) { logGeminiFail('models-list', '-', version, r.status, ''); lastErr = new Error('models list HTTP ' + r.status); continue; }
    const j = await r.json();
    const usable = (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => n.startsWith('gemini'));
    // Intersect with the allowlist, preserving allowlist order. Discovery can
    // never promote a model that is unusable for this key's project; an empty
    // intersection returns [] and callers fall back to the allowlist itself.
    const models = TRANSCRIBE_MODELS.filter((m) => usable.includes(m));
    if (models.length) transcribeModelCache = { at: Date.now(), models };
    return models;
  }
  if (lastErr) throw lastErr;
  return [];
}
const TRANSCRIBE_DAILY_CAP = parseInt(process.env.TRANSCRIBE_DAILY_CAP || '30', 10);
const TRANSCRIBE_MAX_AUDIO = 5 * 1024 * 1024; // decoded audio bytes
const transcribeHits = new Map(); // userId -> { day: 'YYYY-MM-DD', count }
function transcribeConfigured() { return !!GEMINI_API_KEY; }
async function geminiTranscribe(b64, mime) {
  const prompt = 'Transcribe the attached audio verbatim, exactly as spoken, in its original language and script. Detect the spoken language. Reply with ONLY a JSON object in this exact shape: {"text": "<the verbatim transcript>", "lang": "<language code, e.g. bn or en>"}. If the audio contains no speech, use an empty text string.';
  let models = TRANSCRIBE_MODELS;
  try { const found = await discoverTranscribeModels(GEMINI_API_KEY); if (found && found.length) models = found; }
  catch (e) { /* v7.6: discovery must never be fatal — for this key's project the
                 models-list call itself can fail (FAILED_PRECONDITION) while
                 generateContent works fine. Always fall back to the allowlist. */ }
  let lastStatus = 0;
  for (const model of models) {
    for (const version of GEMINI_API_VERSIONS) {
      let r;
      try {
        r = await geminiFetch(GEMINI_BASE_URL + '/' + version + '/models/' + model + ':generateContent', {
          method: 'POST',
          headers: geminiHeaders(),
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b64 } }] }], generationConfig: { temperature: 0, maxOutputTokens: 2048 } })
        });
      } catch (e) { throw new ApiError(502, 'upstream', 'ট্রান্সক্রিপশন সেবায় পৌঁছানো যায়নি'); }
      let data = {}; try { data = await r.json(); } catch (e) {}
      if (r.ok) {
        const cand = (data.candidates || [])[0];
        const parts = (cand && cand.content && cand.content.parts) || [];
        const raw = parts.map(p => p.text || '').join('').trim();
        let text = raw, lang = '';
        try {
          const j = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
          if (j && typeof j.text === 'string') { text = j.text.trim(); lang = String(j.lang || '').slice(0, 12); }
        } catch (e) { /* not JSON - treat the raw reply as the transcript */ }
        return { text, lang };
      }
      lastStatus = r.status;
      const msg = (data.error && data.error.message) || '';
      logGeminiFail('transcribe', model, version, r.status, msg);
      // Quota is a hard stop: do NOT burn the remaining models on a 429.
      if (r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) throw new ApiError(429, 'quota', 'আজকের ফ্রি ট্রান্সক্রিপশন সীমা শেষ');
      if (geminiNotFound(r.status, msg)) continue; // model unavailable on this API version - try the next version, then the next model
      if (r.status === 400) throw new ApiError(400, 'bad_audio', 'এই অডিওটি ট্রান্সক্রিপশন সেবা নিতে পারেনি');
      throw new ApiError(502, 'upstream', 'ট্রান্সক্রিপশন সেবায় সমস্যা হয়েছে (HTTP ' + r.status + ')');
    }
  }
  throw new ApiError(502, 'upstream', 'কোনো ট্রান্সক্রিপশন মডেল পাওয়া যায়নি (HTTP ' + lastStatus + ', চেষ্টা করা মডেল: ' + models.join(', ') + ')');
}
async function handleTranscribe(req, res) {
  const { user } = await requireAuth(req);
  if (!transcribeConfigured()) throw new ApiError(503, 'not_configured', 'এই সেবাটি এখনো চালু হয়নি');
  const b = await readBody(req, 8 * 1024 * 1024); // base64 of a 5MB clip is ~6.7MB of JSON
  const audio = typeof b.audio === 'string' ? b.audio : '';
  const mime = typeof b.mime === 'string' ? b.mime : '';
  if (!audio || !/^audio\/[a-z0-9.+-]+$/i.test(mime)) throw new ApiError(400, 'bad_audio', 'audio (base64) ও mime (audio/...) পাঠাতে হবে');
  const buf = Buffer.from(audio, 'base64');
  if (!buf.length) throw new ApiError(400, 'bad_audio', 'অডিও খালি');
  if (buf.length > TRANSCRIBE_MAX_AUDIO) throw new ApiError(413, 'audio_too_large', 'ভয়েস মেসেজটি বড় — ৫MB-এর নিচের ভয়েস ট্রান্সক্রাইব করা যাবে');
  const day = new Date().toISOString().slice(0, 10);
  const rec = transcribeHits.get(user.id);
  const used = rec && rec.day === day ? rec.count : 0;
  if (used >= TRANSCRIBE_DAILY_CAP) throw new ApiError(429, 'daily_cap', 'আজকের ফ্রি ট্রান্সক্রিপশন সীমা শেষ');
  const out = await geminiTranscribe(audio, mime);
  transcribeHits.set(user.id, { day, count: used + 1 });
  sendJson(res, 200, { text: out.text, lang: out.lang });
}

/* v7.6: AI Assistant chat, proxied through THIS server (owner order
 * 2026-12-06 11:15 — customers must never be asked for their own API key;
 * same decision as transcription). The Gemini key lives ONLY in the server
 * env (GEMINI_API_KEY), read at runtime. No key -> /api/config reports
 * aiChat:false and this endpoint answers 503 with an honest "AI সেবা এখন
 * বন্ধ আছে" — never a fake answer. Per-user daily cap (AI_CHAT_DAILY_CAP,
 * default 30) mirrors the transcribe cap. */
const AI_CHAT_DAILY_CAP = parseInt(process.env.AI_CHAT_DAILY_CAP || '30', 10);
const AI_CHAT_MAX_MSGS = 20;
const AI_CHAT_MAX_CHARS = 4000;
const aiChatHits = new Map(); // userId -> { day: 'YYYY-MM-DD', count }
function aiChatConfigured() { return !!GEMINI_API_KEY; }
async function geminiAiChat(messages, system) {
  let models = AI_CHAT_MODELS;
  try {
    const found = await discoverTranscribeModels(GEMINI_API_KEY);
    if (found && found.length) {
      const usable = AI_CHAT_MODELS.filter((m) => found.includes(m));
      if (usable.length) models = usable;
    }
  } catch (e) { /* discovery is advisory only — the allowlist order stands */ }
  const contents = messages.map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text }] }));
  const body = { contents, generationConfig: { temperature: 0.7, maxOutputTokens: 1024 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  let lastStatus = 0;
  for (const model of models) {
    for (const version of GEMINI_API_VERSIONS) {
      let r;
      try {
        r = await geminiFetch(GEMINI_BASE_URL + '/' + version + '/models/' + model + ':generateContent', {
          method: 'POST',
          headers: geminiHeaders(),
          body: JSON.stringify(body)
        });
      } catch (e) { throw new ApiError(502, 'upstream', 'AI সেবায় পৌঁছানো যায়নি'); }
      let data = {}; try { data = await r.json(); } catch (e) {}
      if (r.ok) {
        const cand = (data.candidates || [])[0];
        const parts = (cand && cand.content && cand.content.parts) || [];
        const text = parts.map(p => p.text || '').join('').trim();
        if (text) return text;
        throw new ApiError(502, 'empty', 'AI কোনো উত্তর দেয়নি — আবার চেষ্টা করুন');
      }
      lastStatus = r.status;
      const msg = (data.error && data.error.message) || '';
      logGeminiFail('ai-chat', model, version, r.status, msg);
      if (r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) throw new ApiError(429, 'quota', 'আজকের ফ্রি AI সীমা শেষ — আগামীকাল আবার চেষ্টা করুন');
      if (geminiNotFound(r.status, msg)) continue; // model unavailable on this API version — try the next version, then the next model
      if (r.status === 400) throw new ApiError(400, 'bad_request', 'AI এই প্রশ্নটি নিতে পারেনি');
      throw new ApiError(502, 'upstream', 'AI সেবায় সমস্যা হয়েছে (HTTP ' + r.status + ')');
    }
  }
  throw new ApiError(502, 'upstream', 'কোনো AI মডেল পাওয়া যায়নি (HTTP ' + lastStatus + ')');
}
async function handleAiChat(req, res) {
  const { user } = await requireAuth(req);
  if (!aiChatConfigured()) throw new ApiError(503, 'not_configured', 'AI সেবা এখন বন্ধ আছে');
  const b = await readBody(req, 256 * 1024);
  let messages = [];
  if (Array.isArray(b.messages)) {
    messages = b.messages
      .filter((m) => m && typeof m === 'object')
      .map((m) => {
        const text = typeof m.text === 'string' ? m.text : (typeof m.content === 'string' ? m.content : '');
        const role = (m.role === 'model' || m.role === 'assistant') ? 'model' : 'user';
        return { role, text: text.slice(0, AI_CHAT_MAX_CHARS) };
      })
      .filter((m) => m.text.trim());
  } else if (typeof b.prompt === 'string' && b.prompt.trim()) {
    messages = [{ role: 'user', text: b.prompt.slice(0, AI_CHAT_MAX_CHARS) }];
  }
  messages = messages.slice(-AI_CHAT_MAX_MSGS);
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    throw new ApiError(400, 'bad_messages', 'messages পাঠাতে হবে — শেষটি ব্যবহারকারীর প্রশ্ন');
  }
  const system = typeof b.system === 'string' ? b.system.slice(0, 1000) : '';
  const day = new Date().toISOString().slice(0, 10);
  const rec = aiChatHits.get(user.id);
  const used = rec && rec.day === day ? rec.count : 0;
  if (used >= AI_CHAT_DAILY_CAP) throw new ApiError(429, 'daily_cap', 'আজকের ফ্রি AI সীমা শেষ — আগামীকাল আবার চেষ্টা করুন');
  const text = await geminiAiChat(messages, system);
  aiChatHits.set(user.id, { day, count: used + 1 });
  sendJson(res, 200, { text });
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
    if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, users: store.data.users.length, uptime: Math.round(process.uptime()), emailService: mailer.configured(), version: '7.142' });
    if (req.method === 'GET' && url.pathname === '/api/config') return sendJson(res, 200, {
      emailService: mailer.configured(),                       // any email transport configured
      resetActive: mailer.configured(),                        // forgot-password reset can actually send
      otpActive: signupOtpActive(),                            // signup verification OTP (built, OFF by default)
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',      // '' -> client hides the Google button
      transcribe: transcribeConfigured(),                      // v7.2: '' key -> client shows "not live yet" state
      aiChat: aiChatConfigured(),                              // v7.6: server-proxied AI Assistant (same env key) — false -> client keeps honest off state
      numbersEnabled: process.env.NUMBERS_ENABLED !== '0',     // v7.5: phone-number features (default ON; SIM entry paths)
      apkLatest: process.env.APK_LATEST || '1.9',              // v7.4: newest published APK — single source for the update banner
      serviceOff: store.serviceOff(),                          // v7.8.2: admin master switch — clients show the "service off" screen
      version: '7.142'
    });
    if (req.method === 'GET' && url.pathname === '/api/ice') { const ice = await getIceServers(); return sendJson(res, 200, ice); }
    if (req.method === 'GET' && url.pathname === '/api/websearch') return await handleWebSearch(req, res, url);
    if (req.method === 'POST' && url.pathname === '/api/register') return await handleRegister(req, res);
    if (req.method === 'POST' && url.pathname === '/api/login') return await handleLogin(req, res);
    if (req.method === 'POST' && url.pathname === '/api/otp/request') return await handleOtpRequest(req, res);
    if (req.method === 'POST' && url.pathname === '/api/password/forgot') return await handleForgot(req, res);
    if (req.method === 'POST' && url.pathname === '/api/password/reset') return await handleReset(req, res);
    if (req.method === 'POST' && url.pathname === '/api/profile/username') return await handleSetUsername(req, res);
    if (req.method === 'POST' && url.pathname === '/api/profile/email') return await handleSetEmail(req, res);
    if (req.method === 'POST' && url.pathname === '/api/profile/phone') return await handleSetPhone(req, res);
    if (req.method === 'GET' && url.pathname === '/api/lookup') return await handleLookup(req, res, url);
    if (req.method === 'POST' && url.pathname === '/api/lookup/batch') return await handleLookupBatch(req, res);
    if (req.method === 'POST' && url.pathname === '/api/invites') return await handleInvitesCreate(req, res);
    if (req.method === 'GET' && url.pathname === '/api/invites/incoming') return await handleInvitesIncoming(req, res);
    if (req.method === 'POST' && url.pathname === '/api/invites/respond') return await handleInvitesRespond(req, res);
    if (req.method === 'GET' && url.pathname === '/api/invites/accepted') return await handleInvitesAccepted(req, res);
    if (req.method === 'POST' && url.pathname === '/api/invites/ack') return await handleInvitesAck(req, res);
    if (req.method === 'POST' && url.pathname === '/api/pending-adds') return await handlePendingAdd(req, res);
    if (req.method === 'GET' && url.pathname === '/api/pending-adds') return await handlePendingList(req, res);
    if (req.method === 'DELETE' && url.pathname === '/api/pending-adds') return await handlePendingDelete(req, res);
    if (req.method === 'GET' && url.pathname === '/api/connections') return await handleConnectionsList(req, res);
    if (req.method === 'POST' && url.pathname === '/api/connections/seen') return await handleConnectionsSeen(req, res);
    if (req.method === 'POST' && url.pathname === '/api/connections/remove') return await handleConnectionsRemove(req, res);
    if (req.method === 'POST' && url.pathname === '/api/disputes') return await handleDisputeFile(req, res);
    if (req.method === 'GET' && url.pathname === '/api/disputes/mine') return await handleDisputeMine(req, res);
    if (req.method === 'POST' && url.pathname === '/api/disputes/respond') return await handleDisputeRespond(req, res);
    if (req.method === 'POST' && url.pathname === '/api/verify/wa/request') return await handleWaRequest(req, res);
    if (req.method === 'GET' && url.pathname === '/api/verify/wa/status') return await handleWaStatus(req, res);
    if (req.method === 'GET' && url.pathname === '/api/admin/wa-pending') return await handleWaAdminList(req, res);
    if (req.method === 'POST' && url.pathname === '/api/admin/wa-confirm') return await handleWaAdminConfirm(req, res);
    if (req.method === 'POST' && url.pathname === '/api/admin/service') return await handleAdminService(req, res);
    if (req.method === 'DELETE' && url.pathname === '/api/account') return await handleDeleteAccount(req, res);
    if (req.method === 'POST' && url.pathname === '/api/auth/google') return await handleGoogle(req, res);
    if (req.method === 'POST' && url.pathname === '/api/transcribe') return await handleTranscribe(req, res);
    if (req.method === 'POST' && url.pathname === '/api/ai-chat') return await handleAiChat(req, res);
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const t = bearer(req); if (t) await store.removeSession(auth.tokenHash(t));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout-all') return await handleLogoutAll(req, res);
    if (req.method === 'GET' && url.pathname === '/api/sessions') return await handleSessionsList(req, res);
    if (req.method === 'POST' && url.pathname === '/api/logout-device') return await handleLogoutDevice(req, res);
    if (req.method === 'GET' && url.pathname === '/api/me') {
      const { user } = await requireAuth(req);
      // Self view additionally carries the account's own full phone (v7.1
      // profile screen) - publicUser for OTHER users never includes it.
      return sendJson(res, 200, { user: Object.assign(publicUser(user, clients), { phone: user.phone || '', phoneDisputed: !!user.phoneDisputed, isAdmin: isAdminUser(user) }) });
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
      // v7.16 (IB-54, CC-MSG-002): enrich each message with from/to contact
      // info (client key scheme 'u:username') so another device can merge
      // this history into its local chats. Messages carry only user ids.
      const msgs = store.historyFor(user.id, 500).map(m => {
        const from = store.findUserById(m.fromId);
        const to = store.findUserById(m.toId);
        return Object.assign({}, m, {
          from: from ? contactInfo(from) : null,
          to: to ? contactInfo(to) : null
        });
      });
      return sendJson(res, 200, { messages: msgs });
    }
    if (await reels.handle(req, res, url)) return;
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
  ws.sessHash = auth.tokenHash(token); // v7.15 (IB-49): per-device logout closes only this session's sockets
  // v7.4 session takeover: the newest session wins, instantly and silently.
  // The client sends a per-page-load session id (sid): sockets sharing the
  // new socket's sid are the same page's own purpose sockets (calls +
  // messages) and coexist; every OTHER live socket for this account — a
  // zombie left by the pre-update app process, another device, another
  // tab — is closed with 4001 'replaced'. Legacy clients without a sid
  // replace everything, as specified. No warning, no countdown, no fight:
  // the new socket is accepted immediately below.
  ws.sid74 = url.searchParams.get('sid') || '';
  if (!clients.has(user.id)) clients.set(user.id, new Set());
  // v7.6.1: loser cooldown. If a DIFFERENT sid currently holds live sockets
  // and THIS sid lost a takeover within REPLACE_GRACE_MS, this socket is a
  // flapping loser retrying — turn it away with 4001 without touching the
  // winner. A same-sid socket is never blocked (same page's purpose sockets
  // and reconnects), and with no live holder anyone may win immediately.
  if (ws.sid74 && clients.get(user.id).size) {
    let holderSid = '';
    for (const s of clients.get(user.id)) { if (s.sid74 && s.sid74 !== ws.sid74) { holderSid = s.sid74; break; } }
    if (holderSid) {
      const losers = sessLosers76.get(user.id);
      const lostAt = losers ? losers.get(ws.sid74) || 0 : 0;
      if (lostAt && Date.now() - lostAt < REPLACE_GRACE_MS) {
        losers.set(ws.sid74, Date.now());
        try { ws.close(4001, 'replaced'); } catch (e) {}
        return;
      }
    }
  }
  for (const old of [...clients.get(user.id)]) {
    if (!ws.sid74 || old.sid74 !== ws.sid74) {
      try { old.close(4001, 'replaced'); } catch (e) {}
      clients.get(user.id).delete(old);
      if (old.sid74) { // remember the loser so its retries cannot flip back
        if (!sessLosers76.has(user.id)) sessLosers76.set(user.id, new Map());
        sessLosers76.get(user.id).set(old.sid74, Date.now());
      }
    }
  }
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
module.exports = { server, store, reels };
