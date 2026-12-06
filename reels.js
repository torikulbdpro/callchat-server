'use strict';
/*
 * Call All — Reels server module (v7.8).
 *
 * Owner design (2026-12-06 11:25): the Shorts/Reels tab must not show demo
 * placeholders. The feed is REAL, from two sources:
 *   (a) USER UPLOADS — any logged-in user can upload a reel (video <= 50MB +
 *       caption); one user's reel appears in everyone's feed.
 *   (b) SEEDED library — so the feed is never empty. Seeds come ONLY from
 *       Cinema 2.0's rights-verified pipeline: archive.org items that pass
 *       the same rights gate (licenseurl-based PD/CC0/CC BY/CC BY-SA, or
 *       membership of the verified public-domain Prelinger collection;
 *       NC/ND excluded, unverified items never served). No fake/demo videos.
 * Mixing rule (owner): user reels dominate — in every block of 5 feed slots
 * at least 4 are user reels while both sources last; seeds fill the gaps.
 * PHASE-OUT: once the pool of active user reels reaches REELS_SEED_PHASEOUT
 * (50), seeds stop appearing entirely — the feed becomes 100% user content.
 *
 * Endpoints (all JSON, auth = the server's Bearer session):
 *   POST   /api/reels            upload (auth) {video: base64, mime, caption}
 *   GET    /api/reels/feed       feed (auth) ?offset=&limit= -> {items,total,nextOffset,userCount,seedCount,seedsActive}
 *   DELETE /api/reels/:id        delete own reel (auth, owner only)
 *   GET    /api/reels/media/:f   uploaded media file (public — feed content)
 *
 * STORAGE: metadata lives in <DATA_DIR>/reels.json; media bytes go through
 * the storage adapter below (local disk today: <DATA_DIR>/reels-media/).
 * PERSISTENCE CAVEAT (honest): on the free Render plan this disk is wiped on
 * restart/redeploy — exactly like the main account DB today — so uploaded
 * reels can disappear until a persistent disk / object storage is attached.
 * The adapter (save/remove/readPath/urlFor) is the single swap point for
 * S3/Cloudinary/a persistent disk later; nothing else needs to change.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REELS_SEED_PHASEOUT = 50;           // owner rule: at 50 user reels, seeds stop
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // owner rule: uploads <= 50MB
const MAX_BODY_BYTES = 75 * 1024 * 1024;  // base64 of 50MB is ~67MB of JSON
const SEED_TARGET = 40;                   // seeded library size kept in cache
const SEED_TTL_MS = 24 * 3600 * 1000;
const UPLOAD_WINDOW_MS = 10 * 60 * 1000;  // simple per-user upload rate limit
const UPLOAD_MAX_PER_WINDOW = 10;
const MIME_EXT = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
const EXT_MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

/* ---------- rights gate — mirrored from cinema2-module.js (same rules) --- */
function parseLicenseUrl(u) {
  if (!u) return null;
  const s = String(u).toLowerCase();
  if (s.indexOf('creativecommons.org') < 0 && s.indexOf('publicdomain') < 0) return null;
  const verM = s.match(/\/(\d+\.\d+)\/?($|\?|#)/); const ver = verM ? verM[1] : '';
  if (s.indexOf('/publicdomain/mark/') >= 0 || s.indexOf('/licenses/publicdomain/') >= 0 || /creativecommons\.org\/publicdomain\/?($|\?|#)/.test(s)) {
    return { type: 'pd', name: 'Public Domain', compatible: true };
  }
  if (s.indexOf('/publicdomain/zero/') >= 0 || s.indexOf('/licenses/zero/') >= 0) {
    return { type: 'cc0', name: 'CC0' + (ver ? ' ' + ver : ''), compatible: true };
  }
  const m = s.match(/\/licenses\/(by(?:-[a-z]+)?)\//);
  if (m) {
    const kind = m[1];
    const incompatible = (kind.indexOf('nc') >= 0 || /(^|-)nd($|-)/.test(kind));
    return { type: kind, name: 'CC ' + kind.toUpperCase().replace(/-/g, '-') + (ver ? ' ' + ver : ''), compatible: !incompatible };
  }
  if (s.indexOf('creativecommons.org') >= 0) return { type: 'cc-other', name: 'Creative Commons', compatible: false };
  return null;
}
const PD_COLLECTIONS = { prelinger: { type: 'pd', name: 'Public Domain — Prelinger Archives' } };
function rightsGate(licenseUrl, collections) {
  const lic = parseLicenseUrl(licenseUrl);
  if (lic && lic.compatible) return { verified: true, type: lic.type, name: lic.name };
  for (const c of (collections || [])) {
    const pd = PD_COLLECTIONS[String(c).toLowerCase()];
    if (pd) return { verified: true, type: pd.type, name: pd.name };
  }
  return { verified: false };
}
function parseLen(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 0 ? Math.round(v) : null;
  const s = String(v).trim(); if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) { const n = parseFloat(s); return n > 0 ? Math.round(n) : null; }
  const parts = s.split(':'); if (parts.length < 2 || parts.length > 3) return null;
  let sec = 0; for (const p of parts) { const n = parseFloat(p); if (isNaN(n)) return null; sec = sec * 60 + n; }
  return sec > 0 ? Math.round(sec) : null;
}

/* ---------- feed mixing — pure function, exported for QA ----------------- */
/* users/seeds: arrays already in display order (users newest-first).
 * Blocks of 5 slots: 4 user + 1 seed, repeating; whichever list runs out,
 * the other fills the rest. At >= REELS_SEED_PHASEOUT user reels, seeds
 * are excluded completely (owner phase-out rule). */
function mixFeed(users, seeds) {
  if (users.length >= REELS_SEED_PHASEOUT) return users.slice();
  const out = []; let ui = 0, si = 0;
  while (ui < users.length || si < seeds.length) {
    for (let k = 0; k < 4 && ui < users.length; k++) out.push(users[ui++]);
    if (si < seeds.length) out.push(seeds[si++]);
    else while (ui < users.length) out.push(users[ui++]);
  }
  return out;
}

/* ---------- local-disk storage adapter ----------------------------------- */
class LocalDiskStorage {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  async save(name, buffer) { await fs.promises.writeFile(path.join(this.dir, name), buffer); }
  async remove(name) { try { await fs.promises.unlink(path.join(this.dir, name)); } catch (e) { /* already gone */ } }
  pathFor(name) {
    const base = path.basename(String(name || ''));
    if (!/^[A-Za-z0-9._-]+$/.test(base)) return null;
    return path.join(this.dir, base);
  }
  urlFor(name) { return '/api/reels/media/' + encodeURIComponent(name); }
}

function sniffOk(buf, mime) {
  if (!buf || buf.length < 12) return false;
  if (mime === 'video/webm') return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  // mp4 / quicktime: bytes 4..8 == 'ftyp'
  return buf.toString('ascii', 4, 8) === 'ftyp';
}

function createReels(deps) {
  const dataDir = deps.dataDir;
  const requireAuth = deps.requireAuth;
  const sendJson = deps.sendJson;
  const ApiError = deps.ApiError;
  const findUserById = deps.findUserById;
  const metaFile = path.join(dataDir, 'reels.json');
  const seedsFile = path.join(dataDir, 'reels-seeds.json');
  const storage = deps.storage || new LocalDiskStorage(path.join(dataDir, 'reels-media'));

  /* ----- metadata store (own file, atomic writes, serialized) ----- */
  let data = { reels: [] };
  try {
    if (fs.existsSync(metaFile)) {
      const parsed = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      if (parsed && Array.isArray(parsed.reels)) data = parsed;
    }
  } catch (e) { /* corrupt -> start empty rather than crash */ data = { reels: [] }; }
  let chain = Promise.resolve();
  function save() {
    const snapshot = JSON.stringify(data);
    chain = chain.then(async () => {
      const tmp = metaFile + '.tmp';
      await fs.promises.writeFile(tmp, snapshot);
      await fs.promises.rename(tmp, metaFile);
    }).catch(err => console.error('[reels] save failed:', err.message));
    return chain;
  }

  /* ----- seeded library (Cinema 2.0 rights gate, archive.org) ----- */
  let seeds = [];
  let seedsAt = 0;
  let seedFetchInFlight = false;
  try {
    if (fs.existsSync(seedsFile)) {
      const cached = JSON.parse(fs.readFileSync(seedsFile, 'utf8'));
      if (cached && Array.isArray(cached.seeds)) { seeds = cached.seeds; seedsAt = cached.at || 0; }
    }
  } catch (e) { seeds = []; seedsAt = 0; }

  async function fetchJson(url) {
    const r = await fetch(url, { headers: { 'User-Agent': 'CallAll-Reels/7.8 (rights-verified seed catalog)' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  /* Pick a shorts-friendly file from an IA item's file list: mp4/m4v,
   * smallest first, prefer <= 720p and <= 300s when lengths are known. */
  function pickSeedFile(files, identifier) {
    const vids = [];
    for (const f of (files || [])) {
      if (!f || !f.name) continue;
      const lower = String(f.name).toLowerCase();
      const fmt = String(f.format || '');
      /* mp4/m4v only — Ogg/Theora does not reliably play in Android WebView. */
      const isVideo = (fmt === 'h.264' || fmt === 'MPEG4') || /\.(mp4|m4v)$/.test(lower);
      if (!isVideo || fmt === 'Ogg Video' || lower.indexOf('_sample') >= 0 || fmt === 'Thumbnail') continue;
      const size = (f.size != null && !isNaN(Number(f.size))) ? Number(f.size) : null;
      const height = (f.height != null && !isNaN(Number(f.height))) ? Number(f.height) : null;
      const len = parseLen(f.length);
      vids.push({
        url: 'https://archive.org/download/' + encodeURIComponent(identifier) + '/' + String(f.name).split('/').map(encodeURIComponent).join('/'),
        size, height, len
      });
    }
    if (!vids.length) return null;
    const short = vids.filter(v => v.len != null && v.len <= 300);
    const pool = short.length ? short : vids;
    pool.sort((a, b) => (a.size || 0) - (b.size || 0));
    return pool[0];
  }
  async function refreshSeeds() {
    if (seedFetchInFlight || process.env.REELS_SEEDS_OFF === '1') return;
    seedFetchInFlight = true;
    try {
      const q = '(licenseurl:* OR collection:prelinger) AND mediatype:movies';
      const fields = ['identifier', 'title', 'licenseurl', 'collection', 'runtime', 'downloads', 'creator'].join(',');
      const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) +
        '&fl[]=' + fields.split(',').join('&fl[]=') + '&rows=200&page=1&sort[]=downloads+desc&output=json';
      const j = await fetchJson(url);
      const docs = (j && j.response && j.response.docs) || [];
      const candidates = [];
      for (const d of docs) {
        if (!d || !d.identifier) continue;
        const cols = Array.isArray(d.collection) ? d.collection : (d.collection ? [d.collection] : []);
        const g = rightsGate(d.licenseurl, cols);
        if (!g.verified) continue; // the gate: unverified/NC/ND never enters the pool
        candidates.push({ d, g });
        if (candidates.length >= SEED_TARGET * 2) break;
      }
      /* Shorts feed: prefer genuinely short clips — sort verified candidates
       * by catalog runtime ascending (unknown runtime last) before fetching
       * file lists, so the <=300s pool fills the library first. */
      candidates.sort((a, b) => {
        const la = parseLen(a.d.runtime), lb = parseLen(b.d.runtime);
        if (la == null && lb == null) return 0;
        if (la == null) return 1;
        if (lb == null) return -1;
        return la - lb;
      });
      const built = [];
      let idx = 0;
      async function worker() {
        while (idx < candidates.length && built.length < SEED_TARGET) {
          const { d, g } = candidates[idx++];
          try {
            const meta = await fetchJson('https://archive.org/metadata/' + encodeURIComponent(d.identifier));
            const pick = pickSeedFile(meta && meta.files, d.identifier);
            if (!pick) continue;
            built.push({
              id: 'seed:' + d.identifier,
              kind: 'seed',
              title: String(d.title || d.identifier).slice(0, 140),
              caption: String(d.title || '').slice(0, 140),
              src: pick.url,
              poster: 'https://archive.org/services/img/' + encodeURIComponent(d.identifier),
              by: 'Call All লাইব্রেরি',
              username: '',
              mine: false,
              ts: 0,
              likes: 0,
              durationSec: pick.len,
              source: 'archive.org',
              sourceUrl: 'https://archive.org/details/' + encodeURIComponent(d.identifier),
              license: g.name,
              licenseType: g.type
            });
          } catch (e) { /* skip this item; never fabricate a replacement */ }
        }
      }
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (built.length) {
        seeds = built.slice(0, SEED_TARGET); seedsAt = Date.now();
        try { await fs.promises.writeFile(seedsFile, JSON.stringify({ at: seedsAt, seeds })); } catch (e) {}
        console.log('[reels] seed catalog refreshed:', built.length, 'verified items');
      }
    } catch (e) {
      console.error('[reels] seed refresh failed:', e.message);
    } finally { seedFetchInFlight = false; }
  }
  function currentSeeds() {
    if (process.env.REELS_SEEDS_OFF === '1') return seeds;
    if (Date.now() - seedsAt > SEED_TTL_MS) refreshSeeds(); // lazy, non-blocking
    return seeds;
  }

  /* ----- helpers ----- */
  function publicReel(r, viewerId) {
    if (r.kind === 'seed') return r;
    const u = findUserById ? findUserById(r.userId) : null;
    return {
      id: r.id, kind: 'user',
      title: r.caption || '', caption: r.caption || '',
      src: storage.urlFor(r.file),
      by: u ? (u.name || u.username || 'Call All') : 'Call All',
      username: u ? (u.username || '') : '',
      mine: !!viewerId && r.userId === viewerId,
      ts: r.ts, likes: 0, size: r.size
    };
  }
  function readRawBody(req, maxBytes) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', c => {
        size += c.length;
        if (size > maxBytes) { reject(new ApiError(413, 'too_large', 'ভিডিওটি বড় — সর্বোচ্চ ৫০MB-এর ভিডিও আপলোড করা যাবে')); req.destroy(); }
        else chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }
  const uploadHits = new Map(); // userId -> [timestamps]

  /* ----- handlers ----- */
  async function handleUpload(req, res) {
    const { user } = await requireAuth(req);
    const now = Date.now();
    const hits = (uploadHits.get(user.id) || []).filter(t => now - t < UPLOAD_WINDOW_MS);
    if (hits.length >= UPLOAD_MAX_PER_WINDOW) throw new ApiError(429, 'rate_limited', 'অনেকগুলো আপলোড হয়ে গেছে — কিছুক্ষণ পরে আবার চেষ্টা করুন');
    const raw = await readRawBody(req, MAX_BODY_BYTES);
    let b; try { b = JSON.parse(raw.toString('utf8')); } catch (e) { throw new ApiError(400, 'bad_json', 'Invalid JSON body'); }
    const mime = typeof b.mime === 'string' ? b.mime.toLowerCase() : '';
    const ext = MIME_EXT[mime];
    if (!ext) throw new ApiError(400, 'bad_mime', 'শুধু MP4, WebM বা MOV ভিডিও আপলোড করা যাবে');
    if (typeof b.video !== 'string' || !b.video) throw new ApiError(400, 'bad_video', 'video (base64) পাঠাতে হবে');
    const buf = Buffer.from(b.video, 'base64');
    if (!buf.length) throw new ApiError(400, 'bad_video', 'ভিডিও খালি');
    if (buf.length > MAX_VIDEO_BYTES) throw new ApiError(413, 'too_large', 'ভিডিওটি বড় — সর্বোচ্চ ৫০MB-এর ভিডিও আপলোড করা যাবে');
    if (!sniffOk(buf, mime)) throw new ApiError(400, 'bad_video', 'ফাইলটি সঠিক ভিডিও নয়');
    const id = 'reel_' + crypto.randomBytes(9).toString('hex');
    const file = id + ext;
    await storage.save(file, buf);
    const rec = {
      id, userId: user.id,
      caption: String(b.caption || b.title || '').trim().slice(0, 140),
      file, mime, size: buf.length, ts: Date.now()
    };
    data.reels.push(rec);
    await save();
    hits.push(now); uploadHits.set(user.id, hits);
    return sendJson(res, 201, { ok: true, reel: publicReel(rec, user.id) });
  }

  async function handleFeed(req, res, url) {
    const { user } = await requireAuth(req);
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);
    const limit = Math.min(30, Math.max(1, parseInt(url.searchParams.get('limit') || '10', 10) || 10));
    const users = data.reels.slice().sort((a, b) => b.ts - a.ts).map(r => publicReel(r, user.id));
    const seedList = currentSeeds();
    const merged = mixFeed(users, seedList);
    const items = merged.slice(offset, offset + limit);
    const nextOffset = offset + items.length;
    return sendJson(res, 200, {
      ok: true, items,
      total: merged.length,
      nextOffset: nextOffset < merged.length ? nextOffset : null,
      userCount: users.length,
      seedCount: seedList.length,
      seedsActive: users.length < REELS_SEED_PHASEOUT
    });
  }

  async function handleDelete(req, res, id) {
    const { user } = await requireAuth(req);
    const rec = data.reels.find(r => r.id === id);
    if (!rec) throw new ApiError(404, 'not_found', 'Reel পাওয়া যায়নি');
    if (rec.userId !== user.id) throw new ApiError(403, 'not_owner', 'শুধু নিজের Reel মোছা যাবে');
    data.reels = data.reels.filter(r => r.id !== id);
    await save();
    await storage.remove(rec.file);
    return sendJson(res, 200, { ok: true });
  }

  async function handleMedia(req, res, name) {
    const p = storage.pathFor(name);
    if (!p) return sendJson(res, 400, { error: 'bad_name', message: 'Bad file name' });
    let st; try { st = await fs.promises.stat(p); } catch (e) { return sendJson(res, 404, { error: 'not_found', message: 'File not found' }); }
    const type = EXT_MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
        if (start <= end && start < st.size) {
          res.writeHead(206, { 'Content-Type': type, 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
          if (req.method === 'HEAD') return res.end();
          return fs.createReadStream(p, { start, end }).pipe(res);
        }
      }
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(p).pipe(res);
  }

  /* Router: returns true when the request belonged to reels. */
  async function handle(req, res, url) {
    const p = url.pathname;
    if (p === '/api/reels' && req.method === 'POST') { await handleUpload(req, res); return true; }
    if (p === '/api/reels/feed' && req.method === 'GET') { await handleFeed(req, res, url); return true; }
    if (p.startsWith('/api/reels/media/') && (req.method === 'GET' || req.method === 'HEAD')) { await handleMedia(req, res, decodeURIComponent(p.slice('/api/reels/media/'.length))); return true; }
    const dm = /^\/api\/reels\/(reel_[A-Za-z0-9_-]+)$/.exec(p);
    if (dm && req.method === 'DELETE') { await handleDelete(req, res, dm[1]); return true; }
    if (p === '/api/reels' || p.startsWith('/api/reels/')) throw new ApiError(404, 'not_found', 'Route not found');
    return false;
  }

  return {
    handle, mixFeed,
    REELS_SEED_PHASEOUT, MAX_VIDEO_BYTES,
    /* QA hooks */
    _setSeedsForTest(arr) { seeds = Array.isArray(arr) ? arr : []; seedsAt = Date.now(); },
    _getSeeds() { return seeds; },
    _count() { return data.reels.length; },
    _storage: storage
  };
}

module.exports = { createReels, mixFeed, rightsGate, parseLicenseUrl, REELS_SEED_PHASEOUT, MAX_VIDEO_BYTES, LocalDiskStorage };
