'use strict';
/*
 * Call All server - v7.15 tests: GET /api/sessions + POST /api/logout-device
 * (IB-49) + version bump.
 * Registers two users, logs user A in twice with device labels, then verifies
 * that the session list shows both devices with the current one flagged,
 * that logging out ONE device kills only that session (the other user's
 * sessions and A's other session survive), and that the endpoints require
 * authentication and scope to the caller's own account.
 * Run: node test/test-v715.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18101;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test715-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';

const { server } = require('../server');
const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' - ' + extra : ''));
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

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const cfg = await api('GET', '/api/config');
    ck('config: version 7.103', cfg.body.version === '7.103', JSON.stringify(cfg.body.version));
    const health = await api('GET', '/api/health');
    ck('health: version 7.103', health.body.version === '7.103', JSON.stringify(health.body.version));

    const regA = await api('POST', '/api/register', { email: 'a715@example.com', password: 'secret123', name: 'A Test', device: 'Android • Chrome' });
    ck('register A with device label', regA.status === 201 && !!regA.body.token, JSON.stringify(regA.body));
    const tokA1 = regA.body.token;
    const loginA = await api('POST', '/api/login', { identifier: 'a715@example.com', password: 'secret123', device: 'Windows • Chrome' });
    ck('login A again with another device label', loginA.status === 200 && !!loginA.body.token && loginA.body.token !== tokA1, JSON.stringify(loginA.body));
    const tokA2 = loginA.body.token;
    const regB = await api('POST', '/api/register', { email: 'b715@example.com', password: 'secret123', name: 'B Test' });
    ck('register B without device label', regB.status === 201 && !!regB.body.token);
    const tokB = regB.body.token;

    // sessions list requires auth
    const noAuth = await api('GET', '/api/sessions', null, null);
    ck('sessions without token -> 401', noAuth.status === 401, String(noAuth.status));

    // A's list shows both sessions with labels and the current flag
    const listA1 = await api('GET', '/api/sessions', null, tokA1);
    ck('sessions list for A (first token)', listA1.status === 200 && listA1.body.ok === true && Array.isArray(listA1.body.sessions) && listA1.body.sessions.length === 2, JSON.stringify(listA1.body));
    const devs = (listA1.body.sessions || []).map(s => s.device).sort();
    ck('both device labels listed', devs.indexOf('Android • Chrome') >= 0 && devs.indexOf('Windows • Chrome') >= 0, JSON.stringify(devs));
    ck('session ids look like ses_*', (listA1.body.sessions || []).every(s => typeof s.id === 'string' && s.id.indexOf('ses_') === 0), JSON.stringify((listA1.body.sessions || []).map(s => s.id)));
    ck('exactly one current session (first token)', (listA1.body.sessions || []).filter(s => s.current).length === 1, JSON.stringify(listA1.body.sessions));
    const curA1 = (listA1.body.sessions || []).find(s => s.current);
    ck('current session is the first login', !!curA1 && curA1.device === 'Android • Chrome', JSON.stringify(curA1));
    const listA2 = await api('GET', '/api/sessions', null, tokA2);
    const curA2 = (listA2.body.sessions || []).find(s => s.current);
    ck('current flag follows the calling token', !!curA2 && curA2.device === 'Windows • Chrome', JSON.stringify(curA2));
    const idA1 = curA1.id, idA2 = curA2.id;

    // B's session got a fallback label (never empty)
    const listB = await api('GET', '/api/sessions', null, tokB);
    ck('B has one session with a non-empty device label', listB.status === 200 && listB.body.sessions.length === 1 && typeof listB.body.sessions[0].device === 'string' && listB.body.sessions[0].device.length > 0, JSON.stringify(listB.body.sessions));
    const idB = listB.body.sessions[0].id;

    // logout-device requires auth and a session id
    ck('logout-device without token -> 401', (await api('POST', '/api/logout-device', { sessionId: idA2 }, null)).status === 401);
    ck('logout-device without sessionId -> 400', (await api('POST', '/api/logout-device', {}, tokA1)).status === 400);
    ck('logout-device unknown id -> 404', (await api('POST', '/api/logout-device', { sessionId: 'ses_doesnotexist1234' }, tokA1)).status === 404);
    ck('logout-device of another user -> 404', (await api('POST', '/api/logout-device', { sessionId: idB }, tokA1)).status === 404);
    ck('B session survives the cross-user attempt', (await api('GET', '/api/me', null, tokB)).status === 200);

    // log out A's second device only
    const out2 = await api('POST', '/api/logout-device', { sessionId: idA2 }, tokA1);
    ck('logout-device returns ok', out2.status === 200 && out2.body && out2.body.ok === true, JSON.stringify(out2.body));
    ck('A session 2 dead after per-device logout', (await api('GET', '/api/me', null, tokA2)).status === 401);
    ck('A session 1 alive after per-device logout', (await api('GET', '/api/me', null, tokA1)).status === 200);
    ck('B session survives another user per-device logout', (await api('GET', '/api/me', null, tokB)).status === 200);
    const listAfter = await api('GET', '/api/sessions', null, tokA1);
    ck('sessions list shrinks to one after per-device logout', listAfter.status === 200 && listAfter.body.sessions.length === 1 && listAfter.body.sessions[0].id === idA1, JSON.stringify(listAfter.body.sessions));

    // logging out the current device kills it too
    const outSelf = await api('POST', '/api/logout-device', { sessionId: idA1 }, tokA1);
    ck('logout-device of the current device returns ok', outSelf.status === 200 && outSelf.body && outSelf.body.ok === true, JSON.stringify(outSelf.body));
    ck('current session dead after self logout-device', (await api('GET', '/api/me', null, tokA1)).status === 401);

    // single logout still only kills its own session (regression guard)
    const loginB2 = await api('POST', '/api/login', { identifier: 'b715@example.com', password: 'secret123' });
    const tokB2 = loginB2.body.token;
    const outB = await api('POST', '/api/logout', null, tokB2);
    ck('single logout ok', outB.status === 200);
    ck('single logout kills only that session', (await api('GET', '/api/me', null, tokB2)).status === 401 && (await api('GET', '/api/me', null, tokB)).status === 200);
  } finally {
    server.close();
  }
  console.log('checks: ' + results.length + ' | failures: ' + results.filter(r => !r.ok).length);
})();
