'use strict';
/*
 * Call All server — v7.6 tests:
 *  A) POST /api/ai-chat (server-proxied Gemini AI Assistant; no user key).
 *  B) Addition A: transcribe model allowlist — discovery can never promote
 *     unusable models, and a failing models-list call (FAILED_PRECONDITION)
 *     must not kill transcription; gemini-3.5-transcribe is tried first and
 *     its RAW TEXT reply (not JSON) is accepted as the transcript.
 * Gemini is stubbed at the global fetch layer. Run: node test/test-v76.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18097;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test76-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';
process.env.GEMINI_API_KEY = 'test-key-v76';
process.env.AI_CHAT_DAILY_CAP = '2';

const realFetch = global.fetch;
let listMode = 'fail'; // 'fail' | 'old' | 'new'
let genMode = 'ok';    // 'ok' | 'quota'
let lastGenModel = null;
let lastGenBody = null;
let genCalls = 0;
global.fetch = function (url, opts) {
  const u = String(url);
  if (u.includes('generativelanguage.googleapis.com')) {
    if (!u.includes(':generateContent')) {
      if (listMode === 'fail') {
        return Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: { status: 'FAILED_PRECONDITION', message: 'Precondition failed' } }) });
      }
      const names = listMode === 'old'
        ? ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash']
        : ['gemini-3.5-transcribe', 'gemini-flash-latest', 'gemini-3.8-flash', 'gemini-2.5-flash'];
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ models: names.map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }) });
    }
    genCalls++;
    lastGenModel = u.split('/models/')[1].split(':')[0];
    lastGenBody = opts && opts.body ? JSON.parse(opts.body) : null;
    if (genMode === 'quota') {
      return Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({ error: { message: 'Quota exceeded: RESOURCE_EXHAUSTED' } }) });
    }
    const isAudio = JSON.stringify(lastGenBody).includes('inline_data');
    const text = isAudio ? 'আসসালামু আলাইকুম, কেমন আছেন?' : 'আমি Call All-এর AI সহকারী।';
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text }] } }] }) });
  }
  return realFetch(url, opts);
};

const { server } = require('../server');
const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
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
const tinyAudio = Buffer.from('fake voice bytes').toString('base64');

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    /* ---- B first (cold discovery cache) ---- */
    const reg1 = await api('POST', '/api/register', { email: 'v76a@example.com', password: 'secret123', name: 'V76 A' });
    ck('register A 201', reg1.status === 201, JSON.stringify(reg1.body).slice(0, 120));
    const tokA = reg1.body && reg1.body.token;

    listMode = 'fail';
    let tr = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/ogg' }, tokA);
    ck('transcribe: discovery FAILED_PRECONDITION is NOT fatal → 200', tr.status === 200, JSON.stringify(tr.body).slice(0, 140));
    ck('transcribe: first model tried is gemini-3.5-transcribe', lastGenModel === 'gemini-3.5-transcribe', String(lastGenModel));
    ck('transcribe: raw-text reply accepted as transcript', tr.body && tr.body.text === 'আসসালামু আলাইকুম, কেমন আছেন?');

    listMode = 'old';
    tr = await api('POST', '/api/transcribe', { audio: tinyAudio, mime: 'audio/ogg' }, tokA);
    ck('transcribe: discovery with only unusable models → allowlist fallback 200', tr.status === 200, JSON.stringify(tr.body).slice(0, 140));
    ck('transcribe: still gemini-3.5-transcribe (never 2.5/2.0-flash)', lastGenModel === 'gemini-3.5-transcribe', String(lastGenModel));

    /* ---- A: ai-chat ---- */
    listMode = 'new';
    const cfg = await api('GET', '/api/config');
    ck('config: aiChat true when GEMINI_API_KEY set', cfg.body.aiChat === true);
    ck('config: version 7.6.2', cfg.body.version === '7.6.2');
    ck('config: apkLatest 1.9', cfg.body.apkLatest === '1.9');

    const noAuth = await api('POST', '/api/ai-chat', { messages: [{ role: 'user', text: 'হাই' }] });
    ck('ai-chat: 401 without session', noAuth.status === 401, JSON.stringify(noAuth.body).slice(0, 100));

    const badBody = await api('POST', '/api/ai-chat', { messages: [] }, tokA);
    ck('ai-chat: 400 on empty messages', badBody.status === 400);

    genCalls = 0;
    const chat1 = await api('POST', '/api/ai-chat', { messages: [{ role: 'user', text: 'তুমি কে?' }], system: 'তুমি Call All মেসেজিং অ্যাপের AI সহকারী।' }, tokA);
    ck('ai-chat: 200 with messages shape', chat1.status === 200, JSON.stringify(chat1.body).slice(0, 140));
    ck('ai-chat: answer text returned', chat1.body && chat1.body.text === 'আমি Call All-এর AI সহকারী।');
    ck('ai-chat: primary model is gemini-flash-latest', lastGenModel === 'gemini-flash-latest', String(lastGenModel));
    ck('ai-chat: systemInstruction forwarded', !!(lastGenBody && lastGenBody.systemInstruction && lastGenBody.systemInstruction.parts[0].text.includes('AI সহকারী')));
    ck('ai-chat: contents mapped to Gemini roles', !!(lastGenBody && lastGenBody.contents[0].role === 'user' && lastGenBody.contents[0].parts[0].text === 'তুমি কে?'));

    const chat2 = await api('POST', '/api/ai-chat', { prompt: 'ঢাকা কোন দেশের রাজধানী?' }, tokA);
    ck('ai-chat: 200 with prompt shape', chat2.status === 200, JSON.stringify(chat2.body).slice(0, 120));

    const chat3 = await api('POST', '/api/ai-chat', { messages: [{ role: 'user', text: 'আরেকটা প্রশ্ন' }] }, tokA);
    ck('ai-chat: daily cap 2 → 3rd is 429', chat3.status === 429 && chat3.body && chat3.body.error === 'daily_cap', JSON.stringify(chat3.body).slice(0, 140));

    const reg2 = await api('POST', '/api/register', { email: 'v76b@example.com', password: 'secret123', name: 'V76 B' });
    const tokB = reg2.body && reg2.body.token;
    genMode = 'quota';
    const chatQ = await api('POST', '/api/ai-chat', { messages: [{ role: 'user', text: 'হাই' }] }, tokB);
    ck('ai-chat: upstream 429 → 429 quota (honest, no fake answer)', chatQ.status === 429 && chatQ.body && chatQ.body.error === 'quota', JSON.stringify(chatQ.body).slice(0, 140));
    genMode = 'ok';
  } finally {
    server.close();
  }
  const fails = results.filter(r => !r.ok).length;
  console.log(`\n== test-v76: ${results.length - fails}/${results.length} passed ==`);
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
