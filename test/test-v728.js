'use strict';
/*
 * Call All server - v7.34 tests: version bump only (IB-113/114/115 are
 * client-side; no new server endpoint in this version). Verifies that
 * health/config report version 7.34 and that register/login still work
 * on the bumped server.
 * Run: node test/test-v728.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18113;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test728-'));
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
    ck('config: version 7.107', cfg.body.version === '7.113', JSON.stringify(cfg.body.version));
    ck('config: apkLatest still 1.9', cfg.body.apkLatest === '1.9', JSON.stringify(cfg.body.apkLatest));
    const health = await api('GET', '/api/health');
    ck('health: version 7.107', health.body.version === '7.113', JSON.stringify(health.body.version));
    ck('health: ok', health.body.ok === true);

    const reg = await api('POST', '/api/register', { name: 'A Test', identifier: '@a728test', password: 'secret123' });
    ck('register works on the bumped server', reg.status === 201 && !!reg.body.token, JSON.stringify(reg.body));
    const login = await api('POST', '/api/login', { identifier: 'a728test', password: 'secret123' });
    ck('login works on the bumped server', login.status === 200 && !!login.body.token, JSON.stringify(login.body));
  } finally {
    server.close();
  }
  console.log(results.filter(r => r.ok).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); try { server.close(); } catch (_) {} process.exit(1); });
