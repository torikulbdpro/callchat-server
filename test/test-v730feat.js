/* v7.34 checks (NEXT_VERSION_SCOPE IB-121 + IB-122 — লুপ লাইন):
 *  IB-121: মিডিয়া অটো-ডাউনলোড সেটিং — ছবি কখন নিজে থেকে দেখাবে:
 *         সবসময় / শুধু Wi-Fi-তে / কখনো নয়। সেটিংসে কার্ড, পছন্দ
 *         S.settings.autoDownload730-এ সেভ (শুধু এই ডিভাইসে)।
 *         "কখনো নয়" হলে ছবির জায়গায় ডাউনলোড বোতাম — চাপ দিলে
 *         ছবি দেখাবে। Wi-Fi শনাক্তকরণ navigator.connection-এর ওপর
 *         নির্ভরশীল, সব ডিভাইসে নাও মিলতে পারে (সৎ সীমা কার্ডে)।
 *  IB-122: মিসড কলের রিমাইন্ডার — মিসড কলের সারিতে "⏰ মনে করিয়ে
 *         দিন" বোতাম; বিকল্প ১০ মিনিট / ১ ঘণ্টা / আগামীকাল সকাল ৯টা
 *         (IB-80-এর মতো প্যাটার্ন)। সময় হলে টোস্ট + "এখন কল করুন"
 *         বোতামসহ শিট; শুধু অ্যাপ খোলা থাকলে/এই ডিভাইসেই মনে করাবে।
 * Run: node test-v730feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.70', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v730 hooks exposed', !!w.__v730 && w.__v730.version === '7.30');
  ck('v729 hooks still intact', !!w.__v729 && w.__v729.version === '7.29');
  ck('v728 hooks still intact', !!w.__v728 && w.__v728.version === '7.28');
  ck('fallback web version bumped to 7.70', w.__v76 && w.__v76.WEB_VER === '7.70', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.70', w.__v77feat && w.__v77feat.WEB_VER === '7.70', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.70', !!(w.__v78reels && w.__v78reels.version === '7.70'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('মিডিয়া অটো-ডাউনলোড') >= 0 && html.indexOf('মিসড কলের রিমাইন্ডার') >= 0);

  /* ================= IB-121: মিডিয়া অটো-ডাউনলোড ================= */
  ck('IB-121: default mode is always', w.__v730.getAutoDownload() === 'always');
  ck('IB-121: shouldAutoLoad true by default', w.__v730.shouldAutoLoad() === true);
  w.eval("showPage('settings');"); await sleep(80);
  ck('IB-121: settings card exists', !!$('adCard730'));
  ck('IB-121: card has all 3 option buttons', w.document.querySelectorAll('#adCard730 [data-ad730]').length === 3, 'btns=' + w.document.querySelectorAll('#adCard730 [data-ad730]').length);
  ck('IB-121: card states the honest wifi-detection limit', $('adCard730').textContent.indexOf('navigator.connection') >= 0 && $('adCard730').textContent.indexOf('সব ডিভাইসে নাও মিলতে পারে') >= 0);
  ck('IB-121: card states device-only + chat video messages now exist (v7.70 IB-311)', $('adCard730').textContent.indexOf('শুধু এই ডিভাইসের সেটিং') >= 0 && $('adCard730').textContent.indexOf('ভিডিও মেসেজ এখন আছে') >= 0);
  ck('IB-121: setAutoDownload wifi saves the choice', w.__v730.setAutoDownload('wifi') === true && w.eval("S.settings.autoDownload730") === 'wifi');
  ck('IB-121: setAutoDownload refuses a bad value', w.__v730.setAutoDownload('bogus') === false && w.eval("S.settings.autoDownload730") === 'wifi');
  // wifi detection via navigator.connection
  Object.defineProperty(w.navigator, 'connection', { value: { type: 'cellular' }, configurable: true });
  ck('IB-121: cellular connection is not wifi', w.__v730.isWifi() === false && w.__v730.shouldAutoLoad() === false);
  Object.defineProperty(w.navigator, 'connection', { value: { type: 'wifi' }, configurable: true });
  ck('IB-121: wifi connection auto-loads in wifi mode', w.__v730.isWifi() === true && w.__v730.shouldAutoLoad() === true);
  Object.defineProperty(w.navigator, 'connection', { value: undefined, configurable: true });
  ck('IB-121: undetectable connection falls back to auto-load', w.__v730.isWifi() === null && w.__v730.shouldAutoLoad() === true);

  // chat with an incoming image
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',real:true},true);");
  w.eval("openChat('u:peerA');"); await sleep(80);
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.eval("S.chats['u:peerA']=["
    + "{from:'them',kind:'image',text:'" + IMG + "',ts:1001},"
    + "{from:'them',kind:'text',text:'এই ছবিটা দেখো',ts:1002},"
    + "{from:'me',kind:'image',text:'" + IMG + "',ts:1003}]; save();");
  w.__v730.setAutoDownload('never');
  w.eval("renderMsgs();"); await sleep(80);
  const msgNodes = () => Array.from(w.document.querySelectorAll('#msgs .msg'));
  ck('IB-121: never mode shows a download button instead of the incoming image', msgNodes().length === 3 && !!w.document.querySelector('#msgs .msg [data-dl730]') && !msgNodes()[0].querySelector('img'), 'msgs=' + msgNodes().length + ' btns=' + w.document.querySelectorAll('#msgs [data-dl730]').length);
  ck('IB-121: download button carries the honest label', (w.document.querySelector('#msgs [data-dl730]') || {}).textContent.indexOf('ছবি ডাউনলোড করুন') >= 0);
  ck('IB-121: text message is untouched in never mode', msgNodes()[1].textContent.indexOf('এই ছবিটা দেখো') >= 0);
  ck('IB-121: my own image is never gated', !!msgNodes()[2].querySelector('img'));
  ck('IB-121: only the incoming image is gated (1 button)', w.document.querySelectorAll('#msgs [data-dl730]').length === 1);
  // tap the download button -> image appears
  w.eval("document.querySelector('#msgs [data-dl730]').click();"); await sleep(50);
  ck('IB-121: tapping download shows the image', !!msgNodes()[0].querySelector('img') && msgNodes()[0].querySelector('img').getAttribute('src') === IMG);
  ck('IB-121: tapped image stays loaded across re-renders', (() => { w.eval("renderMsgs();"); return !!w.document.querySelector('#msgs .msg img') && w.document.querySelectorAll('#msgs [data-dl730]').length === 0; })());
  // always mode -> direct
  w.__v730.setAutoDownload('always');
  w.eval("S.chats['u:peerA'].push({from:'them',kind:'image',text:'" + IMG + "',ts:1004}); save(); renderMsgs();"); await sleep(80);
  ck('IB-121: always mode shows the new image directly', w.document.querySelectorAll('#msgs [data-dl730]').length === 0 && w.document.querySelectorAll('#msgs .msg img').length === 3);
  // wifi + cellular gates again
  Object.defineProperty(w.navigator, 'connection', { value: { type: 'cellular' }, configurable: true });
  w.__v730.setAutoDownload('wifi');
  w.eval("S.chats['u:peerA'].push({from:'them',kind:'image',text:'" + IMG + "',ts:1005}); save(); renderMsgs();"); await sleep(80);
  ck('IB-121: wifi mode + cellular gates the new image', (() => { const ns = msgNodes(); return ns.length === 5 && !!ns[4].querySelector('[data-dl730]'); })(), 'msgs=' + msgNodes().length);
  Object.defineProperty(w.navigator, 'connection', { value: undefined, configurable: true });
  // card button click switches the mode
  w.eval("showPage('settings');"); await sleep(80);
  w.eval("document.querySelector('#adCard730 [data-ad730=\"never\"]').click();"); await sleep(50);
  ck('IB-121: card button switches the mode', w.eval("S.settings.autoDownload730") === 'never' && w.__v730.getAutoDownload() === 'never');
  w.__v730.setAutoDownload('always');

  /* ================= IB-122: মিসড কলের রিমাইন্ডার ================= */
  const NOW = Date.now();
  w.eval("upsertContact({key:'u:rahim',name:'রহিম উদ্দিন',username:'rahim_01',phone:'01711111111',real:true},false);");
  w.eval("upsertContact({key:'u:karim',name:'করিম',username:'karim',phone:'01822222222',real:true},false);");
  w.eval("upsertContact({key:'u:salma',name:'সালমা',username:'salma',phone:'01933333333',real:true},false);");
  w.eval("S.callLog=["
    + "{name:'রহিম উদ্দিন',dir:'missed',kind:'voice',ts:" + NOW + ",key:'u:rahim',video:false},"
    + "{name:'করিম',dir:'out',kind:'voice',ts:" + (NOW - 1000) + ",key:'u:karim',video:false},"
    + "{name:'সালমা',dir:'in',kind:'video',ts:" + (NOW - 2000) + ",key:'u:salma',video:true}]; save(); renderCallLog();"); await sleep(120);
  ck('IB-122: missed row gets a remind button, other rows do not', w.document.querySelectorAll('#callLogList [data-mr730]').length === 1, 'btns=' + w.document.querySelectorAll('#callLogList [data-mr730]').length);
  ck('IB-122: remind button sits on the missed row only', (() => { const b = w.document.querySelector('#callLogList [data-mr730]'); return !!b && b.closest('.row').textContent.indexOf('রহিম') >= 0; })());
  ck('IB-122: reminders list button exists on the calls page', !!$('mrListBtn730'));
  const opts = w.__v730.missedRemOptions();
  ck('IB-122: three time options (10m / 1h / tomorrow 9am)', opts.length === 3 && opts[0].value === '10m' && opts[1].value === '1h' && opts[2].value === '9am', JSON.stringify(opts.map(o => o.value)));
  ck('IB-122: 9am option is tomorrow at 09:00', (() => { const d = new Date(opts[2].at); return d.getHours() === 9 && d.getMinutes() === 0 && opts[2].at > NOW; })(), new Date(opts[2].at).toString());
  ck('IB-122: 10m option is ~10 minutes out', Math.abs(opts[0].at - (NOW + 10 * 60 * 1000)) < 90000);
  const r1 = w.__v730.addMissedRem(0, '10m');
  ck('IB-122: adding a reminder for the missed row works', !!r1 && r1.name === 'রহিম উদ্দিন' && r1.key === 'u:rahim' && w.__v730.pendingMissedRem().length === 1, JSON.stringify(r1));
  ck('IB-122: adding for a non-missed row refuses', w.__v730.addMissedRem(1, '10m') === null);
  ck('IB-122: adding with a bad choice refuses', w.__v730.addMissedRem(0, 'bogus') === null);
  ck('IB-122: check before due changes nothing', w.__v730.checkMissedRem(NOW + 5 * 60 * 1000) === false && !$('mrDue730'));
  ck('IB-122: check after due fires toast + due sheet', w.__v730.checkMissedRem(NOW + 11 * 60 * 1000) === true && !!$('mrDue730') && $('mrDue730').textContent.indexOf('এখন কল করুন') >= 0 && $('toast').textContent.indexOf('রহিম') >= 0);
  ck('IB-122: due sheet states the honest limit', $('mrDue730').textContent.indexOf('শুধু অ্যাপ খোলা থাকলে/এই ডিভাইসেই মনে করাবে') >= 0);
  // "পরে" closes without calling
  w.eval("window.__sc730=null; var __osc730=startCall; startCall=function(k,v){ window.__sc730={k:k,v:v}; };");
  w.eval("document.getElementById('mrLater730').click();"); await sleep(50);
  ck('IB-122: "পরে" closes the sheet without calling', !$('mrDue730') && w.__sc730 === null);
  // fire a second reminder and call from the sheet
  w.__v730.addMissedRem(0, '10m');
  w.__v730.checkMissedRem(NOW + 21 * 60 * 1000); await sleep(50);
  ck('IB-122: second due sheet opens', !!$('mrDue730'));
  w.eval("document.getElementById('mrCall730').click();"); await sleep(50);
  ck('IB-122: "এখন কল করুন" starts a voice call to that friend', !!w.__sc730 && w.__sc730.k === 'u:rahim' && w.__sc730.v === false, JSON.stringify(w.__sc730));
  w.eval("startCall=__osc730;");
  // cancel
  const r2 = w.__v730.addMissedRem(0, '1h');
  ck('IB-122: cancel removes a pending reminder', !!r2 && w.__v730.cancelMissedRem(r2.id) === true && w.__v730.pendingMissedRem().length === 0);
  ck('IB-122: cancel of an unknown id refuses', w.__v730.cancelMissedRem('nope') === false);
  // list sheet
  w.__v730.addMissedRem(0, '1h');
  w.__v730.openMissedRemList(); await sleep(50);
  ck('IB-122: list sheet shows the pending reminder', !!$('mrList730') && $('mrList730').textContent.indexOf('রহিম উদ্দিন') >= 0);
  ck('IB-122: list sheet states the honest limit', $('mrList730').textContent.indexOf('শুধু এই ডিভাইসে') >= 0);
  w.eval("document.querySelector('#mrList730 [data-mrdel730]').click();"); await sleep(50);
  ck('IB-122: deleting from the list sheet removes it', w.__v730.pendingMissedRem().length === 0 && $('mrList730').textContent.indexOf('কোনো মিসড কলের রিমাইন্ডার বসানো নেই') >= 0);
  w.eval("document.getElementById('mrListClose730').click();"); await sleep(30);
  // row button -> pick sheet -> choose 1 hour
  w.eval("document.querySelector('#callLogList [data-mr730]').click();"); await sleep(80);
  ck('IB-122: row button opens the time pick sheet', w.document.querySelectorAll('#sheetBody62 .sheetOpt62').length === 3, 'opts=' + w.document.querySelectorAll('#sheetBody62 .sheetOpt62').length);
  w.eval("Array.from(document.querySelectorAll('#sheetBody62 .sheetOpt62')).find(function(b){ return b.textContent.indexOf('১ ঘণ্টা')>=0; }).click();"); await sleep(80);
  ck('IB-122: picking 1 hour from the sheet creates the reminder', w.__v730.pendingMissedRem().length === 1, 'pending=' + w.__v730.pendingMissedRem().length);
  w.__v730.cancelMissedRem(w.__v730.pendingMissedRem()[0].id);
  // group missed call -> startGroupCall
  w.eval("S.groups.push({id:'g730',name:'টেস্ট গ্রুপ',members:[{key:'u:rahim',name:'রহিম উদ্দিন'}]}); save();");
  w.eval("S.callLog.unshift({name:'টেস্ট গ্রুপ',dir:'missed',kind:'voice',ts:" + NOW + ",key:null,video:false,gid:'g730'}); save(); renderCallLog();"); await sleep(120);
  const rg = w.__v730.addMissedRem(0, '10m');
  w.eval("window.__sg730=null; var __osg730=startGroupCall; startGroupCall=function(g,v){ window.__sg730={g:g,v:v}; };");
  ck('IB-122: calling back a missed group call uses startGroupCall', !!rg && w.__v730.callMissedRem(rg) === true && !!w.__sg730 && w.__sg730.g.id === 'g730', JSON.stringify(w.__sg730 && w.__sg730.g.id));
  w.eval("startGroupCall=__osg730;");
  ck('IB-122: pending list excludes done reminders', w.__v730.pendingMissedRem().length === 1 && w.__v730.missedRemList().length >= 3);

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v729 call search box still builds', (() => { w.eval("renderCallLog();"); return !!$('callSearchIn729'); })());
  ck('regression: v729 online row still builds', (() => { w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',real:true},true); renderChatList();"); return !!$('onlineRow729'); })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
