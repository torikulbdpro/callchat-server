'use strict';
/*
 * CallChat server - v6.7 account-system tests (email transport = mock).
 * Covers: config flags, email-first registration, hard duplicate-email rule,
 * username set/change from profile (+ uniqueness + reserved), legacy
 * username account + add-email, the full forgot/reset flow (wrong code,
 * expired code, attempt cap, generic unknown-email response, old password
 * and old tokens dying), signup-OTP endpoints staying OFF, Google 503 when
 * unconfigured, and account deletion.
 * Run: node test/test-v67.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18098;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test67-'));
process.env.MAIL_TRANSPORT = 'mock';
delete process.env.SIGNUP_OTP;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

const { server, store } = require('../server');
const mailer = require('../mailer');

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
function lastCodeFor(email) {
  const mails = mailer._sent.filter(m => m.to === email);
  if (!mails.length) return null;
  const m = mails[mails.length - 1].text.match(/(\d{6})/);
  return m ? m[1] : null;
}

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    // --- config flags ---
    const cfg = await api('GET', '/api/config');
    ck('config: mock mailer -> emailService+resetActive true', cfg.status === 200 && cfg.body.emailService === true && cfg.body.resetActive === true);
    ck('config: signup OTP off by default, google id empty', cfg.body.otpActive === false && cfg.body.googleClientId === '');

    // --- email-first registration (no identifier, no username) ---
    const reg = await api('POST', '/api/register', { email: 'Rahim67@Example.com', password: 'secret123', name: 'রহিম ৬৭' });
    ck('register by email only', reg.status === 201 && !!reg.body.token && reg.body.user.email === 'rahim67@example.com' && reg.body.user.username === '', 'status ' + reg.status);
    const tokR = reg.body.token;

    // --- duplicate email is a hard reject with the Bangla message ---
    const dup = await api('POST', '/api/register', { email: 'rahim67@example.com', password: 'otherpass1', name: 'Dup' });
    ck('duplicate email rejected 409 email_taken', dup.status === 409 && dup.body.error === 'email_taken');
    ck('duplicate email message is the Bangla guidance', !!dup.body.message && dup.body.message.includes('ইতিমধ্যে অ্যাকাউন্ট আছে'));

    // --- login by email ---
    const li = await api('POST', '/api/login', { identifier: 'rahim67@example.com', password: 'secret123' });
    ck('login by email', li.status === 200 && !!li.body.token);

    // --- username set from profile ---
    const su = await api('POST', '/api/profile/username', { username: '@Rahim_67' }, tokR);
    ck('set username from profile', su.status === 200 && su.body.user.username === 'rahim_67');
    const liU = await api('POST', '/api/login', { identifier: 'rahim_67', password: 'secret123' });
    ck('login by the new username', liU.status === 200 && !!liU.body.token);
    const res1 = await api('POST', '/api/profile/username', { username: 'admin' }, tokR);
    ck('reserved username rejected', res1.status === 400 && res1.body.error === 'reserved_username');
    const bad1 = await api('POST', '/api/profile/username', { username: 'ab' }, tokR);
    ck('too-short username rejected', bad1.status === 400 && bad1.body.error === 'bad_username');
    const noauth = await api('POST', '/api/profile/username', { username: 'some_name1' });
    ck('set username without token is 401', noauth.status === 401);

    // second user cannot take the same username
    const reg2 = await api('POST', '/api/register', { email: 'karim67@example.com', password: 'secret123' });
    ck('register second user (name defaults from email)', reg2.status === 201 && reg2.body.user.name === 'karim67');
    const su2 = await api('POST', '/api/profile/username', { username: 'rahim_67' }, reg2.body.token);
    ck('username uniqueness enforced', su2.status === 409 && su2.body.error === 'username_taken');

    // --- legacy username account keeps working + can add an email ---
    const regL = await api('POST', '/api/register', { name: 'Legacy', identifier: 'legacy_67', password: 'legacy123' });
    ck('legacy register by username', regL.status === 201 && regL.body.user.username === 'legacy_67');
    const liL = await api('POST', '/api/login', { identifier: 'legacy_67', password: 'legacy123' });
    ck('legacy login by username', liL.status === 200);
    const ae = await api('POST', '/api/profile/email', { email: 'legacy67@example.com' }, regL.body.token);
    ck('legacy account adds email', ae.status === 200 && ae.body.user.email === 'legacy67@example.com');
    const aeDup = await api('POST', '/api/profile/email', { email: 'rahim67@example.com' }, regL.body.token);
    ck('add-email uniqueness enforced', aeDup.status === 409 && aeDup.body.error === 'email_taken');

    // --- forgot/reset full flow on the legacy account (reset works for it) ---
    const before = mailer._sent.length;
    const fg = await api('POST', '/api/password/forgot', { email: 'legacy67@example.com' });
    ck('forgot returns generic 200', fg.status === 200 && fg.body.ok === true);
    ck('forgot actually sent a code email', mailer._sent.length === before + 1 && !!lastCodeFor('legacy67@example.com'));
    const code = lastCodeFor('legacy67@example.com');
    const wrong = await api('POST', '/api/password/reset', { email: 'legacy67@example.com', code: code === '000000' ? '111111' : '000000', newPassword: 'newpass123' });
    ck('wrong code rejected', wrong.status === 400 && wrong.body.error === 'bad_code');
    const done = await api('POST', '/api/password/reset', { email: 'legacy67@example.com', code, newPassword: 'newpass123' });
    ck('right code resets the password', done.status === 200 && done.body.ok === true);
    const oldPw = await api('POST', '/api/login', { identifier: 'legacy67@example.com', password: 'legacy123' });
    ck('old password is dead after reset', oldPw.status === 401);
    const newPw = await api('POST', '/api/login', { identifier: 'legacy_67', password: 'newpass123' });
    ck('new password works (login by username too)', newPw.status === 200 && !!newPw.body.token);
    const oldTok = await api('GET', '/api/me', null, regL.body.token);
    ck('pre-reset session token invalidated', oldTok.status === 401);

    // --- unknown email: generic success, nothing sent ---
    const before2 = mailer._sent.length;
    const fgU = await api('POST', '/api/password/forgot', { email: 'nobody67@example.com' });
    ck('forgot for unknown email is generic 200', fgU.status === 200 && fgU.body.ok === true);
    ck('no mail sent for unknown email', mailer._sent.length === before2);

    // --- expired code ---
    const reg3 = await api('POST', '/api/register', { email: 'exp67@example.com', password: 'secret123' });
    ck('register third user', reg3.status === 201);
    await api('POST', '/api/password/forgot', { email: 'exp67@example.com' });
    const expCode = lastCodeFor('exp67@example.com');
    const rec = store.getOtp('exp67@example.com', 'reset');
    rec.expiresAt = Date.now() - 1000; await store.save();
    const expTry = await api('POST', '/api/password/reset', { email: 'exp67@example.com', code: expCode, newPassword: 'whatever123' });
    ck('expired code rejected', expTry.status === 400 && expTry.body.error === 'bad_code');

    // --- attempt cap: 5 wrong tries burn the code ---
    await api('POST', '/api/password/forgot', { email: 'exp67@example.com' });
    const capCode = lastCodeFor('exp67@example.com');
    const wrongCode = capCode === '999999' ? '888888' : '999999';
    for (let i = 0; i < 5; i++) await api('POST', '/api/password/reset', { email: 'exp67@example.com', code: wrongCode, newPassword: 'whatever123' });
    const capTry = await api('POST', '/api/password/reset', { email: 'exp67@example.com', code: capCode, newPassword: 'whatever123' });
    ck('code burned after 5 wrong attempts', (capTry.status === 400 || capTry.status === 429) && capTry.body.error !== undefined);

    // --- signup OTP endpoints stay OFF ---
    const otpReq = await api('POST', '/api/otp/request', { email: 'fresh67@example.com' });
    ck('signup OTP request is 503 while the flag is off', otpReq.status === 503 && otpReq.body.error === 'otp_unavailable');

    // --- google unconfigured ---
    const g = await api('POST', '/api/auth/google', { idToken: 'x.y.z' });
    ck('google sign-in 503 when unconfigured', g.status === 503 && g.body.error === 'google_not_configured');

    // --- account deletion ---
    const reg4 = await api('POST', '/api/register', { email: 'del67@example.com', password: 'delpass123' });
    const tokD = reg4.body.token;
    const delBad = await api('DELETE', '/api/account', { password: 'wrongpass' }, tokD);
    ck('delete with wrong password refused', delBad.status === 401);
    const del = await api('DELETE', '/api/account', { password: 'delpass123' }, tokD);
    ck('delete account with password confirmation', del.status === 200 && del.body.ok === true);
    const liD = await api('POST', '/api/login', { identifier: 'del67@example.com', password: 'delpass123' });
    ck('deleted account cannot log in', liD.status === 401);
    const meD = await api('GET', '/api/me', null, tokD);
    ck('deleted account token is dead', meD.status === 401);
    const regAgain = await api('POST', '/api/register', { email: 'del67@example.com', password: 'delpass123' });
    ck('email is free again after deletion', regAgain.status === 201);
  } catch (e) {
    ck('test run completed without exception', false, e.message);
    console.error(e);
  } finally {
    const pass = results.filter(r => r.ok).length;
    console.log(`\nTOTAL: ${pass}/${results.length} passed`);
    await sleep(300);
    server.close();
    try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) {}
    setTimeout(() => process.exit(process.exitCode || 0), 300);
  }
})();
