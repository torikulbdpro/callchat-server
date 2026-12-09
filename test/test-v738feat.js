/* v7.38 checks (NEXT_VERSION_SCOPE IB-160 — লুপ লাইন):
 *  IB-160: প্রতি বন্ধুর জন্য আলাদা কলের রিংটোন — চ্যাট হেডের 🔔 বোতামে
 *         ওই বন্ধুর সুর বাছা যাবে (গ্লোবাল / ডিফল্ট / ঘণ্টা / নরম /
 *         পাখির ডাক — RINGTONES725-এরই চারটি বিল্ট-ইন সুর); ইনকামিং
 *         কলে incomingCtx.from.key ধরে ওই বন্ধুর সুর বাজে, গ্রুপ কলে
 *         গ্লোবাল সুর; না বাছলে সেটিংসের গ্লোবাল সুর।
 * Run: node test-v738feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.65', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v738 hooks exposed', !!w.__v738 && w.__v738.version === '7.38');
  ck('v737 hooks still intact', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.65', w.__v76 && w.__v76.WEB_VER === '7.65', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.65', w.__v77feat && w.__v77feat.WEB_VER === '7.65', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.65', !!(w.__v78reels && w.__v78reels.version === '7.65'));
  ck('WHATS_NEW77 mentions v7.38 feature (source)', html.indexOf('প্রতি বন্ধুর জন্য আলাদা কলের রিংটোন') >= 0 && html.indexOf('চ্যাটের 🔔 বোতামে বেছে নিন') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  // sendTo spy — records every outgoing P2P packet
  w.eval("window.__sent737=[]; window.__origSendTo737=sendTo; sendTo=function(k,p){ window.__sent737.push({k:k,p:p}); return true; };");
  const sent = () => w.__sent737;

  /* ================= IB-160: প্রতি বন্ধুর জন্য আলাদা রিংটোন ================= */
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  w.eval("S.groups.push({id:'g737',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'}]}); save();");

  /* --- ডিফল্ট: কাস্টম নেই -> গ্লোবাল সুর --- */
  ck('IB-160: no custom tone by default', w.__v738.hasCustomTone('u:peerA') === false);
  ck('IB-160: default follows global (default)', w.__v738.getContactRingtone('u:peerA') === 'default');
  ck('IB-160: global ringtone change is followed', (() => { w.__v725.setRingtone('bell'); return w.__v738.getContactRingtone('u:peerA') === 'bell' && w.__v738.getContactRingtone('u:peerB') === 'bell'; })());
  ck('IB-160: null key falls back to global', w.__v738.getContactRingtone(null) === 'bell');
  ck('IB-160: unknown key falls back to global', w.__v738.getContactRingtone('u:nobody') === 'bell');

  /* --- প্রতি-কন্টাক্ট সেট / পড়া / মোছা --- */
  ck('IB-160: set per-contact tone', w.__v738.setContactRingtone('u:peerA', 'chirp') === true);
  ck('IB-160: peerA now chirp, peerB still global', w.__v738.getContactRingtone('u:peerA') === 'chirp' && w.__v738.getContactRingtone('u:peerB') === 'bell');
  ck('IB-160: hasCustomTone true only for peerA', w.__v738.hasCustomTone('u:peerA') === true && w.__v738.hasCustomTone('u:peerB') === false);
  ck('IB-160: tone stored in S.settings', w.eval("S.settings.contactRingtones738['u:peerA']") === 'chirp');
  ck('IB-160: invalid tone id rejected', w.__v738.setContactRingtone('u:peerA', 'nosuch') === false && w.__v738.getContactRingtone('u:peerA') === 'chirp');
  ck('IB-160: empty key rejected', w.__v738.setContactRingtone('', 'bell') === false);
  ck('IB-160: set to global clears custom', w.__v738.setContactRingtone('u:peerA', 'global') === true && w.__v738.hasCustomTone('u:peerA') === false && w.__v738.getContactRingtone('u:peerA') === 'bell');
  ck('IB-160: clearContactRingtone works', (() => { w.__v738.setContactRingtone('u:peerB', 'soft'); const r = w.__v738.clearContactRingtone('u:peerB'); return r === true && w.__v738.hasCustomTone('u:peerB') === false && w.__v738.getContactRingtone('u:peerB') === 'bell'; })());
  ck('IB-160: toneName returns Bangla name', w.__v738.toneName('chirp') === 'পাখির ডাক' && w.__v738.toneName('bell') === 'ঘণ্টা');

  /* --- ইনকামিং কলে কলারের সুর বাজে --- */
  w.__v738.setContactRingtone('u:peerA', 'chirp');
  w.__v738.setContactRingtone('u:peerB', 'soft');
  ck('IB-160: callerKey reads incomingCtx', (() => { w.eval("incomingCtx={kind:'single',from:{key:'u:peerA',name:'বন্ধু এ'},video:false};"); const k = w.__v738.callerKey(); w.eval("incomingCtx=null;"); return k === 'u:peerA'; })());
  ck('IB-160: callerKey null for group invite', (() => { w.eval("incomingCtx={kind:'group',gid:'g737',gname:'টেস্ট গ্রুপ',video:false};"); const k = w.__v738.callerKey(); w.eval("incomingCtx=null;"); return k === null; })());
  ck('IB-160: ringtoneForCaller picks peerA chirp', (() => { w.eval("incomingCtx={kind:'single',from:{key:'u:peerA',name:'বন্ধু এ'},video:false};"); const t = w.__v738.ringtoneForCaller(); w.eval("incomingCtx=null;"); return t === 'chirp'; })());
  ck('IB-160: ringtoneForCaller picks peerB soft', (() => { w.eval("incomingCtx={kind:'single',from:{key:'u:peerB',name:'বন্ধু বি'},video:false};"); const t = w.__v738.ringtoneForCaller(); w.eval("incomingCtx=null;"); return t === 'soft'; })());
  ck('IB-160: ringtoneForCaller falls back to global for group', (() => { w.eval("incomingCtx={kind:'group',gid:'g737',gname:'টেস্ট গ্রুপ',video:false};"); const t = w.__v738.ringtoneForCaller(); w.eval("incomingCtx=null;"); return t === 'bell'; })());
  /* আসল পথ: onIncomingCall -> startRing বাজায় কলারের সুর */
  w.eval("onIncomingCall({metadata:{video:false},close:function(){}},{key:'u:peerA',name:'বন্ধু এ'});"); await sleep(120);
  ck('IB-160: onIncomingCall rings peerA chirp', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'chirp', JSON.stringify(w.__v725.lastRingtone()));
  ck('IB-160: lastCallerTone records peerA+chirp', w.__v738.lastCallerTone() && w.__v738.lastCallerTone().key === 'u:peerA' && w.__v738.lastCallerTone().tone === 'chirp', JSON.stringify(w.__v738.lastCallerTone()));
  w.eval("stopRing(); incomingCtx=null; document.getElementById('incoming').classList.remove('open');"); await sleep(40);
  w.eval("onIncomingCall({metadata:{video:false},close:function(){}},{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(120);
  ck('IB-160: onIncomingCall rings peerB soft', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'soft', JSON.stringify(w.__v725.lastRingtone()));
  w.eval("stopRing(); incomingCtx=null; document.getElementById('incoming').classList.remove('open');"); await sleep(40);
  /* গ্রুপ ইনভাইটে গ্লোবাল সুর */
  w.eval("onGroupInvite({room:'room-g737',gid:'g737',gname:'টেস্ট গ্রুপ',video:false,members:[],from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(120);
  ck('IB-160: group invite rings global bell', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'bell', JSON.stringify(w.__v725.lastRingtone()));
  w.eval("stopRing(); incomingCtx=null; document.getElementById('incoming').classList.remove('open');"); await sleep(40);
  /* রিং ২.৬ সে পরপর একই সুরে বাজতে থাকে (wsOnInvite65 IIFE-র ভেতরে বলে
     গ্লোবাল থেকে ডাকা যায় না — WS পথও একই incomingCtx + startRing ব্যবহার করে) */
  w.eval("onIncomingCall({metadata:{video:false},close:function(){}},{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(120);
  const at1 = w.__v725.lastRingtone() && w.__v725.lastRingtone().at;
  await sleep(2900);
  ck('IB-160: ring repeats with same peer tone', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'soft' && w.__v725.lastRingtone().at > at1, JSON.stringify(w.__v725.lastRingtone()));
  w.eval("stopRing(); incomingCtx=null; document.getElementById('incoming').classList.remove('open');"); await sleep(40);

  /* --- হেডার 🔔 বোতাম + পিকার --- */
  w.eval("openChat('u:peerA');"); await sleep(150);
  ck('IB-160: ring button exists in 1-1 chat', !!$('ringBtn738'));
  ck('IB-160: ring button title shows peerA tone', $('ringBtn738') && $('ringBtn738').title.indexOf('পাখির ডাক') >= 0, $('ringBtn738') && $('ringBtn738').title);
  ck('IB-160: settings hint row exists', !!$('rtHint738'));
  w.eval("__v738.openRingPicker();"); await sleep(100);
  ck('IB-160: picker opens', $('ringPicker738') && $('ringPicker738').classList.contains('open'));
  ck('IB-160: picker lists global + 4 tones', (() => { const b = $('rpBody738'); return b && b.querySelectorAll('[data-pick738]').length === 5 && b.querySelectorAll('[data-play738]').length === 4; })());
  ck('IB-160: picker marks current tone', (() => { const b = $('rpBody738'); const btn = b && b.querySelector('[data-pick738="chirp"]'); return btn && btn.textContent.indexOf('চালু আছে') >= 0; })());
  /* ▶️ শুনুন বাজায় */
  w.eval("document.querySelector('#rpBody738 [data-play738=\"bell\"]').click();"); await sleep(60);
  ck('IB-160: preview button plays that tone', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'bell', JSON.stringify(w.__v725.lastRingtone()));
  /* বেছে নিন: soft */
  w.eval("document.querySelector('#rpBody738 [data-pick738=\"soft\"]').click();"); await sleep(80);
  ck('IB-160: picking soft saves it for peerA', w.__v738.getContactRingtone('u:peerA') === 'soft' && w.__v738.hasCustomTone('u:peerA') === true);
  ck('IB-160: picker closes after pick', !$('ringPicker738').classList.contains('open'));
  ck('IB-160: ring button title updates to soft', $('ringBtn738') && $('ringBtn738').title.indexOf('নরম') >= 0, $('ringBtn738') && $('ringBtn738').title);
  /* গ্লোবালে ফেরত */
  w.eval("__v738.openRingPicker();"); await sleep(100);
  w.eval("document.querySelector('#rpBody738 [data-pick738=\"global\"]').click();"); await sleep(80);
  ck('IB-160: picking global clears custom', w.__v738.hasCustomTone('u:peerA') === false && w.__v738.getContactRingtone('u:peerA') === 'bell');
  /* গ্রুপ চ্যাটে পিকার খোলে না */
  w.eval("openGroup('g737');"); await sleep(150);
  ck('IB-160: picker refuses group chat', w.__v738.openRingPicker() === false);
  /* চ্যাট না খুলে পিকার খোলে না */
  w.eval("document.getElementById('backBtn').click();"); await sleep(80);
  ck('IB-160: picker refuses with no chat open', w.__v738.openRingPicker() === false);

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
