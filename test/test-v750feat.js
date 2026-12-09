/* v7.59 checks (NEXT_VERSION_SCOPE IB-211 + IB-212 — লুপ লাইন):
 *  IB-211: মেসেজ পড়া হলে হালকা শব্দ — read-ack / ডেমো-উত্তরে পড়া চিহ্ন
 *         বসলে নরম দুই-সুরের শব্দ; সেটিংসে সুইচ (ডিফল্ট চালু); পড়ার
 *         রসিদ বন্ধ থাকলে শব্দও হবে না; শুধু ১–১ চ্যাটে।
 *  IB-212: নীরবে মেসেজ পাঠানো — কম্পোজারের 🔕 বোতামে পরের লেখা মেসেজ
 *         silent:true পেলোডে যাবে (১–১ + গ্রুপ); আসা নীরব মেসেজে শব্দ
 *         হবে না; নিজের নীরব মেসেজে "নীরবে পাঠানো" লেবেল; এক-শট।
 *  রিগ্রেশন: v749 স্টিকার + স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747
 *         কন্ট্যাক্ট নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v750feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.59', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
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
  ck('v750 hooks exposed', !!w.__v750 && w.__v750.version === '7.50');
  ck('v749 hooks still intact', !!w.__v749 && w.__v749.version === '7.49');
  ck('v748 hooks still intact', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('fallback web version bumped to 7.59', w.__v76 && w.__v76.WEB_VER === '7.59', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.59', w.__v77feat && w.__v77feat.WEB_VER === '7.59', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.59', !!(w.__v78reels && w.__v78reels.version === '7.59'));
  ck('WHATS_NEW77 mentions read sound + silent send', html.indexOf('মেসেজ পড়া হলে হালকা শব্দ') >= 0 && html.indexOf('নীরবে মেসেজ পাঠানো যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-211: মেসেজ পড়া হলে হালকা শব্দ ================= */
  ck('IB-211: read-sound card + switch exist in settings', !!$('rsCard750') && !!$('swReadSnd750'));
  ck('IB-211: read sound defaults ON', w.__v750.readSoundOn() === true);
  $('swReadSnd750').click();
  ck('IB-211: switch turns read sound OFF', w.__v750.readSoundOn() === false);
  $('swReadSnd750').click();
  ck('IB-211: switch turns read sound back ON', w.__v750.readSoundOn() === true);
  ck('IB-211: readSoundPlays starts at 0', w.__v750.readSoundPlays() === 0);
  /* real read-ack via handleData -> sound plays + message marked read */
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'হ্যালো',ts:123456});");
  w.eval("handleData('u:peerA',{type:'read-ack',ids:[123456],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(150);
  ck('IB-211: read-ack marks the message read', w.eval("S.chats['u:peerA']").filter(m => m.from === 'me' && m.ts === 123456 && m.read718).length === 1);
  ck('IB-211: read-ack plays the read sound once', w.__v750.readSoundPlays() === 1);
  /* sound OFF -> no play (message still marked read) */
  $('swReadSnd750').click();
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'দ্বিতীয়',ts:123457});");
  w.eval("handleData('u:peerA',{type:'read-ack',ids:[123457],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(150);
  ck('IB-211: sound OFF means no play on read-ack', w.__v750.readSoundPlays() === 1);
  ck('IB-211: message still marked read when sound is off', w.eval("S.chats['u:peerA']").filter(m => m.from === 'me' && m.ts === 123457 && m.read718).length === 1);
  $('swReadSnd750').click();
  /* read receipts OFF -> no sound and no read mark */
  w.eval("S.settings.readReceiptOff=true; save();");
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'তৃতীয়',ts:123458});");
  w.eval("handleData('u:peerA',{type:'read-ack',ids:[123458],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(150);
  ck('IB-211: read receipts OFF means no sound', w.__v750.readSoundPlays() === 1);
  ck('IB-211: read receipts OFF means no read mark', w.eval("S.chats['u:peerA']").filter(m => m.from === 'me' && m.ts === 123458 && m.read718).length === 0);
  w.eval("S.settings.readReceiptOff=false; save();");
  /* demo path: demo reply marks read ~3.6s later -> sound plays */
  w.eval("openChat('demo:rafi');");
  w.eval("sendMsg('text','হাই রাফি');");
  await sleep(4600);
  ck('IB-211: demo reply read-mark plays the sound', w.__v750.readSoundPlays() === 2, 'plays=' + w.__v750.readSoundPlays());

  /* ================= IB-212: নীরবে মেসেজ পাঠানো ================= */
  ck('IB-212: silent button exists in the composer', !!$('silentBtn750'));
  ck('IB-212: silent starts disarmed', w.__v750.isSilentArmed() === false);
  $('silentBtn750').click();
  ck('IB-212: silent button arms the next message', w.__v750.isSilentArmed() === true);
  $('silentBtn750').click();
  ck('IB-212: silent button disarms again', w.__v750.isSilentArmed() === false);
  /* armed 1-1 send: payload carries silent, own message marked + labelled, disarmed after */
  w.eval("openChat('u:peerA');");
  $('silentBtn750').click();
  w.eval("sendMsg('text','নীরব টেস্ট');");
  await sleep(150);
  const pendA = w.eval("pending['u:peerA']");
  ck('IB-212: armed send queues a silent payload', Array.isArray(pendA) && pendA.length > 0 && pendA[pendA.length - 1].silent === true);
  const ownA = w.eval("S.chats['u:peerA']").filter(m => m.from === 'me');
  ck('IB-212: armed send marks the own message silent', ownA.length > 0 && ownA[ownA.length - 1].silent750 === true);
  const mtTxt = Array.prototype.map.call(w.document.querySelectorAll('.msg.me .mt'), el => el.textContent).join(' | ');
  ck('IB-212: silent own message shows the label', mtTxt.indexOf('নীরবে পাঠানো') >= 0, mtTxt.slice(-80));
  ck('IB-212: one-shot disarms after the send', w.__v750.isSilentArmed() === false);
  /* unarmed send: no silent flag, no mark */
  const pendBefore = (w.eval("pending['u:peerA']") || []).length;
  w.eval("sendMsg('text','সাধারণ মেসেজ');");
  await sleep(150);
  const pendA2 = w.eval("pending['u:peerA']");
  ck('IB-212: unarmed send has no silent flag', Array.isArray(pendA2) && pendA2.length === pendBefore + 1 && !pendA2[pendA2.length - 1].silent);
  const ownA2 = w.eval("S.chats['u:peerA']").filter(m => m.from === 'me');
  ck('IB-212: unarmed send is not marked silent', ownA2.length > 0 && ownA2[ownA2.length - 1].silent750 !== true);
  /* receiver side: beep spy */
  w.eval("window.__beepN750=0; beep=function(){ window.__beepN750++; };");
  w.eval("receiveMsg('u:peerA',{type:'msg',kind:'text',text:'নীরব হ্যালো',ts:Date.now(),silent:true,from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(100);
  ck('IB-212: silent incoming message makes no sound', w.eval("window.__beepN750") === 0);
  const themA = w.eval("S.chats['u:peerA']").filter(m => m.from === 'them');
  ck('IB-212: silent incoming message is marked silent', themA.length > 0 && themA[themA.length - 1].silent750 === true);
  w.eval("receiveMsg('u:peerA',{type:'msg',kind:'text',text:'সাধারণ হ্যালো',ts:Date.now(),from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(100);
  ck('IB-212: normal incoming message still beeps', w.eval("window.__beepN750") === 1);
  /* group: armed gmsg payload + silent group receive */
  $('silentBtn750').click();
  w.eval("sendTo('u:peerA',{type:'gmsg',group:{id:'g1',name:'টেস্ট গ্রুপ'},msg:{kind:'text',text:'hi',ts:999001},from:{key:'u:peerA',name:'বন্ধু এ'}});");
  const pendG = w.eval("pending['u:peerA']");
  ck('IB-212: armed group send carries msg.silent', Array.isArray(pendG) && pendG.length > 0 && pendG[pendG.length - 1].msg && pendG[pendG.length - 1].msg.silent === true);
  w.__v750.disarmSilent();
  w.eval("window.__beepN750=0;");
  const gRes1 = w.eval("try{ receiveGroupMsg({group:{id:'g1',name:'টেস্ট গ্রুপ',members:[]},msg:{kind:'text',text:'হ্যালো',ts:Date.now(),who:'বন্ধু বি',silent:true},from:{key:'u:peerB',name:'বন্ধু বি'}}); 'ok'; }catch(e){ 'ERR:'+e.message; }");
  ck('IB-212: silent group message received without error', gRes1 === 'ok', String(gRes1));
  ck('IB-212: silent group message makes no sound', w.eval("window.__beepN750") === 0);
  const gRes2 = w.eval("try{ receiveGroupMsg({group:{id:'g1',name:'টেস্ট গ্রুপ',members:[]},msg:{kind:'text',text:'হ্যালো আবার',ts:Date.now(),who:'বন্ধু বি'},from:{key:'u:peerB',name:'বন্ধু বি'}}); 'ok'; }catch(e){ 'ERR:'+e.message; }");
  ck('IB-212: normal group message received without error', gRes2 === 'ok', String(gRes2));
  ck('IB-212: normal group message still beeps', w.eval("window.__beepN750") === 1);

  /* ================= রিগ্রেশন: v749 + v748 + v747 ================= */
  ck('regression: v749 compositeStickers still works', await new Promise(res => w.__v749.compositeStickers(IMG, ['❤️'], v => res(typeof v === 'string' && v.indexOf('data:image/') === 0))));
  ck('regression: v749 hideFriendStatus still works', w.__v749.hideFriendStatus('u:peerB') === true && w.__v749.isStatusHidden('u:peerB') === true);
  w.__v749.unhideFriendStatus('u:peerB');
  ck('regression: v748 mic meter still works', w.__v748.startMicMeter() === true && w.__v748.getMicState().on === true && w.__v748.stopMicMeter() === true);
  ck('regression: v747 contact note still works', w.__v747.setContactNote('u:peerA', 'রাখার নোট') === true && w.__v747.getContactNote('u:peerA') === 'রাখার নোট');
  ck('regression: v718 read ack still marks read', w.eval("S.chats['u:peerA']").filter(m => m.from === 'me' && m.ts === 123456 && m.read718).length === 1);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
