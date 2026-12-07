'use strict';
/*
 * Call All server - v7.2 "transcription not configured" tests.
 * Without GEMINI_API_KEY the feature must honestly report itself off:
 * /api/config exposes transcribe:false and POST /api/transcribe answers
 * 503 not_configured - never a fake transcript.
 * Run: node test/test-v72-unconfigured.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18095;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test72u-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
delete process.env.GEMINI_API_KEY;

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
    ck('config: transcribe false without key', cfg.body.transcribe === false);
    const reg = await api('POST', '/api/register', { email: 'u72@x.com', password: 'secret123', name: 'U72' });
    ck('register ok', reg.status === 201);
    const t = await api('POST', '/api/transcribe', { audio: Buffer.from('x').toString('base64'), mime: 'audio/webm' }, reg.body.token);
    ck('transcribe -> 503 not_configured', t.status === 503 && t.body.error === 'not_configured', JSON.stringify(t.body));
  } finally {
    server.close();
  }
  console.log('checks: ' + results.length + ' | failures: ' + results.filter(r => !r.ok).length);
})();
