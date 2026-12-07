'use strict';
/*
 * Call All server - v7.6.1 tests: anti-flap loser cooldown on the WS takeover.
 * Owner lockout (2026-12-06): his own session fought itself — a replaced
 * socket's auto-reconnect kept killing the fresh winner. Rules under test:
 *  - newest different-sid connection still wins INSTANTLY (silent takeover);
 *  - the loser gets 4001 'replaced' exactly once;
 *  - the loser's retries within SESSION_REPLACE_GRACE_MS are turned away
 *    with 4001 and NEVER disturb the winner;
 *  - same-sid reconnects/purpose sockets are never blocked;
 *  - with no live holder, a former loser wins immediately;
 *  - after the grace expires, the newest connection wins again.
 * Run: node test/test-v79.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18099;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test79-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
process.env.SESSION_REPLACE_GRACE_MS = '1500';

const { server } = require('../server');
const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' - ' + extra : ''));
  if (!ok) process.exitCode = 1;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(method, p, body, token) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, body: json };
}
function connect(token, sid) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${encodeURIComponent(token)}${sid ? '&sid=' + encodeURIComponent(sid) : ''}`);
    const rec = { ws, msgs: [], closed: null, closes4001: 0 };
    ws.on('message', (m) => { try { rec.msgs.push(JSON.parse(m.toString())); } catch (e) {} });
    ws.on('close', (code, reason) => { rec.closed = { code, reason: reason.toString() }; if (code === 4001) rec.closes4001++; });
    ws.on('open', () => resolve(rec));
    ws.on('error', () => resolve(rec));
  });
}
const welcomed = (r) => r.msgs.some((m) => m.type === 'welcome');
const replaced = (r) => !!r.closed && r.closed.code === 4001 && r.closed.reason === 'replaced';

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const all = [];
  try {
    const reg = await api('POST', '/api/register', { email: 'g79@x.com', password: 'secret123', name: 'G79' });
    ck('registered', reg.status === 201);
    const tok = reg.body.token;

    /* 1) A connects; B (new sid) wins instantly and silently */
    const sA = await connect(tok, 'sid-A'); all.push(sA);
    await sleep(150);
    ck('A welcomed', welcomed(sA));
    const sB = await connect(tok, 'sid-B'); all.push(sB);
    await sleep(250);
    ck('B welcomed instantly (no 4001 for the newcomer)', welcomed(sB) && !sB.closed);
    ck('A closed 4001 replaced exactly once', replaced(sA) && sA.closes4001 === 1, JSON.stringify(sA.closed));

    /* 2) flapping loser: A retries twice inside the grace — turned away, B untouched */
    const sA2 = await connect(tok, 'sid-A'); all.push(sA2);
    await sleep(250);
    ck('loser retry #1: 4001 replaced, no welcome', replaced(sA2) && !welcomed(sA2), JSON.stringify(sA2.closed));
    ck('winner B still open after loser retry', sB.ws.readyState === WebSocket.OPEN && !sB.closed);
    const sA3 = await connect(tok, 'sid-A'); all.push(sA3);
    await sleep(250);
    ck('loser retry #2: still blocked', replaced(sA3) && !welcomed(sA3));
    sB.ws.send(JSON.stringify({ type: 'ping' }));
    await sleep(200);
    ck('winner B still functional (pong)', sB.msgs.some((m) => m.type === 'pong'));

    /* 3) same-sid purpose socket of the winner coexists */
    const sB2 = await connect(tok, 'sid-B'); all.push(sB2);
    await sleep(200);
    ck('winner same-sid second socket welcomed, first untouched', welcomed(sB2) && !sB.closed && sB.ws.readyState === WebSocket.OPEN);

    /* 4) winner leaves entirely -> former loser wins immediately (no holder) */
    try { sB.ws.close(); sB2.ws.close(); } catch (e) {}
    await sleep(250);
    const sA4 = await connect(tok, 'sid-A'); all.push(sA4);
    await sleep(250);
    ck('no live holder: former loser wins at once', welcomed(sA4) && !sA4.closed);

    /* 5) owner scenario: lingering old instance, new instance wins silently;
          then 3 forced reconnects of the SAME client — never a 4001 */
    const sNew = await connect(tok, 'sid-new'); all.push(sNew);
    await sleep(250);
    ck('new instance wins silently over lingering old', welcomed(sNew) && !sNew.closed);
    ck('lingering old closed exactly once', replaced(sA4) && sA4.closes4001 === 1);
    let prev = sNew;
    for (let i = 0; i < 3; i++) {
      const sR = await connect(tok, 'sid-new'); all.push(sR);
      await sleep(150);
      ck('forced reconnect #' + (i + 1) + ' same sid: welcomed, never replaced', welcomed(sR) && !sR.closed);
      try { prev.ws.close(); } catch (e) {}
      prev = sR;
    }

    /* 6) after the grace expires, the newest connection wins again */
    await sleep(1700);
    const sC = await connect(tok, 'sid-C'); all.push(sC);
    await sleep(250);
    ck('post-grace: newest wins', welcomed(sC) && !sC.closed);
    ck('post-grace: previous holder replaced once', replaced(prev) && prev.closes4001 === 1, JSON.stringify(prev.closed));
  } catch (e) {
    ck('suite completed without exception', false, String((e && e.stack) || e));
  } finally {
    all.forEach((s) => { try { s.ws.terminate(); } catch (e) {} });
    const fails = results.filter((r) => !r.ok).length;
    console.log('TOTAL v79 server: ' + (results.length - fails) + '/' + results.length + ' passed');
    try { server.close(); } catch (e) {}
    process.exit(process.exitCode || 0);
  }
})();
