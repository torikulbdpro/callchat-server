'use strict';
/*
 * Call All server - v7.16 tests: GET /api/history enrichment (IB-54,
 * CC-MSG-002) + version bump.
 * Registers three users, seeds messages between them directly in the store,
 * then verifies that /api/history returns only the caller's own messages,
 * each enriched with from/to contact info (client key scheme 'u:username'
 * or 'u:ccid'), that it requires authentication, and that health/config
 * report version 7.19.
 * Run: node test/test-v716.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18102;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test716-'));
process.env.MAIL_TRANSPORT = 'mock';
process.env.RATE_REG_IP_MAX = '200';

const { server, store } = require('../server');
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
    ck('config: version 7.107', cfg.body.version === '7.107', JSON.stringify(cfg.body.version));
    const health = await api('GET', '/api/health');
    ck('health: version 7.107', health.body.version === '7.107', JSON.stringify(health.body.version));

    const regA = await api('POST', '/api/register', { email: 'a716@example.com', password: 'secret123', name: 'A Test' });
    ck('register A', regA.status === 201 && !!regA.body.token, JSON.stringify(regA.body));
    const tokA = regA.body.token;
    const regB = await api('POST', '/api/register', { email: 'b716@example.com', password: 'secret123', name: 'B Test' });
    ck('register B', regB.status === 201 && !!regB.body.token);
    const tokB = regB.body.token;
    const regC = await api('POST', '/api/register', { email: 'c716@example.com', password: 'secret123', name: 'C Test' });
    ck('register C', regC.status === 201 && !!regC.body.token);
    const tokC = regC.body.token;

    const meA = await api('GET', '/api/me', null, tokA);
    const meB = await api('GET', '/api/me', null, tokB);
    const meC = await api('GET', '/api/me', null, tokC);
    const idA = meA.body && meA.body.user && meA.body.user.id;
    const idB = meB.body && meB.body.user && meB.body.user.id;
    const idC = meC.body && meC.body.user && meC.body.user.id;
    ck('own ids resolve via /api/me', !!(idA && idB && idC), JSON.stringify([idA, idB, idC]));

    // seed history directly in the store (server-relayed messages)
    await store.addMessage({ id: 'msg_716_1', fromId: idA, toId: idB, kind: 'text', text: 'A থেকে B', ts: 1000, delivered: true });
    await store.addMessage({ id: 'msg_716_2', fromId: idB, toId: idA, kind: 'text', text: 'B থেকে A', ts: 2000, delivered: true });
    await store.addMessage({ id: 'msg_716_3', fromId: idA, toId: idB, kind: 'image', text: 'data:image/jpeg;base64,xxx', ts: 3000, delivered: false });
    await store.addMessage({ id: 'msg_716_4', fromId: idB, toId: idC, kind: 'text', text: 'B থেকে C — A-র নয়', ts: 4000, delivered: true });

    const noAuth = await api('GET', '/api/history', null, null);
    ck('history without token -> 401', noAuth.status === 401, String(noAuth.status));

    const histA = await api('GET', '/api/history', null, tokA);
    ck('history A ok', histA.status === 200 && Array.isArray(histA.body.messages), JSON.stringify(histA.body));
    const msgsA = (histA.body.messages || []);
    ck('history A has only A-side messages', msgsA.length === 3, 'n=' + msgsA.length);
    ck('history A excludes B-C message', !msgsA.some(m => m.id === 'msg_716_4'));
    const m1 = msgsA.find(m => m.id === 'msg_716_1');
    ck('history enriches from/to contact info', !!m1 && !!m1.from && !!m1.to && typeof m1.from.key === 'string' && m1.from.key.indexOf('u:') === 0 && typeof m1.to.key === 'string' && m1.to.key.indexOf('u:') === 0, JSON.stringify(m1 && { from: m1.from, to: m1.to }));
    ck('history keeps kind/text/ts', !!m1 && m1.kind === 'text' && m1.text === 'A থেকে B' && m1.ts === 1000);
    const m3 = msgsA.find(m => m.id === 'msg_716_3');
    ck('history keeps media kind', !!m3 && m3.kind === 'image');
    ck('history from/to keys are the two parties', !!m1 && m1.from.key !== m1.to.key);

    const histB = await api('GET', '/api/history', null, tokB);
    const msgsB = (histB.body.messages || []);
    ck('history B sees the B-C message too', msgsB.some(m => m.id === 'msg_716_4'), 'n=' + msgsB.length);
    ck('history B has 4 messages', msgsB.length === 4, 'n=' + msgsB.length);

    const histC = await api('GET', '/api/history', null, tokC);
    const msgsC = (histC.body.messages || []);
    ck('history C has only the B-C message', msgsC.length === 1 && msgsC[0].id === 'msg_716_4', 'n=' + msgsC.length);
  } finally {
    server.close();
  }
  console.log(results.filter(r => r.ok).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); try { server.close(); } catch (_) {} process.exit(1); });
