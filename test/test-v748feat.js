/* v7.55 checks (NEXT_VERSION_SCOPE IB-195 + IB-196 — লুপ লাইন):
 *  IB-195: কল শেষে সারাংশে বাড়তি তথ্য — v64-র showSummary64-এ নাম +
 *         স্থায়িত্ব + মানের রেটিং আগেই ছিল; v7.55-এ: ধরন (ভয়েস/ভিডিও),
 *         দিক (আউটগোয়িং/ইনকামিং/মিসড), শুরুর + শেষের সময়, আনুমানিক
 *         ডেটা (v67-র sumData67 থাকলে ডুপ্লিকেট নয়) + মিসড কলের সারাংশ
 *         (declineIncoming-এ কোনো শিট আসত না)।
 *  IB-196: কলে মাইকের মাত্রা মিটার — localStream পুনঃব্যবহার (নতুন
 *         getUserMedia নয়), কল স্ক্রিনে লাইভ বার + লেবেল; মিউট থাকলে
 *         "মিউট" দেখাবে; ডেমো কলে সৎ লেবেল; কিছু রেকর্ড/পাঠানো হয় না।
 *  রিগ্রেশন: v747 কন্টাক্ট-নোট/স্ট্যাটাস-লেখা + v746 ফন্ট/শেষ-দেখা +
 *         v745 কল অপেক্ষা + v744 + v743 + v727 ফন্ট-আকার + v719
 *         ছবি স্ট্যাটাস অটুট।
 * Run: node test-v748feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.55', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      /* Fake AudioContext: analyser data driven by w.__micVal748 so the
       * mic-meter tests can fake silence (128) and speech (200). */
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; }
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { var v = (typeof w.__micVal748 === 'number') ? w.__micVal748 : 128; for (let i = 0; i < arr.length; i++) arr[i] = v; } }; }
        createOscillator() { return { frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
        createGain() { return { gain: { value: 0, exponentialRampToValueAtTime() {} }, connect() {} }; }
        close() { this.state = 'closed'; }
      };
      w.Image = class FakeImage747 {
        constructor() { this.width = 0; this.height = 0; this._src = ''; this.onload = null; this.onerror = null; }
        set src(v) {
          this._src = String(v);
          const self = this;
          setTimeout(() => {
            if (self._src.indexOf('data:image/') === 0) {
              self.width = 800; self.height = 600;
              if (typeof self.onload === 'function') { try { self.onload(); } catch (e) {} }
            } else if (typeof self.onerror === 'function') { try { self.onerror(); } catch (e) {} }
          }, 5);
        }
        get src() { return this._src; }
      };
      const noop = () => {};
      w.__ctxCalls747 = { fillText: [], drawImage: 0, fillRect: 0 };
      w.__fakeCtx747 = {
        fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
        font: '', textAlign: '', textBaseline: '', shadowColor: '', shadowBlur: 0,
        fillRect() { w.__ctxCalls747.fillRect++; }, clearRect: noop,
        drawImage() { w.__ctxCalls747.drawImage++; },
        beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop,
        save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
        arc: noop,
        fillText(t) { w.__ctxCalls747.fillText.push(String(t)); },
        strokeText: noop,
        measureText: () => ({ width: 10 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createPattern: () => null,
        getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
        putImageData: noop, setLineDash: noop, closePath: noop, clip: noop, rect: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, setTransform: noop
      };
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx747; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      w.URL.createObjectURL = function (b) { return 'blob:fake737'; };
      w.URL.revokeObjectURL = function () {};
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
  ck('v748 hooks exposed', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('v746 hooks still intact', !!w.__v746 && w.__v746.version === '7.46');
  ck('v745 hooks still intact', !!w.__v745 && w.__v745.version === '7.45');
  ck('v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('fallback web version bumped to 7.55', w.__v76 && w.__v76.WEB_VER === '7.55', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.55', w.__v77feat && w.__v77feat.WEB_VER === '7.55', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.55', !!(w.__v78reels && w.__v78reels.version === '7.55'));
  ck('WHATS_NEW77 mentions IB-195 + IB-196', html.indexOf('শুরুর/শেষের সময়') >= 0 && html.indexOf('মাইকের মাত্রা মিটার') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const T0 = 1750000000000;

  /* ================= IB-195: সারাংশে বাড়তি তথ্য ================= */
  ck('IB-195: dataMb voice 60s', w.__v748.dataMb(60, false) === 0.5, String(w.__v748.dataMb(60, false)));
  ck('IB-195: dataMb video 60s', w.__v748.dataMb(60, true) === 3, String(w.__v748.dataMb(60, true)));
  ck('IB-195: dataMb floors at 0.1 MB', w.__v748.dataMb(0, false) === 0.1);
  ck('IB-195: lastCallDir unknown is empty', w.__v748.lastCallDir('কেউ না') === '');
  w.eval("S.callLog.unshift({name:'বন্ধু এ',dir:'out',ts:Date.now(),key:'u:peerA',video:false}); save();");
  ck('IB-195: lastCallDir reads newest log entry', w.__v748.lastCallDir('বন্ধু এ') === 'out');
  ck('IB-195: patchSummary with closed sheet is false', w.__v748.patchSummary({ title: 'বন্ধু এ', video: false }, 30, Date.now(), false) === false);
  /* endCallUI chain: 75s video call, incoming — sheet + patch */
  w.eval("S.callLog.unshift({name:'বন্ধু এ',dir:'in',ts:Date.now(),key:'u:peerA',video:true}); save();");
  w.eval("callCtx={kind:'single',title:'বন্ধু এ',video:true,peers:{}}; callSecs=75;");
  w.eval("endCallUI();"); await sleep(150);
  const endTs = Date.now();
  ck('IB-195: endCallUI chain shows patched summary', $('summaryModal64').classList.contains('open') && !!$('sumExtra748'));
  ck('IB-195: extra rows show type + direction', (() => { const el = $('sumExtra748'); return !!el && el.textContent.indexOf('ভিডিও কল') >= 0 && el.textContent.indexOf('ইনকামিং') >= 0; })());
  ck('IB-195: extra rows show start + end time', (() => { const el = $('sumExtra748'); return !!el && el.textContent.indexOf('শুরু') >= 0 && el.textContent.indexOf('শেষ') >= 0; })());
  ck('IB-195: v67 data line present, no duplicate data row in extras', !!$('sumData67') && $('sumExtra748').textContent.indexOf('আনুমানিক ডেটা') === -1);
  ck('IB-195: patch is idempotent (one extra block)', (() => { w.__v748.patchSummary({ title: 'বন্ধু এ', kind: 'single', video: true, peerKey: 'u:peerA' }, 75, endTs, false); return w.document.querySelectorAll('#sumExtra748').length === 1; })());
  ck('IB-195: data row appears when v67 line is absent', (() => { w.eval("document.getElementById('sumData67').remove();"); w.__v748.patchSummary({ title: 'বন্ধু এ', kind: 'single', video: true, peerKey: 'u:peerA' }, 75, endTs, false); const el = $('sumExtra748'); return !!el && el.textContent.indexOf('আনুমানিক ডেটা') >= 0; })());
  w.eval("document.getElementById('sumClose64').click();");
  /* missed-call summary (direct) */
  w.eval("S.callLog.unshift({name:'বন্ধু বি',dir:'missed',ts:Date.now(),key:'u:peerB',video:false}); save();");
  ck('IB-195: showMissedSummary opens the sheet', w.__v748.showMissedSummary('বন্ধু বি', false, 'u:peerB') === true && $('summaryModal64').classList.contains('open'));
  ck('IB-195: missed summary says missed + direction', (() => { const b = $('sumBody64').textContent; const e = $('sumExtra748'); return b.indexOf('মিসড কল') >= 0 && !!e && e.textContent.indexOf('মিসড কল') >= 0; })());
  ck('IB-195: missed summary keeps the call-back button', $('sumAgain64').style.display !== 'none');
  ck('IB-195: missed summary shows no data row for 0s', $('sumExtra748').textContent.indexOf('আনুমানিক ডেটা') === -1);
  w.eval("document.getElementById('sumClose64').click();");
  /* missed-call summary via declineIncoming (real path) */
  w.eval("incomingCtx={kind:'single',from:{name:'বন্ধু বি',key:'u:peerB'},video:false,call:{close:function(){}}};");
  w.eval("declineIncoming();"); await sleep(100);
  ck('IB-195: declineIncoming logs missed + shows summary', w.eval("S.callLog[0].dir") === 'missed' && $('summaryModal64').classList.contains('open') && $('sumExtra748').textContent.indexOf('মিসড কল') >= 0);
  ck('IB-195: decBtn rebound to wrapped declineIncoming', w.eval("document.getElementById('decBtn').onclick===declineIncoming") === true);
  w.eval("document.getElementById('sumClose64').click();");
  /* full endCallUI chain: 45s voice call, outgoing */
  w.eval("S.callLog.unshift({name:'বন্ধু এ',dir:'out',ts:Date.now(),key:'u:peerA',video:false}); save();");
  w.eval("callCtx={kind:'single',title:'বন্ধু এ',video:false,peers:{}}; callSecs=45;");
  w.eval("endCallUI();"); await sleep(150);
  ck('IB-195: endCallUI chain shows patched summary', $('summaryModal64').classList.contains('open') && !!$('sumExtra748') && $('sumExtra748').textContent.indexOf('ভয়েস কল') >= 0 && $('sumExtra748').textContent.indexOf('আউটগোয়িং') >= 0);
  ck('IB-195: v67 data line present, no duplicate data row in extras', !!$('sumData67') && $('sumExtra748').textContent.indexOf('আনুমানিক ডেটা') === -1);
  ck('IB-195: endCallUI chain also stops the mic meter', w.__v748.getMicState().on === false);
  w.eval("document.getElementById('sumClose64').click();");

  /* ================= IB-196: মাইকের মাত্রা মিটার ================= */
  ck('IB-196: micRms silence is 0', w.__v748.micRms({ fftSize: 512, getByteTimeDomainData(a) { for (let i = 0; i < a.length; i++) a[i] = 128; } }) === 0);
  ck('IB-196: micRms speech is loud', w.__v748.micRms({ fftSize: 512, getByteTimeDomainData(a) { for (let i = 0; i < a.length; i++) a[i] = 200; } }) > 0.5);
  ck('IB-196: attachMic with no stream fails', w.__v748.attachMic(null) === false);
  ck('IB-196: attachMic with fake stream works', w.__v748.attachMic(w.__fakeStream745) === true && w.__v748.getMicState().hasCtx === true);
  w.__v748.stopMicMeter();
  ck('IB-196: startMicMeter creates the meter', w.__v748.startMicMeter() === true && !!$('micMeter748') && w.__v748.getMicState().on === true);
  ck('IB-196: meter carries honest no-record text', $('micMeter748').textContent.indexOf('কিছু রেকর্ড বা পাঠানো হয় না') >= 0);
  /* demo call: no localStream -> honest label (call screen must be open —
     micTick748 stops the meter when the call screen is closed).
     NOTE (v755 fix): the IB-38 supervisor (v7.9) ends the call screen
     every 2s when callCtx is null, so a direct openCallScreen without a
     callCtx is flaky — set a callCtx first (endCallUI clears it). */
  w.eval("callCtx={kind:'single',title:'বন্ধু এ',video:false,peers:{}};");
  w.eval("openCallScreen('বন্ধু এ',false);"); await sleep(100);
  w.eval("localStream=null;");
  w.__v748.micTick();
  ck('IB-196: demo call shows honest no-meter label', $('micHint748').textContent.indexOf('ডেমো কলে') >= 0 && $('micBar748').style.width === '0%');
  /* real call: localStream + speech -> bar rises */
  w.eval("localStream=window.__fakeStream745;");
  w.__micVal748 = 200;
  w.__v748.micTick();
  ck('IB-196: speech lifts the bar', parseInt($('micBar748').style.width, 10) > 50 && $('micVal748').textContent.indexOf('%') >= 0);
  /* silence for 8 ticks -> hint */
  w.__micVal748 = 128;
  for (let i = 0; i < 8; i++) w.__v748.micTick();
  ck('IB-196: long silence shows the mic-check hint', $('micHint748').textContent.indexOf('শব্দ আসছে না') >= 0);
  /* muted -> mute label, bar 0 */
  w.eval("muted=true;");
  w.__v748.micTick();
  ck('IB-196: muted shows mute label + zero bar', $('micVal748').textContent.indexOf('মিউট') >= 0 && $('micBar748').style.width === '0%');
  w.eval("muted=false;");
  ck('IB-196: stopMicMeter hides the meter', w.__v748.stopMicMeter() === true && w.__v748.getMicState().on === false && $('micMeter748').style.display === 'none');
  /* openCallScreen starts the meter, endCallUI stops it */
  w.eval("openCallScreen('বন্ধু এ',false);"); await sleep(100);
  ck('IB-196: openCallScreen starts the meter', $('micMeter748').style.display !== 'none' && w.__v748.getMicState().on === true);
  w.eval("endCallUI();"); await sleep(100);
  ck('IB-196: endCallUI stops the meter', w.__v748.getMicState().on === false && $('micMeter748').style.display === 'none');

  /* ================= রিগ্রেশন: v747 + v746 + v745 + v744 + v743 + v727 + v719 ================= */
  ck('regression: v747 contact note still works', w.__v747.setContactNote('u:peerA', 'রাখার নোট') === true && w.__v747.getContactNote('u:peerA') === 'রাখার নোট');
  ck('regression: v747 status text draw still works', w.__v747.drawStatusText(w.__fakeCtx747, 800, 600, 'শুভ সকাল') === 1);
  ck('regression: v746 font face still works', w.__v746.setChatFace('serif') === true && $('msgs').classList.contains('ffSerif746') && w.__v746.setChatFace('default') === true);
  ck('regression: v746 group last-seen still works', (() => { w.eval("S.peerSeen=S.peerSeen||{}; S.peerSeen['u:peerB']=Date.now()-3600*1000; save();"); return w.__v746.grpLastSeen('u:peerB').indexOf('শেষ দেখা') === 0; })());
  ck('regression: v727 font size still works', w.__v727.setChatFont('large') === true && $('msgs').classList.contains('fsLarge727') && w.__v727.setChatFont('medium') === true && !$('msgs').classList.contains('fsLarge727'));
  ck('regression: v744 mood row still builds', !!$('profMood744') && w.__v744.setMood('😊 ভালো আছি') === true && w.__v744.getMood() === '😊 ভালো আছি');
  ck('regression: v743 unread bold still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.unread['u:peerA']=2; save(); renderChatList();"); return w.__v743.applyUnreadBold() === 1; })());
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());
  ck('regression: v719 addPhotoStatus still exported', !!w.__v719 && typeof w.__v719.addPhotoStatus === 'function');

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
