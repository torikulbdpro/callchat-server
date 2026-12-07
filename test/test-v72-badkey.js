'use strict';
/*
 * Call All server - v7.2 tests (2): model-discovery failure paths.
 *  - models list returns 403 (bad/disabled key) -> 502 upstream_config
 *  - models list returns 500 (discovery hiccup) -> static fallback list still transcribes
 * Gemini is stubbed at the global fetch layer; no real key or network.
 * Run: node test/test-v72-badkey.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18097;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test72b-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
process.env.GEMINI_API_KEY = 'test-key-badkey';
process.env.TRANSCRIBE_DAILY_CAP = '30';

const realFetch = global.fetch;
let modelsMode = 'forbidden'; // 'forbidden' | 'error500' | 'ok'
global.fetch = function (url, opts) {
  const u = String(url);
  if (u.includes('generativelanguage.googleapis.com')) {
    if (!u.includes(':generateContent')) {
      if (modelsMode === 'forbidden') {
        return Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ error: { message: 'API key not valid or API not enabled' } }) });
      }
      if (modelsMode === 'error500') {
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ models: [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }
      ] }) });
    }
    const payload = JSON.stringify({ text: 'fallback works', lang: 'en' });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text: payload }] } }] }) });
  }
  return realFetch(url, opts);
};

const { server } = require('../server');
const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' - ' + extra : ''));
  if (!ok) process.exitCode = 1;
}
async function api(method, p, body, token) {
  const res = await realFetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, body: json };
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const tinyAudio = Buffer.from('FAKEAUDIOBYTES').toString('base64');
  try {
    const reg = await api('POST', '/api/register', { email: 'bk@x.com', password: 'secret123', name: 'BK' });
    ck('register ok', reg.status === 201, JSON.stringify(reg.body));
    const tok = reg.body.token;

    modelsMode = 'forbidden';
    const r1 = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tok);
    ck('models 403 -> static allowlist fallback transcribes (v7.6 Addition A: discovery failure is never fatal — the live key\'s project fails the models-list call with FAILED_PRECONDITION while generateContent works)', r1.status === 200 && r1.body.text === 'fallback works', JSON.stringify(r1.body));

    modelsMode = 'error500';
    const r2 = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tok);
    ck('models 500 -> static fallback transcribes', r2.status === 200 && r2.body.text === 'fallback works', JSON.stringify(r2.body));

    modelsMode = 'ok';
    const r3 = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tok);
    ck('models ok -> discovered model transcribes', r3.status === 200 && r3.body.text === 'fallback works', JSON.stringify(r3.body));
  } catch (e) {
    ck('suite completed without exception', false, String(e && e.stack || e));
  } finally {
    const fails = results.filter((r) => !r.ok).length;
    console.log('checks: ' + results.length + ' | failures: ' + fails);
    global.fetch = realFetch;
    try { server.close(); } catch (e) {}
    process.exit(process.exitCode || 0);
  }
})();
