/* v7.38 checks (NEXT_VERSION_SCOPE IB-158 সম্পূরণ + IB-159 — লুপ লাইন):
 *  IB-158: _বাঁকা_ লিখলে বাঁকা দেখাবে (fmtRich40-কে মোড়া) — v4.0 #46-এর
 *         **মোটা** / *বাঁকা* + টুলবার আগের মতোই; শব্দের মাঝের
 *         আন্ডারস্কোর (my_file_name) বাঁকা হবে না; ১–১ ও গ্রুপে।
 *  IB-159: প্রোফাইল ছবি (#profAv) ও চ্যাট হেডের ছবিতে (#chAv) চাপ
 *         দিলে বড় করে দেখা (ছবি থাকলে ছবি, না থাকলে নামের অক্ষর
 *         বড় রঙের বৃত্তে); ব্যাকড্রপে চাপ দিলে বা Esc-এ বন্ধ।
 * Run: node test-v737feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.50', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v737 hooks exposed', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.50', w.__v76 && w.__v76.WEB_VER === '7.50', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.50', w.__v77feat && w.__v77feat.WEB_VER === '7.50', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.50', !!(w.__v78reels && w.__v78reels.version === '7.50'));
  ck('WHATS_NEW77 mentions v7.38 features (source)', html.indexOf('মেসেজে _বাঁকা_ লিখলে বাঁকা দেখাবে') >= 0 && html.indexOf('প্রোফাইলের ছবি ও চ্যাট হেডের ছবিতে চাপ দিলে বড় করে দেখা যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  // sendTo spy — records every outgoing P2P packet
  w.eval("window.__sent737=[]; window.__origSendTo737=sendTo; sendTo=function(k,p){ window.__sent737.push({k:k,p:p}); return true; };");
  const sent = () => w.__sent737;

  /* ================= IB-158: _বাঁকা_ ইটালিক ================= */
  ck('IB-158: fmtUnderscore basic', w.__v737.fmtUnderscore('_বাঁকা_ লেখা') === '<i>বাঁকা</i> লেখা', w.__v737.fmtUnderscore('_বাঁকা_ লেখা'));
  ck('IB-158: fmtUnderscore two pairs', w.__v737.fmtUnderscore('_এক_ আর _দুই_') === '<i>এক</i> আর <i>দুই</i>', w.__v737.fmtUnderscore('_এক_ আর _দুই_'));
  ck('IB-158: fmtUnderscore plain unchanged', w.__v737.fmtUnderscore('সাধারণ লেখা') === 'সাধারণ লেখা');
  ck('IB-158: fmtUnderscore snake_case untouched', w.__v737.fmtUnderscore('ফাইল my_file_name পাঠালাম') === 'ফাইল my_file_name পাঠালাম', w.__v737.fmtUnderscore('ফাইল my_file_name পাঠালাম'));
  ck('IB-158: fmtUnderscore unmatched underscore untouched', w.__v737.fmtUnderscore('একটা _ চিহ্ন') === 'একটা _ চিহ্ন');
  ck('IB-158: fmtUnderscore trailing punctuation', w.__v737.fmtUnderscore('এটা _বাঁকা_.') === 'এটা <i>বাঁকা</i>.', w.__v737.fmtUnderscore('এটা _বাঁকা_.'));
  ck('IB-158: fmtRich40 underscore + bold together', (() => { const h = w.eval("fmtRich40('_বাঁকা_ আর **মোটা**')"); return h.indexOf('<i>বাঁকা</i>') >= 0 && h.indexOf('<b>মোটা</b>') >= 0; })(), w.eval("fmtRich40('_বাঁকা_ আর **মোটা**')"));
  ck('IB-158: v4.0 single * still italic (not broken)', w.eval("fmtRich40('*বাঁকা*')") === '<i>বাঁকা</i>', w.eval("fmtRich40('*বাঁকা*')"));
  ck('IB-158: v4.0 double ** still bold (not broken)', w.eval("fmtRich40('**মোটা**')") === '<b>মোটা</b>', w.eval("fmtRich40('**মোটা**')"));
  ck('IB-158: v4.0 code still code', w.eval("fmtRich40('`কোড`')") === '<code>কোড</code>', w.eval("fmtRich40('`কোড`')"));
  ck('IB-158: HTML in message stays escaped', (() => { const h = w.eval("fmtRich40('<script>alert(1)</script> _বাঁকা_')"); return h.indexOf('<script>alert') < 0 && h.indexOf('&lt;script&gt;') >= 0 && h.indexOf('<i>বাঁকা</i>') >= 0; })(), w.eval("fmtRich40('<script>alert(1)</script> _বাঁকা_')"));
  // rendered in a 1-1 chat
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'_বাঁকা_ লেখা',ts:1700000010000},{from:'me',kind:'text',text:'**মোটা** আর *ইটালিক*',ts:1700000011000},{from:'them',kind:'text',text:'সাধারণ লেখা',ts:1700000012000},{from:'them',kind:'image',text:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',ts:1700000013000}]; save(); openChat('u:peerA');"); await sleep(150);
  ck('IB-158: rendered underscore message is italic', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 4 && ms[0].querySelector('.fmt40 i') && ms[0].querySelector('.fmt40 i').textContent === 'বাঁকা'; })());
  ck('IB-158: rendered bold+italic message keeps both', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms[1].querySelector('.fmt40 b') && ms[1].querySelector('.fmt40 b').textContent === 'মোটা' && ms[1].querySelector('.fmt40 i') && ms[1].querySelector('.fmt40 i').textContent === 'ইটালিক'; })());
  ck('IB-158: rendered plain message has no b/i', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); const f = ms[2].querySelector('.fmt40'); return f && !f.querySelector('b') && !f.querySelector('i'); })());
  ck('IB-158: image message gets no fmt40 span', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms[3].querySelector('img') && !ms[3].querySelector('.fmt40'); })());
  // re-render: no duplication
  w.eval("renderMsgs();"); await sleep(80);
  ck('IB-158: formatting survives re-render without duplication', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 4 && ms[0].querySelectorAll('.fmt40 i').length === 1 && ms[1].querySelectorAll('.fmt40 b').length === 1; })());
  // rendered in a group chat
  w.eval("S.groups.push({id:'g737',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'}]}); S.chats['grp:g737']=[{from:'them',kind:'text',text:'গ্রুপে _বাঁকা_',ts:1700000020000,who:'বন্ধু এ'}]; save(); openGroup('g737');"); await sleep(150);
  ck('IB-158: rendered underscore message in group is italic', (() => { const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 1 && ms[0].querySelector('.fmt40 i') && ms[0].querySelector('.fmt40 i').textContent === 'বাঁকা'; })());

  /* ================= IB-159: প্রোফাইল/চ্যাট হেডের ছবি বড় করে দেখা ================= */
  const avOpen = () => { const ov = $('avZoom737'); return ov && ov.style.display === 'flex'; };
  // own profile avatar, no photo -> initials circle
  w.eval("document.getElementById('profAv').click();"); await sleep(80);
  ck('IB-159: clicking profAv opens the viewer', avOpen());
  ck('IB-159: viewer shows my name', $('avZoomName737').textContent === 'টেস্ট', $('avZoomName737').textContent);
  ck('IB-159: no photo -> initials circle', (() => { const b = $('avZoomBody737'); return b && b.querySelector('div') && b.querySelector('div').textContent === 'ট' && !b.querySelector('img'); })());
  ck('IB-159: profAv has zoom cursor rule + title', $('profAv').title === 'বড় করে দেখুন' && w.document.head.textContent.indexOf('#profAv{cursor:zoom-in}') >= 0);
  // close button hides
  w.eval("document.getElementById('avZoomClose737').click();"); await sleep(60);
  ck('IB-159: close button hides the viewer', !avOpen());
  // own profile avatar, with photo -> img
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("S.profile.avatar='" + IMG + "'; save();");
  w.eval("document.getElementById('profAv').click();"); await sleep(80);
  ck('IB-159: photo avatar shows big img', (() => { const b = $('avZoomBody737'); const im = b && b.querySelector('img'); return avOpen() && !!im && im.getAttribute('src') === IMG; })());
  // Esc closes
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(60);
  ck('IB-159: Esc closes the viewer', !avOpen());
  w.eval("S.profile.avatar=''; save();");
  // chat head avatar, 1-1, no photo -> friend initials circle
  w.eval("openChat('u:peerA');"); await sleep(120);
  ck('IB-159: chAv has zoom cursor + title', $('chAv').title === 'বড় করে দেখুন');
  w.eval("document.getElementById('chAv').click();"); await sleep(80);
  ck('IB-159: clicking chAv opens the viewer', avOpen());
  ck('IB-159: viewer shows friend name', $('avZoomName737').textContent === 'বন্ধু এ', $('avZoomName737').textContent);
  ck('IB-159: friend without photo -> initials circle', (() => { const b = $('avZoomBody737'); return b && b.querySelector('div') && b.querySelector('div').textContent.indexOf('ব') >= 0 && !b.querySelector('img'); })());
  // backdrop click closes
  w.eval("document.getElementById('avZoom737').click();"); await sleep(60);
  ck('IB-159: backdrop click closes the viewer', !avOpen());
  // chat head avatar, friend with photo -> img
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true,avatar:'" + IMG + "'},true); openChat('u:peerA');"); await sleep(120);
  w.eval("document.getElementById('chAv').click();"); await sleep(80);
  ck('IB-159: friend photo shows big img', (() => { const b = $('avZoomBody737'); const im = b && b.querySelector('img'); return avOpen() && !!im && im.getAttribute('src') === IMG; })());
  w.eval("__v737.closeAvZoom();"); await sleep(40);
  // group chat head -> group name + emoji circle
  w.eval("openGroup('g737');"); await sleep(120);
  w.eval("document.getElementById('chAv').click();"); await sleep(80);
  ck('IB-159: group chAv shows group name', avOpen() && $('avZoomName737').textContent === 'টেস্ট গ্রুপ', $('avZoomName737').textContent);
  ck('IB-159: group shows emoji circle, no img', (() => { const b = $('avZoomBody737'); return b && b.querySelector('div') && b.querySelector('div').textContent.indexOf('👨') >= 0 && !b.querySelector('img'); })());
  w.eval("__v737.closeAvZoom();"); await sleep(40);
  // no chat open -> openAvZoom('chat') is false
  w.eval("document.getElementById('backBtn').click();"); await sleep(80);
  ck('IB-159: openAvZoom chat with no chat open is false', w.__v737.openAvZoom('chat') === false);
  ck('IB-159: openAvZoom me with no profile is guarded', w.eval("(function(){ var p=S.profile; S.profile=null; var r=__v737.openAvZoom('me'); S.profile=p; return r; })()") === false);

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
