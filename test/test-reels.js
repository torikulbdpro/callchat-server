'use strict';
/*
 * Call All server — v7.8 Reels tests.
 * Owner rules under test (2026-12-06 11:25):
 *  - upload is auth-only; logged-out upload AND feed are refused (401);
 *  - a reel uploaded by A appears in B's feed (and A's, marked mine);
 *  - media is served (full + Range);
 *  - bad mime / fake video bytes are refused (400);
 *  - oversize (>50MB decoded) is refused (413) with the honest message;
 *  - delete is owner-only (403 for others), and a deleted reel leaves the
 *    feed and its media 404s;
 *  - mixing: with both sources present, every block of 5 slots holds
 *    exactly 4 user reels + 1 seed while both last;
 *  - phase-out: at REELS_SEED_PHASEOUT (50) active user reels the feed is
 *    100% user content and seedsActive=false;
 *  - pagination walks the whole merged feed and terminates (nextOffset null).
 * Seeds are injected via the QA hook (REELS_SEEDS_OFF=1 — no network), with
 * the same shape the rights-verified catalog builder produces.
 * Run: node test/test-reels.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18178;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test-reels-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '500';
process.env.REELS_SEEDS_OFF = '1';

const { server, reels } = require('../server');
const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
  if (!ok) process.exitCode = 1;
}
async function api(method, p, body, token) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, body: json };
}
async function register(email, name) {
  const r = await api('POST', '/api/register', { email, password: 'test-pass-123', name });
  if (r.status !== 201 && r.status !== 200) throw new Error('register ' + email + ' -> ' + r.status + ' ' + JSON.stringify(r.body));
  return r.body.token;
}
function tinyMp4(seedByte) {
  const buf = Buffer.alloc(96, seedByte || 7);
  Buffer.from([0, 0, 0, 24]).copy(buf, 0);
  buf.write('ftypisom', 4, 'ascii');
  return buf;
}
const tinyB64 = (n) => tinyMp4(n).toString('base64');
async function upload(token, caption, b64, mime) {
  return api('POST', '/api/reels', { video: b64 || tinyB64(7), mime: mime || 'video/mp4', caption: caption || 'টেস্ট রিল' }, token);
}
const fakeSeed = (i) => ({
  id: 'seed:prelinger_test_' + i, kind: 'seed', title: 'Seed ' + i, caption: 'Seed ' + i,
  src: 'https://archive.org/download/test_' + i + '/clip.mp4', poster: '', by: 'Call All লাইব্রেরি',
  username: '', mine: false, ts: 0, likes: 0, source: 'archive.org', license: 'Public Domain — Prelinger Archives', licenseType: 'pd'
});

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  try {
    /* --- logged-out blocks --- */
    let r = await upload(null);
    ck('logged-out upload refused', r.status === 401, 'got ' + r.status);
    r = await api('GET', '/api/reels/feed', null, null);
    ck('logged-out feed refused', r.status === 401, 'got ' + r.status);
    r = await api('DELETE', '/api/reels/reel_whatever', null, null);
    ck('logged-out delete refused', r.status === 401, 'got ' + r.status);

    const tokA = await register('reels-a@example.com', 'Reels A');
    const tokB = await register('reels-b@example.com', 'Reels B');
    ck('two accounts registered', !!tokA && !!tokB);

    /* --- upload + cross-account visibility --- */
    r = await upload(tokA, 'প্রথম রিল');
    ck('A upload accepted', r.status === 201 && r.body.reel && r.body.reel.id, 'got ' + r.status);
    const reel1 = r.body.reel;
    ck('upload response marks mine + serves via media path', reel1.mine === true && /^\/api\/reels\/media\//.test(reel1.src), reel1.src);

    r = await api('GET', '/api/reels/feed', null, tokB);
    const inB = (r.body.items || []).find(i => i.id === reel1.id);
    ck("A's reel appears in B's feed", r.status === 200 && !!inB && inB.mine === false && inB.by === 'Reels A');
    r = await api('GET', '/api/reels/feed', null, tokA);
    const inA = (r.body.items || []).find(i => i.id === reel1.id);
    ck("A's own feed marks it mine", !!inA && inA.mine === true);

    /* --- media serving --- */
    const full = await fetch(BASE + reel1.src);
    const fullBuf = Buffer.from(await full.arrayBuffer());
    ck('media GET 200 + exact bytes', full.status === 200 && fullBuf.equals(tinyMp4(7)), 'status ' + full.status + ' len ' + fullBuf.length);
    const part = await fetch(BASE + reel1.src, { headers: { Range: 'bytes=0-15' } });
    ck('media Range -> 206 + 16 bytes', part.status === 206 && (await part.arrayBuffer()).byteLength === 16, 'status ' + part.status);

    /* --- validation rejections --- */
    r = await upload(tokA, 'খারাপ টাইপ', tinyB64(7), 'video/avi');
    ck('bad mime refused 400', r.status === 400, 'got ' + r.status);
    r = await upload(tokA, 'ভুয়া ভিডিও', Buffer.alloc(96, 1).toString('base64'), 'video/mp4');
    ck('fake video bytes refused 400', r.status === 400, 'got ' + r.status);

    /* --- delete: owner-only --- */
    r = await upload(tokA, 'মোছার রিল');
    const reel2 = r.body.reel;
    r = await api('DELETE', '/api/reels/' + reel2.id, null, tokB);
    ck("B cannot delete A's reel (403)", r.status === 403, 'got ' + r.status);
    r = await api('DELETE', '/api/reels/' + reel2.id, null, tokA);
    ck('A deletes own reel (200)', r.status === 200, 'got ' + r.status);
    r = await api('GET', '/api/reels/feed', null, tokB);
    ck('deleted reel gone from feed', !(r.body.items || []).some(i => i.id === reel2.id));
    const gone = await fetch(BASE + reel2.src);
    ck('deleted reel media 404s', gone.status === 404, 'got ' + gone.status);

    /* --- mixing ratio: 8 user reels + 3 seeds --- */
    for (let i = 0; i < 7; i++) { const u = await upload(tokA, 'মিক্স রিল ' + i, tinyB64(10 + i)); if (u.status !== 201) throw new Error('mix upload ' + i + ' -> ' + u.status); }
    reels._setSeedsForTest([fakeSeed(1), fakeSeed(2), fakeSeed(3)]);
    r = await api('GET', '/api/reels/feed?limit=10', null, tokB);
    const kinds = (r.body.items || []).map(i => i.kind);
    ck('feed counts: 8 user + 3 seeds, seeds active',
      r.body.userCount === 8 && r.body.seedCount === 3 && r.body.seedsActive === true,
      'user=' + r.body.userCount + ' seed=' + r.body.seedCount);
    ck('mixing pattern: seed at slots 5 and 10 only',
      JSON.stringify(kinds) === JSON.stringify(['user', 'user', 'user', 'user', 'seed', 'user', 'user', 'user', 'user', 'seed']),
      kinds.join(','));

    /* --- oversize rejection --- */
    const big = Buffer.alloc(50 * 1024 * 1024 + 1024, 3);
    Buffer.from([0, 0, 0, 24]).copy(big, 0); big.write('ftypisom', 4, 'ascii');
    r = await upload(tokA, 'বড় রিল', big.toString('base64'));
    ck('oversize (>50MB) refused 413', r.status === 413, 'got ' + r.status);

    /* --- phase-out at 50 user reels --- */
    const extraTokens = [];
    for (let i = 0; i < 5; i++) extraTokens.push(await register('reels-x' + i + '@example.com', 'Reels X' + i));
    let need = 50 - 8, ti = 0;
    while (need > 0) {
      const u = await upload(extraTokens[ti % extraTokens.length], 'ফেজআউট রিল', tinyB64(20 + ti));
      if (u.status !== 201) throw new Error('phaseout upload -> ' + u.status + ' ' + JSON.stringify(u.body));
      need--; ti++;
    }
    r = await api('GET', '/api/reels/feed?limit=30', null, tokB);
    ck('phase-out: userCount=50, seedsActive=false',
      r.body.userCount === 50 && r.body.seedsActive === false, 'user=' + r.body.userCount);
    ck('phase-out: page 1 has zero seeds', (r.body.items || []).every(i => i.kind === 'user') && r.body.total === 50);

    /* --- pagination walks everything and terminates --- */
    let seen = 0, offset = 0, pages = 0, terminated = false;
    while (pages < 12) {
      const pr = await api('GET', '/api/reels/feed?limit=10&offset=' + offset, null, tokB);
      seen += (pr.body.items || []).length; pages++;
      if (pr.body.nextOffset === null) { terminated = true; break; }
      offset = pr.body.nextOffset;
    }
    ck('pagination: 50 items over pages, terminates', seen === 50 && terminated, 'seen=' + seen + ' pages=' + pages);

    /* --- pure mixing unit checks --- */
    const { mixFeed } = require('../reels');
    ck('mixFeed: 0 users -> all seeds', JSON.stringify(mixFeed([], ['s1', 's2'])) === JSON.stringify(['s1', 's2']));
    ck('mixFeed: 49 users still includes a seed', mixFeed(Array(49).fill('u'), ['s']).filter(x => x === 's').length === 1);
    ck('mixFeed: 50 users -> seeds excluded', mixFeed(Array(50).fill('u'), ['s']).indexOf('s') === -1);
    const { rightsGate } = require('../reels');
    ck('rights gate: CC BY-SA passes', rightsGate('https://creativecommons.org/licenses/by-sa/4.0/', []).verified === true);
    ck('rights gate: CC BY-NC fails', rightsGate('https://creativecommons.org/licenses/by-nc/4.0/', []).verified === false);
    ck('rights gate: CC BY-ND fails', rightsGate('https://creativecommons.org/licenses/by-nd/4.0/', []).verified === false);
    ck('rights gate: prelinger membership passes', rightsGate('', ['prelinger']).verified === true);
    ck('rights gate: no evidence fails', rightsGate('', ['feature_films']).verified === false);
  } catch (e) {
    ck('suite completed without exception', false, e.message);
  } finally {
    const fails = results.filter(x => !x.ok).length;
    console.log('— reels suite: ' + (results.length - fails) + '/' + results.length + ' passed');
    try { server.close(); } catch (e) {}
    process.exit(process.exitCode || 0);
  }
})();
