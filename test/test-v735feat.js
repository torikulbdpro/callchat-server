/* v7.38 checks (NEXT_VERSION_SCOPE IB-133 + IB-134 — লুপ লাইন):
 *  IB-133: চ্যাটের ছবি বড় করে দেখা — kind 'image' মেসেজের ছবিতে
 *         চাপ দিলে ফুল-স্ক্রিন ভিউয়ার (বন্ধ + ডাউনলোড বোতাম,
 *         ব্যাকড্রপ/Esc-এ বন্ধ); টেক্সট মেসেজে বা একবারের ছবিতে
 *         (zap) জুম বসে না; আবার রেন্ডার করলেও একবারই বসে।
 *  IB-134: নিজের স্ট্যাটাসে মেয়াদ-কাউন্টডাউন — "আমার স্ট্যাটাস"-এর
 *         নিচে আর কতক্ষণ থাকবে (২৪ ঘণ্টার হিসাব), স্ট্যাটাস শিটে
 *         প্রতিটি স্ট্যাটাসের পাশে বাকি সময়; মেয়াদোত্তীর্ণ
 *         স্ট্যাটাসে লেবেল থাকে না।
 * Run: node test-v735feat.js  (from ~/workspace/qa-tools)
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
      w.URL.createObjectURL = function (b) { return 'blob:fake735'; };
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
  ck('v735 hooks exposed', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.61', w.__v76 && w.__v76.WEB_VER === '7.61', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.61', w.__v77feat && w.__v77feat.WEB_VER === '7.61', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.61', !!(w.__v78reels && w.__v78reels.version === '7.61'));
  ck('WHATS_NEW77 mentions v7.38 features (source)', html.indexOf('ছবিতে চাপ দিলে বড় করে দেখা যাবে') >= 0 && html.indexOf('স্ট্যাটাসের নিচে আর কতক্ষণ থাকবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");

  /* ================= IB-133: চ্যাটের ছবি বড় করে দেখা ================= */
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'আগের লেখা',ts:1700000010000},{from:'them',kind:'image',text:'" + IMG + "',ts:1700000011000},{from:'me',kind:'text',text:'পরের লেখা',ts:1700000012000},{from:'them',kind:'zap',text:'" + IMG + "',ts:1700000013000,opened:false}]; save(); openChat('u:peerA');"); await sleep(120);
  const msgs = () => w.document.querySelectorAll('#msgs .msg');
  const wiredImgs = () => w.document.querySelectorAll('#msgs .msg img[data-z735="1"]');
  ck('IB-133: chat renders 4 messages', msgs().length === 4, 'n=' + msgs().length);
  ck('IB-133: only the image message is wired for zoom', wiredImgs().length === 1, 'wired=' + wiredImgs().length);
  ck('IB-133: wired image has zoom cursor + title', wiredImgs().length === 1 && wiredImgs()[0].style.cursor === 'zoom-in' && wiredImgs()[0].title === 'বড় করে দেখুন');
  ck('IB-133: zap image is NOT wired for zoom', (() => { const zs = w.document.querySelectorAll('#msgs .zapCover img'); return zs.length === 0 || Array.prototype.every.call(zs, im => !im.dataset.z735); })());
  // click the image -> fullscreen viewer opens with the same src + download link
  w.eval("document.querySelector('#msgs .msg img[data-z735=\"1\"]').click();"); await sleep(60);
  ck('IB-133: clicking the image opens the fullscreen viewer', $('imgZoom735') && $('imgZoom735').style.display === 'flex');
  ck('IB-133: viewer shows the same image', $('imgZoomImg735') && $('imgZoomImg735').src === IMG);
  ck('IB-133: viewer download link points at the image', $('imgZoomDl735') && $('imgZoomDl735').href === IMG && $('imgZoomDl735').getAttribute('download') === 'callall-photo.jpg');
  // close button hides it
  w.eval("document.getElementById('imgZoomClose735').click();"); await sleep(60);
  ck('IB-133: close button hides the viewer', $('imgZoom735').style.display === 'none');
  // Esc closes it too
  w.eval("document.querySelector('#msgs .msg img[data-z735=\"1\"]').click();"); await sleep(60);
  w.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));"); await sleep(60);
  ck('IB-133: Esc closes the viewer', $('imgZoom735').style.display === 'none');
  // backdrop click closes it
  w.eval("document.querySelector('#msgs .msg img[data-z735=\"1\"]').click();"); await sleep(60);
  w.eval("document.getElementById('imgZoom735').click();"); await sleep(60);
  ck('IB-133: backdrop click closes the viewer', $('imgZoom735').style.display === 'none');
  // openImgZoom with no src -> false; overlay built only once
  ck('IB-133: openImgZoom returns false without a src', w.__v735.openImgZoom('') === false && w.__v735.openImgZoom(null) === false);
  ck('IB-133: only one viewer overlay exists', w.document.querySelectorAll('#imgZoom735').length === 1);
  // re-render keeps exactly one wired image (idempotent)
  w.eval("renderMsgs();"); await sleep(60);
  ck('IB-133: re-render keeps exactly one wired image', wiredImgs().length === 1);
  // group chat image also zooms
  w.eval("S.groups.push({id:'g735',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); S.chats['grp:g735']=[{from:'them',kind:'image',text:'" + IMG + "',ts:1700000020000,who:'বন্ধু এ'}]; save(); openGroup('g735');"); await sleep(120);
  ck('IB-133: group image wires and opens too', (() => { const im = w.document.querySelector('#msgs .msg img[data-z735="1"]'); if (!im) return false; im.click(); return $('imgZoom735').style.display === 'flex' && $('imgZoomImg735').src === IMG; })());
  w.eval("document.getElementById('imgZoomClose735').click();"); await sleep(60);

  /* ================= IB-134: স্ট্যাটাসে মেয়াদ-কাউন্টডাউন ================= */
  ck('IB-134: fmtLeft 1.5h-old status ~ 22.5h left', w.__v735.fmtLeft(Date.now() - 5400000).indexOf('২২ ঘণ্টা') >= 0 && w.__v735.fmtLeft(Date.now() - 5400000).indexOf('৩০ মিনিট') >= 0, w.__v735.fmtLeft(Date.now() - 5400000));
  ck('IB-134: fmtLeft 30m-left status shows minutes', (w.__v735.fmtLeft(Date.now() - (86400000 - 30 * 60000) + 60000).indexOf('৩১ মিনিট') >= 0 || w.__v735.fmtLeft(Date.now() - (86400000 - 30 * 60000) + 60000).indexOf('৩০ মিনিট') >= 0), w.__v735.fmtLeft(Date.now() - (86400000 - 30 * 60000) + 60000));
  ck('IB-134: fmtLeft expired status is empty', w.__v735.fmtLeft(Date.now() - 25 * 3600000) === '');
  ck('IB-134: shortLeft 1.5h-old status is hours only', w.__v735.shortLeft(Date.now() - 5400000) === 'আর ২২ ঘণ্টা', w.__v735.shortLeft(Date.now() - 5400000));
  w.eval("S.statuses=[{text:'আজ ভালো লাগছে',ts:Date.now()-5400000}]; save(); renderStatus();"); await sleep(120);
  ck('IB-134: my-status button shows the countdown label', (() => { const b = $('myStatusBtn'); const l = b && b.querySelector('.stLeft735'); return !!l && l.textContent === 'আর ২২ ঘণ্টা'; })(), $('myStatusBtn') && $('myStatusBtn').textContent);
  ck('IB-134: countdown label has the full text as title', (() => { const l = $('myStatusBtn').querySelector('.stLeft735'); return !!l && l.title.indexOf('২২ ঘণ্টা') >= 0; })());
  w.eval("openStatus();"); await sleep(120);
  ck('IB-134: status sheet shows remaining time per status', $('statusView').textContent.indexOf('আর ২২ ঘণ্টা') >= 0, $('statusView').textContent);
  ck('IB-134: refresh keeps a single label (no duplicates)', (() => { w.__v735.updateMyStatusLabel(); w.__v735.updateMyStatusLabel(); return w.document.querySelectorAll('#myStatusBtn .stLeft735').length === 1; })());
  // expired status -> no label at all
  w.eval("S.statuses=[{text:'পুরনো স্ট্যাটাস',ts:Date.now()-25*3600000}]; save(); renderStatus();"); await sleep(120);
  ck('IB-134: expired status shows no countdown label', !$('myStatusBtn').querySelector('.stLeft735'));
  // no status at all -> no label
  w.eval("S.statuses=[]; save(); renderStatus();"); await sleep(120);
  ck('IB-134: no status means no countdown label', !$('myStatusBtn').querySelector('.stLeft735'));

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v734 mark-all-read button still builds', !!$('markAllReadBtn734'));
  ck('regression: v734 quote jump still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'মূল বার্তা এক',ts:1700000010000},{from:'me',kind:'text',text:'জবাব দিলাম',ts:1700000011000,replyTo:{mts:1700000010000,text:'মূল বার্তা এক',who:'বন্ধু এ'}}]; save(); openChat('u:peerA');"); const q = w.document.querySelector('#msgs .qReply'); if (!q) return false; q.click(); const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 2 && ms[0].classList.contains('msgHitCur713'); })());
  ck('regression: v733 export button still in header', !!$('expBtn733') && $('expBtn733').textContent === '📤');
  ck('regression: v733 auto-reply still off by default', w.__v733.autoReplyCfg().on === false);
  ck('regression: v732 jump-to-unread still works', (() => { w.eval("S.chats['u:peerB']=[{from:'them',kind:'text',text:'ক',ts:1},{from:'them',kind:'text',text:'খ',ts:2},{from:'me',kind:'text',text:'গ',ts:3}]; S.unread['u:peerB']=2; save(); openChat('u:peerB');"); return !!w.__v732.lastJump() && w.__v732.lastJump().idx === 1; })());
  ck('regression: v731 in-call hooks still intact', !!w.__v731 && w.__v731.version === '7.31' && typeof w.__v731.sendInCallMsg === 'function');
  ck('regression: v730 auto-download default still always', w.__v730.getAutoDownload() === 'always' && w.__v730.missedRemOptions().length === 3);
  ck('regression: v729 call search box still builds', (() => { w.eval("renderCallLog();"); return !!$('callSearchIn729'); })());
  ck('regression: v729 online row still builds', (() => { w.eval("renderChatList();"); return !!$('onlineRow729'); })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
