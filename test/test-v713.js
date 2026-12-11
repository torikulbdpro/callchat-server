'use strict';
/*
 * Call All server - v7.13 tests: POST /api/logout-all (IB-44) + version bump.
 * Registers two users, logs user A in twice (two sessions), then verifies that
 * one logout-all call kills BOTH of A's sessions while B's session survives,
 * and that the endpoint requires authentication.
 * Run: node test/test-v713.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18100;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test713-'));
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
    ck('config: version 7.107', cfg.body.version === '7.108', JSON.stringify(cfg.body.version));
    const health = await api('GET', '/api/health');
    ck('health: version 7.107', health.body.version === '7.108', JSON.stringify(health.body.version));

    const regA = await api('POST', '/api/register', { email: 'a713@example.com', password: 'secret123', name: 'A Test' });
    ck('register A', regA.status === 201 && !!regA.body.token, JSON.stringify(regA.body));
    const tokA1 = regA.body.token;
    const loginA = await api('POST', '/api/login', { identifier: 'a713@example.com', password: 'secret123' });
    ck('login A again (second session)', loginA.status === 200 && !!loginA.body.token && loginA.body.token !== tokA1, JSON.stringify(loginA.body));
    const tokA2 = loginA.body.token;
    const regB = await api('POST', '/api/register', { email: 'b713@example.com', password: 'secret123', name: 'B Test' });
    ck('register B', regB.status === 201 && !!regB.body.token);
    const tokB = regB.body.token;

    // both A sessions alive before logout-all
    ck('A session 1 alive before', (await api('GET', '/api/me', null, tokA1)).status === 200);
    ck('A session 2 alive before', (await api('GET', '/api/me', null, tokA2)).status === 200);
    ck('B session alive before', (await api('GET', '/api/me', null, tokB)).status === 200);

    // no token -> 401
    const noAuth = await api('POST', '/api/logout-all', null, null);
    ck('logout-all without token -> 401', noAuth.status === 401, String(noAuth.status));
    ck('bogus token still alive after failed call', (await api('GET', '/api/me', null, tokA1)).status === 200);

    // logout-all with A's first token
    const out = await api('POST', '/api/logout-all', null, tokA1);
    ck('logout-all returns ok', out.status === 200 && out.body && out.body.ok === true, JSON.stringify(out.body));
    ck('A session 1 dead after logout-all', (await api('GET', '/api/me', null, tokA1)).status === 401);
    ck('A session 2 dead after logout-all', (await api('GET', '/api/me', null, tokA2)).status === 401);
    ck('B session survives another user logout-all', (await api('GET', '/api/me', null, tokB)).status === 200);

    // single logout still only kills its own session (regression guard)
    const loginB2 = await api('POST', '/api/login', { identifier: 'b713@example.com', password: 'secret123' });
    const tokB2 = loginB2.body.token;
    const outB = await api('POST', '/api/logout', null, tokB2);
    ck('single logout ok', outB.status === 200);
    ck('single logout kills only that session', (await api('GET', '/api/me', null, tokB2)).status === 401 && (await api('GET', '/api/me', null, tokB)).status === 200);
  } finally {
    server.close();
  }
  console.log('checks: ' + results.length + ' | failures: ' + results.filter(r => !r.ok).length);
})();
