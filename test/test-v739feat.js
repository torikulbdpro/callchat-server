/* v7.61 checks (NEXT_VERSION_SCOPE IB-161 — লুপ লাইন):
 *  IB-161: গ্রুপের ছবি — গ্রুপের তথ্য শিটে ছবি বসানো যাবে (128x128 JPEG,
 *         শুধু এই ডিভাইসে); চ্যাট তালিকা, কন্টাক্টের গ্রুপ তালিকা, খোঁজার
 *         ফল, চ্যাট হেড, ইনকামিং গ্রুপ কল ও বড়-করে-দেখায় ছবি দেখাবে।
 *         ছবি না বাছলে আগের মতো রঙের বৃত্তে 👨‍👩‍👧‍👦।
 * Run: node test-v739feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.61', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v739 hooks exposed', !!w.__v739 && w.__v739.version === '7.39');
  ck('v738 hooks still intact', !!w.__v738 && w.__v738.version === '7.38');
  ck('v737 hooks still intact', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.61', w.__v76 && w.__v76.WEB_VER === '7.61', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.61', w.__v77feat && w.__v77feat.WEB_VER === '7.61', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.61', !!(w.__v78reels && w.__v78reels.version === '7.61'));
  ck('WHATS_NEW77 mentions v7.61 feature (source)', html.indexOf('গ্রুপের ছবি') >= 0 && html.indexOf('গ্রুপের তথ্য শিটে ছবি বসানো যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  // sendTo spy — records every outgoing P2P packet
  w.eval("window.__sent737=[]; window.__origSendTo737=sendTo; sendTo=function(k,p){ window.__sent737.push({k:k,p:p}); return true; };");
  const sent = () => w.__sent737;

  /* ================= IB-161: গ্রুপের ছবি ================= */
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  w.eval("S.groups.push({id:'g737',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'}]}); save();");

  /* --- ডিফল্ট: ছবি নেই -> রঙের বৃত্তে 👨‍👩‍👧‍👦 --- */
  ck('IB-161: no group photo by default', w.__v739.grpPhoto('g737') === '' && w.__v739.hasGrpPhoto('g737') === false);
  ck('IB-161: grpAvCell without photo is emoji circle', (() => { const h = w.__v739.grpAvCell({ id: 'g737' }, 52, 21); return h.indexOf('👨‍👩‍👧‍👦') >= 0 && h.indexOf('<img') < 0; })());
  ck('IB-161: grpAvCell is global for base templates', typeof w.grpAvCell739 === 'function');

  /* --- সেট / পড়া / মোছা --- */
  ck('IB-161: setGrpPhoto stores valid dataURL', w.__v739.setGrpPhoto('g737', IMG) === true);
  ck('IB-161: grpPhoto reads it back', w.__v739.grpPhoto('g737') === IMG && w.__v739.hasGrpPhoto('g737') === true);
  ck('IB-161: photo stored in S.groupPhotos739', w.eval("S.groupPhotos739['g737']") === IMG);
  ck('IB-161: grpAvCell with photo has img', (() => { const h = w.__v739.grpAvCell({ id: 'g737' }, 52, 21); return h.indexOf('<img src="' + IMG + '"') >= 0 && h.indexOf('👨‍👩‍👧‍👦') < 0; })());
  ck('IB-161: non-dataURL rejected', w.__v739.setGrpPhoto('g737', 'not-a-data-url') === false && w.__v739.grpPhoto('g737') === IMG);
  ck('IB-161: non-image dataURL rejected', w.__v739.setGrpPhoto('g737', 'data:text/plain;base64,AAAA') === false && w.__v739.grpPhoto('g737') === IMG);
  ck('IB-161: empty gid rejected', w.__v739.setGrpPhoto('', IMG) === false && w.__v739.grpPhoto('') === '');
  ck('IB-161: oversized dataURL rejected', w.__v739.setGrpPhoto('g737', 'data:image/jpeg;base64,' + 'A'.repeat(200001)) === false && w.__v739.grpPhoto('g737') === IMG);
  ck('IB-161: clearGrpPhoto works', (() => { const r = w.__v739.clearGrpPhoto('g737'); return r === true && w.__v739.grpPhoto('g737') === '' && w.__v739.hasGrpPhoto('g737') === false; })());
  ck('IB-161: photo change sends no P2P packet (local only)', (() => { const n0 = sent().length; w.__v739.setGrpPhoto('g737', IMG); return sent().length === n0; })());

  /* --- চ্যাট তালিকা / কন্টাক্ট / খোঁজায় ছবি --- */
  w.eval("renderChatList();");
  ck('IB-161: chat list group row shows photo img', (() => { const im = w.document.querySelector('#chatList [data-group="g737"] .av img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("renderContacts();");
  ck('IB-161: contacts group row shows photo img', (() => { const im = w.document.querySelector('#contactList [data-group="g737"] .av img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("document.getElementById('globalQ').value='টেস্ট'; document.getElementById('globalQ').dispatchEvent(new Event('input',{bubbles:true}));");
  ck('IB-161: global search group result shows photo img', (() => { const im = w.document.querySelector('#searchResults [data-sgrp="g737"] .av img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("document.getElementById('searchOverlay').classList.remove('open');");

  /* --- চ্যাট হেড + বড়-করে-দেখা --- */
  w.eval("openGroup('g737');"); await sleep(150);
  ck('IB-161: chat head shows group photo', (() => { const im = w.document.querySelector('#chAv img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("document.getElementById('chAv').click();"); await sleep(80);
  ck('IB-161: avZoom shows group photo large', (() => { const im = w.document.querySelector('#avZoomBody737 img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("__v737.closeAvZoom();"); await sleep(40);

  /* --- ইনকামিং গ্রুপ কলে ছবি --- */
  w.eval("onGroupInvite({room:'room-g737',gid:'g737',gname:'টেস্ট গ্রুপ',video:false,members:[],from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(120);
  ck('IB-161: incoming group call avatar shows photo', (() => { const im = w.document.querySelector('#incAv img'); return !!im && im.getAttribute('src') === IMG; })());
  w.eval("stopRing(); incomingCtx=null; document.getElementById('incoming').classList.remove('open');"); await sleep(40);

  /* --- তথ্য শিটে ছবি সেকশন --- */
  w.eval("openGrpInfo59();"); await sleep(100);
  ck('IB-161: info sheet has photo section', !!$('grpPhotoSec739'));
  ck('IB-161: info sheet preview shows photo', (() => { const im = w.document.querySelector('#grpPhotoSec739 .av img'); return !!im && im.getAttribute('src') === IMG; })());
  ck('IB-161: info sheet shows honest local-only hint', $('grpPhotoSec739') && $('grpPhotoSec739').textContent.indexOf('শুধু এই ডিভাইসে') >= 0);
  ck('IB-161: pick button says change when photo set', $('grpPhotoPick739') && $('grpPhotoPick739').textContent.indexOf('ছবি বদলান') >= 0);
  ck('IB-161: clear button exists when photo set', !!$('grpPhotoClear739'));
  ck('IB-161: pickGrpPhoto creates hidden file input', w.__v739.pickGrpPhoto() === true && !!$('grpPhotoFile739'));
  w.eval("document.getElementById('grpPhotoClear739').click();"); await sleep(80);
  ck('IB-161: clear button removes photo + section updates', w.__v739.grpPhoto('g737') === '' && !!$('grpPhotoSec739') && $('grpPhotoPick739').textContent.indexOf('ছবি বসান') >= 0 && !$('grpPhotoClear739'));
  ck('IB-161: chat list falls back to emoji circle after clear', (() => { w.eval("renderChatList();"); const av = w.document.querySelector('#chatList [data-group="g737"] .av'); return !!av && av.querySelector('img') === null && av.textContent.indexOf('👨‍👩‍👧‍👦') >= 0; })());

  /* --- applyPhotoData পথ --- */
  ck('IB-161: applyPhotoData saves + refreshes', w.__v739.applyPhotoData('g737', IMG) === true && w.__v739.grpPhoto('g737') === IMG);
  ck('IB-161: applyPhotoData refreshes chat head', (() => { const im = w.document.querySelector('#chAv img'); return !!im && im.getAttribute('src') === IMG; })());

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
