'use strict';
/*
 * Call All server - v7.2 tests: POST /api/transcribe (server-proxied Gemini
 * voice transcription). The Gemini call is stubbed at the global fetch layer
 * (the server resolves fetch dynamically), so no real key or network is used.
 * Run: node test/test-v72.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18096;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test72-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
process.env.GEMINI_API_KEY = 'test-key-72';
process.env.TRANSCRIBE_DAILY_CAP = '2';

/* --- Gemini stub: dispatcher over the real fetch --- */
const realFetch = global.fetch;
let geminiMode = 'ok';
let geminiCalls = 0;
let lastGeminiBody = null;
global.fetch = function (url, opts) {
  const u = String(url);
  if (u.includes('generativelanguage.googleapis.com')) {
    if (!u.includes(':generateContent')) {
      // model discovery list
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ models: [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }
      ] }) });
    }
    geminiCalls++;
    lastGeminiBody = opts && opts.body ? JSON.parse(opts.body) : null;
    if (geminiMode === 'quota') {
      return Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({ error: { message: 'Quota exceeded: RESOURCE_EXHAUSTED' } }) });
    }
    if (geminiMode === 'badreq') {
      return Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: { message: 'Invalid argument' } }) });
    }
    const payload = JSON.stringify({ text: 'আসসালামু আলাইকুম, কেমন আছেন?', lang: 'bn' });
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
async function reg(email, name) {
  const r = await api('POST', '/api/register', { email, password: 'secret123', name });
  if (r.status !== 201) throw new Error('register failed for ' + email + ': ' + JSON.stringify(r.body));
  return r.body;
}
const tinyAudio = Buffer.from('fake voice bytes').toString('base64');

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const cfg = await api('GET', '/api/config');
    ck('config: transcribe true when GEMINI_API_KEY set', cfg.body.transcribe === true);
    ck('config: version 7.103', cfg.body.version === '7.103');
    const health = await api('GET', '/api/health');
    ck('health: version 7.103', health.body.version === '7.103');

    const noAuth = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' });
    ck('transcribe requires auth (401)', noAuth.status === 401);

    const a = await reg('tr-a72@x.com', 'Transcribe A');
    const tokA = a.token;

    const ok1 = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tokA);
    ck('transcribe ok -> 200 with text+lang', ok1.status === 200 && ok1.body.text === 'আসসালামু আলাইকুম, কেমন আছেন?' && ok1.body.lang === 'bn', JSON.stringify(ok1.body));
    ck('gemini called with inline audio + key header path', geminiCalls === 1 && !!lastGeminiBody && JSON.stringify(lastGeminiBody).includes('inline_data') && JSON.stringify(lastGeminiBody).includes(tinyAudio));

    const ok2 = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tokA);
    ck('second transcribe ok (cap=2)', ok2.status === 200);
    const capped = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tokA);
    ck('daily cap -> 429 daily_cap', capped.status === 429 && capped.body.error === 'daily_cap', JSON.stringify(capped.body));
    ck('cap blocks before calling gemini', geminiCalls === 2);

    const b = await reg('tr-b72@x.com', 'Transcribe B');
    const tokB = b.token;
    geminiMode = 'quota';
    const q = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tokB);
    ck('gemini 429 -> 429 quota (distinct code, no retry loop)', q.status === 429 && q.body.error === 'quota' && geminiCalls === 3, JSON.stringify(q.body));
    geminiMode = 'badreq';
    const bad = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/webm' }, tokB);
    ck('gemini 400 -> 400 bad_audio', bad.status === 400 && bad.body.error === 'bad_audio');
    geminiMode = 'ok';

    const badMime = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'video/mp4' }, tokB);
    ck('non-audio mime -> 400 bad_audio', badMime.status === 400 && badMime.body.error === 'bad_audio');
    const empty = await api('POST', '/api/transcribe', { audio: '', mime: 'audio/webm' }, tokB);
    ck('empty audio -> 400 bad_audio', empty.status === 400 && empty.body.error === 'bad_audio');

    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 7).toString('base64');
    const tooBig = await api('POST', '/api/transcribe', { audio: big, mime: 'audio/webm' }, tokB);
    ck('audio >5MB -> 413 audio_too_large', tooBig.status === 413 && tooBig.body.error === 'audio_too_large', JSON.stringify(tooBig.body));
  } finally {
    server.close();
    global.fetch = realFetch;
  }
  console.log('checks: ' + results.length + ' | failures: ' + results.filter(r => !r.ok).length);
})();
