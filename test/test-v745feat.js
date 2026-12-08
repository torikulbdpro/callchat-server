/* v7.48 checks (NEXT_VERSION_SCOPE IB-188 — লুপ লাইন):
 *  IB-188: কল অপেক্ষা — হোল্ডে রেখে দ্বিতীয় কল ধরা ও আগের কলে ফেরা।
 *         v64-র অপেক্ষা-বার + acceptWaiting64 আগেই আছে, কিন্তু "ধরুন"
 *         চাপলে বর্তমান কল শেষ হয়ে যেত। v7.48-এ: ১-১ কলে "ধরুন"
 *         চাপলে বর্তমান কল হোল্ডে যায় (replaceTrack(null) + 'hold'
 *         সিগন্যাল), দ্বিতীয় কল ধরা হয়; হোল্ড-বারে "ফিরুন"/"শেষ
 *         করুন"; দ্বিতীয় কল শেষ হলে ফেরার শিট আসে; ফিরলে ট্র্যাক
 *         আবার বসে, টাইমার আগের সেকেন্ড থেকে চলে, রিমোট টাইল
 *         আবার বসে। গ্রুপ/ডেমো/replaceTrack-অসমর্থ — পুরনো
 *         "শেষ করে ধরা" ফলব্যাক। হোল্ডে থাকা কল অপর পাশ থেকে শেষ
 *         হলে চলমান কল চলতেই থাকে।
 *  রিগ্রেশন: v744-র গোপনীয়তা/মেজাজ + v743 চেইন অটুট।
 * Run: node test-v745feat.js  (from ~/workspace/qa-tools)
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
      w.__FakePeerCalls = [];
      /* Rich fake PeerJS media call: on/emit, answer, close (open flag),
       * peerConnection.getSenders with replaceTrack recording. */
      class FakeCall {
        constructor(key, name) {
          this.key = key; this.name = name; this._h = {}; this.open = true;
          this.answerCalls = []; this.closeCalls = 0; this._answered = false;
          const mkTr = kind => ({ kind, enabled: true, stop() {} });
          this._senders = [
            { track: mkTr('audio'), replaceTrack(t) { this.track = t; } },
            { track: mkTr('video'), replaceTrack(t) { this.track = t; } }
          ];
          this.peerConnection = { getSenders: () => this._senders };
          this.metadata = { from: { key, name, username: '', ccid: '' }, video: false, kind: 'single' };
        }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        answer(s) { this.answerCalls.push(s); }
        close() { if (!this.open) return; this.open = false; this.closeCalls++; this.emit('close'); }
      }
      w.__FakeCall745 = FakeCall;
      w.Peer = class FakePeer {
        constructor(id, o) { this.id = id; this._h = {}; this.destroyed = false; w.__FakePeerInstances.push(this); setTimeout(() => this.emit('open', id), 5); }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        connect() { return { on() {}, send() {}, close() {} }; }
        call(peerId) { const c = new FakeCall(peerId, peerId); w.__FakePeerCalls.push(c); return c; }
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.48', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      /* Stable fake media stream: same track objects across getUserMedia
       * calls, so replaceTrack identity can be checked. */
      const auT = { kind: 'audio', enabled: true, stop() {} };
      const viT = { kind: 'video', enabled: true, stop() {} };
      w.__fakeAuT745 = auT; w.__fakeViT745 = viT;
      const fakeStream = { getTracks: () => [auT, viT], getAudioTracks: () => [auT], getVideoTracks: () => [viT] };
      w.__fakeStream745 = fakeStream;
      const rAu = { kind: 'audio', enabled: true, stop() {} };
      const rVi = { kind: 'video', enabled: true, stop() {} };
      w.__fakeRemote745 = { getTracks: () => [rAu, rVi], getAudioTracks: () => [rAu], getVideoTracks: () => [rVi] };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => fakeStream }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => fakeStream }; }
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
  /* initPeers has a 450ms delay before creating peers: wait for peerReady. */
  for (let i = 0; i < 30 && !w.eval('peerReady'); i++) await sleep(100);
  ck('peer ready before call tests', w.eval('peerReady') === true);
  ck('v745 hooks exposed', !!w.__v745 && w.__v745.version === '7.45');
  ck('v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('v742 hooks still intact', !!w.__v742 && w.__v742.version === '7.42');
  ck('fallback web version bumped to 7.48', w.__v76 && w.__v76.WEB_VER === '7.48', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.48', w.__v77feat && w.__v77feat.WEB_VER === '7.48', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.48', !!(w.__v78reels && w.__v78reels.version === '7.48'));
  ck('WHATS_NEW77 mentions call waiting hold', html.indexOf('কল অপেক্ষা') >= 0 && html.indexOf('হোল্ডে রেখে') >= 0);
  ck('v745 held bar + resume modal built', !!$('heldBar745') && !!$('heldResume745'));

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  /* Spy on sendTo for hold signals. */
  w.__sent745 = [];
  w.sendTo = function (k, p) { w.__sent745.push({ k: k, p: p }); return true; };
  const sentHold = (key, on) => w.__sent745.some(s => s.k === key && s.p && s.p.type === 'hold' && s.p.on === on);

  /* ---------- call 1 (peerA) via real startCall ---------- */
  w.eval("startCall('u:peerA',false);"); await sleep(300);
  w.__callA = w.__FakePeerCalls[0];
  ck('IB-188: call 1 started (real startCall)', w.eval("callCtx && callCtx.title") === 'বন্ধু এ' && !!w.__callA);
  w.eval("__callA.emit('stream', __fakeRemote745);"); await sleep(200);
  ck('IB-188: remote stream recorded for resume', w.eval("callCtx && callCtx.peers['u:peerA']===__callA") === true);
  ck('IB-188: call 1 timer running', w.eval("typeof callSecs") === 'number');

  /* ---------- incoming call 2 while in call 1 ---------- */
  w.__callB = new w.__FakeCall745('u:peerB', 'বন্ধু বি');
  w.eval("onIncomingCall(__callB,{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(200);
  ck('IB-188: waiting call captured (v745 bar)', !!w.__v745.getWaiting() && $('waitBar64').style.display === 'flex');
  ck('IB-188: wait bar names caller B', $('waitTxt64').textContent.indexOf('বন্ধু বি') >= 0);
  ck('IB-188: accept button relabelled to hold wording', $('waitAcc64').textContent.indexOf('হোল্ডে যাবে') >= 0);
  ck('IB-188: wait bar reject still present', !!$('waitRej64'));

  /* ---------- accept waiting: hold call 1, take call 2 ---------- */
  w.eval("document.getElementById('waitAcc64').click();"); await sleep(600);
  const held1 = w.__v745.getHeld();
  ck('IB-188: call 1 held (not ended)', !!held1 && held1.peerKey === 'u:peerA' && held1.peerName === 'বন্ধু এ');
  ck('IB-188: held call object still open', w.__callA.open === true && w.__callA.closeCalls === 0);
  ck('IB-188: held senders nulled via replaceTrack', w.__callA._senders[0].track === null && w.__callA._senders[1].track === null);
  ck('IB-188: hold signal sent to peer A', sentHold('u:peerA', true));
  ck('IB-188: call 2 is now active', w.eval("callCtx && callCtx.title") === 'বন্ধু বি' && w.eval("callCtx.peers['u:peerB']===__callB") === true);
  ck('IB-188: waiting call answered with local stream', w.__callB.answerCalls.length === 1 && w.__callB.answerCalls[0] === w.__fakeStream745);
  ck('IB-188: held bar visible on call screen', $('heldBar745').style.display === 'flex' && $('heldTxt745').textContent.indexOf('বন্ধু এ') >= 0);
  ck('IB-188: wait bar hidden after accept', $('waitBar64').style.display === 'none');
  ck('IB-188: summary modal NOT shown for held call', (!$('summaryModal64') || !$('summaryModal64').classList.contains('open')));

  /* ---------- held peer hangs up: active call survives ---------- */
  w.eval("__callA.close();"); await sleep(200);
  ck('IB-188: held peer hangup clears held state', w.__v745.getHeld() === null);
  ck('IB-188: held peer hangup keeps active call 2', w.eval("callCtx && callCtx.title") === 'বন্ধু বি' && w.__callB.open === true);
  ck('IB-188: held bar hidden after held peer hangup', $('heldBar745').style.display === 'none');

  /* ---------- set up a fresh held call for the resume path ---------- */
  w.eval("endCallUI();"); await sleep(200);
  w.eval("startCall('u:peerA',false);"); await sleep(300);
  w.__callA2 = w.__FakePeerCalls[w.__FakePeerCalls.length - 1];
  w.eval("__callA2.emit('stream', __fakeRemote745);"); await sleep(200);
  w.__callB2 = new w.__FakeCall745('u:peerB', 'বন্ধু বি');
  w.eval("onIncomingCall(__callB2,{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(200);
  w.eval("document.getElementById('waitAcc64').click();"); await sleep(600);
  ck('IB-188: second hold set up', !!w.__v745.getHeld() && w.__v745.getHeld().peerKey === 'u:peerA');
  const heldSecs = w.__v745.getHeld().secs;
  ck('IB-188: held seconds captured', typeof heldSecs === 'number' && heldSecs >= 0, String(heldSecs));

  /* ---------- end call 2: resume sheet appears ---------- */
  w.eval("endCallUI();"); await sleep(300);
  ck('IB-188: resume sheet shown after call 2 ends', $('heldResume745').classList.contains('open'));
  ck('IB-188: resume sheet names held peer', $('heldResumeTxt745').textContent.indexOf('বন্ধু এ') >= 0);
  ck('IB-188: summary modal suppressed in favour of resume sheet', (!$('summaryModal64') || !$('summaryModal64').classList.contains('open')));
  ck('IB-188: callCtx cleared after call 2 ends', w.eval("callCtx") === null);

  /* ---------- resume held call ---------- */
  w.eval("document.getElementById('heldResumeBack745').click();"); await sleep(600);
  ck('IB-188: resumed to call 1', w.eval("callCtx && callCtx.title") === 'বন্ধু এ' && w.eval("callCtx.peers['u:peerA']===__callA2") === true);
  ck('IB-188: senders restored with fresh local tracks', w.__callA2._senders[0].track === w.__fakeAuT745 && w.__callA2._senders[1].track === w.__fakeViT745);
  ck('IB-188: hold-off signal sent on resume', sentHold('u:peerA', false));
  ck('IB-188: remote tile re-added on resume', w.document.querySelectorAll('#tileGrid .tile').length >= 2);
  ck('IB-188: call state shows in-call after resume', $('callState').textContent.indexOf('কল চলছে') >= 0);
  ck('IB-188: held cleared after resume', w.__v745.getHeld() === null);
  ck('IB-188: resume sheet closed after resume', !$('heldResume745').classList.contains('open'));
  ck('IB-188: held bar hidden after resume', $('heldBar745').style.display === 'none');

  /* ---------- third incoming: hold again, then end held from bar ---------- */
  w.__callB3 = new w.__FakeCall745('u:peerB', 'বন্ধু বি');
  w.eval("onIncomingCall(__callB3,{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(200);
  w.eval("document.getElementById('waitAcc64').click();"); await sleep(600);
  ck('IB-188: third call held call 1 again', !!w.__v745.getHeld() && w.eval("callCtx && callCtx.title") === 'বন্ধু বি');
  w.eval("document.getElementById('heldEnd745').click();"); await sleep(200);
  ck('IB-188: end-held closes held call', w.__callA2.closeCalls === 1);
  ck('IB-188: end-held keeps active call 2', w.eval("callCtx && callCtx.title") === 'বন্ধু বি' && w.__callB3.open === true);
  ck('IB-188: held cleared after end-held', w.__v745.getHeld() === null);

  /* ---------- fallback: replaceTrack unsupported -> old end-and-take ---------- */
  w.eval("endCallUI();"); await sleep(200);
  w.__callNoPC = { metadata: { from: { key: 'u:peerA', name: 'বন্ধু এ' }, video: false, kind: 'single' }, open: true, closeCalls: 0, on() {}, answer() {}, close() { this.open = false; this.closeCalls++; } };
  w.eval("callCtx={kind:'single',title:'বন্ধু এ',video:false,peers:{'u:peerA':__callNoPC}};");
  w.eval("openCallScreen('বন্ধু এ',false);");
  w.__callB4 = new w.__FakeCall745('u:peerB', 'বন্ধু বি');
  w.eval("onIncomingCall(__callB4,{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(200);
  w.eval("document.getElementById('waitAcc64').click();"); await sleep(600);
  ck('IB-188: fallback holds nothing when replaceTrack missing', w.__v745.getHeld() === null);
  ck('IB-188: fallback still takes call 2', w.eval("callCtx && callCtx.title") === 'বন্ধু বি');

  /* ---------- fallback: group call -> old end-and-take ---------- */
  w.eval("endCallUI();"); await sleep(200);
  w.eval("callCtx={kind:'group',title:'গ্রুপ',video:false,peers:{},room:'room-g1'}; gcall={room:'room-g1',members:[]};");
  w.eval("openCallScreen('👨‍👩‍👧‍👦 গ্রুপ',false);");
  w.__callB5 = new w.__FakeCall745('u:peerB', 'বন্ধু বি');
  w.eval("onIncomingCall(__callB5,{key:'u:peerB',name:'বন্ধু বি'});"); await sleep(200);
  w.eval("document.getElementById('waitAcc64').click();"); await sleep(600);
  ck('IB-188: group call falls back to end-and-take', w.__v745.getHeld() === null && w.eval("callCtx && callCtx.title") === 'বন্ধু বি');
  w.eval("endCallUI();"); await sleep(200);

  /* ---------- accept with no waiting call is a safe no-op ---------- */
  ck('IB-188: acceptWaiting with no waiting call returns false', w.__v745.acceptWaiting() === false);

  /* ================= রিগ্রেশন: v744 + v743 চেইন অটুট ================= */
  ck('regression: v744 privacy row still builds', !!$('stPrivRow744') && w.__v744.buildPrivRow() === false);
  ck('regression: v744 mood row still builds', !!$('profMood744') && w.__v744.setMood('😊 ভালো আছি') === true && w.__v744.getMood() === '😊 ভালো আছি');
  ck('regression: v743 music row still builds', !!$('stMusicRow743') && w.__v743.buildMusicRow() === false);
  ck('regression: v743 blur button still builds', !!$('blurBgBtn743') && w.__v743.buildBlurBtn() === false);
  ck('regression: v743 blur unsupported in jsdom', w.__v743.blurSupported() === false);
  w.eval("S.unread['u:peerA']=2; S.unread['u:peerB']=0; save(); renderChatList();"); await sleep(150);
  ck('regression: v743 unread bold still works', w.__v743.applyUnreadBold() === 1 && w.document.querySelector('#chatList [data-open="u:peerA"]').querySelector('.sub').style.fontWeight === '700');
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());
  ck('regression: #51 sticker reaction still toggles', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:1750000000000}]; save();"); w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const on = w.eval("S.chats['u:peerA'][0].stkReact && S.chats['u:peerA'][0].stkReact.length") === 1; w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const off = w.eval("S.chats['u:peerA'][0].stkReact.length") === 0; return on && off; })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
