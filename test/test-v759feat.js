/* v7.66 checks (NEXT_VERSION_SCOPE IB-275 + IB-278 — লুপ লাইন):
 *  IB-275: ডেটা সাশ্রয় মাস্টার সুইচ — সেটিংসে এক ট্যাপে চ্যাটের ছবি
 *         অটো-লোড 'কখনো নয়' + সিনেমার ডেটা সেভার চালু; বন্ধ করলে
 *         আগের পছন্দ ফিরে আসে (মাঝে নিজে বদলালে আপনার বদলই থাকে)।
 *  IB-278: ছবি পাঠানোর আগে ক্রপ/ঘোরানো (IB-293-র ক্রপ অংশ মিশেছে) —
 *         গ্যালারি/ক্যামেরার ছবি পাঠানোর আগের শিটে প্রিভিউ + ৯০° ঘোরানো
 *         + কাটার অনুপাত (আসল/১:১/৪:৩/১৬:৯); কাটা কপি যায়, আসল বদলায় না।
 *  রিগ্রেশন: v758 স্ট্যাটাস ক্যাপশন + ফিল্টার, v757 স্বয়ংক্রিয় থিম +
 *         উত্তরের শৃঙ্খল, v756 মাল্টি-সিলেক্টে সবার জন্য মোছা + সদস্য
 *         তালিকা রপ্তানি, v755 ভিডিও ফিল্টার + মডারেটর, v754 স্প্যাম
 *         রিপোর্ট + জন্মদিনের কাউন্টডাউন, v753 জন্মদিন অটো-শুভেচ্ছা +
 *         স্ট্যাটাসে লাইক, v752 ভোট/জরিপ + কল প্রোফাইল, v751 সদস্য
 *         খোঁজা + স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ + নীরব পাঠানো,
 *         v749 স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747 কন্ট্যাক্ট নোট,
 *         v718 পড়ার রসিদ অটুট।
 * Run: node test-v759feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.66', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.66', w.__v76 && w.__v76.WEB_VER === '7.66', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.66', w.__v77feat && w.__v77feat.WEB_VER === '7.66', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.66', !!(w.__v78reels && w.__v78reels.version === '7.66'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 still mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-275: ডেটা সাশ্রয় মাস্টার সুইচ ================= */
  ck('IB-275: v759 hooks exposed', !!w.__v759 && w.__v759.version === '7.59');
  ck('IB-275: WHATS_NEW77 mentions master saver + crop/rotate', html.indexOf('ডেটা সাশ্রয় মাস্টার সুইচ') >= 0 && html.indexOf('ছবি পাঠানোর আগে কাটা/ঘোরানো') >= 0);
  ck('IB-275: master saver off by default', w.__v759.masterSaver() === false);
  ck('IB-275: master card exists in settings', !!$('msCard759'));
  ck('IB-275: card toggle button exists', !!w.document.querySelector('[data-ms759="toggle"]'));
  ck('IB-275: card state line says off', (function(){ var el = $('msState759'); return !!el && el.textContent.indexOf('বন্ধ আছে') >= 0; })());
  /* turn on: both underlying settings flip, previous values remembered */
  ck('IB-275: setMasterSaver(true) works', w.__v759.setMasterSaver(true) === true);
  ck('IB-275: master saver on', w.__v759.masterSaver() === true);
  ck('IB-275: auto-download becomes never', w.eval("S.settings.autoDownload730") === 'never');
  ck('IB-275: cinema data saver turns on', w.eval("S.settings.cin2DataSaver") === true);
  ck('IB-275: previous values remembered', (function(){ var p = w.eval("S.settings.msPrev759"); return !!p && p.ad === 'always' && p.cin2 === false; })());
  ck('IB-275: card state line says on', (function(){ var el = $('msState759'); return !!el && el.textContent.indexOf('চালু আছে') >= 0; })());
  ck('IB-275: card toggle now offers off', (function(){ var b = w.document.querySelector('[data-ms759="toggle"]'); return !!b && b.textContent.indexOf('বন্ধ করুন') >= 0; })());
  /* turn off: previous values come back */
  ck('IB-275: setMasterSaver(false) works', w.__v759.setMasterSaver(false) === true);
  ck('IB-275: master saver off again', w.__v759.masterSaver() === false);
  ck('IB-275: auto-download restored to always', w.eval("S.settings.autoDownload730") === 'always');
  ck('IB-275: cinema data saver restored to false', w.eval("S.settings.cin2DataSaver") === false);
  ck('IB-275: remembered values cleared', w.eval("S.settings.msPrev759") === undefined);
  /* guard: user change while master is on is NOT overwritten on off */
  w.__v759.setMasterSaver(true);
  w.eval("if(window.__v730&&__v730.setAutoDownload) __v730.setAutoDownload('always'); S.settings.cin2DataSaver=false; save();");
  w.__v759.setMasterSaver(false);
  ck('IB-275: user-changed auto-download survives master off', w.eval("S.settings.autoDownload730") === 'always');
  ck('IB-275: user-changed cinema saver survives master off', w.eval("S.settings.cin2DataSaver") === false);
  /* toggle through the card button */
  var msBtn759 = w.document.querySelector('[data-ms759="toggle"]');
  if (msBtn759) msBtn759.click();
  await sleep(100);
  ck('IB-275: card button turns master on', w.__v759.masterSaver() === true && w.eval("S.settings.autoDownload730") === 'never');
  var msBtn759b = w.document.querySelector('[data-ms759="toggle"]');
  if (msBtn759b) msBtn759b.click();
  await sleep(100);
  ck('IB-275: card button turns master off + restores', w.__v759.masterSaver() === false && w.eval("S.settings.autoDownload730") === 'always');
  /* card rebuilds when the settings page opens */
  w.eval("showPage('settings');");
  await sleep(150);
  ck('IB-275: card still present after showPage(settings)', !!$('msCard759'));

  /* ================= IB-278: ছবি পাঠানোর আগে ক্রপ/ঘোরানো ================= */
  ck('IB-278: computeCrop full keeps all', JSON.stringify(w.__v759.computeCrop(800, 600, 'full')) === JSON.stringify({sx:0,sy:0,sw:800,sh:600}));
  ck('IB-278: computeCrop 1:1 centers square', JSON.stringify(w.__v759.computeCrop(800, 600, '1:1')) === JSON.stringify({sx:100,sy:0,sw:600,sh:600}));
  ck('IB-278: computeCrop 4:3 on 800x600 is full', JSON.stringify(w.__v759.computeCrop(800, 600, '4:3')) === JSON.stringify({sx:0,sy:0,sw:800,sh:600}));
  ck('IB-278: computeCrop 16:9 centers band', JSON.stringify(w.__v759.computeCrop(800, 600, '16:9')) === JSON.stringify({sx:0,sy:75,sw:800,sh:450}));
  ck('IB-278: computeCrop 1:1 portrait', JSON.stringify(w.__v759.computeCrop(600, 800, '1:1')) === JSON.stringify({sx:0,sy:100,sw:600,sh:600}));
  ck('IB-278: computeCrop 4:3 portrait', JSON.stringify(w.__v759.computeCrop(600, 800, '4:3')) === JSON.stringify({sx:0,sy:175,sw:600,sh:450}));
  ck('IB-278: computeCrop unknown ratio is full', JSON.stringify(w.__v759.computeCrop(800, 600, 'bogus')) === JSON.stringify({sx:0,sy:0,sw:800,sh:600}));
  ck('IB-278: computeCrop zero size is empty', JSON.stringify(w.__v759.computeCrop(0, 0, '1:1')) === JSON.stringify({sx:0,sy:0,sw:0,sh:0}));
  /* open the send sheet via the wrapped preview */
  const IMG2 = 'data:image/png;base64,' + 'C'.repeat(200);
  w.eval("previewImgSend79('" + IMG + "', 50000, 'std');");
  await sleep(150);
  const modal759 = $('imgSendModal79');
  ck('IB-278: preview modal opens', !!modal759 && modal759.classList.contains('open'));
  ck('IB-278: preview image shows the photo', !!$('prevImg759') && $('prevImg759').src === IMG);
  ck('IB-278: rotate button exists', !!w.document.querySelector('[data-rot759]'));
  ck('IB-278: four crop ratio buttons exist', w.document.querySelectorAll('[data-crop759]').length === 4);
  ck('IB-278: pending is the original before edits', w.__v759.getPending() === IMG);
  ck('IB-278: edit state starts clean', w.__v759.getOrig() === IMG && w.__v759.getRot() === 0 && w.__v759.getRatio() === 'full');
  /* rotate: pending becomes the canvas copy */
  const rotBtn759 = w.document.querySelector('[data-rot759]');
  if (rotBtn759) rotBtn759.click();
  await sleep(200);
  ck('IB-278: rotate sets 90 degrees', w.__v759.getRot() === 90);
  ck('IB-278: rotate updates pending to edited copy', w.__v759.getPending() === 'data:image/png;base64,' + 'A'.repeat(100));
  ck('IB-278: preview shows edited copy', !!$('prevImg759') && $('prevImg759').src === 'data:image/png;base64,' + 'A'.repeat(100));
  /* crop ratio 1:1 */
  const ratioBtn759 = w.document.querySelector('[data-crop759="1:1"]');
  if (ratioBtn759) ratioBtn759.click();
  await sleep(200);
  ck('IB-278: ratio 1:1 selected', w.__v759.getRatio() === '1:1');
  ck('IB-278: ratio button marked active', (function(){ var b = w.document.querySelector('[data-crop759="1:1"]'); return !!b && b.style.background !== '' && b.style.color !== ''; })());
  /* back to আসল + 3 more rotates = rot 0 -> original restored */
  const fullBtn759 = w.document.querySelector('[data-crop759="full"]');
  if (fullBtn759) fullBtn759.click();
  await sleep(150);
  for (let i = 0; i < 3; i++) { const rb = w.document.querySelector('[data-rot759]'); if (rb) rb.click(); await sleep(150); }
  ck('IB-278: four rotates return to 0', w.__v759.getRot() === 0);
  ck('IB-278: no edits restores the original', w.__v759.getPending() === IMG);
  /* Go sends the edited copy (intercept deliverImage, no side effects) */
  w.eval("window.__sent759=[]; window.__diOrig759=deliverImage; deliverImage=function(u){ window.__sent759.push(u); };");
  const rotBtn759b = w.document.querySelector('[data-rot759]');
  if (rotBtn759b) rotBtn759b.click();
  await sleep(200);
  const go759 = $('imgSendGo79');
  if (go759) go759.click();
  await sleep(150);
  ck('IB-278: Go sends the edited copy', w.eval("window.__sent759.length") === 1 && w.eval("window.__sent759[0]") === 'data:image/png;base64,' + 'A'.repeat(100));
  ck('IB-278: modal closes after send', !!modal759 && !modal759.classList.contains('open'));
  ck('IB-278: pending cleared after send', w.__v759.getPending() === null);
  w.eval("deliverImage=window.__diOrig759;");
  /* a new photo resets the edit state */
  w.eval("previewImgSend79('" + IMG2 + "', 40000, 'std');");
  await sleep(150);
  ck('IB-278: new photo resets edit state', w.__v759.getOrig() === IMG2 && w.__v759.getRot() === 0 && w.__v759.getRatio() === 'full' && w.__v759.getPending() === IMG2);
  ck('IB-278: preview shows the new photo', !!$('prevImg759') && $('prevImg759').src === IMG2);
  const cx759 = $('imgSendCancel79');
  if (cx759) cx759.click();
  await sleep(100);
  /* camera photo routes through the same sheet */
  ck('IB-278: camera input exists after clone-rebind', !!$('camFile60'));
  const camFile759 = $('camFile60');
  const camBlob759 = new w.File([new Uint8Array([137, 80, 78, 71])], 'cam.jpg', { type: 'image/jpeg' });
  Object.defineProperty(camFile759, 'files', { value: [camBlob759], configurable: true });
  camFile759.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(400);
  ck('IB-278: camera photo opens the preview sheet', !!modal759 && modal759.classList.contains('open'));
  ck('IB-278: camera photo preview is a jpeg data url', !!$('prevImg759') && $('prevImg759').src.indexOf('data:image/jpeg') === 0);
  ck('IB-278: camera photo pending set', !!w.__v759.getPending() && w.__v759.getPending().indexOf('data:image/jpeg') === 0);
  const cx759b = $('imgSendCancel79');
  if (cx759b) cx759b.click();
  await sleep(100);
  w.document.querySelectorAll('.modal.open').forEach(function(m){ m.classList.remove('open'); });

  /* ================= রিগ্রেশন: v758 + v757 + v756 + v755 + v754 ================= */
  ck('regression: v758 hooks still intact', !!w.__v758 && w.__v758.version === '7.58');
  ck('regression: v758 caption/filter helpers intact', w.__v758.cleanCap('  হ্যালো  ') === 'হ্যালো' && w.__v758.filterCss('sepia') === 'sepia(0.7)');
  ck('regression: v757 hooks still intact', !!w.__v757 && w.__v757.version === '7.57');
  ck('regression: v757 auto theme still works', w.__v757.shouldBeDark({mode:'night',start:'19:00',end:'07:00'}, w.eval('new Date(2026,0,1,20,0)')) === true);
  ck('regression: v757 reply chain still works', typeof w.__v757.countReplies === 'function' && typeof w.__v757.openReplyChain === 'function');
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
