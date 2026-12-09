/* v7.67 checks (NEXT_VERSION_SCOPE IB-163 সম্পূর্ণ + IB-164 + IB-166 — লুপ লাইন):
 *  IB-163 সম্পূর্ণ: গ্রুপের শেষ মেসেজে সব ধরনের মেসেজে (ছবি/ভয়েসসহ)
 *         পাঠকের নাম — অন্যের মেসেজে "নাম: …", নিজের মেসেজে "✓✓ আপনি: …"।
 *         ১-১ চ্যাটের প্রিভিউ আগের মতোই।
 *  IB-164: স্ট্যাটাস কে দেখেছে — বন্ধু শেয়ার করা স্ট্যাটাস খুললে
 *         statusSeen740 রসিদ আসে; নিজের স্ট্যাটাসের নিচে দেখেছে এমন
 *         বন্ধুদের নাম দেখাবে (ডুপ্লিকেট নয়, দ্বিতীয়বার খুললে আবার নয়)।
 *  IB-166: একা ইমোজির মেসেজ বড় করে — শুধু একটা ইমোজি হলেই বড় ক্লাস।
 * Run: node test-v740feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

function makeDom() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented|Could not load|media/i.test(e.message)) errors.push('jsdom: ' + e.message); });
  const dom = new JSDOM(html, {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.__FakePeerInstances = [];
      w.Peer = class FakePeer {
        constructor(id, o) { this.id = id; this._h = {}; this.destroyed = false; w.__FakePeerInstances.push(this); setTimeout(() => this.emit('open', id), 5); }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        connect() { return { on() {}, send() {}, close() {} }; }
        call() { return { on() {}, close() {} }; }
        reconnect() {}
        destroy() { this.destroyed = true; }
      };
      w.WebSocket = class FakeWS {
        constructor(url) { this.url = String(url); this.readyState = 1; this._l = {}; this.closeCalls = 0; }
        addEventListener(ev, fn) { (this._l[ev] = this._l[ev] || []).push(fn); }
        removeEventListener() {}
        send() {}
        close() { this.readyState = 3; this.closeCalls++; }
      };
      w.fetch = (url, o) => {
        const u = String(url);
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.67', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; }
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { for (let i = 0; i < arr.length; i++) arr[i] = 128; } }; }
        createOscillator() { return { frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
        createGain() { return { gain: { value: 0, exponentialRampToValueAtTime() {} }, connect() {} }; }
        close() { this.state = 'closed'; }
      };
      const noop = () => {};
      w.__fakeCtx730 = {
        fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
        fillRect: noop, clearRect: noop, drawImage: noop, beginPath: noop, moveTo: noop,
        lineTo: noop, stroke: noop, fill: noop, save: noop, restore: noop, translate: noop,
        scale: noop, rotate: noop, arc: noop, fillText: noop, strokeText: noop,
        measureText: () => ({ width: 10 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createPattern: () => null,
        getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
        putImageData: noop, setLineDash: noop, closePath: noop, clip: noop, rect: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, setTransform: noop
      };
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx730; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      w.URL.createObjectURL = function (b) { return 'blob:fake737'; };
      w.URL.revokeObjectURL = function () {};
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

(async () => {
  const A = makeDom();
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v740 hooks exposed', !!w.__v740 && w.__v740.version === '7.40');
  ck('v739 hooks still intact', !!w.__v739 && w.__v739.version === '7.39');
  ck('v738 hooks still intact', !!w.__v738 && w.__v738.version === '7.38');
  ck('v737 hooks still intact', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.67', w.__v76 && w.__v76.WEB_VER === '7.67', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.67', w.__v77feat && w.__v77feat.WEB_VER === '7.67', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.67', !!(w.__v78reels && w.__v78reels.version === '7.67'));
  ck('WHATS_NEW77 mentions v7.67 features (source)', html.indexOf('স্ট্যাটাস কে দেখেছে') >= 0 && html.indexOf('একা ইমোজি') >= 0 && html.indexOf('"আপনি:"') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  // sendTo spy — records every outgoing P2P packet
  w.eval("window.__sent737=[]; window.__origSendTo737=sendTo; sendTo=function(k,p){ window.__sent737.push({k:k,p:p}); return true; };");
  const sent = () => w.__sent737;

  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  w.eval("S.groups.push({id:'g737',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'}]}); save();");

  /* ================= IB-163 সম্পূর্ণ: গ্রুপ প্রিভিউতে পাঠকের নাম ================= */
  ck('IB-163: 1-1 own text preview unchanged', w.__v740.msgPreview({from:'me',kind:'text',text:'হ্যালো',ts:1700000010000}) === '✓✓ হ্যালো');
  ck('IB-163: 1-1 incoming text preview unchanged', w.__v740.msgPreview({from:'them',kind:'text',text:'হ্যালো',ts:1700000010000}) === 'হ্যালো');
  ck('IB-163: group text from other shows name', w.__v740.msgPreview({from:'them',kind:'text',text:'হ্যালো',ts:1700000010000,who:'বন্ধু এ'}) === 'বন্ধু এ: হ্যালো');
  ck('IB-163: group text from me shows আপনি', w.__v740.msgPreview({from:'me',kind:'text',text:'হ্যালো',ts:1700000010000,who:'টেস্ট'}) === '✓✓ আপনি: হ্যালো');
  ck('IB-163: group image from other shows name', w.__v740.msgPreview({from:'them',kind:'image',text:IMG,ts:1700000010000,who:'বন্ধু এ'}) === 'বন্ধু এ: 📷 ছবি');
  ck('IB-163: group image from me shows আপনি', w.__v740.msgPreview({from:'me',kind:'image',text:IMG,ts:1700000010000,who:'টেস্ট'}) === '✓✓ আপনি: 📷 ছবি');
  ck('IB-163: group audio from other shows name', w.__v740.msgPreview({from:'them',kind:'audio',text:'blob:x',ts:1700000010000,who:'বন্ধু বি'}) === 'বন্ধু বি: 🎤 ভয়েস মেসেজ');
  ck('IB-163: group audio from me shows আপনি', w.__v740.msgPreview({from:'me',kind:'audio',text:'blob:x',ts:1700000010000,who:'টেস্ট'}) === '✓✓ আপনি: 🎤 ভয়েস মেসেজ');
  ck('IB-163: empty message safe', w.__v740.msgPreview(null) === '' && w.__v740.msgPreview(undefined) === '');
  w.eval("S.groups.push({id:'g740',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); S.chats['grp:g740']=[{from:'them',kind:'image',text:'" + IMG + "',ts:1700000011000,who:'বন্ধু এ'}]; save(); renderChatList();");
  ck('IB-163: chat list group row shows sender for image', (() => { const s = w.document.querySelector('#chatList [data-group="g740"] .sub'); return !!s && s.textContent.indexOf('বন্ধু এ: 📷 ছবি') >= 0; })());
  w.eval("S.chats['grp:g740']=[{from:'me',kind:'audio',text:'blob:x',ts:1700000012000,who:'টেস্ট'}]; save(); renderChatList();");
  ck('IB-163: chat list group row shows আপনি for own audio', (() => { const s = w.document.querySelector('#chatList [data-group="g740"] .sub'); return !!s && s.textContent.indexOf('✓✓ আপনি: 🎤 ভয়েস মেসেজ') >= 0; })());

  /* ================= IB-166: একা ইমোজির মেসেজ বড় করে ================= */
  ck('IB-166: single emoji detected', w.__v740.isSingleEmoji('😀') === true);
  ck('IB-166: heart with VS16 detected', w.__v740.isSingleEmoji('❤️') === true);
  ck('IB-166: two emojis not single', w.__v740.isSingleEmoji('😀😀') === false);
  ck('IB-166: text+emoji not single', w.__v740.isSingleEmoji('হ্যালো 😀') === false);
  ck('IB-166: plain text not single', w.__v740.isSingleEmoji('হ্যালো') === false);
  ck('IB-166: empty not single', w.__v740.isSingleEmoji('') === false && w.__v740.isSingleEmoji(null) === false);
  ck('IB-166: style element present', !!$('style740') && $('style740').textContent.indexOf('.msg.bigEmoji740') >= 0);
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'😀',ts:1700000010000},{from:'me',kind:'text',text:'হ্যালো',ts:1700000011000},{from:'them',kind:'text',text:'😀😀',ts:1700000012000},{from:'them',kind:'image',text:'" + IMG + "',ts:1700000013000}]; save(); openChat('u:peerA');");
  ck('IB-166: only single-emoji msg gets big class', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 4 && ms[0].classList.contains('bigEmoji740') && !ms[1].classList.contains('bigEmoji740') && !ms[2].classList.contains('bigEmoji740') && !ms[3].classList.contains('bigEmoji740'); })());

  /* ================= IB-164: স্ট্যাটাস কে দেখেছে ================= */
  const STS = Date.now() - 3600000;
  w.eval("S.statuses=[{text:'আজ ভালো লাগছে',ts:" + STS + "}]; save();");
  ck('IB-164: recordSeen stores viewer', w.__v740.recordSeen('u:peerA', { sts: STS, from: { key: 'u:peerA', name: 'বন্ধু এ' } }) === true);
  ck('IB-164: statusSeenList returns name', JSON.stringify(w.__v740.statusSeenList(STS)) === JSON.stringify(['বন্ধু এ']));
  ck('IB-164: duplicate viewer not added twice', (() => { w.__v740.recordSeen('u:peerA', { sts: STS, from: { key: 'u:peerA', name: 'বন্ধু এ' } }); return w.__v740.statusSeenList(STS).length === 1; })());
  ck('IB-164: second viewer added', (() => { w.__v740.recordSeen('u:peerB', { sts: STS, from: { key: 'u:peerB', name: 'বন্ধু বি' } }); const l = w.__v740.statusSeenList(STS); return l.length === 2 && l[0] === 'বন্ধু এ' && l[1] === 'বন্ধু বি'; })());
  ck('IB-164: unknown status ts safe', w.__v740.statusSeenList(12345).length === 0);
  ck('IB-164: handleData records seen receipt', (() => { const n0 = w.__v740.statusSeenList(STS).length; w.eval("handleData('u:peerA',{type:'statusSeen740',sts:" + STS + ",from:{key:'u:peerA',name:'বন্ধু এ'}});"); return w.__v740.statusSeenList(STS).length === n0; })());
  w.eval("openStatus();"); await sleep(120);
  ck('IB-164: seen line shows under my status', (() => { const d = w.document.querySelector('#statusView [data-seen740]'); return !!d && d.textContent.indexOf('বন্ধু এ') >= 0 && d.textContent.indexOf('বন্ধু বি') >= 0; })());
  ck('IB-164: seen line has honest limit hint', (() => { const d = w.document.querySelector('#statusView [data-seen740]'); return !!d && d.textContent.indexOf('শুধু নতুন সংস্করণের অনলাইন বন্ধুরা') >= 0; })());
  w.eval("document.getElementById('statusModal').classList.remove('open');");
  const FTS = Date.now() - 1800000;
  w.eval("S.friendStatus66['u:peerA']={text:'বন্ধুর স্ট্যাটাস',ts:" + FTS + ",name:'বন্ধু এ'}; save(); renderStatus();");
  await sleep(120);
  ck('IB-164: friend status chip exists', !!w.document.querySelector('#statusStrip .fsChip66'));
  const n0 = sent().length;
  w.eval("document.querySelector('#statusStrip .fsChip66').click();"); await sleep(300);
  ck('IB-164: friend status sheet opens', !!$('fsSheet728'));
  ck('IB-164: seen receipt sent to friend', sent().slice(n0).some(function (s) { return s.p && s.p.type === 'statusSeen740' && s.p.sts === FTS && s.k === 'u:peerA'; }));
  const n1 = sent().length;
  w.eval("document.getElementById('fsSheet728').remove();");
  w.eval("document.querySelector('#statusStrip .fsChip66').click();"); await sleep(300);
  ck('IB-164: receipt not re-sent on second open', sent().length === n1);
  w.eval("document.getElementById('fsSheet728').remove();");

  /* ================= v739 রিগ্রেশন (IB-161 আগের মতোই) ================= */
  ck('regression: v739 group photo set/read still works', w.__v739.setGrpPhoto('g739r', IMG) === true && w.__v739.grpPhoto('g739r') === IMG);
  ck('regression: v739 grpAvCell still renders img', w.__v739.grpAvCell({ id: 'g739r' }, 52, 21).indexOf('<img') >= 0);
  ck('regression: v739 photo change sends no P2P packet', (() => { const n = sent().length; w.__v739.setGrpPhoto('g739r', IMG); return sent().length === n; })());

  /* ================= v738 রিগ্রেশন (IB-160 আগের মতোই) ================= */
  ck('regression: v738 per-contact tone still works', (() => { w.__v738.setContactRingtone('u:peerA', 'chirp'); return w.__v738.getContactRingtone('u:peerA') === 'chirp' && w.__v738.getContactRingtone('u:peerB') !== 'chirp' && w.__v738.toneName('chirp') === 'পাখির ডাক'; })());
  ck('regression: v738 ring button still builds in 1-1 chat', (() => { w.eval("openChat('u:peerA');"); return !!$('ringBtn738'); })());
  ck('regression: v738 picker refuses group chat', (() => { w.eval("openGroup('g737');"); return w.__v738.openRingPicker() === false; })());

  /* ================= v737 রিগ্রেশন (IB-158/159 আগের মতোই) ================= */
  ck('regression: v737 fmtUnderscore still works', w.__v737.fmtUnderscore('_বাঁকা_ লেখা') === '<i>বাঁকা</i> লেখা');
  ck('regression: v737 fmtRich40 bold still works', w.eval("fmtRich40('**মোটা**')") === '<b>মোটা</b>');
  w.eval("document.getElementById('profAv').click();"); await sleep(80);
  ck('regression: v737 avZoom still opens from profAv', $('avZoom737') && $('avZoom737').style.display === 'flex');
  w.eval("__v737.closeAvZoom();"); await sleep(40);
  ck('regression: v737 avZoom still closes', !$('avZoom737') || $('avZoom737').style.display !== 'flex');

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v736 gtyping still shows the typer', (() => { w.eval("openGroup('g737');"); w.eval("handleData('u:peerA',{type:'gtyping',gid:'g737',from:{key:'u:peerA',name:'বন্ধু এ'}});"); return $('typingRow').style.display === 'block' && $('typingRow').textContent.indexOf('বন্ধু এ') >= 0; })());
  ck('regression: v735 image zoom still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'image',text:'" + IMG + "',ts:1700000011000}]; save(); openChat('u:peerA');"); const im = w.document.querySelector('#msgs .msg img[data-z735="1"]'); if (!im) return false; im.click(); return $('imgZoom735').style.display === 'flex'; })());
  ck('regression: v735 status countdown still builds', (() => { w.eval("S.statuses=[{text:'আজ ভালো লাগছে',ts:Date.now()-5400000}]; save(); renderStatus();"); const l = $('myStatusBtn').querySelector('.stLeft735'); return !!l && l.textContent === 'আর ২২ ঘণ্টা'; })());
  ck('regression: v734 mark-all-read button still builds', !!$('markAllReadBtn734'));
  ck('regression: v734 quote jump still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'মূল বার্তা এক',ts:1700000010000},{from:'me',kind:'text',text:'জবাব দিলাম',ts:1700000011000,replyTo:{mts:1700000010000,text:'মূল বার্তা এক',who:'বন্ধু এ'}}]; save(); openChat('u:peerA');"); const q = w.document.querySelector('#msgs .qReply'); if (!q) return false; q.click(); const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 2 && ms[0].classList.contains('msgHitCur713'); })());
  ck('regression: v733 export button still in header', !!$('expBtn733') && $('expBtn733').textContent === '📤');
  ck('regression: v733 auto-reply still off by default', w.__v733.autoReplyCfg().on === false);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
