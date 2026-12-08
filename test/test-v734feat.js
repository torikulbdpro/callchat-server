/* v7.34 checks (NEXT_VERSION_SCOPE IB-129 + IB-132 — লুপ লাইন):
 *  IB-129: কোট-জাম্প — উদ্ধৃতিতে (.qReply) চাপ দিলে মূল মেসেজে
 *         যাওয়া (স্ক্রল + msgHitCur713 হাইলাইট); মূল মেসেজ না
 *         থাকলে false + সৎ টোস্ট। উদ্ধৃতি ছাড়া মেসেজে কোনো
 *         ক্লিক-জাম্প বসে না।
 *  IB-132: সব চ্যাট একসাথে "পড়া হয়েছে" — চ্যাট তালিকার ফিল্টার
 *         সারিতে "✓ সব পড়া হয়েছে" বোতাম; এক চাপে S.unread শূন্য,
 *         ব্যাজ লুকায়; অপঠিত না থাকলে 0 ফেরত + "কোনো অপঠিত নেই"।
 * Run: node test-v734feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.53', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      w.URL.createObjectURL = function (b) { return 'blob:fake734'; };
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
  ck('v734 hooks exposed', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.53', w.__v76 && w.__v76.WEB_VER === '7.53', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.53', w.__v77feat && w.__v77feat.WEB_VER === '7.53', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.53', !!(w.__v78reels && w.__v78reels.version === '7.53'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('উদ্ধৃতিতে চাপ দিলে মূল মেসেজে যাওয়া যাবে') >= 0 && html.indexOf('সব চ্যাট পড়া হয়েছে হিসেবে চিহ্নিত করা যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");

  /* ================= IB-132: সব চ্যাট একসাথে "পড়া হয়েছে" ================= */
  ck('IB-132: filter row exists with the mark-all-read button', !!$('chatFilter') && !!$('markAllReadBtn734') && $('markAllReadBtn734').textContent.indexOf('সব পড়া হয়েছে') >= 0);
  ck('IB-132: unread count is 0 at first', w.__v734.unreadCount() === 0);
  w.eval("S.unread={'u:peerA':3,'u:peerB':2}; save(); renderChatList(); renderBadge();");
  ck('IB-132: unread count sums across chats', w.__v734.unreadCount() === 5, 'n=' + w.__v734.unreadCount());
  ck('IB-132: badge shows the total before clearing', $('chatBadge').textContent === '5' && $('chatBadge').style.display !== 'none');
  w.eval("document.getElementById('markAllReadBtn734').click();"); await sleep(60);
  ck('IB-132: one tap clears all unread', w.__v734.unreadCount() === 0 && w.eval("Object.keys(S.unread).length") === 0);
  ck('IB-132: badge hidden after mark-all-read', $('chatBadge').style.display === 'none');
  ck('IB-132: toast confirms how many were marked', $('toast').textContent.indexOf('সব চ্যাট পড়া হয়েছে') >= 0 && $('toast').textContent.indexOf('5টি') >= 0, $('toast').textContent);
  ck('IB-132: empty case returns 0 and says none unread', w.__v734.markAllRead() === 0 && $('toast').textContent.indexOf('কোনো অপঠিত চ্যাট নেই') >= 0, $('toast').textContent);
  ck('IB-132: button is built only once', (() => { w.__v734.buildMarkAllReadBtn(); return w.document.querySelectorAll('#markAllReadBtn734').length === 1; })());

  /* ================= IB-129: কোট-জাম্প ================= */
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'মূল বার্তা এক',ts:1700000010000},{from:'them',kind:'text',text:'মাঝের বার্তা',ts:1700000010500},{from:'me',kind:'text',text:'জবাব দিলাম',ts:1700000011000,replyTo:{mts:1700000010000,text:'মূল বার্তা এক',who:'বন্ধু এ'}},{from:'me',kind:'text',text:'সাধারণ বার্তা',ts:1700000012000}]; save(); openChat('u:peerA');"); await sleep(120);
  const msgs = () => w.document.querySelectorAll('#msgs .msg');
  const quotes = () => w.document.querySelectorAll('#msgs .qReply');
  ck('IB-129: quoted message renders a quote block', quotes().length === 1 && quotes()[0].textContent.indexOf('মূল বার্তা এক') >= 0, 'quotes=' + quotes().length);
  ck('IB-129: quote is wired for jumping (pointer + title)', quotes().length === 1 && quotes()[0].dataset.q734 === '1' && quotes()[0].style.cursor === 'pointer' && quotes()[0].title === 'মূল মেসেজে যান');
  ck('IB-129: plain message has no quote block', msgs().length === 4 && msgs()[3].querySelector('.qReply') === null);
  // click the quote -> jumps to the original message (index 0) + highlight
  w.eval("document.querySelector('#msgs .qReply').click();"); await sleep(60);
  ck('IB-129: clicking the quote highlights the original message', msgs()[0].classList.contains('msgHitCur713') && !msgs()[2].classList.contains('msgHitCur713'));
  ck('IB-129: jumpToQuote returns true for a present message', w.__v734.jumpToQuote(1700000010000) === true);
  // missing target -> false + honest toast
  ck('IB-129: jumpToQuote returns false when the original is gone', w.__v734.jumpToQuote(1999999999999) === false && $('toast').textContent.indexOf('আর এই চ্যাটে নেই') >= 0, $('toast').textContent);
  // re-render keeps a single wired quote (idempotent)
  w.eval("renderMsgs();"); await sleep(60);
  ck('IB-129: re-render keeps exactly one wired quote', quotes().length === 1 && quotes()[0].dataset.q734 === '1');
  // group chat quote also jumps
  w.eval("S.groups.push({id:'g734',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); S.chats['grp:g734']=[{from:'them',kind:'text',text:'গ্রুপের মূল',ts:1700000020000,who:'বন্ধু এ'},{from:'me',kind:'text',text:'গ্রুপে জবাব',ts:1700000021000,who:'টেস্ট',replyTo:{mts:1700000020000,text:'গ্রুপের মূল',who:'বন্ধু এ'}}]; save(); openGroup('g734');"); await sleep(120);
  ck('IB-129: group quote renders and jumps too', (() => { const q = w.document.querySelector('#msgs .qReply'); if (!q) return false; q.click(); const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 2 && ms[0].classList.contains('msgHitCur713'); })());

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v733 export button still in header', !!$('expBtn733') && $('expBtn733').textContent === '📤');
  ck('regression: v733 auto-reply still off by default', w.__v733.autoReplyCfg().on === false);
  ck('regression: v733 buildChatTxt still works', (() => { const t = w.__v733.buildChatTxt('u:peerA'); return !!t && t.count === 4; })());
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
