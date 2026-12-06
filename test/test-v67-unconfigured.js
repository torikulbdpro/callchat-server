'use strict';
/*
 * CallChat server - v6.7 "no email transport configured" tests.
 * The reset/OTP surface must honestly report itself unavailable (503 with
 * the Bangla guidance) instead of pretending to send codes.
 * Run: node test/test-v67-unconfigured.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18097;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.PORT = String(PORT);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'callchat-test67u-'));
delete process.env.MAIL_TRANSPORT;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.SIGNUP_OTP;
delete process.env.GOOGLE_CLIENT_ID;

const { server } = require('../server');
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

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const cfg = await api('GET', '/api/config');
    ck('config: no transport -> emailService/resetActive false', cfg.status === 200 && cfg.body.emailService === false && cfg.body.resetActive === false && cfg.body.otpActive === false);
    const health = await api('GET', '/api/health');
    ck('health reports emailService false', health.status === 200 && health.body.emailService === false);
    const fg = await api('POST', '/api/password/forgot', { email: 'someone@example.com' });
    ck('forgot is honestly unavailable (503)', fg.status === 503 && fg.body.error === 'reset_unavailable');
    ck('forgot message carries the Bangla guidance', !!fg.body.message && fg.body.message.includes('ইমেইল সেবা যুক্ত হলেই'));
    const rs = await api('POST', '/api/password/reset', { email: 'someone@example.com', code: '123456', newPassword: 'newpass123' });
    ck('reset is honestly unavailable (503)', rs.status === 503 && rs.body.error === 'reset_unavailable');
    // Registration itself does NOT depend on email transport.
    const reg = await api('POST', '/api/register', { email: 'plain67@example.com', password: 'secret123' });
    ck('email registration still works without a mail transport', reg.status === 201 && !!reg.body.token);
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
