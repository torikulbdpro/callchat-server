/* v7.59 checks (NEXT_VERSION_SCOPE IB-272 + IB-273 — লুপ লাইন):
 *  IB-272: স্বয়ংক্রিয় থিম — সময়মতো ডার্ক/লাইট; সেটিংসে (চেহারা)
 *         🕒 সুইচ + ধরন (বন্ধ / রাত ৭টা–সকাল ৭টা / নিজের সময়) +
 *         নিজের সময়ের দুটি time ইনপুট; লোডে, অ্যাপ সামনে এলে আর
 *         প্রতি ৫ মিনিটে সময় মিলিয়ে লাগে; হাতে ডার্ক বদলালে অটো
 *         বন্ধ হয়। সৎ সীমা: শুধু এই ডিভাইসে, ডিভাইসের ঘড়ি অনুযায়ী।
 *  IB-273: মেসেজের উত্তরের শৃঙ্খল — যেই মেসেজের উত্তর আছে তার নিচে
 *         💬 "Nটি উত্তর" চিপ; চাপ দিলে শৃঙ্খল শিট (মূল + সব উত্তর,
 *         উত্তরের উত্তরসহ, গভীরতা অনুযায়ী ↳); উত্তরে চাপ দিলে সেই
 *         মেসেজে জাম্প (v734 jumpToQuote734)। সৎ সীমা: শুধু এই
 *         চ্যাটের এই ডিভাইসের মেসেজ; মুছে যাওয়া মেসেজে চিপ নেই।
 *  রিগ্রেশন: v756 মাল্টি-সিলেক্টে সবার জন্য মোছা + সদস্য তালিকা
 *         রপ্তানি, v755 ভিডিও ফিল্টার + মডারেটর, v754 স্প্যাম
 *         রিপোর্ট + জন্মদিনের কাউন্টডাউন, v753 জন্মদিন অটো-শুভেচ্ছা
 *         + স্ট্যাটাসে লাইক, v752 ভোট/জরিপ + কল প্রোফাইল, v751
 *         সদস্য খোঁজা + স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ + নীরব
 *         পাঠানো, v749 স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747
 *         কন্ট্যাক্ট নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v757feat.js  (from ~/workspace/qa-tools)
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
  ck('v751 hooks still intact', !!w.__v751 && w.__v751.version === '7.51');
  ck('v750 hooks still intact', !!w.__v750 && w.__v750.version === '7.50');
  ck('v749 hooks still intact', !!w.__v749 && w.__v749.version === '7.49');
  ck('v748 hooks still intact', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('v752 hooks still intact', !!w.__v752 && w.__v752.version === '7.52');
  ck('fallback web version bumped to 7.59', w.__v76 && w.__v76.WEB_VER === '7.59', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.59', w.__v77feat && w.__v77feat.WEB_VER === '7.59', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.59', !!(w.__v78reels && w.__v78reels.version === '7.59'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-272: স্বয়ংক্রিয় থিম ================= */
  ck('IB-272: v757 hooks exposed', !!w.__v757 && w.__v757.version === '7.57');
  ck('IB-272: WHATS_NEW77 mentions auto theme + reply chain', html.indexOf('স্বয়ংক্রিয় থিম') >= 0 && html.indexOf('উত্তরের শৃঙ্খল') >= 0);
  const d272 = h => w.eval('new Date(2026,0,1,' + h + ',0)');
  ck('IB-272: night mode dark at 20:00', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, d272(20)) === true);
  ck('IB-272: night mode light at noon', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, d272(12)) === false);
  ck('IB-272: night mode dark at 06:00', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, d272(6)) === true);
  ck('IB-272: night mode light at 07:00', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, d272(7)) === false);
  ck('IB-272: night mode dark at 19:00', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, d272(19)) === true);
  ck('IB-272: custom 22:00-06:00 dark at 23:00', w.__v757.shouldBeDark({mode:'custom',start:'22:00',end:'06:00'}, d272(23)) === true);
  ck('IB-272: custom 22:00-06:00 light at noon', w.__v757.shouldBeDark({mode:'custom',start:'22:00',end:'06:00'}, d272(12)) === false);
  ck('IB-272: custom 22:00-06:00 dark at 05:30', w.__v757.shouldBeDark({mode:'custom',start:'22:30',end:'06:00'}, w.eval('new Date(2026,0,1,5,30)')) === true);
  ck('IB-272: custom day window 09:00-17:00 dark at noon', w.__v757.shouldBeDark({mode:'custom',start:'09:00',end:'17:00'}, d272(12)) === true);
  ck('IB-272: custom day window light at 20:00', w.__v757.shouldBeDark({mode:'custom',start:'09:00',end:'17:00'}, d272(20)) === false);
  ck('IB-272: off mode returns null', w.__v757.shouldBeDark({mode:'off',start:'19:00',end:'07:00'}, d272(20)) === null);
  ck('IB-272: numeric timestamp also works', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, Date.UTC(2026,0,1,20,0)) === true);
  /* applyAutoTheme: night -> dark on, noon -> light */
  w.eval("S.settings.autoTheme757={mode:'night',start:'19:00',end:'07:00'}; S.settings.dark=false; save();");
  ck('IB-272: apply at 20:00 returns dark', w.__v757.applyAutoTheme(d272(20)) === 'dark');
  ck('IB-272: apply at 20:00 sets dark', w.eval('S.settings.dark') === true && w.document.body.classList.contains('dark'));
  ck('IB-272: apply at noon returns light', w.__v757.applyAutoTheme(d272(12)) === 'light');
  ck('IB-272: apply at noon clears dark', w.eval('S.settings.dark') === false && !w.document.body.classList.contains('dark'));
  ck('IB-272: off mode leaves dark alone', (function(){ w.eval("S.settings.autoTheme757={mode:'off',start:'19:00',end:'07:00'}; S.settings.dark=true; save();"); return w.__v757.applyAutoTheme(d272(12)) === 'off' && w.eval('S.settings.dark') === true; })());
  w.eval("S.settings.dark=false; if(typeof applyDark==='function') applyDark();");
  /* settings UI: switch + mode sheet + time inputs */
  w.eval("showPage('settings');"); await sleep(200);
  ck('IB-272: auto theme switch exists in settings', !!$('swAutoTheme757'));
  ck('IB-272: mode button exists', !!$('atModeBtn757'));
  ck('IB-272: time row hidden while off', !!$('atTimes757') && $('atTimes757').style.display === 'none');
  $('swAutoTheme757').click(); await sleep(100);
  ck('IB-272: switch enables night mode', w.__v757.autoThemeCfg().mode === 'night');
  ck('IB-272: mode button shows night label', $('atModeBtn757').textContent.indexOf('রাত ৭টা') >= 0);
  const modeP272 = w.__v757.setMode(); await sleep(150);
  const modeOpts272 = w.document.querySelectorAll('.sheetOpt62');
  let customOpt272 = null;
  modeOpts272.forEach(function(b){ if (b.textContent.indexOf('নিজের সময়') >= 0) customOpt272 = b; });
  ck('IB-272: mode sheet offers custom time', !!customOpt272);
  if (customOpt272) customOpt272.click();
  await modeP272; await sleep(150);
  ck('IB-272: custom mode chosen', w.__v757.autoThemeCfg().mode === 'custom');
  ck('IB-272: time row visible in custom mode', !!$('atTimes757') && $('atTimes757').style.display === 'flex');
  ck('IB-272: time inputs hold defaults', $('atStart757').value === '19:00' && $('atEnd757').value === '07:00');
  w.eval("document.getElementById('atStart757').value='22:00'; document.getElementById('atStart757').dispatchEvent(new Event('change'));");
  await sleep(100);
  ck('IB-272: changing start time saves it', w.__v757.autoThemeCfg().start === '22:00');
  /* manual override: hand-flipping dark turns auto off */
  w.eval("S.settings.dark=false; applyDark();"); await sleep(100);
  ck('IB-272: manual dark flip turns auto off', w.__v757.autoThemeCfg().mode === 'off');
  ck('IB-272: switch reflects off after manual flip', !$('swAutoTheme757').classList.contains('on'));
  w.eval("showPage('chats');"); await sleep(100);

  /* ================= IB-273: মেসেজের উত্তরের শৃঙ্খল ================= */
  w.eval("openChat('u:peerA');"); await sleep(200);
  const T0 = Date.now();
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'মূল মেসেজ ৭৫৭',ts:" + T0 + "});");
  w.eval("pushMsg('u:peerA',{from:'them',kind:'text',text:'প্রথম উত্তর',ts:" + (T0 + 1000) + ",replyTo:{mts:" + T0 + ",text:'মূল মেসেজ ৭৫৭',who:'আপনি'}});");
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'দ্বিতীয় উত্তর',ts:" + (T0 + 2000) + ",replyTo:{mts:" + T0 + ",text:'মূল মেসেজ ৭৫৭',who:'আপনি'}});");
  w.eval("pushMsg('u:peerA',{from:'them',kind:'text',text:'উত্তরের উত্তর',ts:" + (T0 + 3000) + ",replyTo:{mts:" + (T0 + 1000) + ",text:'প্রথম উত্তর',who:'বন্ধু এ'}});");
  w.eval("pushMsg('u:peerA',{from:'them',kind:'text',text:'সম্পর্কহীন মেসেজ',ts:" + (T0 + 4000) + "});");
  w.eval("renderMsgs();"); await sleep(150);
  const msgs273 = Array.from(w.document.querySelectorAll('#msgs .msg'));
  const rootEl273 = msgs273.filter(function(el){ return el.textContent.indexOf('মূল মেসেজ ৭৫৭') >= 0; })[0];
  const firstEl273 = msgs273.filter(function(el){ return el.textContent.indexOf('প্রথম উত্তর') >= 0; })[0];
  const secondEl273 = msgs273.filter(function(el){ return el.textContent.indexOf('দ্বিতীয় উত্তর') >= 0; })[0];
  const unrelatedEl273 = msgs273.filter(function(el){ return el.textContent.indexOf('সম্পর্কহীন মেসেজ') >= 0; })[0];
  ck('IB-273: five messages rendered', msgs273.length === 5);
  ck('IB-273: root has reply chip with 3 replies', !!rootEl273 && !!rootEl273.querySelector('.rcChip757') && rootEl273.querySelector('.rcChip757').textContent.indexOf('3টি উত্তর') >= 0);
  ck('IB-273: first reply has chip with 1 nested reply', !!firstEl273 && !!firstEl273.querySelector('.rcChip757') && firstEl273.querySelector('.rcChip757').textContent.indexOf('1টি উত্তর') >= 0);
  ck('IB-273: second reply has no chip', !!secondEl273 && !secondEl273.querySelector('.rcChip757'));
  ck('IB-273: unrelated message has no chip', !!unrelatedEl273 && !unrelatedEl273.querySelector('.rcChip757'));
  ck('IB-273: countReplies root is 3', w.__v757.countReplies('u:peerA', T0) === 3);
  ck('IB-273: countReplies first reply is 1', w.__v757.countReplies('u:peerA', T0 + 1000) === 1);
  ck('IB-273: countReplies unrelated is 0', w.__v757.countReplies('u:peerA', T0 + 4000) === 0);
  const ch273 = w.__v757.chainFor('u:peerA', T0);
  ck('IB-273: chain has root + 3 items', !!ch273 && ch273.root.text === 'মূল মেসেজ ৭৫৭' && ch273.items.length === 3);
  ck('IB-273: chain depths are 1,1,2 in time order', !!ch273 && ch273.items.map(function(it){ return it.depth; }).join(',') === '1,1,2');
  ck('IB-273: chain is missing for unknown ts', w.__v757.chainFor('u:peerA', T0 + 99999) === null);
  ck('IB-273: open chain on reply-less message returns false', w.__v757.openReplyChain('u:peerA', T0 + 4000) === false && !$('replyChainModal757'));
  ck('IB-273: open chain returns true', w.__v757.openReplyChain('u:peerA', T0) === true);
  await sleep(100);
  ck('IB-273: chain modal opens', !!$('replyChainModal757'));
  ck('IB-273: modal shows root text', $('replyChainModal757').textContent.indexOf('মূল মেসেজ ৭৫৭') >= 0);
  ck('IB-273: modal lists all 3 replies', w.document.querySelectorAll('#replyChainModal757 .rcItem757').length === 3);
  ck('IB-273: nested reply is indented', w.document.querySelectorAll('#replyChainModal757 .rcItem757')[2].textContent.indexOf('↳') >= 0);
  const item273 = w.document.querySelectorAll('#replyChainModal757 .rcItem757')[0];
  if (item273) item273.click();
  await sleep(150);
  ck('IB-273: clicking a reply closes the modal', !$('replyChainModal757'));
  ck('IB-273: jumped message is highlighted', w.document.querySelectorAll('#msgs .msgHitCur713').length === 1 && w.document.querySelector('#msgs .msgHitCur713').textContent.indexOf('প্রথম উত্তর') >= 0);
  /* chip click opens the chain */
  if (rootEl273 && rootEl273.querySelector('.rcChip757')) rootEl273.querySelector('.rcChip757').click();
  await sleep(100);
  ck('IB-273: chip click opens the chain', !!$('replyChainModal757'));
  const close273 = $('rcCloseBtn757');
  if (close273) close273.click();
  await sleep(100);
  ck('IB-273: close button closes the chain', !$('replyChainModal757'));
  /* deleted message gets no chip */
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'মুছে যাওয়া মূল',ts:" + (T0 + 5000) + "});");
  w.eval("pushMsg('u:peerA',{from:'them',kind:'text',text:'মুছে যাওয়া মূলের উত্তর',ts:" + (T0 + 6000) + ",replyTo:{mts:" + (T0 + 5000) + ",text:'মুছে যাওয়া মূল',who:'আপনি'}});");
  w.eval("S.chats['u:peerA'].filter(function(m){return m.ts===" + (T0 + 5000) + ";})[0].deleted=true; renderMsgs();"); await sleep(150);
  const delEl273 = Array.from(w.document.querySelectorAll('#msgs .msg')).filter(function(el){ return el.textContent.indexOf('মুছে যাওয়া মূল') >= 0 && el.textContent.indexOf('উত্তর') < 0; })[0];
  ck('IB-273: deleted message gets no reply chip', !!delEl273 && !delEl273.querySelector('.rcChip757'));
  /* group chain */
  const myKey757 = w.eval("myKey()");
  w.eval("var g757=createGroup('টেস্ট গ্রুপ ৭৫৭',['u:peerA','u:peerB']);");
  w.eval("openGroup(g757.id);"); await sleep(200);
  const TG = Date.now() + 10000;
  w.eval("pushMsg('grp:'+g757.id,{from:'me',kind:'text',text:'গ্রুপের মূল',ts:" + TG + ",who:'টেস্ট'});");
  w.eval("pushMsg('grp:'+g757.id,{from:'them',kind:'text',text:'গ্রুপের উত্তর',ts:" + (TG + 1000) + ",who:'বন্ধু এ',replyTo:{mts:" + TG + ",text:'গ্রুপের মূল',who:'টেস্ট'}});");
  w.eval("renderMsgs();"); await sleep(150);
  const gRoot273 = Array.from(w.document.querySelectorAll('#msgs .msg')).filter(function(el){ return el.textContent.indexOf('গ্রুপের মূল') >= 0; })[0];
  ck('IB-273: group root has reply chip', !!gRoot273 && !!gRoot273.querySelector('.rcChip757') && gRoot273.querySelector('.rcChip757').textContent.indexOf('1টি উত্তর') >= 0);
  ck('IB-273: group chain opens', w.__v757.openReplyChain('grp:' + w.eval('g757').id, TG) === true);
  await sleep(100);
  ck('IB-273: group chain modal shows the group reply', !!$('replyChainModal757') && $('replyChainModal757').textContent.indexOf('গ্রুপের উত্তর') >= 0);
  w.document.querySelectorAll('.modal.open').forEach(function(m){ m.classList.remove('open'); });
  if ($('replyChainModal757')) $('replyChainModal757').remove();
  w.eval("document.getElementById('grpInfoModal59') && document.getElementById('grpInfoModal59').classList.remove('open');");

  /* ================= রিগ্রেশন: v756 + v755 + v754 ================= */
  ck('regression: v756 hooks still intact', !!w.__v756 && w.__v756.version === '7.56');
  ck('regression: v756 member-role hooks still intact', typeof w.__v756.memberRole === 'function' && typeof w.__v756.buildMemberListText === 'function');
  ck('regression: v755 hooks still intact', !!w.__v755 && w.__v755.version === '7.55');
  ck('regression: v755 filter default still normal', w.__v755.getVideoFilter() === 'normal');
  ck('regression: v755 moderator hooks still intact', typeof w.__v755.grpMods === 'function' && typeof w.__v755.setMod === 'function');
  ck('regression: v754 hooks still intact', !!w.__v754 && w.__v754.version === '7.54');
  ck('regression: v754 spam report still works', w.__v754.reportSpam('u:peerA', 'স্প্যাম/বিজ্ঞাপন', false) === true && w.__v754.spamReports().length === 1);
  w.__v754.removeReport('u:peerA');
  ck('regression: v754 birthday countdown hooks still intact', typeof w.__v754.daysToBday === 'function' && typeof w.__v754.bdayCountdowns === 'function');

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
