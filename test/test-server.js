'use strict';
/*
 * CallChat server - automated end-to-end test.
 * Boots the real server on a scratch port with a temp DATA_DIR, then checks:
 * register (username / phone), duplicate rejection, wrong + right password
 * login, login by phone and by email, /api/me, search both ways, presence,
 * online message relay, offline message delivery after re-login, history,
 * WebRTC signaling relay, and that passwords are never stored in plain text.
 * Run: npm test
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18099;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test-'));
process.env.RATE_LOCK_BASE_S = '2'; // v6.2: keep the lockout test fast (prod default 30s)

const { server, store } = require('../server');

const results = [];
function ck(name, ok, extra) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' - ' + extra : ''));
  if (!ok) process.exitCode = 1;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(method, p, body, token) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null; try { json = await res.json(); } catch (e) {}
  return { status: res.status, body: json };
}

function wsConnect(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${encodeURIComponent(token)}`);
    const queue = []; const waiters = [];
    ws.on('message', raw => {
      let d; try { d = JSON.parse(raw.toString()); } catch (e) { return; }
      const i = waiters.findIndex(w => w.pred(d));
      if (i >= 0) { const [w] = waiters.splice(i, 1); w.resolve(d); }
      else queue.push(d);
    });
    ws.waitFor = (pred, timeout = 4000) => new Promise((res2, rej2) => {
      const i = queue.findIndex(pred);
      if (i >= 0) return res2(queue.splice(i, 1)[0]);
      const w = { pred, resolve: res2 };
      waiters.push(w);
      setTimeout(() => { const j = waiters.indexOf(w); if (j >= 0) { waiters.splice(j, 1); rej2(new Error('ws waitFor timeout')); } }, timeout);
    });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const health = await api('GET', '/api/health');
    ck('health endpoint', health.status === 200 && health.body.ok === true);

    // --- register user A by username ---
    const regA = await api('POST', '/api/register', { name: 'রহিম টেস্ট', identifier: '@Rahim_Test', password: 'secret123' });
    ck('register A by username', regA.status === 201 && !!regA.body.token && regA.body.user.username === 'rahim_test', 'ccid ' + (regA.body.user && regA.body.user.ccid));
    const tokA = regA.body.token, userA = regA.body.user;

    // --- register user B by phone, plus email for later login test ---
    const regB = await api('POST', '/api/register', { name: 'Karim Test', identifier: '01812345678', password: 'passw0rd!', email: 'karim@example.com' });
    ck('register B by phone (+email)', regB.status === 201 && regB.body.user.hasPhone === true && regB.body.user.email === 'karim@example.com');
    const tokB = regB.body.token, userB = regB.body.user;

    // --- duplicates + validation ---
    const dup = await api('POST', '/api/register', { name: 'Copy', identifier: 'rahim_test', password: 'secret123' });
    ck('duplicate username rejected', dup.status === 409);
    const weak = await api('POST', '/api/register', { name: 'Weak', identifier: 'weak_user', password: '123' });
    ck('short password rejected', weak.status === 400);
    const badId = await api('POST', '/api/register', { name: 'Bad', identifier: '!!', password: 'secret123' });
    ck('invalid identifier rejected', badId.status === 400);

    // --- login: wrong password fails, right one works via each identifier kind ---
    const wrong = await api('POST', '/api/login', { identifier: 'rahim_test', password: 'wrongpass' });
    ck('wrong password login fails', wrong.status === 401);
    const loginUser = await api('POST', '/api/login', { identifier: '@rahim_test', password: 'secret123' });
    ck('login A by username', loginUser.status === 200 && !!loginUser.body.token);
    const loginPhone = await api('POST', '/api/login', { identifier: '01812345678', password: 'passw0rd!' });
    ck('login B by phone', loginPhone.status === 200 && loginPhone.body.user.id === userB.id);
    const loginEmail = await api('POST', '/api/login', { identifier: 'karim@example.com', password: 'passw0rd!' });
    ck('login B by email', loginEmail.status === 200 && loginEmail.body.user.id === userB.id);
    const loginCcid = await api('POST', '/api/login', { identifier: userA.ccid, password: 'secret123' });
    ck('login A by CC-ID', loginCcid.status === 200);

    // --- me + search ---
    const me = await api('GET', '/api/me', null, tokA);
    ck('/api/me returns A', me.status === 200 && me.body.user.id === userA.id);
    const noAuth = await api('GET', '/api/me');
    ck('/api/me without token is 401', noAuth.status === 401);
    const sAB = await api('GET', '/api/search?q=01812345678', null, tokA);
    ck('A finds B by phone', sAB.status === 200 && sAB.body.users.some(u => u.id === userB.id));
    const sBA = await api('GET', '/api/search?q=rahim', null, tokB);
    ck('B finds A by username', sBA.status === 200 && sBA.body.users.some(u => u.id === userA.id));

    // --- passwords never plain in the data file ---
    const dbRaw = fs.readFileSync(path.join(process.env.DATA_DIR, 'callchat-db.json'), 'utf8');
    ck('passwords hashed in store (no plain text)', !dbRaw.includes('secret123') && !dbRaw.includes('passw0rd!') && dbRaw.includes('scrypt$'));

    // --- websockets: presence + online message ---
    const wsA = await wsConnect(tokA);
    const welcomeA = await wsA.waitFor(d => d.type === 'welcome');
    ck('A ws welcome', welcomeA.user.id === userA.id);
    const wsB = await wsConnect(tokB);
    await wsB.waitFor(d => d.type === 'welcome');
    const presence = await wsA.waitFor(d => d.type === 'presence' && d.user.id === userB.id, 4000).catch(() => null);
    ck('A sees B presence online', !!presence && presence.user.online === true);

    const gotByB = wsB.waitFor(d => d.type === 'msg' && d.msg && d.msg.text === 'আসসালামু আলাইকুম');
    // send to B by phone identifier
    wsA.send(JSON.stringify({ type: 'msg', to: '01812345678', kind: 'text', text: 'আসসালামু আলাইকুম', ts: Date.now() }));
    const deliveredMsg = await gotByB.catch(() => null);
    ck('online message A -> B delivered', !!deliveredMsg && deliveredMsg.from.username === 'rahim_test');
    const ack = await wsA.waitFor(d => d.type === 'msg-ack' && d.delivered === true, 4000).catch(() => null);
    ck('A gets delivered ack', !!ack);

    // --- signaling relay ---
    const sigGot = wsB.waitFor(d => d.type === 'signal' && d.signalType === 'offer');
    wsA.send(JSON.stringify({ type: 'signal', to: '01812345678', signalType: 'offer', data: { sdp: 'fake-sdp' }, video: true }));
    const sig = await sigGot.catch(() => null);
    ck('signaling offer A -> B relayed', !!sig && sig.data.sdp === 'fake-sdp' && sig.from.username === 'rahim_test');

    // --- full v6.1 call sequence: invite -> accept -> sdp offer/answer -> ice -> call-end ---
    const invGot = wsB.waitFor(d => d.type === 'signal' && d.signalType === 'call-invite');
    wsA.send(JSON.stringify({ type: 'signal', to: '01812345678', signalType: 'call-invite', data: { kind: 'single' }, video: true }));
    const inv = await invGot.catch(() => null);
    ck('call sequence: call-invite A -> B', !!inv && inv.data.kind === 'single' && inv.video === true && inv.from.username === 'rahim_test');

    const accGot = wsA.waitFor(d => d.type === 'signal' && d.signalType === 'call-accept');
    wsB.send(JSON.stringify({ type: 'signal', to: 'rahim_test', signalType: 'call-accept', data: { kind: 'single' } }));
    const acc = await accGot.catch(() => null);
    ck('call sequence: call-accept B -> A', !!acc && acc.from.ccid === userB.ccid);

    const offerGot = wsB.waitFor(d => d.type === 'signal' && d.signalType === 'sdp' && d.data && d.data.desc && d.data.desc.type === 'offer');
    wsA.send(JSON.stringify({ type: 'signal', to: '01812345678', signalType: 'sdp', data: { desc: { type: 'offer', sdp: 'fake-offer-sdp' } } }));
    const offer = await offerGot.catch(() => null);
    ck('call sequence: sdp offer A -> B', !!offer && offer.data.desc.sdp === 'fake-offer-sdp');

    const ansGot = wsA.waitFor(d => d.type === 'signal' && d.signalType === 'sdp' && d.data && d.data.desc && d.data.desc.type === 'answer');
    wsB.send(JSON.stringify({ type: 'signal', to: 'rahim_test', signalType: 'sdp', data: { desc: { type: 'answer', sdp: 'fake-answer-sdp' } } }));
    const ans = await ansGot.catch(() => null);
    ck('call sequence: sdp answer B -> A', !!ans && ans.data.desc.sdp === 'fake-answer-sdp');

    const iceGot = wsB.waitFor(d => d.type === 'signal' && d.signalType === 'ice');
    wsA.send(JSON.stringify({ type: 'signal', to: '01812345678', signalType: 'ice', data: { candidate: { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host', sdpMid: '0' } } }));
    const ice = await iceGot.catch(() => null);
    ck('call sequence: ice candidate A -> B', !!ice && ice.data.candidate.candidate.includes('candidate:1'));

    const endGot = wsA.waitFor(d => d.type === 'signal' && d.signalType === 'call-end');
    wsB.send(JSON.stringify({ type: 'signal', to: 'rahim_test', signalType: 'call-end', data: { kind: 'single' } }));
    const cend = await endGot.catch(() => null);
    ck('call sequence: call-end B -> A', !!cend);

    const badSig = wsA.waitFor(d => d.type === 'signal-error' && d.code === 'bad_signal_type', 4000).catch(() => null);
    wsA.send(JSON.stringify({ type: 'signal', to: '01812345678', signalType: 'nonsense-type', data: {} }));
    ck('unknown signal type rejected', !!(await badSig));

    // --- offline message: B disconnects, A sends, B logs in again and receives ---
    wsB.close(); await sleep(300);
    wsA.send(JSON.stringify({ type: 'msg', to: '01812345678', kind: 'text', text: 'অফলাইনে ছিলে, এই মেসেজটা জমা ছিল', ts: Date.now() }));
    const ackOff = await wsA.waitFor(d => d.type === 'msg-ack' && d.delivered === false, 4000).catch(() => null);
    ck('offline message stored (ack delivered=false)', !!ackOff);
    const loginB2 = await api('POST', '/api/login', { identifier: 'karim@example.com', password: 'passw0rd!' });
    ck('B re-login by email', loginB2.status === 200);
    const wsB2 = await wsConnect(loginB2.body.token);
    const offline = await wsB2.waitFor(d => d.type === 'offline', 4000).catch(() => null);
    ck('offline message delivered on login', !!offline && offline.messages.some(m => m.text.includes('জমা ছিল') && m.from && m.from.username === 'rahim_test'));

    // --- history: both sides see the conversation from the server ---
    const histB = await api('GET', '/api/history', null, loginB2.body.token);
    ck('history for B has both messages', histB.status === 200 && histB.body.messages.length >= 2);
    const histA = await api('GET', '/api/history', null, tokA);
    ck('history for A matches (same account, any device)', histA.status === 200 && histA.body.messages.length >= 2);

    // --- logout kills the session ---
    const out = await api('POST', '/api/logout', null, loginB2.body.token);
    const meAfter = await api('GET', '/api/me', null, loginB2.body.token);
    ck('logout invalidates token', out.status === 200 && meAfter.status === 401);

    // --- call invite to an offline user: caller is told the callee is offline ---
    const regC = await api('POST', '/api/register', { name: 'Offline Ola', identifier: 'offline_ola', password: 'secret123' });
    ck('register C (stays offline)', regC.status === 201);
    const offGot = wsA.waitFor(d => d.type === 'signal' && d.signalType === 'call-offline', 4000).catch(() => null);
    wsA.send(JSON.stringify({ type: 'signal', to: 'offline_ola', signalType: 'call-invite', data: { kind: 'single' }, video: false }));
    const offNote = await offGot;
    ck('offline callee: caller gets call-offline', !!offNote && offNote.from.username === 'offline_ola');
    const ackOff2 = await wsA.waitFor(d => d.type === 'signal-ack' && d.signalType === 'call-invite' && d.delivered === false, 4000).catch(() => null);
    ck('offline callee: invite ack delivered=false', !!ackOff2);

    // --- v6.2: /api/ice returns a usable ICE config (defaults without CF env) ---
    const iceCfg = await api('GET', '/api/ice');
    ck('GET /api/ice 200 with iceServers array', iceCfg.status === 200 && Array.isArray(iceCfg.body.iceServers) && iceCfg.body.iceServers.length >= 2 && !!iceCfg.body.iceServers[0].urls, 'source=' + (iceCfg.body && iceCfg.body.source));
    ck('GET /api/ice source=default without CF env', iceCfg.body.source === 'default');

    // --- v6.2: login lockout with backoff (CC-SEC-001) ---
    const regL = await api('POST', '/api/register', { name: 'Lock Test', identifier: 'lock_user', password: 'secret123' });
    ck('register lock-test user', regL.status === 201);
    let all401 = true;
    for (let i = 0; i < 5; i++) { const w = await api('POST', '/api/login', { identifier: 'lock_user', password: 'wrongpass' }); if (w.status !== 401) all401 = false; }
    ck('5 wrong logins all 401 (no lockout before threshold)', all401);
    const locked = await api('POST', '/api/login', { identifier: 'lock_user', password: 'secret123' });
    ck('6th attempt locked out (429) even with correct password', locked.status === 429 && locked.body.error === 'locked' && typeof locked.body.retryAfter === 'number', 'retryAfter=' + (locked.body && locked.body.retryAfter));
    const otherUnaffected = await api('POST', '/api/login', { identifier: 'rahim_test', password: 'secret123' });
    ck('lockout is per-account (other user still logs in)', otherUnaffected.status === 200);
    await sleep(2300); // test lock base is 2s
    const afterLock = await api('POST', '/api/login', { identifier: 'lock_user', password: 'secret123' });
    ck('login works again after backoff expires', afterLock.status === 200 && !!afterLock.body.token);

    // --- v6.2: register rate limit per identifier ---
    let lastSpam = null;
    for (let i = 0; i < 6; i++) { lastSpam = await api('POST', '/api/register', { name: 'Spam', identifier: 'spam_user', password: 'secret123' }); }
    ck('register spam: 6th attempt for same identifier is 429', lastSpam.status === 429 && lastSpam.body.error === 'too_many', 'status=' + lastSpam.status);
    const normalReg = await api('POST', '/api/register', { name: 'Normal Nina', identifier: 'normal_nina', password: 'secret123' });
    ck('register limit is per-identifier (fresh identifier still works)', normalReg.status === 201);

    // --- v6.4: peer-id directory ---
    const pidNoAuth = await api('POST', '/api/peer-id', { peerId: 'callchatbd-u-rahim_test__dev001' });
    ck('POST /api/peer-id without token is 401', pidNoAuth.status === 401);
    const pidBadTok = await api('POST', '/api/peer-id', { peerId: 'callchatbd-u-rahim_test__dev001' }, 'bogus-token');
    ck('POST /api/peer-id with bad token is 401', pidBadTok.status === 401);
    const pidBad = await api('POST', '/api/peer-id', { peerId: 'bad id with spaces!' }, tokA);
    ck('POST /api/peer-id rejects malformed peerId (400)', pidBad.status === 400 && pidBad.body.error === 'bad_peer_id');
    const pidPost = await api('POST', '/api/peer-id', { peerId: 'callchatbd-u-rahim_test__dev001' }, tokA);
    ck('POST /api/peer-id stores caller peer id', pidPost.status === 200 && pidPost.body.ok === true && pidPost.body.peerId === 'callchatbd-u-rahim_test__dev001' && typeof pidPost.body.updatedAt === 'number');
    const pidGet = await api('GET', '/api/peer-id/rahim_test', null, tokB);
    ck('GET /api/peer-id/:username returns reported id', pidGet.status === 200 && pidGet.body.peerId === 'callchatbd-u-rahim_test__dev001' && pidGet.body.username === 'rahim_test');
    const pidGetSelf = await api('GET', '/api/peer-id/@Rahim_Test', null, tokA);
    ck('GET /api/peer-id accepts @-prefixed mixed-case username', pidGetSelf.status === 200 && pidGetSelf.body.peerId === 'callchatbd-u-rahim_test__dev001');
    const pidUnknown = await api('GET', '/api/peer-id/no_such_user_zz', null, tokA);
    ck('GET /api/peer-id unknown user is 404 unknown_user', pidUnknown.status === 404 && pidUnknown.body.error === 'unknown_user');
    const pidNone = await api('GET', '/api/peer-id/offline_ola', null, tokA);
    ck('GET /api/peer-id user without report is 404 no_peer_id', pidNone.status === 404 && pidNone.body.error === 'no_peer_id');
    const pidGetNoAuth = await api('GET', '/api/peer-id/rahim_test');
    ck('GET /api/peer-id without token is 401', pidGetNoAuth.status === 401);
    const pidPost2 = await api('POST', '/api/peer-id', { peerId: 'callchatbd-u-rahim_test' }, tokA);
    const pidGet2 = await api('GET', '/api/peer-id/rahim_test', null, tokB);
    ck('POST /api/peer-id overwrite: latest report wins', pidPost2.status === 200 && pidGet2.status === 200 && pidGet2.body.peerId === 'callchatbd-u-rahim_test' && pidGet2.body.updatedAt >= pidGet.body.updatedAt);

    wsA.close(); wsB2.close();
  } catch (e) {
    ck('test run completed without exception', false, e.message);
    console.error(e);
  } finally {
    const pass = results.filter(r => r.ok).length;
    console.log(`\nTOTAL: ${pass}/${results.length} passed`);
    await sleep(500); // let ws close handlers finish their final store saves
    server.close();
    try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) {}
    setTimeout(() => process.exit(process.exitCode || 0), 300);
  }
})();
