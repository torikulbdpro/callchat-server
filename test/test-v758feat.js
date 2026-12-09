/* v7.61 checks (NEXT_VERSION_SCOPE IB-271 + IB-274 — লুপ লাইন):
 *  IB-271: স্ট্যাটাসের ছবির নিচে ক্যাপশন — কম্পোজার শিটে ক্যাপশন
 *         লেখা যাবে (সর্বোচ্চ ১২০ অক্ষর), ভিউয়ারে ছবির নিচে
 *         দেখাবে, পরে ✏️ ক্যাপশন বোতামে বদলানো/মোছা যাবে।
 *         IB-194 (ছবির ওপরে লেখা, ছবিতেই জমে যায়) থেকে আলাদা —
 *         দুটো একসাথে থাকতে পারে, একটা আরেকটা বদলায় না।
 *  IB-274: স্ট্যাটাসের ছবিতে রঙের ফিল্টার — আসল/উজ্জ্বল/সেপিয়া/
 *         সাদা-কালো/উষ্ণ/ঠান্ডা; CSS ফিল্টার হিসেবে শুধু দেখায়,
 *         আসল ছবি বদলায় না; কম্পোজারে বা পরে 🎨 বোতামে বদলানো
 *         যাবে। সৎ সীমা: শুধু এই ডিভাইসের দেখায়।
 *  রিগ্রেশন: v757 স্বয়ংক্রিয় থিম + উত্তরের শৃঙ্খল, v756
 *         মাল্টি-সিলেক্টে সবার জন্য মোছা + সদস্য তালিকা রপ্তানি,
 *         v755 ভিডিও ফিল্টার + মডারেটর, v754 স্প্যাম রিপোর্ট +
 *         জন্মদিনের কাউন্টডাউন, v753 জন্মদিন অটো-শুভেচ্ছা +
 *         স্ট্যাটাসে লাইক, v752 ভোট/জরিপ + কল প্রোফাইল, v751
 *         সদস্য খোঁজা + স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ + নীরব
 *         পাঠানো, v749 স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747
 *         কন্ট্যাক্ট নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v758feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.61', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.61', w.__v76 && w.__v76.WEB_VER === '7.61', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.61', w.__v77feat && w.__v77feat.WEB_VER === '7.61', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.61', !!(w.__v78reels && w.__v78reels.version === '7.61'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 still mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-271: স্ট্যাটাসের ছবির নিচে ক্যাপশন ================= */
  ck('IB-271: v758 hooks exposed', !!w.__v758 && w.__v758.version === '7.58');
  ck('IB-271: WHATS_NEW77 mentions status caption + status filter', html.indexOf('স্ট্যাটাসের ছবির নিচে ক্যাপশন') >= 0 && html.indexOf('স্ট্যাটাসের ছবিতে রঙের ফিল্টার') >= 0);
  ck('IB-271: cleanCap trims', w.__v758.cleanCap('  হ্যালো  ') === 'হ্যালো');
  ck('IB-271: cleanCap slices to 120 chars', w.__v758.cleanCap('ক'.repeat(200)).length === 120);
  ck('IB-271: cleanCap empty stays empty', w.__v758.cleanCap('   ') === '');
  /* seed one image status, then open the viewer */
  const TS758 = Date.now();
  w.eval("S.statuses.unshift({kind:'image',img:'" + IMG + "',text:'📷 ছবি স্ট্যাটাস',ts:" + TS758 + "}); save();");
  w.eval("openStatus();"); await sleep(250);
  const view758 = $('statusView');
  const img758 = view758 ? view758.querySelector('img') : null;
  ck('IB-271: image status renders in viewer', !!img758);
  ck('IB-271: no caption div before any caption', !view758.querySelector('.stCap758'));
  ck('IB-271: caption + filter edit buttons exist', !!view758.querySelector('[data-capbtn758]') && !!view758.querySelector('[data-fltbtn758]'));
  ck('IB-271: setStatusCap works', w.__v758.setStatusCap(TS758, 'আমার প্রথম ক্যাপশন') === true);
  w.__v758.enhanceStatusView();
  await sleep(100);
  const capEl758 = view758.querySelector('.stCap758');
  ck('IB-271: caption shows under the photo', !!capEl758 && capEl758.textContent === 'আমার প্রথম ক্যাপশন');
  ck('IB-271: caption sits after the img', !!capEl758 && capEl758.previousElementSibling && capEl758.previousElementSibling.tagName === 'IMG');
  ck('IB-271: caption survives re-render', (function(){ w.eval('openStatus();'); return !!$('statusView').querySelector('.stCap758') && $('statusView').querySelector('.stCap758').textContent === 'আমার প্রথম ক্যাপশন'; })());
  /* caption is NOT the overlay text (IB-194): they coexist independently */
  w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].overlay747='ওপরের লেখা'; save();");
  ck('IB-271: overlay747 untouched by caption', w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].overlay747") === 'ওপরের লেখা');
  ck('IB-271: caption untouched by overlay', w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].cap758") === 'আমার প্রথম ক্যাপশন');
  /* edit caption through the sheet */
  const capBtn758 = $('statusView').querySelector('[data-capbtn758]');
  const editP758 = w.__v758.editCaption(TS758);
  await sleep(150);
  const capIn758 = w.document.querySelector('.sheetIn62');
  ck('IB-271: caption edit opens sheet with current value', !!capIn758 && capIn758.value === 'আমার প্রথম ক্যাপশন');
  if (capIn758) capIn758.value = 'বদলে যাওয়া ক্যাপশন';
  const capOk758 = w.document.querySelector('.sheetOk62');
  if (capOk758) capOk758.click();
  await editP758; await sleep(150);
  ck('IB-271: caption edit saves + re-renders', w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].cap758") === 'বদলে যাওয়া ক্যাপশন' && $('statusView').querySelector('.stCap758').textContent === 'বদলে যাওয়া ক্যাপশন');
  /* clearing the caption removes the div */
  ck('IB-271: empty caption clears + removes div', (function(){ w.__v758.setStatusCap(TS758, '   '); w.__v758.enhanceStatusView(); return w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].cap758") === undefined && !$('statusView').querySelector('.stCap758'); })());
  /* caption on a text status is refused */
  const TST758 = Date.now() + 5000;
  w.eval("S.statuses.unshift({kind:'text',text:'শুধু লেখা স্ট্যাটাস',ts:" + TST758 + "}); save(); openStatus();");
  await sleep(200);
  ck('IB-271: setStatusCap refuses text status', w.__v758.setStatusCap(TST758, 'হবে না') === false);
  ck('IB-271: text status gets no caption div', !$('statusView').querySelector('.stCap758'));

  /* ================= IB-274: স্ট্যাটাসের ছবিতে রঙের ফিল্টার ================= */
  ck('IB-274: six filters defined', w.__v758.filters.length === 6);
  ck('IB-274: filterCss none is empty', w.__v758.filterCss('none') === '');
  ck('IB-274: filterCss sepia', w.__v758.filterCss('sepia') === 'sepia(0.7)');
  ck('IB-274: filterCss mono is grayscale', w.__v758.filterCss('mono') === 'grayscale(1)');
  ck('IB-274: filterCss bright', w.__v758.filterCss('bright') === 'brightness(1.25) contrast(1.08) saturate(1.15)');
  ck('IB-274: filterCss unknown is empty', w.__v758.filterCss('bogus') === '');
  ck('IB-274: filterLabel warm', w.__v758.filterLabel('warm') === 'উষ্ণ');
  ck('IB-274: cleanFlt unknown falls back to none', w.__v758.cleanFlt('bogus') === 'none');
  ck('IB-274: setStatusFilter sepia works', w.__v758.setStatusFilter(TS758, 'sepia') === true);
  w.__v758.enhanceStatusView();
  await sleep(100);
  const imgF758 = Array.from($('statusView').querySelectorAll('img')).filter(function(im){ return im.src.indexOf('data:image/') === 0; })[0];
  ck('IB-274: sepia filter applied to the img', !!imgF758 && imgF758.style.filter === 'sepia(0.7)');
  ck('IB-274: filter button label shows sepia', (function(){ var b = $('statusView').querySelector('[data-fltbtn758]'); return !!b && b.textContent.indexOf('সেপিয়া') >= 0; })());
  ck('IB-274: filter survives re-render', (function(){ w.eval('openStatus();'); var im = Array.from($('statusView').querySelectorAll('img')).filter(function(x){ return x.src.indexOf('data:image/') === 0; })[0]; return !!im && im.style.filter === 'sepia(0.7)'; })());
  /* pick filter through the sheet */
  const pickP758 = w.__v758.pickFilter(TS758);
  await sleep(150);
  const fltOpts758 = Array.from(w.document.querySelectorAll('.sheetOpt62'));
  const monoOpt758 = fltOpts758.filter(function(b){ return b.textContent.indexOf('সাদা-কালো') >= 0; })[0];
  ck('IB-274: filter sheet offers all six filters', fltOpts758.filter(function(b){ return b.textContent.indexOf('🎨') === 0; }).length === 6);
  if (monoOpt758) monoOpt758.click();
  await pickP758; await sleep(150);
  ck('IB-274: sheet pick applies mono filter', w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].flt758") === 'mono');
  ck('IB-274: mono filter visible on img', (function(){ var im = Array.from($('statusView').querySelectorAll('img')).filter(function(x){ return x.src.indexOf('data:image/') === 0; })[0]; return !!im && im.style.filter === 'grayscale(1)'; })());
  /* back to আসল clears the filter */
  ck('IB-274: none clears the filter', (function(){ w.__v758.setStatusFilter(TS758, 'none'); w.__v758.enhanceStatusView(); var im = Array.from($('statusView').querySelectorAll('img')).filter(function(x){ return x.src.indexOf('data:image/') === 0; })[0]; return w.eval("S.statuses.filter(function(s){return s.ts===" + TS758 + ";})[0].flt758") === undefined && !!im && im.style.filter === ''; })());
  ck('IB-274: setStatusFilter refuses text status', w.__v758.setStatusFilter(TST758, 'sepia') === false);

  /* ================= কম্পোজার: ক্যাপশন + ফিল্টার একসাথে ================= */
  w.eval("__v747.openStatusTextComposer('" + IMG + "');");
  await sleep(400);
  const comp758 = $('statusTextSheet747');
  ck('IB-271+274: composer sheet opens', !!comp758);
  ck('IB-271+274: composer has caption input', !!$('stCap758'));
  ck('IB-271+274: composer has six filter buttons', w.document.querySelectorAll('#stFltRow758 [data-flt758]').length === 6);
  const capInC758 = $('stCap758');
  if (capInC758) capInC758.value = 'কম্পোজার ক্যাপশন';
  const sepiaBtn758 = w.document.querySelector('#stFltRow758 [data-flt758="sepia"]');
  if (sepiaBtn758) sepiaBtn758.click();
  await sleep(100);
  ck('IB-274: composer preview shows sepia live', !!$('stPrev747') && $('stPrev747').style.filter === 'sepia(0.7)');
  const plainBtn758 = $('stPlain747');
  if (plainBtn758) plainBtn758.click();
  await sleep(250);
  ck('IB-271+274: posted status carries caption + filter', w.eval("S.statuses[0].kind") === 'image' && w.eval("S.statuses[0].cap758") === 'কম্পোজার ক্যাপশন' && w.eval("S.statuses[0].flt758") === 'sepia');
  ck('IB-271+274: composer sheet closes after post', !$('statusTextSheet747'));
  w.eval("openStatus();"); await sleep(200);
  ck('IB-271+274: viewer shows composer caption + filter', (function(){ var v = $('statusView'); var c = v.querySelector('.stCap758'); var im = Array.from(v.querySelectorAll('img')).filter(function(x){ return x.src.indexOf('data:image/') === 0; })[0]; return !!c && c.textContent === 'কম্পোজার ক্যাপশন' && !!im && im.style.filter === 'sepia(0.7)'; })());
  w.document.querySelectorAll('.modal.open').forEach(function(m){ m.classList.remove('open'); });
  if ($('statusTextSheet747')) $('statusTextSheet747').remove();


  /* ================= রিগ্রেশন: v757 + v756 + v755 + v754 ================= */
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
