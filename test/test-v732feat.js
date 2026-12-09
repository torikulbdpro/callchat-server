/* v7.34 checks (NEXT_VERSION_SCOPE IB-125 + IB-126 — লুপ লাইন):
 *  IB-125: চ্যাট খুললে প্রথম অপঠিত মেসেজে যাওয়া — "আপনি এখানে ছিলেন"
 *         চিহ্ন + "সর্বশেষে যান ↓" বোতাম; অপঠিত গণনা থেকে হিসাব।
 *  IB-126: নিজের "টাইপ করছে..." লুকানো — সেটিংসে সুইচ; চালু থাকলে
 *         বন্ধুর কাছে নিজের টাইপিং যাবে না, বন্ধুর টাইপিং দেখা যাবে।
 * Run: node test-v732feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.62', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v732 hooks exposed', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('v729 hooks still intact', !!w.__v729 && w.__v729.version === '7.29');
  ck('fallback web version bumped to 7.62', w.__v76 && w.__v76.WEB_VER === '7.62', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.62', w.__v77feat && w.__v77feat.WEB_VER === '7.62', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.62', !!(w.__v78reels && w.__v78reels.version === '7.62'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('প্রথম অপঠিত মেসেজে যাওয়া যাবে') >= 0 && html.indexOf('টাইপ করছে') >= 0 && html.indexOf('লুকানো যাবে সেটিংস থেকে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  const msgsEl = () => w.document.querySelectorAll('#msgs .msg');
  const sepEl = () => w.document.querySelector('.unreadSep732');

  /* ================= IB-125: প্রথম অপঠিত মেসেজে যাওয়া ================= */
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'এক',ts:1},{from:'them',kind:'text',text:'দুই',ts:2},{from:'them',kind:'text',text:'তিন',ts:3},{from:'me',kind:'text',text:'চার',ts:4},{from:'me',kind:'text',text:'পাঁচ',ts:5}]; S.unread['u:peerA']=3; save();");
  w.eval("openChat('u:peerA');"); await sleep(80);
  ck('IB-125: divider appears with the honest label', !!sepEl() && sepEl().textContent.indexOf('আপনি এখানে ছিলেন') >= 0);
  ck('IB-125: jump lands on the first unread (index 2 of 5)', (() => { const j = w.__v732.lastJump(); return !!j && j.cid === 'u:peerA' && j.idx === 2 && j.total === 5 && j.unread === 3; })(), JSON.stringify(w.__v732.lastJump()));
  ck('IB-125: divider sits right before the first unread message', (() => { const ms = msgsEl(); return ms.length === 5 && sepEl() && sepEl().nextElementSibling === ms[2]; })());
  ck('IB-125: divider has a working "go to latest" button', !!sepEl() && !!sepEl().querySelector('[data-goto-end732]') && sepEl().textContent.indexOf('সর্বশেষে যান') >= 0);
  // "সর্বশেষে যান" বোতামে চাপ দিলে নিচে যাওয়া যাবে (jsdom-এ scrollHeight ০, তাই শুধু ভাঙে না কিনা যাচাই)
  w.eval("document.querySelector('[data-goto-end732]').click();"); await sleep(40);
  ck('IB-125: "go to latest" button clicks without error', !!sepEl());
  ck('IB-125: unread is cleared after opening', w.eval("S.unread['u:peerA']||0") === 0);
  // reopen with unread 0 -> no divider
  w.eval("openChat('u:peerA');"); await sleep(80);
  ck('IB-125: no divider when nothing is unread', !sepEl() && w.__v732.lastJump() === null);
  // unread larger than the message list -> clamps to the first message
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'এক',ts:1},{from:'them',kind:'text',text:'দুই',ts:2}]; S.unread['u:peerA']=5; save(); openChat('u:peerA');"); await sleep(80);
  ck('IB-125: unread beyond the list clamps to the first message', (() => { const j = w.__v732.lastJump(); const ms = msgsEl(); return !!j && j.idx === 0 && sepEl() && sepEl().nextElementSibling === ms[0]; })(), JSON.stringify(w.__v732.lastJump()));
  // unread but no messages -> no divider
  w.eval("S.chats['u:peerA']=[]; S.unread['u:peerA']=2; save(); openChat('u:peerA');"); await sleep(80);
  ck('IB-125: no divider when the chat has no messages', !sepEl() && w.__v732.lastJump() === null);
  // group chat
  w.eval("S.groups.push({id:'g732',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); S.chats['grp:g732']=[{from:'them',kind:'text',text:'ক',ts:1,who:'বন্ধু এ'},{from:'them',kind:'text',text:'খ',ts:2,who:'বন্ধু এ'},{from:'me',kind:'text',text:'গ',ts:3},{from:'me',kind:'text',text:'ঘ',ts:4}]; S.unread['grp:g732']=2; save(); openGroup('g732');"); await sleep(80);
  ck('IB-125: group chat jumps to its first unread', (() => { const j = w.__v732.lastJump(); const ms = msgsEl(); return !!j && j.cid === 'grp:g732' && j.idx === 2 && sepEl() && sepEl().nextElementSibling === ms[2]; })(), JSON.stringify(w.__v732.lastJump()));

  /* ================= IB-126: নিজের "টাইপ করছে..." লুকানো ================= */
  ck('IB-126: typing hide is off by default', w.__v732.typingOff() === false);
  w.eval("showPage('settings');"); await sleep(120);
  ck('IB-126: settings card shows with honest limits', !!$('typingCard732') && $('typingCard732').textContent.indexOf('টাইপ করছে লুকান') >= 0 && $('typingCard732').textContent.indexOf('বন্ধুর টাইপিং আপনি আগের মতোই দেখবেন') >= 0 && $('typingCard732').textContent.indexOf('শুধু এই ডিভাইসের সেটিং') >= 0);
  ck('IB-126: toggle shows the off state at first', !!$('typingTgl732') && $('typingTgl732').textContent.indexOf('বন্ধ আছে') >= 0);
  w.eval("document.getElementById('typingTgl732').click();"); await sleep(80);
  ck('IB-126: toggle turns hiding on and saves it', w.__v732.typingOff() === true && w.eval("!!(S.settings&&S.settings.typingOff732)") === true && $('typingTgl732').textContent.indexOf('লুকানো চালু আছে') >= 0);
  w.eval("document.getElementById('typingTgl732').click();"); await sleep(80);
  ck('IB-126: toggle turns hiding back off', w.__v732.typingOff() === false && $('typingTgl732').textContent.indexOf('বন্ধ আছে') >= 0);
  // typing packet guard: capture conn.send
  w.eval("openChat('u:peerA');"); await sleep(80);
  w.eval("window.__typed732=[]; conns['u:peerA']={open:true,send:function(p){ window.__typed732.push(p); }};");
  const typedCount = () => w.eval("window.__typed732.length");
  w.eval("var inp=document.getElementById('msgInput'); inp.value='হ'; inp.dispatchEvent(new window.Event('input',{bubbles:true}));"); await sleep(60);
  ck('IB-126: typing packet is sent while hiding is off', typedCount() === 1 && w.eval("window.__typed732[0].type") === 'typing', 'sent=' + typedCount());
  w.__v732.setTypingOff(true);
  w.eval("var inp2=document.getElementById('msgInput'); inp2.value='হে'; inp2.dispatchEvent(new window.Event('input',{bubbles:true}));"); await sleep(60);
  ck('IB-126: no typing packet while hiding is on', typedCount() === 1, 'sent=' + typedCount());
  w.__v732.setTypingOff(false);
  w.eval("var inp3=document.getElementById('msgInput'); inp3.value='হ্যালো'; inp3.dispatchEvent(new window.Event('input',{bubbles:true}));"); await sleep(60);
  ck('IB-126: typing packet resumes after hiding is turned off', typedCount() === 2, 'sent=' + typedCount());
  // incoming typing is still shown even while hiding is on
  w.__v732.setTypingOff(true);
  w.eval("handleData('u:peerA',{type:'typing',from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(60);
  ck('IB-126: friend typing is still shown while hiding is on', $('typingRow').style.display === 'block' && $('typingRow').textContent.indexOf('বন্ধু এ') >= 0 && $('typingRow').textContent.indexOf('টাইপ করছে') >= 0);
  w.__v732.setTypingOff(false);

  /* ================= পুরনো ফিচার না ভাঙা ================= */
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
