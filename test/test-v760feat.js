/* v7.62 checks (NEXT_VERSION_SCOPE IB-279 + IB-280 — লুপ লাইন):
 *  IB-279: প্রোফাইল ছবিতে ফ্রেম/সজ্জা — সোনালি/সবুজ/নীল/গোলাপি রঙের
 *         রিং ছবির চারপাশে; সেটিংস বা প্রোফাইল পাতা থেকে বদলানো যায়;
 *         বন্ধুর ফ্রেম চ্যাটের তালিকায় ও চ্যাটের মাথায় দেখা যায়।
 *  IB-280: প্রোফাইলে নিজের ফোন নম্বর লুকানো — সুইচ চালু থাকলে প্রোফাইল
 *         পাতায় 'লুকানো আছে' দেখাবে, কপি বোতাম লুকাবে; নম্বর নিজে
 *         মুছে যায় না, নম্বর দিয়ে খোঁজা আগের মতোই চলবে।
 *  রিগ্রেশন: v759 ডেটা সাশ্রয় মাস্টার সুইচ + ছবি কাটা/ঘোরানো, v758
 *         স্ট্যাটাস ক্যাপশন + ফিল্টার, v757 স্বয়ংক্রিয় থিম +
 *         উত্তরের শৃঙ্খল, v756 মাল্টি-সিলেক্টে সবার জন্য মোছা + সদস্য
 *         তালিকা রপ্তানি, v755 ভিডিও ফিল্টার + মডারেটর, v754 স্প্যাম
 *         রিপোর্ট + জন্মদিনের কাউন্টডাউন, v718 পড়ার রসিদ অটুট।
 * Run: node test-v760feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.62', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.62', w.__v76 && w.__v76.WEB_VER === '7.62', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.62', w.__v77feat && w.__v77feat.WEB_VER === '7.62', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.62', !!(w.__v78reels && w.__v78reels.version === '7.62'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 still mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-279: প্রোফাইল ছবিতে ফ্রেম ================= */
  ck('IB-279: v760 hooks exposed', !!w.__v760 && w.__v760.version === '7.60');
  ck('IB-279: WHATS_NEW77 mentions frame + hide phone', html.indexOf('প্রোফাইল ছবিতে ফ্রেম') >= 0 && html.indexOf('প্রোফাইলে নম্বর লুকানো') >= 0);
  ck('IB-279: frame default is none', w.__v760.getFrame() === 'none');
  ck('IB-279: frame colors', w.__v760.frameColor('gold') === '#c9a227' && w.__v760.frameColor('green') === '#1e9e5a' && w.__v760.frameColor('blue') === '#1e7fe6' && w.__v760.frameColor('pink') === '#e64980' && w.__v760.frameColor('none') === '');
  ck('IB-279: frame names', w.__v760.frameName('gold') === 'সোনালি' && w.__v760.frameName('none') === 'ফ্রেম নেই');
  ck('IB-279: ring style', w.__v760.ringStyle('blue') === 'box-shadow:0 0 0 3px #1e7fe6;' && w.__v760.ringStyle('none') === '');
  ck('IB-279: setFrame rejects unknown', w.__v760.setFrame('bogus') === false && w.__v760.getFrame() === 'none');
  ck('IB-279: setFrame gold works', w.__v760.setFrame('gold') === true && w.__v760.getFrame() === 'gold');
  ck('IB-279: profile avatar gets gold ring', (function(){ var el = $('profAv'); return !!el && el.style.boxShadow.indexOf('201, 162, 39') >= 0; })());
  ck('IB-279: settings avatar gets gold ring', (function(){ var el = $('setAv'); return !!el && el.style.boxShadow.indexOf('201, 162, 39') >= 0; })());
  ck('IB-279: my status avatar gets gold ring', (function(){ var el = w.document.querySelector('#myStatusBtn .av'); return !!el && el.style.boxShadow.indexOf('201, 162, 39') >= 0; })());
  ck('IB-279: frame button exists in settings', !!$('frameBtn760'));
  ck('IB-279: frame button shows current frame', (function(){ var b = $('frameBtn760'); return !!b && b.textContent.indexOf('সোনালি') >= 0; })());
  ck('IB-279: profile menu frame button exists', !!$('frameBtnProf760'));
  ck('IB-279: frame saved in profile', w.eval("S.profile.frame760") === 'gold');
  /* peer frame travels via myInfo + upsertContact + avHTML */
  ck('IB-279: myInfo carries frame', w.eval("myInfo().frame760") === 'gold');
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',frame760:'green',real:true},true);");
  ck('IB-279: peer frame stored on contact', w.eval("S.contacts.find(function(c){return c.key==='u:peerC';}).frame760") === 'green');
  ck('IB-279: avHTML shows peer frame ring', w.eval("avHTML({key:'u:peerC',name:'বন্ধু সি',online:true,frame760:'green'},50)").indexOf('box-shadow:0 0 0 3px #1e9e5a;') >= 0);
  ck('IB-279: avHTML shows my frame ring', w.eval("avHTML({key:myKey(),name:'টেস্ট',online:true},50)").indexOf('box-shadow:0 0 0 3px #c9a227;') >= 0);
  ck('IB-279: avHTML without frame has no ring', w.eval("avHTML({key:'u:peerA',name:'বন্ধু এ',online:true},50)").indexOf('box-shadow') < 0);
  /* chat head ring */
  w.eval("activeChat='u:peerC'; activeGroup=null; setChatHead('বন্ধু সি','online','#888888','ব',true,null);");
  ck('IB-279: chat head avatar gets peer frame ring', (function(){ var el = $('chAv'); return !!el && el.style.boxShadow.indexOf('30, 158, 90') >= 0; })());
  /* frame picker sheet */
  var fb760 = $('frameBtn760');
  if (fb760) fb760.click();
  await sleep(150);
  ck('IB-279: frame picker opens with 5 options', w.document.querySelectorAll('.sheetOpt62').length === 5);
  var optGreen760 = null;
  w.document.querySelectorAll('.sheetOpt62').forEach(function(b){ if (b.textContent.indexOf('সবুজ') >= 0) optGreen760 = b; });
  if (optGreen760) optGreen760.click();
  await sleep(150);
  ck('IB-279: picker choice applies green frame', w.__v760.getFrame() === 'green');
  ck('IB-279: profile avatar ring turns green', (function(){ var el = $('profAv'); return !!el && el.style.boxShadow.indexOf('30, 158, 90') >= 0; })());
  ck('IB-279: frame button label follows', (function(){ var b = $('frameBtn760'); return !!b && b.textContent.indexOf('সবুজ') >= 0; })());
  /* back to none clears the ring */
  ck('IB-279: setFrame none works', w.__v760.setFrame('none') === true);
  ck('IB-279: ring cleared on none', (function(){ var el = $('profAv'); return !!el && el.style.boxShadow === ''; })());
  ck('IB-279: myInfo frame none after clear', w.eval("myInfo().frame760") === 'none');
  w.document.querySelectorAll('.modal.open').forEach(function(m){ m.classList.remove('open'); });

  /* ================= IB-280: প্রোফাইলে নম্বর লুকানো ================= */
  ck('IB-280: hide phone off by default', w.__v760.hidePhone() === false);
  ck('IB-280: hide-phone switch exists in settings', !!$('swHidePhone760'));
  ck('IB-280: hide-phone note exists', !!$('hidePhoneNote760'));
  ck('IB-280: phone shown by default', (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === '01712345678'; })());
  ck('IB-280: copy button visible by default', (function(){ var b = w.document.querySelector('[data-copy="phone"]'); return !!b && b.style.display !== 'none'; })());
  ck('IB-280: setHidePhone(true) works', w.__v760.setHidePhone(true) === true && w.__v760.hidePhone() === true);
  w.__v760.applyHidePhone();
  ck('IB-280: number hidden on profile', (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === 'লুকানো আছে'; })());
  ck('IB-280: copy button hidden while hidden', (function(){ var b = w.document.querySelector('[data-copy="phone"]'); return !!b && b.style.display === 'none'; })());
  ck('IB-280: phone value itself is kept', w.eval("S.profile.phone") === '01712345678');
  ck('IB-280: setHidePhone(false) works', w.__v760.setHidePhone(false) === true && w.__v760.hidePhone() === false);
  w.__v760.applyHidePhone();
  ck('IB-280: number back on profile', (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === '01712345678'; })());
  ck('IB-280: copy button back while shown', (function(){ var b = w.document.querySelector('[data-copy="phone"]'); return !!b && b.style.display !== 'none'; })());
  /* toggle through the settings switch */
  var sw760 = $('swHidePhone760');
  if (sw760) sw760.click();
  await sleep(100);
  ck('IB-280: switch click hides number', w.__v760.hidePhone() === true && (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === 'লুকানো আছে'; })());
  var sw760b = $('swHidePhone760');
  if (sw760b) sw760b.click();
  await sleep(100);
  ck('IB-280: switch click shows number again', w.__v760.hidePhone() === false && (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === '01712345678'; })());
  /* renderProfile re-applies the hidden state */
  w.__v760.setHidePhone(true);
  w.eval("renderProfile();");
  ck('IB-280: renderProfile keeps number hidden', (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === 'লুকানো আছে'; })());
  w.__v760.setHidePhone(false);
  w.eval("renderProfile();");
  ck('IB-280: renderProfile shows number again', (function(){ var el = $('myPhoneTxt'); return !!el && el.textContent === '01712345678'; })());


  /* ================= রিগ্রেশন: v759 + v758 + v757 + v756 + v755 + v754 ================= */
  ck('regression: v759 hooks still intact', !!w.__v759 && w.__v759.version === '7.59');
  ck('regression: v759 master saver still works', w.__v759.setMasterSaver(true) === true && w.__v759.masterSaver() === true && w.__v759.setMasterSaver(false) === true && w.__v759.masterSaver() === false);
  ck('regression: v759 computeCrop still works', JSON.stringify(w.__v759.computeCrop(800, 600, '1:1')) === JSON.stringify({sx:100,sy:0,sw:600,sh:600}));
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
