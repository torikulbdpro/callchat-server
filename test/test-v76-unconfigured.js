'use strict';
/*
 * Call All server — v7.6 unconfigured: without GEMINI_API_KEY, /api/config
 * must report aiChat:false (and transcribe:false), and POST /api/ai-chat
 * must answer an honest 503 "AI সেবা এখন বন্ধ আছে" — never a fake answer.
 * Run: node test/test-v76-unconfigured.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18098;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test76u-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
delete process.env.GEMINI_API_KEY;

const { server } = require('../server');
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

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const cfg = await api('GET', '/api/config');
    ck('config: aiChat false without key', cfg.body.aiChat === false);
    ck('config: transcribe false without key', cfg.body.transcribe === false);
    const reg = await api('POST', '/api/register', { email: 'v76u@example.com', password: 'secret123', name: 'V76 U' });
    const tok = reg.body && reg.body.token;
    const r = await api('POST', '/api/ai-chat', { messages: [{ role: 'user', text: 'হাই' }] }, tok);
    ck('ai-chat: 503 not_configured without key', r.status === 503 && r.body && r.body.error === 'not_configured', JSON.stringify(r.body).slice(0, 140));
    ck('ai-chat: honest off message', !!(r.body && /বন্ধ/.test(r.body.message || '')), r.body && r.body.message);
    ck('ai-chat: no fabricated text field', !(r.body && typeof r.body.text === 'string'));
  } finally {
    server.close();
  }
  const fails = results.filter(r => !r.ok).length;
  console.log(`\n== test-v76-unconfigured: ${results.length - fails}/${results.length} passed ==`);
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
