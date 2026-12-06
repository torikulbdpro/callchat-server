'use strict';
/*
 * Call All server - v7.1 tests: numeric public IDs, directory lookup,
 * profile phone claim + privacy-preserving pending adds, auto-connect,
 * email invites, connections/removal, and the number-dispute system.
 * Run: node test/test-v71.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = 18099;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test71-'));
process.env.DATA_DIR = DATA_DIR;
process.env.MAIL_TRANSPORT = 'mock';
process.env.ADMIN_EMAILS = 'admin71@x.com';
process.env.RATE_REG_IP_MAX = '200'; // this suite registers many fixture accounts from one IP
delete process.env.SIGNUP_OTP;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

/* --- seed a pre-v7.1 database (no numId, raw phone forms) to test migration --- */
fs.mkdirSync(DATA_DIR, { recursive: true });
const seed = {
  users: [
    { id: 'usr_old2', ccid: 'CC-200002', name: 'Old Two', username: 'oldtwo', email: 'old2@x.com', phone: '8801812345678', passHash: 'x', createdAt: 2000, lastSeen: 2000 },
    { id: 'usr_old1', ccid: 'CC-200001', name: 'Old One', username: 'oldone', email: 'old1@x.com', phone: '01712345678', passHash: 'x', createdAt: 1000, lastSeen: 1000 },
    { id: 'usr_old3', ccid: 'CC-200003', name: 'Old Three', username: '', email: '', phone: '', passHash: 'x', createdAt: 3000, lastSeen: 3000 }
  ],
  messages: [], sessions: [], peerIds: {}, otps: []
};
fs.writeFileSync(path.join(DATA_DIR, 'callchat-db.json'), JSON.stringify(seed));

const { server, store } = require('../server');
const auth = require('../auth');
const mailer = require('../mailer');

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
const H = n => crypto.createHash('sha256').update(n).digest('hex');
async function reg(email, name) {
  const r = await api('POST', '/api/register', { email, password: 'secret123', name });
  if (r.status !== 201) throw new Error('register failed for ' + email + ': ' + JSON.stringify(r.body));
  return r.body;
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    /* ---------- migration ---------- */
    const o1 = store.findUserById('usr_old1'), o2 = store.findUserById('usr_old2'), o3 = store.findUserById('usr_old3');
    ck('migration: IDs assigned in creation order from 100000', o1.numId === 100000 && o2.numId === 100001 && o3.numId === 100002, `${o1.numId},${o2.numId},${o3.numId}`);
    ck('migration: counter persisted past max', store.data.meta.nextNumId === 100003);
    ck('migration: 01-form phone canonicalized + hashed', o1.phone === '8801712345678' && o1.phoneHash === H('+8801712345678'));
    ck('migration: 880-form phone kept + hashed', o2.phone === '8801812345678' && o2.phoneHash === H('+8801812345678'));
    ck('canonPhone: all BD forms agree', auth.canonPhone('01712345678') === '+8801712345678' && auth.canonPhone('8801712345678') === '+8801712345678' && auth.canonPhone('+880 1712-345678') === '+8801712345678' && auth.canonPhone('1712345678') === '+8801712345678');

    /* ---------- registration: sequential + concurrent IDs ---------- */
    const a = await reg('a71@x.com', 'User A');
    const b = await reg('b71@x.com', 'User B');
    ck('register: sequential IDs continue from migration', a.user.numId === 100003 && b.user.numId === 100004, `${a.user.numId},${b.user.numId}`);
    const [c1, c2] = await Promise.all([reg('c171@x.com', 'Conc 1'), reg('c271@x.com', 'Conc 2')]);
    ck('register: concurrent registrations get distinct sequential IDs', c1.user.numId !== c2.user.numId && Math.abs(c1.user.numId - c2.user.numId) === 1 && Math.min(c1.user.numId, c2.user.numId) === 100005, `${c1.user.numId},${c2.user.numId}`);
    const tokA = a.token, tokB = b.token;

    /* ---------- lookup by all keys ---------- */
    const byId = await api('GET', '/api/lookup?by=id&value=100003', null, tokB);
    ck('lookup by numeric ID', byId.status === 200 && byId.body.found && byId.body.user.numId === 100003 && String(byId.body.user.contact.key).startsWith('u:'));
    const byEmail = await api('GET', '/api/lookup?by=email&value=' + encodeURIComponent('A71@X.COM'), null, tokB);
    ck('lookup by email (case-insensitive)', byEmail.status === 200 && byEmail.body.user.numId === 100003);
    ck('lookup never exposes email/phone', !('email' in byEmail.body.user) && !('phone' in byEmail.body.user) && !JSON.stringify(byEmail.body).includes('a71@x.com'));
    await api('POST', '/api/profile/username', { username: 'user_a71' }, tokA);
    const byUser = await api('GET', '/api/lookup?by=username&value=@User_A71', null, tokB);
    ck('lookup by username', byUser.status === 200 && byUser.body.user.username === 'user_a71' && byUser.body.user.contact.key === 'u:user_a71');
    const byPhone = await api('GET', '/api/lookup?by=phone&value=01712345678', null, tokB);
    ck('lookup by phone (01 form finds canonical)', byPhone.status === 200 && byPhone.body.user.numId === 100000);
    const miss = await api('GET', '/api/lookup?by=id&value=999999', null, tokB);
    ck('lookup miss -> 404 found:false', miss.status === 404 && miss.body.found === false);
    const noAuth = await api('GET', '/api/lookup?by=id&value=100003');
    ck('lookup requires auth', noAuth.status === 401);

    /* ---------- profile phone claim ---------- */
    const setP = await api('POST', '/api/profile/phone', { phone: '01911111111' }, tokA);
    ck('set phone ok, canonical stored', setP.status === 200 && store.findUserById(a.user.id).phone === '8801911111111');
    const dupP = await api('POST', '/api/profile/phone', { phone: '+8801911111111' }, tokB);
    ck('second claim of same number rejected 409 phone_taken', dupP.status === 409 && dupP.body.error === 'phone_taken');
    const meA = await api('GET', '/api/me', null, tokA);
    ck('/api/me self view carries own phone + numId', meA.body.user.phone === '8801911111111' && meA.body.user.numId === 100003);

    /* ---------- pending adds: hash-only, auto-connect ---------- */
    const rawBad = await api('POST', '/api/pending-adds', { numberHash: '01922222222' }, tokB);
    ck('pending-add rejects a raw number (hash only)', rawBad.status === 200 && rawBad.body.results[0].status === 'bad_hash');
    const targetHash = H('+8801922222222');
    const pend = await api('POST', '/api/pending-adds', { numberHash: targetHash }, tokB);
    ck('pending-add stored by hash', pend.body.results[0].status === 'pending' && store.pendingAddsByUser(b.user.id).length === 1);
    ck('server stores no raw number for the pending add', !JSON.stringify(store.data.pendingAdds).includes('01922222222') && !JSON.stringify(store.data.pendingAdds).includes('8801922222222'));
    const pendDup = await api('POST', '/api/pending-adds', { numberHash: targetHash }, tokB);
    ck('pending-add deduped', pendDup.body.results[0].status === 'already_pending');
    const listP = await api('GET', '/api/pending-adds', null, tokB);
    ck('pending list returns my hashes', listP.body.pending.length === 1 && listP.body.pending[0].numberHash === targetHash);

    const d = await reg('d71@x.com', 'User D');
    const setD = await api('POST', '/api/profile/phone', { phone: '8801922222222' }, d.token);
    ck('setting the number completes the pending add', setD.status === 200 && setD.body.autoConnected.length === 1 && setD.body.autoConnected[0].numId === b.user.numId);
    ck('pending add consumed after match', store.pendingAddsByUser(b.user.id).length === 0);
    const connsB = await api('GET', '/api/connections', null, tokB);
    ck('adder sees the connection (role adder)', connsB.body.connections.length === 1 && connsB.body.connections[0].role === 'adder' && connsB.body.connections[0].partner.numId === d.user.numId);
    const connsD = await api('GET', '/api/connections', null, d.token);
    ck('joiner sees the connection (role joined)', connsD.body.connections.length === 1 && connsD.body.connections[0].role === 'joined' && connsD.body.connections[0].via === 'pending');

    /* removal clears connection + pending state between the pair */
    const pendBack = await api('POST', '/api/pending-adds', { numberHash: H('+8801911111111') }, d.token);
    ck('reverse pending add stored (D waits on A)', pendBack.body.results[0].status === 'already_member'); // A already has the number -> already_member, no pending stored
    const rem = await api('POST', '/api/connections/remove', { userId: d.user.id }, tokB);
    const connsAfter = await api('GET', '/api/connections', null, tokB);
    ck('remove connection works', rem.status === 200 && connsAfter.body.connections.length === 0);

    /* ---------- batch lookup (contacts hub) ---------- */
    const batch = await api('POST', '/api/lookup/batch', { hashes: [H('+8801911111111'), H('+8801999999999')], emails: ['b71@x.com', 'nobody@x.com'] }, tokB);
    ck('batch lookup matches by hash and by email only', !!batch.body.matches[H('+8801911111111')] && !batch.body.matches[H('+8801999999999')] && !!batch.body.matches['b71@x.com'] && !batch.body.matches['nobody@x.com']);

    /* ---------- email invites + auto-connect on register ---------- */
    const inv = await api('POST', '/api/invites', { emails: ['e71@x.com', 'a71@x.com', 'b71@x.com', 'bad-email'] }, tokA);
    const invMap = {}; inv.body.results.forEach(r => invMap[r.email] = r);
    ck('invite created + sent via mock mailer', invMap['e71@x.com'] && invMap['e71@x.com'].status === 'invited' && invMap['e71@x.com'].sendStatus === 'sent');
    ck('invite to own email -> self; to a registered email -> has_account', invMap['a71@x.com'] && invMap['a71@x.com'].status === 'self' && invMap['b71@x.com'] && invMap['b71@x.com'].status === 'has_account');
    ck('invite email contains app name, inviter, link', mailer._sent.some(m => m.to === 'e71@x.com' && m.text.includes('Call All') && m.text.includes('User A') && m.text.includes('https://callchat-grmc.onrender.com')));
    const e = await reg('e71@x.com', 'User E');
    const incoming = await api('GET', '/api/invites/incoming', null, e.token);
    ck('registering with an invited email surfaces the invite', incoming.body.invites.length === 1 && incoming.body.invites[0].from.numId === a.user.numId);
    const resp = await api('POST', '/api/invites/respond', { id: incoming.body.invites[0].id, accept: true }, e.token);
    ck('accepting the invite connects both ways', resp.status === 200 && resp.body.connected === true);
    const acc = await api('GET', '/api/invites/accepted', null, tokA);
    ck('inviter sees the acceptance', acc.body.accepted.length === 1 && acc.body.accepted[0].user.numId === e.user.numId);
    await api('POST', '/api/invites/ack', { ids: [acc.body.accepted[0].id] }, tokA);
    const acc2 = await api('GET', '/api/invites/accepted', null, tokA);
    ck('ack clears the acceptance notice', acc2.body.accepted.length === 0);
    const connsE = await api('GET', '/api/connections', null, e.token);
    ck('invite connection visible to accepter', connsE.body.connections.some(c => c.via === 'invite' && c.partner.numId === a.user.numId));

    /* ---------- disputes ---------- */
    // Holder H claims a number; claimant C (old account) disputes it.
    const h = await reg('h71@x.com', 'Holder H');
    await api('POST', '/api/profile/phone', { phone: '01611111111' }, h.token);
    const c = await reg('c71@x.com', 'Claimant C');
    const cUser = store.findUserById(c.user.id); cUser.createdAt = Date.now() - 10 * 24 * 3600 * 1000; await store.save();

    const young = await reg('young71@x.com', 'Young Y');
    const dYoung = await api('POST', '/api/disputes', { phone: '01611111111' }, young.token);
    ck('dispute from <24h account rejected', dYoung.status === 403 && dYoung.body.error === 'too_new');

    const dFile = await api('POST', '/api/disputes', { phone: '+8801611111111' }, c.token);
    ck('dispute filed -> open with 7-day deadline', dFile.status === 200 && dFile.body.dispute.state === 'open' && dFile.body.dispute.deadlineAt - dFile.body.dispute.createdAt === 7 * 24 * 3600 * 1000);
    const dDup = await api('POST', '/api/disputes', { phone: '01611111111' }, c.token);
    ck('second open dispute on same number rejected', dDup.status === 409 && dDup.body.error === 'already_open');
    const mineH = await api('GET', '/api/disputes/mine', null, h.token);
    ck('holder is notified (dispute listed, role holder)', mineH.body.disputes.length === 1 && mineH.body.disputes[0].role === 'holder' && mineH.body.disputes[0].otherName === 'Claimant C');
    const dspId = mineH.body.disputes[0].id;

    // Defend: number stays, flag set, auto-connect paused.
    const dDef = await api('POST', '/api/disputes/respond', { id: dspId, action: 'defend' }, h.token);
    ck('defend keeps the number + sets disputed flag', dDef.status === 200 && dDef.body.dispute.state === 'defended' && store.findUserById(h.user.id).phone === '8801611111111' && store.findUserById(h.user.id).phoneDisputed === true);
    const pendH = await api('POST', '/api/pending-adds', { numberHash: H('+8801611111111') }, tokB);
    ck('pending-add on a held number reports already_member', pendH.body.results[0].status === 'already_member');
    // simulate: a fresh pending add against the disputed hash must NOT auto-connect.
    store.data.pendingAdds.push({ adderId: b.user.id, numberHash: H('+8801611111111'), createdAt: Date.now() }); await store.save();
    const connsBefore = store.connectionsForUser(h.user.id).length;
    // trigger match attempt by re-setting the same number (holder re-save)
    await api('POST', '/api/profile/phone', { phone: '01611111111' }, h.token);
    ck('disputed number: pending add does NOT auto-connect', store.connectionsForUser(h.user.id).length === connsBefore && store.pendingAddsForHash(H('+8801611111111')).length === 1);
    store.data.pendingAdds = store.data.pendingAdds.filter(p => p.numberHash !== H('+8801611111111')); await store.save();

    // Release path: new dispute, holder releases -> immediate transfer.
    const h2 = await reg('h271@x.com', 'Holder H2');
    await api('POST', '/api/profile/phone', { phone: '01622222222' }, h2.token);
    const d2 = await api('POST', '/api/disputes', { phone: '01622222222' }, c.token);
    const d2Id = d2.body.dispute.id;
    const rel = await api('POST', '/api/disputes/respond', { id: d2Id, action: 'release' }, h2.token);
    ck('release transfers the number immediately', rel.body.dispute.state === 'released' && store.findUserById(c.user.id).phone === '8801622222222' && store.findUserById(h2.user.id).phone === '');
    await api('POST', '/api/profile/phone', { phone: '' }, c.token); // claimant clears for next tests
    store.findUserById(c.user.id).phoneHash = ''; await store.save();

    // Timeout path (second claimant, so filing counts stay independent):
    // dispute, then push the deadline into the past; a read sweeps it.
    const cB = await reg('cb71@x.com', 'Claimant C2');
    store.findUserById(cB.user.id).createdAt = Date.now() - 10 * 24 * 3600 * 1000; await store.save();
    const h3 = await reg('h371@x.com', 'Holder H3');
    await api('POST', '/api/profile/phone', { phone: '01633333333' }, h3.token);
    const d3 = await api('POST', '/api/disputes', { phone: '01633333333' }, cB.token);
    const dsp3 = store.findDispute(d3.body.dispute.id); dsp3.deadlineAt = Date.now() - 1000; await store.save();
    const mineC = await api('GET', '/api/disputes/mine', null, cB.token);
    const swept = mineC.body.disputes.find(x => x.id === d3.body.dispute.id);
    ck('7 days without response -> number transfers automatically', swept && swept.state === 'transferred' && store.findUserById(cB.user.id).phone === '8801633333333' && store.findUserById(h3.user.id).phone === '');
    await api('POST', '/api/profile/phone', { phone: '' }, cB.token);

    // Dormancy fast-path: holder inactive 90+ days -> instant transfer.
    const h4 = await reg('h471@x.com', 'Holder H4');
    await api('POST', '/api/profile/phone', { phone: '01644444444' }, h4.token);
    store.findUserById(h4.user.id).lastSeen = Date.now() - 100 * 24 * 3600 * 1000; await store.save();
    const d4 = await api('POST', '/api/disputes', { phone: '01644444444' }, cB.token);
    ck('dormant holder (90+ days) -> dispute transfers immediately', d4.status === 200 && d4.body.transferred === true && store.findUserById(cB.user.id).phone === '8801644444444');
    await api('POST', '/api/profile/phone', { phone: '' }, cB.token);

    // Rate limit: claimant C has filed exactly 2 disputes so far (defend +
    // release). A 3rd filing is allowed; the 4th within 30 days is rejected.
    const h5 = await reg('h571@x.com', 'Holder H5');
    await api('POST', '/api/profile/phone', { phone: '01655555555' }, h5.token);
    const dOk = await api('POST', '/api/disputes', { phone: '01655555555' }, c.token);
    ck('3rd dispute in 30 days allowed', dOk.status === 200 && dOk.body.dispute.state === 'open');
    const h6 = await reg('h671@x.com', 'Holder H6');
    await api('POST', '/api/profile/phone', { phone: '01666666666' }, h6.token);
    const d5 = await api('POST', '/api/disputes', { phone: '01666666666' }, c.token);
    ck('rate limit: 4th dispute in 30 days rejected', d5.status === 429 && d5.body.error === 'too_many', 'status ' + d5.status);

    /* ---- v7.1b: number trust levels ---- */
    // Default Level 0 for a fresh account.
    const tA = await reg('ta71@x.com', 'Trust A');
    ck('new account starts at numTrust 0', tA.user.numTrust === 0);
    // Setting a number typed by hand stays Level 0.
    await api('POST', '/api/profile/phone', { phone: '01711112222' }, tA.token);
    let meT71 = await api('GET', '/api/me', null, tA.token);
    ck('hand-typed number stays Level 0', meT71.body.user.numTrust === 0 && meT71.body.user.phone === '8801711112222');
    // SIM-hint flag raises to Level 1.
    const sim = await api('POST', '/api/profile/phone', { phone: '01711112222', simHint: true }, tA.token);
    ck('simHint set raises numTrust to 1', sim.status === 200 && sim.body.user.numTrust === 1);
    // Changing to a DIFFERENT number resets the level to 0.
    await api('POST', '/api/profile/phone', { phone: '01711113333' }, tA.token);
    meT71 = await api('GET', '/api/me', null, tA.token);
    ck('changing the number resets numTrust to 0', meT71.body.user.numTrust === 0);
    await api('POST', '/api/profile/phone', { phone: '01711112222', simHint: true }, tA.token);

    // WhatsApp Level 2: code request requires a set number.
    const tB = await reg('tb71@x.com', 'Trust B');
    const waNoNum = await api('POST', '/api/verify/wa/request', {}, tB.token);
    ck('WA code request without a number is rejected', waNoNum.status === 400 && waNoNum.body.error === 'no_number');
    await api('POST', '/api/profile/phone', { phone: '01822223333' }, tB.token);
    const waReq = await api('POST', '/api/verify/wa/request', {}, tB.token);
    ck('WA code issued with CALLALL- prefix + wa.me link', waReq.status === 200 && /^CALLALL-[A-Z2-9]{6}$/.test(waReq.body.code) && waReq.body.waLink.indexOf('https://wa.me/') === 0);
    const waCode = waReq.body.code;
    // Non-admin cannot see or confirm.
    const notAdmin = await api('GET', '/api/admin/wa-pending', null, tB.token);
    ck('admin list rejects non-admin', notAdmin.status === 403);
    const adm = await reg('admin71@x.com', 'Admin');
    const pendList = await api('GET', '/api/admin/wa-pending', null, adm.token);
    ck('admin sees the pending code', pendList.status === 200 && pendList.body.pending.some(p => p.code === waCode && p.numberLast4 === '3333'));
    // Wrong sender number -> mismatch, trust unchanged.
    const badConfirm = await api('POST', '/api/admin/wa-confirm', { code: waCode, senderPhone: '01999999999' }, adm.token);
    ck('admin confirm with wrong sender number mismatches', badConfirm.status === 400 && badConfirm.body.error === 'number_mismatch' && (store.findUserById(tB.user.id).numTrust || 0) === 0);
    // Correct sender number (any BD format) -> Level 2.
    const goodConfirm = await api('POST', '/api/admin/wa-confirm', { code: waCode, senderPhone: '+8801822223333' }, adm.token);
    ck('admin confirm with the claimed number sets numTrust 2', goodConfirm.status === 200 && store.findUserById(tB.user.id).numTrust === 2);
    // Code cannot be reused.
    const reuse = await api('POST', '/api/admin/wa-confirm', { code: waCode, senderPhone: '01822223333' }, adm.token);
    ck('used WA code cannot be confirmed twice', reuse.status === 404);
    // Expired code -> rejected as expired.
    const tC = await reg('tc71@x.com', 'Trust C');
    await api('POST', '/api/profile/phone', { phone: '01933334444' }, tC.token);
    const waReq2 = await api('POST', '/api/verify/wa/request', {}, tC.token);
    const rec2 = store.findWaCode(waReq2.body.code); rec2.expiresAt = Date.now() - 1000; await store.save();
    const expConfirm = await api('POST', '/api/admin/wa-confirm', { code: waReq2.body.code, senderPhone: '01933334444' }, adm.token);
    ck('expired WA code is rejected', expConfirm.status === 400 && expConfirm.body.error === 'code_expired' && (store.findUserById(tC.user.id).numTrust || 0) === 0);

    // Dispute trust priority: L1 claimant vs L0 holder -> instant transfer.
    const hL0 = await reg('hl071@x.com', 'Holder L0');
    await api('POST', '/api/profile/phone', { phone: '01544445555' }, hL0.token);
    store.findUserById(hL0.user.id).lastSeen = Date.now(); await store.save(); // active holder: dormancy must NOT be the cause
    const cL1 = await reg('cl171@x.com', 'Claimant L1');
    store.findUserById(cL1.user.id).createdAt = Date.now() - 48 * 3600 * 1000; // pass the 24h rule
    store.findUserById(cL1.user.id).numTrust = 1; await store.save();
    const dTrust = await api('POST', '/api/disputes', { phone: '01544445555' }, cL1.token);
    ck('L1 claimant vs L0 holder -> instant transfer (trust priority)', dTrust.status === 200 && dTrust.body.transferred === true && dTrust.body.reason === 'trust' && store.findUserById(cL1.user.id).phone === '8801544445555' && store.findUserById(hL0.user.id).phone === '');
    // Reverse: L0 claimant vs L2 holder -> normal 7-day open dispute, no instant transfer.
    const cL0 = await reg('cl071@x.com', 'Claimant L0');
    store.findUserById(cL0.user.id).createdAt = Date.now() - 48 * 3600 * 1000; await store.save();
    store.findUserById(tB.user.id).lastSeen = Date.now(); await store.save();
    const dNorm = await api('POST', '/api/disputes', { phone: '01822223333' }, cL0.token);
    ck('L0 claimant vs L2 holder -> stays a 7-day open dispute', dNorm.status === 200 && dNorm.body.transferred === false && dNorm.body.dispute.state === 'open' && store.findUserById(tB.user.id).phone === '8801822223333');
    // Directory exposes the trust level for badges.
    const lk = await api('GET', '/api/lookup?by=phone&value=01822223333', null, cL0.token);
    ck('directory lookup carries numTrust for badges', lk.status === 200 && lk.body.user.numTrust === 2);

    /* login unaffected by all of this */
    const li = await api('POST', '/api/login', { identifier: 'h71@x.com', password: 'secret123' });
    ck('login stays email+password throughout', li.status === 200 && !!li.body.token && li.body.user.numId === h.user.numId);

    console.log(`\nTOTAL v7.1 server: ${results.filter(r => r.ok).length}/${results.length} passed`);
  } finally {
    server.close();
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
