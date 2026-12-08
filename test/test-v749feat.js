/* v7.53 checks (NEXT_VERSION_SCOPE IB-209 + IB-210 — লুপ লাইন):
 *  IB-209: স্ট্যাটাসের ছবিতে স্টিকার/ইমোজি — বিল্ট-ইন ১২টি ইমোজি
 *         স্টিকার, সর্বোচ্চ ৪টি, ক্যানভাসে ছবিতেই বসে যায় (পরে সরানো
 *         যায় না) — ছবি দেওয়ার সময় (v747-র লেখার শিটে স্টিকার সারি)
 *         বা পরে (স্ট্যাটাস দেখার সময় 🎨 স্টিকার বোতাম)।
 *  IB-210: নির্দিষ্ট বন্ধুর স্ট্যাটাস লুকানো — সারিতে চিপের পাশের 🙈
 *         বোতাম / বন্ধুর স্ট্যাটাস শিটের 🙈 বোতাম / ডেমো আইটেমের 🙈
 *         বোতাম; লুকানোরা "লুকানো স্ট্যাটাস (n)" সারিতে জমে, সেখান
 *         থেকে আবার দেখানো যাবে; শুধু এই ডিভাইসে।
 *  রিগ্রেশন: v748 মাইক মিটার + সারাংশ + v747 স্ট্যাটাস-লেখা + v728
 *         বন্ধুর স্ট্যাটাস + v719 ছবি স্ট্যাটাস অটুট।
 * Run: node test-v749feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.53', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v749 hooks exposed', !!w.__v749 && w.__v749.version === '7.49');
  ck('v748 hooks still intact', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('v746 hooks still intact', !!w.__v746 && w.__v746.version === '7.46');
  ck('fallback web version bumped to 7.53', w.__v76 && w.__v76.WEB_VER === '7.53', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.53', w.__v77feat && w.__v77feat.WEB_VER === '7.53', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.53', !!(w.__v78reels && w.__v78reels.version === '7.53'));
  ck('WHATS_NEW77 mentions stickers + hidden status', html.indexOf('স্টিকার/ইমোজি বসানো যাবে') >= 0 && html.indexOf('লুকানো স্ট্যাটাস') >= 0);
  ck('IB-209: sticker set is 12 built-in emoji', Array.isArray(w.__v749.stickers) && w.__v749.stickers.length === 12 && w.__v749.maxStickers === 4);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-209: ছবিতে স্টিকার ================= */
  ck('IB-209: compositeStickers rejects bad dataUrl', await new Promise(res => w.__v749.compositeStickers(IMG.replace('data:image/', 'data:text/'), ['❤️'], v => res(v === null))));
  ck('IB-209: compositeStickers rejects empty picks', await new Promise(res => w.__v749.compositeStickers(IMG, [], v => res(v === null))));
  w.__ctxCalls747.fillText = [];
  const compOut = await new Promise(res => w.__v749.compositeStickers(IMG, ['❤️', '⭐'], v => res(v)));
  ck('IB-209: compositeStickers returns a data image', typeof compOut === 'string' && compOut.indexOf('data:image/') === 0);
  ck('IB-209: compositeStickers draws the picked stickers', w.__ctxCalls747.fillText.indexOf('❤️') >= 0 && w.__ctxCalls747.fillText.indexOf('⭐') >= 0);
  ck('IB-209: compositeStickers caps at 4', await new Promise(res => {
    w.__ctxCalls747.fillText = [];
    w.__v749.compositeStickers(IMG, ['❤️', '😍', '🎉', '🌸', '⭐', '🔥'], v => {
      const n = w.__ctxCalls747.fillText.filter(t => ['❤️', '😍', '🎉', '🌸', '⭐', '🔥'].indexOf(t) >= 0).length;
      res(v !== null && n === 4);
    });
  }));
  /* post a photo status, then sticker it from the view */
  ck('IB-209: addPhotoStatus works', w.__v719.addPhotoStatus(IMG) === true && w.__v749.myStatuses().length >= 1 && w.__v749.myStatuses()[0].kind === 'image');
  ck('IB-209: applyStickersToStatus bad idx is false', await new Promise(res => w.__v749.applyStickersToStatus(99, ['❤️'], v => res(v === false))));
  ck('IB-209: applyStickersToStatus empty picks is false', await new Promise(res => w.__v749.applyStickersToStatus(0, [], v => res(v === false))));
  const imgBefore = w.__v749.myStatuses()[0].img;
  ck('IB-209: applyStickersToStatus stores picks + swaps img', await new Promise(res => w.__v749.applyStickersToStatus(0, ['❤️', '🎉'], v => {
    const s = w.__v749.myStatuses()[0];
    res(v === true && Array.isArray(s.stickers749) && s.stickers749.length === 2 && s.img !== imgBefore);
  })));
  /* sticker button in the status view + picker sheet */
  w.eval("openStatus();"); await sleep(150);
  ck('IB-209: status view shows a sticker button on the photo', !!w.document.querySelector('[data-stkbtn749="0"]'));
  w.document.querySelector('[data-stkbtn749="0"]').click(); await sleep(100);
  ck('IB-209: sticker button opens the picker sheet', !!$('stickerSheet749'));
  ck('IB-209: picker shows all 12 stickers', w.document.querySelectorAll('#stickerSheet749 [data-stk749]').length === 12);
  w.document.querySelector('#stickerSheet749 [data-stk749="😍"]').click();
  w.document.querySelector('#stickerSheet749 [data-stk749="⭐"]').click();
  w.document.querySelector('#stkApply749').click(); await sleep(200);
  ck('IB-209: picker apply stickers the photo + closes sheet', !$('stickerSheet749') && (w.__v749.myStatuses()[0].stickers749 || []).join(',') === '😍,⭐');
  /* composer path: sticker row + rebind + plain post with stickers */
  w.__v747.openStatusTextComposer(IMG); await sleep(100);
  ck('IB-209: composer shows the sticker row', !!$('stkRow749') && w.document.querySelectorAll('#stkRow749 [data-stkcomp749]').length === 12);
  const compBtns = w.document.querySelectorAll('#stkRow749 [data-stkcomp749]');
  compBtns[0].click(); compBtns[1].click(); compBtns[2].click(); compBtns[3].click(); compBtns[4].click();
  ck('IB-209: composer caps pending stickers at 4', w.__v749.pendingStickers().length === 4);
  const nBefore = w.__v749.myStatuses().length;
  w.document.querySelector('#stPlain747').click(); await sleep(250);
  ck('IB-209: composer plain post applies stickers + closes', !$('statusTextSheet749') && w.__v749.myStatuses().length === nBefore + 1 && (w.__v749.myStatuses()[0].stickers749 || []).length === 4);
  ck('IB-209: pending stickers cleared after post', w.__v749.pendingStickers().length === 0);
  /* composer path with text: text + stickers both baked in */
  w.__v747.openStatusTextComposer(IMG); await sleep(100);
  ck('IB-209: composer reopens with a fresh sticker row', !!$('stkRow749') && w.__v749.pendingStickers().length === 0);
  w.document.querySelector('#stkRow749 [data-stkcomp749="🔥"]').click();
  $('statusTxt747').value = 'শুভ সকাল';
  w.document.querySelector('#stSend747').click(); await sleep(300);
  ck('IB-209: composer text post keeps text + sticker', !$('statusTextSheet749') && w.__v749.myStatuses()[0].overlay747 === 'শুভ সকাল' && (w.__v749.myStatuses()[0].stickers749 || []).indexOf('🔥') >= 0);

  /* ================= IB-210: বন্ধুর স্ট্যাটাস লুকানো ================= */
  ck('IB-210: isStatusHidden false for unknown key', w.__v749.isStatusHidden('u:nope') === false);
  ck('IB-210: hideFriendStatus rejects empty + unknown key', w.__v749.hideFriendStatus('') === false && w.__v749.hideFriendStatus('u:nope') === false);
  ck('IB-210: unhideFriendStatus false when not hidden', w.__v749.unhideFriendStatus('u:peerA') === false);
  w.eval("S.friendStatus66={'u:peerA':{text:'ভালো আছি',ts:Date.now()},'u:peerB':{text:'আজ দারুণ দিন',ts:Date.now()}}; save(); renderStatus();");
  await sleep(100);
  ck('IB-210: friend chips render in the strip', w.document.querySelectorAll('#statusStrip .fsChip66').length === 2);
  ck('IB-210: each chip carries a hide button', w.document.querySelectorAll('#statusStrip .fsChip66 [data-hs749]').length === 2);
  ck('IB-210: demo items carry a hide button', w.document.querySelectorAll('#statusStrip [data-sdemo] [data-hs749]').length >= 1);
  /* hide via API, then check strip + hidden row */
  ck('IB-210: hideFriendStatus hides peerA', w.__v749.hideFriendStatus('u:peerA') === true && w.__v749.isStatusHidden('u:peerA') === true);
  w.eval("renderStatus();"); await sleep(100);
  ck('IB-210: hidden chip leaves the strip', w.document.querySelectorAll('#statusStrip .fsChip66').length === 1);
  ck('IB-210: hidden row appears with count 1', !!$('hiddenStatusRow749') && $('hiddenStatusRow749').textContent.indexOf('(1)') >= 0);
  ck('IB-210: hiddenStatusList names the hidden friend', w.__v749.hiddenStatusList().length === 1 && w.__v749.hiddenStatusList()[0].name === 'বন্ধু এ');
  /* hidden sheet -> unhide */
  w.__v749.openHiddenStatusSheet(); await sleep(100);
  ck('IB-210: hidden sheet lists the friend with a show button', !!$('hiddenSheet749') && !!w.document.querySelector('#hiddenSheet749 [data-unhide749="u:peerA"]'));
  w.document.querySelector('#hiddenSheet749 [data-unhide749="u:peerA"]').click(); await sleep(100);
  ck('IB-210: unhide from sheet restores the chip', w.document.querySelectorAll('#statusStrip .fsChip66').length === 2 && !$('hiddenStatusRow749'));
  /* real chip-click flow: sheet opens with a hide button (strip delegation) */
  const chipEl = w.document.querySelectorAll('#statusStrip .fsChip66')[0];
  ck('IB-210: a friend chip exists to click', !!chipEl);
  chipEl.click(); await sleep(300);
  ck('IB-210: chip click opens the friend sheet with a hide button', !!$('fsSheet728') && !!$('fsHide749'));
  w.eval("document.getElementById('fsClose728').click();");
  /* hide via strip button click */
  const chipBtn = w.document.querySelector('#statusStrip .fsChip66 [data-hs749="u:peerB"]');
  ck('IB-210: strip hide button exists for peerB', !!chipBtn);
  chipBtn.click(); await sleep(100);
  ck('IB-210: strip hide button hides the chip', w.document.querySelectorAll('#statusStrip .fsChip66').length === 1 && !!$('hiddenStatusRow749'));
  w.__v749.unhideFriendStatus('u:peerB'); w.eval("renderStatus();"); await sleep(100);
  /* hide via friend status sheet */
  w.__v728.openFriendStatus('u:peerA'); await sleep(100);
  ck('IB-210: friend sheet has a hide button', !!$('fsHide749'));
  $('fsHide749').click(); await sleep(100);
  ck('IB-210: friend sheet hide works + sheet closes', !$('fsSheet728') && w.__v749.isStatusHidden('u:peerA') === true && w.document.querySelectorAll('#statusStrip .fsChip66').length === 1);
  w.__v749.unhideFriendStatus('u:peerA'); w.eval("renderStatus();"); await sleep(100);
  /* hide a demo friend from the strip */
  const demoBtn = w.document.querySelector('#statusStrip [data-sdemo="রাফি"] [data-hs749]');
  ck('IB-210: demo strip item has a hide button', !!demoBtn);
  demoBtn.click(); await sleep(100);
  ck('IB-210: demo friend hides from the strip', !w.document.querySelector('#statusStrip [data-sdemo="রাফি"]') && w.__v749.isStatusHidden('demo:rafi') === true && !!$('hiddenStatusRow749'));
  ck('IB-210: hidden row counts the demo too', $('hiddenStatusRow749').textContent.indexOf('(1)') >= 0);
  w.__v749.unhideFriendStatus('demo:rafi'); w.eval("renderStatus();"); await sleep(100);
  ck('IB-210: demo friend returns after unhide', !!w.document.querySelector('#statusStrip [data-sdemo="রাফি"]'));

  /* ================= রিগ্রেশন: v748 + v747 + v728 + v719 ================= */
  ck('regression: v748 mic meter still works', w.__v748.startMicMeter() === true && w.__v748.getMicState().on === true && w.__v748.stopMicMeter() === true);
  ck('regression: v748 dataMb still works', w.__v748.dataMb(60, true) === 3);
  ck('regression: v747 status text draw still works', w.__v747.drawStatusText(w.__fakeCtx747, 800, 600, 'শুভ সকাল') === 1);
  ck('regression: v747 contact note still works', w.__v747.setContactNote('u:peerA', 'রাখার নোট') === true && w.__v747.getContactNote('u:peerA') === 'রাখার নোট');
  ck('regression: v728 friendStatusKeys still works', w.__v728.friendStatusKeys().length === 2);
  ck('regression: v728 openFriendStatus still opens', w.__v728.openFriendStatus('u:peerA') === true && !!$('fsSheet728'));
  w.eval("document.getElementById('fsClose728').click();");
  ck('regression: v719 addPhotoStatus still exported', !!w.__v719 && typeof w.__v719.addPhotoStatus === 'function');

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
