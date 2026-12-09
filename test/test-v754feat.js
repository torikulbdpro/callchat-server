/* v7.58 checks (NEXT_VERSION_SCOPE IB-225 + IB-265 — লুপ লাইন):
 *  স্কোপ সংশোধন: IB-261 গ্রুপে ভোট/জরিপ আগেই আছে (v3.5/v56 পোল
 *         গ্রুপে চলে); IB-262 গ্রুপ কলে হাত তোলা আগেই আছে (v64
 *         ccHand64/toggleHand64 + 'hand' সিগন্যাল); IB-263 ডেটা
 *         রিপোর্টও আগেই আছে সারাংশে (data66/openDataUsage66)।
 *         তাই v7.58-এ IB-225 + IB-265।
 *  IB-225: স্প্যাম রিপোর্ট — চ্যাটের 🚩 বোতামে কারণ বেছে রিপোর্ট,
 *         চাইলে একই সাথে ব্লক; রিপোর্ট শুধু এই ডিভাইসের তালিকায়
 *         জমে (সার্ভারে যায় না); সেটিংসের কার্ড থেকে তালিকা দেখা,
 *         রিপোর্ট তোলা ও আনব্লক করা যাবে; ডেমোতে শুধু রিপোর্ট।
 *  IB-265: জন্মদিনের কাউন্টডাউন — সেভ করা জন্মদিনের আর কত দিন
 *         বাকি সেটিংসের কার্ডে দেখাবে, সবচেয়ে কাছেরটা আগে;
 *         শুধু এই ডিভাইসের হিসাব।
 *  রিগ্রেশন: v753 জন্মদিন অটো-শুভেচ্ছা + স্ট্যাটাসে লাইক, v752 ভোট/
 *         জরিপ + কল প্রোফাইল, v751 সদস্য খোঁজা + স্ট্যাটাস
 *         নেভিগেশন, v750 পড়ার শব্দ + নীরব পাঠানো, v749 স্ট্যাটাস
 *         লুকানো, v748 মাইক মিটার, v747 কন্ট্যাক্ট নোট, v718 পড়ার
 *         রসিদ অটুট।
 * Run: node test-v754feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.58', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.58', w.__v76 && w.__v76.WEB_VER === '7.58', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.58', w.__v77feat && w.__v77feat.WEB_VER === '7.58', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.58', !!(w.__v78reels && w.__v78reels.version === '7.58'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('WHATS_NEW77 mentions spam report + birthday countdown', html.indexOf('স্প্যাম রিপোর্ট') >= 0 && html.indexOf('জন্মদিনের কাউন্টডাউন') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-225: স্প্যাম রিপোর্ট ================= */
  ck('IB-225: v754 hooks exposed', !!w.__v754 && w.__v754.version === '7.54');
  ck('IB-225: no reports at first', w.__v754.spamReports().length === 0);
  /* open a 1-1 chat: the report button must show */
  w.eval("openChat('u:peerA');"); await sleep(200);
  w.__v754.syncReportBtn();
  ck('IB-225: report button visible in 1-1 chat', !!$('repBtn754') && $('repBtn754').style.display !== 'none');
  /* report + block */
  ck('IB-225: report+block saves the report', w.__v754.reportSpam('u:peerA', 'স্প্যাম/বিজ্ঞাপন', true) === true);
  ck('IB-225: report stored with reason + block flag', w.__v754.spamReports().length === 1 && w.__v754.spamReports()[0].reason === 'স্প্যাম/বিজ্ঞাপন' && w.__v754.spamReports()[0].blocked === true);
  ck('IB-225: report+block blocks the contact', w.eval("(S.blocked||[]).indexOf('u:peerA')") >= 0);
  ck('IB-225: duplicate report refused', w.__v754.reportSpam('u:peerA', 'হয়রানি', false) === false && w.__v754.spamReports().length === 1);
  /* report-only does not block */
  ck('IB-225: report-only saves without blocking', w.__v754.reportSpam('u:peerB', 'অশালীন বার্তা', false) === true && w.eval("(S.blocked||[]).indexOf('u:peerB')") < 0);
  /* bad reason falls back to Other (fresh contact) */
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true});");
  ck('IB-225: bad reason falls back to Other', w.__v754.reportSpam('u:peerC', 'ভুয়া কারণ', false) === true && w.__v754.spamReports().length === 3 && w.__v754.spamReports()[2].reason === 'অন্যান্য');
  ck('IB-225: removing a report works (core)', w.__v754.removeReport('u:peerC') === true && w.__v754.spamReports().length === 2);
  ck('IB-225: removing a missing report is refused', w.__v754.removeReport('u:peerC') === false);
  ck('IB-225: unknown contact cannot be reported', w.__v754.reportSpam('u:nobody', 'স্প্যাম/বিজ্ঞাপন', false) === false);
  /* settings card + list */
  w.eval("showPage('settings');"); await sleep(150);
  ck('IB-225: settings card exists', !!$('spamCard754'));
  ck('IB-225: settings card shows the count', !!$('spamCnt754') && $('spamCnt754').textContent.indexOf('২') >= 0);
  w.__v754.openSpamList();
  ck('IB-225: report list opens', !!$('spamListOv754'));
  ck('IB-225: list shows both reported friends', ($('spamListOv754').textContent.match(/বন্ধু/g) || []).length >= 2);
  const unBtn754 = w.document.querySelector('[data-spamun754]');
  ck('IB-225: list has an unblock button for the blocked report', !!unBtn754);
  if (unBtn754) { unBtn754.click(); await sleep(100); }
  ck('IB-225: unblock from the list works', w.eval("(S.blocked||[]).indexOf('u:peerA')") < 0);
  const delBtns754 = w.document.querySelectorAll('[data-spamdel754]');
  ck('IB-225: list has a remove button per report', delBtns754.length === 2);
  delBtns754[1].click(); await sleep(100);
  ck('IB-225: removing a report from the list works', w.__v754.spamReports().length === 1);
  /* removing a report must not unblock by itself */
  w.eval("window.__chat64.block('u:peerA',true);");
  w.__v754.openSpamList(); await sleep(100);
  const delBtn2 = w.document.querySelector('[data-spamdel754]');
  ck('IB-225: one report left in the list', !!delBtn2);
  if (delBtn2) { delBtn2.click(); await sleep(100); }
  ck('IB-225: removing the report leaves the block in place', w.__v754.spamReports().length === 0 && w.eval("(S.blocked||[]).indexOf('u:peerA')") >= 0);
  w.eval("window.__chat64.block('u:peerA',false);");
  w.eval("if(document.getElementById('spamListOv754')) document.getElementById('spamListOv754').remove();");
  /* report button hidden in group chat */
  w.eval("var g754=createGroup('টেস্ট গ্রুপ',['u:peerA','u:peerB']); openGroup(g754.id);"); await sleep(200);
  w.__v754.syncReportBtn();
  ck('IB-225: report button hidden in group chat', !!$('repBtn754') && $('repBtn754').style.display === 'none');
  /* demo contact: report only, never blocked */
  ck('IB-225: demo contact can be reported but not blocked', w.__v754.reportSpam('demo:rafi', 'স্প্যাম/বিজ্ঞাপন', true) === true && w.eval("(S.blocked||[]).indexOf('demo:rafi')") < 0 && w.__v754.spamReports().length === 1);
  w.__v754.removeReport('demo:rafi');

  /* ================= IB-265: জন্মদিনের কাউন্টডাউন ================= */
  ck('IB-265: countdown hooks exposed', typeof w.__v754.daysToBday === 'function' && typeof w.__v754.bdayCountdowns === 'function');
  const mdToday754 = (() => { const d = new Date(); const p = x => String(x).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
  const mdTmr754 = (() => { const d = new Date(Date.now() + 86400000); const p = x => String(x).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
  const md10d754 = (() => { const d = new Date(Date.now() + 10 * 86400000); const p = x => String(x).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
  w.eval("S.bdays67={'u:peerA':{name:'বন্ধু এ',md:'" + mdToday754 + "'},'u:peerB':{name:'বন্ধু বি',md:'" + mdTmr754 + "'},'u:peerC':{name:'বন্ধু সি',md:'" + md10d754 + "'}}; save();");
  ck('IB-265: today is 0 days', w.__v754.daysToBday('u:peerA') === 0, 'days=' + w.__v754.daysToBday('u:peerA'));
  ck('IB-265: tomorrow is 1 day', w.__v754.daysToBday('u:peerB') === 1, 'days=' + w.__v754.daysToBday('u:peerB'));
  ck('IB-265: ten days out is 10 days', w.__v754.daysToBday('u:peerC') === 10, 'days=' + w.__v754.daysToBday('u:peerC'));
  ck('IB-265: unknown key is -1', w.__v754.daysToBday('u:nobody') === -1);
  const cd754 = w.__v754.bdayCountdowns();
  ck('IB-265: countdowns sorted nearest first', cd754.length === 3 && cd754[0].key === 'u:peerA' && cd754[1].key === 'u:peerB' && cd754[2].key === 'u:peerC');
  ck('IB-265: date label is Bangla', w.__v754.bdayDateLabel(mdToday754).length > 0 && /[০-৯]/.test(w.__v754.bdayDateLabel(mdToday754)));
  ck('IB-265: bad month-day is rejected', w.__v754.bdayDateLabel('13-40') === '');
  /* settings card */
  w.eval("showPage('settings');"); await sleep(150);
  ck('IB-265: countdown card exists', !!$('bdayCountCard754'));
  ck('IB-265: card shows today birthday first', !!$('bdayCountBody754') && $('bdayCountBody754').textContent.indexOf('আজই জন্মদিন') >= 0);
  ck('IB-265: card shows all three friends', ($('bdayCountBody754').textContent.match(/বন্ধু/g) || []).length >= 3);
  const rows754 = w.document.querySelectorAll('#bdayCountBody754 > div');
  ck('IB-265: card rows are in countdown order', rows754.length === 3 && rows754[0].textContent.indexOf('বন্ধু এ') >= 0 && rows754[2].textContent.indexOf('বন্ধু সি') >= 0);
  /* empty state */
  w.eval("S.bdays67={}; save();");
  w.__v754.buildBdayCountCard();
  ck('IB-265: empty state shows when no birthdays saved', !!$('bdayCountBody754') && $('bdayCountBody754').textContent.indexOf('কোনো জন্মদিন সেভ করা নেই') >= 0);

  /* ================= রিগ্রেশন: v752 ================= */
  ck('regression: v752 poll composer still exists', !!$('pollBox752') && !!$('pollToggle752'));
  ck('regression: v752 profile button still injected', !!$('callProfileBtn752'));
  ck('regression: v752 hooks still intact', !!w.__v752 && w.__v752.version === '7.52');
  ck('regression: v753 hooks still intact', !!w.__v753 && w.__v753.version === '7.53');
  ck('regression: v753 auto-wish still on by default', w.__v753.bdayAutoOn() === true);
  ck('regression: v753 like hooks still intact', typeof w.__v753.castLike === 'function' && typeof w.__v753.injectFriendLike === 'function');

  /* ================= রিগ্রেশন: v751 + v750 ================= */
  ck('regression: v751 hooks still intact', !!w.__v751 && w.__v751.version === '7.51');
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true});");
  w.eval("S.friendStatus66={'u:peerA':{text:'ভালো আছি',ts:Date.now()},'u:peerB':{text:'আজ দারুণ দিন',ts:Date.now()},'u:peerC':{text:'ব্যস্ত আছি',ts:Date.now()}}; save(); renderStatus();");
  await sleep(100);
  ck('regression: v751 status nav still works', w.document.querySelectorAll('#statusStrip .fsChip66').length === 3);
  const chipR751 = w.document.querySelectorAll('#statusStrip .fsChip66')[0];
  chipR751.click(); await sleep(350);
  ck('regression: v751 nav bar still appears', !!$('fsNav751'));
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");
  w.eval("S.friendStatus66={}; save(); renderStatus();");
  ck('regression: v750 read-sound card + switch exist', !!$('rsCard750') && !!$('swReadSnd750'));
  ck('regression: v750 silent button exists', !!$('silentBtn750'));
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'হ্যালো',ts:123456});");
  w.eval("handleData('u:peerA',{type:'read-ack',ids:[123456],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(150);
  ck('regression: v750 read-ack plays the read sound', w.__v750.readSoundPlays() === 1, 'plays=' + w.__v750.readSoundPlays());
  w.eval("openChat('u:peerA');");
  $('silentBtn750').click();
  w.eval("sendMsg('text','নীরব টেস্ট');");
  await sleep(150);
  const pendA = w.eval("pending['u:peerA']");
  const lastMsgA = Array.isArray(pendA) ? pendA.filter(p => p.type === 'msg').pop() : null;
  ck('regression: v750 armed send queues a silent payload', !!lastMsgA && lastMsgA.silent === true, 'last msg silent=' + (lastMsgA && lastMsgA.silent));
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
