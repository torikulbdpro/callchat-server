'use strict';
/*
 * CallChat server - email transport (v6.7).
 *
 * Exactly one transport is active, chosen from the environment:
 *   1. MAIL_TRANSPORT=mock            -> captures mail in-memory (tests only;
 *                                        never set this in production).
 *   2. RESEND_API_KEY set             -> Resend HTTPS API.
 *   3. SMTP_USER + SMTP_PASS set      -> SMTP (default host smtp.gmail.com,
 *                                        i.e. a Gmail app password; override
 *                                        with SMTP_HOST / SMTP_PORT).
 * If none is configured, configured() is false and callers must honestly
 * report that email features (password reset, signup OTP) are not active -
 * the server never pretends to send a code it cannot send.
 *
 * MAIL_FROM sets the From address (default: SMTP_USER, or the Resend
 * onboarding sender when only a Resend key is present).
 */
const net = require('net');
const tls = require('tls');

const _sent = []; // mock transport capture (tests read this)

function activeTransport() {
  if (process.env.MAIL_TRANSPORT === 'mock') return 'mock';
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  return null;
}
function configured() { return activeTransport() !== null; }
function fromAddress() {
  if (process.env.MAIL_FROM) return process.env.MAIL_FROM;
  if (process.env.EMAIL_FROM) return process.env.EMAIL_FROM; // Render env name used by the Call All deployment
  if (process.env.SMTP_USER) return process.env.SMTP_USER;
  return 'Call All <onboarding@resend.dev>';
}
function bareAddress(a) { const m = String(a || '').match(/<([^>]+)>/); return m ? m[1] : String(a || '').trim(); }

/* ---------------- Resend ---------------- */
async function sendViaResend(mail) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: fromAddress(), to: [mail.to], subject: mail.subject, text: mail.text })
  });
  if (!r.ok) throw new Error('resend status ' + r.status);
}

/* ---------------- minimal SMTP client ----------------
 * Line-based protocol runner: implicit TLS (port 465) or STARTTLS (587),
 * AUTH LOGIN. Just enough of RFC 5321 for Gmail-style submission servers. */
class SmtpConn {
  constructor(sock) {
    this.sock = sock; this.buf = ''; this.waiters = [];
    sock.on('data', c => {
      this.buf += c.toString('utf8');
      let i;
      while ((i = this.buf.indexOf('\r\n')) >= 0) {
        const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 2);
        if (line.length >= 4 && line[3] === '-') continue; // multiline: wait for final line
        const w = this.waiters.shift();
        if (w) w({ code: parseInt(line.slice(0, 3), 10), line });
      }
    });
    sock.on('error', e => { const w = this.waiters.splice(0); w.forEach(x => x({ code: -1, line: String(e && e.message || e) })); });
  }
  reply() { return new Promise(r => this.waiters.push(r)); }
  async expect(want, what) {
    const r = await this.reply();
    if (r.code !== want) throw new Error('smtp ' + what + ': got ' + r.code + ' ' + r.line);
    return r;
  }
  send(s) { this.sock.write(s + '\r\n'); }
  upgrade(host) {
    return new Promise((resolve, reject) => {
      const up = tls.connect({ socket: this.sock, servername: host }, () => {
        // Rebind the protocol runner onto the upgraded socket.
        this.sock = up; this.buf = ''; this.waiters = [];
        up.on('data', c => {
          this.buf += c.toString('utf8');
          let i;
          while ((i = this.buf.indexOf('\r\n')) >= 0) {
            const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 2);
            if (line.length >= 4 && line[3] === '-') continue;
            const w = this.waiters.shift();
            if (w) w({ code: parseInt(line.slice(0, 3), 10), line });
          }
        });
        up.on('error', e => { const w = this.waiters.splice(0); w.forEach(x => x({ code: -1, line: String(e && e.message || e) })); });
        resolve();
      });
      up.on('error', reject);
    });
  }
}

async function smtpSend(mail) {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  const from = bareAddress(fromAddress());
  const sock = port === 465
    ? await new Promise((res, rej) => { const s = tls.connect({ host, port, servername: host }, () => res(s)); s.on('error', rej); })
    : await new Promise((res, rej) => { const s = net.connect({ host, port }, () => res(s)); s.on('error', rej); });
  const c = new SmtpConn(sock);
  const timer = setTimeout(() => { try { sock.destroy(); } catch (_) {} }, 25000);
  try {
    await c.expect(220, 'greeting');
    c.send('EHLO callall.local'); await c.expect(250, 'ehlo');
    if (port !== 465) {
      c.send('STARTTLS'); await c.expect(220, 'starttls');
      await c.upgrade(host);
      c.send('EHLO callall.local'); await c.expect(250, 'ehlo2');
    }
    c.send('AUTH LOGIN'); await c.expect(334, 'auth1');
    c.send(Buffer.from(user).toString('base64')); await c.expect(334, 'auth2');
    c.send(Buffer.from(pass).toString('base64')); await c.expect(235, 'auth3');
    c.send('MAIL FROM:<' + from + '>'); await c.expect(250, 'mailfrom');
    c.send('RCPT TO:<' + mail.to + '>'); await c.expect(250, 'rcpt');
    c.send('DATA'); await c.expect(354, 'data');
    const body = 'From: ' + fromAddress() + '\r\nTo: ' + mail.to + '\r\nSubject: ' + mail.subject +
      '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' +
      String(mail.text || '').replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..') + '\r\n.';
    c.send(body); await c.expect(250, 'body');
    try { c.send('QUIT'); } catch (_) {}
  } finally {
    clearTimeout(timer);
    try { sock.end(); } catch (_) {}
  }
}

async function sendMail(mail) {
  const t = activeTransport();
  if (!t) throw new Error('email transport not configured');
  if (!mail || !mail.to || !mail.subject) throw new Error('bad mail');
  if (t === 'mock') { _sent.push({ to: mail.to, subject: mail.subject, text: mail.text, at: Date.now() }); return; }
  if (t === 'resend') return sendViaResend(mail);
  return smtpSend(mail);
}

module.exports = { sendMail, configured, activeTransport, fromAddress, _sent };
