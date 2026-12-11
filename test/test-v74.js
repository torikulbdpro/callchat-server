'use strict';
/*
 * Call All server - v7.4 tests: session takeover on the authenticated WS.
 * Primary case (owner's bug): socket A connected; socket B connects with
 * the same account WITHOUT A closing first -> B is online instantly, A is
 * closed with 4001 'replaced', no fight. Same-page purpose sockets (same
 * sid) coexist. Unauthorized stays 4001 'unauthorized'.
 * Run: node test/test-v74.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18098;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test74-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';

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
    const rec = { ws, msgs: [], closed: null };
    ws.on('message', (m) => { try { rec.msgs.push(JSON.parse(m.toString())); } catch (e) {} });
    ws.on('close', (code, reason) => { rec.closed = { code, reason: reason.toString() }; });
    ws.on('open', () => resolve(rec));
    ws.on('error', () => resolve(rec));
  });
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  try {
    const cfg = await api('GET', '/api/config');
    ck('config: version 7.107', cfg.body.version === '7.111');
    ck('config: apkLatest present', typeof cfg.body.apkLatest === 'string' && cfg.body.apkLatest.length > 0, cfg.body.apkLatest);

    const regA = await api('POST', '/api/register', { email: 'a74@x.com', password: 'secret123', name: 'A74' });
    const regB = await api('POST', '/api/register', { email: 'b74@x.com', password: 'secret123', name: 'B74' });
    ck('registered two users', regA.status === 201 && regB.status === 201);
    const tokA = regA.body.token, tokB = regB.body.token;
    const userB = regB.body.user;

    /* --- primary case: B socket replaces A socket, same account, A never closed --- */
    const sA = await connect(tokA, 'page-old');
    await sleep(150);
    ck('A welcomed', sA.msgs.some((m) => m.type === 'welcome'));
    const sB = await connect(tokA, 'page-new');
    await sleep(250);
    ck('B welcomed instantly', sB.msgs.some((m) => m.type === 'welcome'));
    ck('A closed with 4001 replaced', !!sA.closed && sA.closed.code === 4001 && sA.closed.reason === 'replaced', JSON.stringify(sA.closed));
    ck('B still open', sB.ws.readyState === WebSocket.OPEN);

    /* --- B is fully functional: it can message another user --- */
    const sOther = await connect(tokB, 'page-other');
    await sleep(150);
    sB.ws.send(JSON.stringify({ type: 'msg', to: userB.username || userB.email, kind: 'text', text: 'takeover works', ts: Date.now() }));
    await sleep(300);
    ck('B can send after takeover (ack)', sB.msgs.some((m) => m.type === 'msg-ack' && m.delivered === true), JSON.stringify(sB.msgs.map((m) => m.type)));
    ck('other user received via B', sOther.msgs.some((m) => m.type === 'msg' && m.msg && m.msg.text === 'takeover works'));
    ck('replaced A receives nothing more', !sA.msgs.some((m) => m.type === 'msg'));

    /* --- same-page purpose sockets (same sid) coexist --- */
    const sC1 = await connect(tokB, 'page-same');
    await sleep(150);
    const sC2 = await connect(tokB, 'page-same');
    await sleep(250);
    ck('same-sid first socket NOT closed', !sC1.closed && sC1.ws.readyState === WebSocket.OPEN, JSON.stringify(sC1.closed));
    ck('same-sid second socket welcomed', sC2.msgs.some((m) => m.type === 'welcome'));
    /* ...but they replaced the earlier different-sid socket of that user */
    ck('earlier different-sid socket was replaced', !!sOther.closed && sOther.closed.code === 4001 && sOther.closed.reason === 'replaced', JSON.stringify(sOther.closed));

    /* --- legacy client (no sid) replaces everything --- */
    const sLegacy = await connect(tokB, '');
    await sleep(250);
    ck('legacy no-sid connect replaces same-sid sockets', !!sC1.closed && sC1.closed.code === 4001 && !!sC2.closed && sC2.closed.code === 4001);
    ck('legacy socket welcomed', sLegacy.msgs.some((m) => m.type === 'welcome'));

    /* --- unauthorized unchanged --- */
    const sBad = await connect('not-a-token', 'page-x');
    await sleep(250);
    ck('bad token -> 4001 unauthorized', !!sBad.closed && sBad.closed.code === 4001 && sBad.closed.reason === 'unauthorized', JSON.stringify(sBad.closed));

    [sA, sB, sOther, sC1, sC2, sLegacy, sBad].forEach((s) => { try { s.ws.terminate(); } catch (e) {} });
  } catch (e) {
    ck('suite completed without exception', false, String((e && e.stack) || e));
  } finally {
    const fails = results.filter((r) => !r.ok).length;
    console.log('checks: ' + results.length + ' | failures: ' + fails);
    try { server.close(); } catch (e) {}
    process.exit(process.exitCode || 0);
  }
})();
