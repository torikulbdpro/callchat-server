/* v7.65 checks (NEXT_VERSION_SCOPE IB-193 + IB-194 — লুপ লাইন):
 *  IB-193: কন্টাক্টে নিজের নোট — note43 (নিজের ২৪ ঘণ্টার নোট) ও
 *         selfnote (নিজেকে মেসেজ) আলাদা জিনিস; কন্টাক্ট-প্রতি নোট
 *         ছিল না। v7.65-এ: চ্যাট হেডের 📝 বোতাম বা কন্ট্যাক্ট
 *         তালিকার 📝 বোতামে নোট লেখা/দেখা/মোছা যায় (২০০ অক্ষর),
 *         S.contactNotes747-এ জমে — শুধু এই ডিভাইসে।
 *  IB-194: স্ট্যাটাসের ছবিতে লেখা — IB-62-এর ছবি স্ট্যাটাসে লেখা
 *         বসানো যেত না (ছবি মেসেজের ক্যাপশন আলাদা)। v7.65-এ:
 *         ছবি বাছলে লেখার শিট আসে; লেখা ক্যানভাসে ছবিতেই জমে
 *         যায়, তারপর স্ট্যাটাস পোস্ট হয় (overlay747 মেটাডেটাসহ)।
 *  রিগ্রেশন: v746 ফন্ট/শেষ-দেখা + v745 কল অপেক্ষা + v744 + v743
 *         + v727 ফন্ট-আকার + v719 ছবি স্ট্যাটাস অটুট।
 * Run: node test-v747feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.65', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      /* Fake Image: data:image/ URLs "load" async with 800x600 so the
       * downscale/composite canvas paths run in jsdom. */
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
      /* Recording fake 2d context: fillText/drawImage/fillRect calls are
       * recorded so IB-194 canvas compositing can be asserted. */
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
  ck('v747 hooks exposed', !!w.__v747 && w.__v747.version === '7.47');
  ck('v746 hooks still intact', !!w.__v746 && w.__v746.version === '7.46');
  ck('v745 hooks still intact', !!w.__v745 && w.__v745.version === '7.45');
  ck('v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('fallback web version bumped to 7.65', w.__v76 && w.__v76.WEB_VER === '7.65', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.65', w.__v77feat && w.__v77feat.WEB_VER === '7.65', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.65', !!(w.__v78reels && w.__v78reels.version === '7.65'));
  ck('WHATS_NEW77 mentions IB-193 + IB-194', html.indexOf('নিজের নোট লেখা যাবে') >= 0 && html.indexOf('ছবিতে লেখা বসানো যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  w.eval("S.groups.push({id:'g747',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); save();");
  const T0 = 1750000000000;

  /* ================= IB-193: কন্টাক্টে নিজের নোট ================= */
  ck('IB-193: unknown contact has no note', w.__v747.getContactNote('u:peerA') === '');
  ck('IB-193: setContactNote stores + trims', w.__v747.setContactNote('u:peerA', '  জন্মদিন ৫ জানুয়ারি  ') === true && w.__v747.getContactNote('u:peerA') === 'জন্মদিন ৫ জানুয়ারি');
  ck('IB-193: note persists in S.contactNotes747', w.eval("S.contactNotes747['u:peerA']") === 'জন্মদিন ৫ জানুয়ারি');
  ck('IB-193: note over 200 chars is truncated to 200', (() => { const long = 'অ'.repeat(250); w.__v747.setContactNote('u:peerB', long); return w.__v747.getContactNote('u:peerB').length === 200; })());
  ck('IB-193: empty text deletes the note', w.__v747.setContactNote('u:peerB', '   ') === true && w.__v747.getContactNote('u:peerB') === '');
  ck('IB-193: deleteContactNote removes + reports', w.__v747.deleteContactNote('u:peerA') === true && w.__v747.getContactNote('u:peerA') === '' && w.__v747.deleteContactNote('u:peerA') === false);
  ck('IB-193: setContactNote with no key rejected', w.__v747.setContactNote('', 'x') === false);
  ck('IB-193: openContactNote with unknown key fails safely', w.__v747.openContactNote('u:nobody') === false && !$('noteSheet747'));
  /* sheet UI: write via the sheet, save, delete, cancel */
  w.__v747.setContactNote('u:peerA', 'ক্রিকেট ভালোবাসে');
  ck('IB-193: sheet opens with note prefilled', w.__v747.openContactNote('u:peerA') === true && !!$('noteSheet747') && $('noteTxt747').value === 'ক্রিকেট ভালোবাসে');
  ck('IB-193: sheet carries honest limit text', $('noteSheet747').textContent.indexOf('বন্ধু দেখবে না') >= 0);
  ck('IB-193: sheet shows char count', $('noteSheet747').textContent.indexOf('/২০০') >= 0);
  w.eval("document.getElementById('noteTxt747').value='চা পছন্দ করে'; document.getElementById('noteSave747').click();"); await sleep(100);
  ck('IB-193: sheet save updates the note', w.__v747.getContactNote('u:peerA') === 'চা পছন্দ করে' && !$('noteSheet747'));
  w.__v747.openContactNote('u:peerA'); await sleep(50);
  w.eval("document.getElementById('noteDel747').click();"); await sleep(100);
  ck('IB-193: sheet delete removes the note', w.__v747.getContactNote('u:peerA') === '' && !$('noteSheet747'));
  w.__v747.setContactNote('u:peerA', 'রাখার নোট');
  w.__v747.openContactNote('u:peerA'); await sleep(50);
  w.eval("document.getElementById('noteTxt747').value='বদলে ফেললাম'; document.getElementById('noteClose747').click();"); await sleep(100);
  ck('IB-193: sheet cancel keeps the old note', w.__v747.getContactNote('u:peerA') === 'রাখার নোট' && !$('noteSheet747'));
  /* chat-head button */
  w.eval("openChat('u:peerA');"); await sleep(300);
  ck('IB-193: chat-head note button exists for 1-1 chat', !!$('noteBtn747') && $('noteBtn747').style.display !== 'none');
  ck('IB-193: button highlighted when note exists', $('noteBtn747').classList.contains('hasNote747') && $('noteBtn747').title.indexOf('রাখার নোট') >= 0);
  w.__v747.deleteContactNote('u:peerA'); await sleep(50);
  ck('IB-193: button highlight clears when note deleted', !$('noteBtn747').classList.contains('hasNote747'));
  w.eval("document.getElementById('noteBtn747').click();"); await sleep(100);
  ck('IB-193: chat-head button opens the sheet', !!$('noteSheet747'));
  w.eval("document.getElementById('noteClose747').click();"); await sleep(50);
  w.eval("openGroup('g747');"); await sleep(300);
  ck('IB-193: button hidden in group chat', $('noteBtn747').style.display === 'none');
  w.eval("openChat('u:peerA');"); await sleep(300);
  ck('IB-193: button visible again in 1-1 chat', $('noteBtn747').style.display !== 'none');
  /* contacts page */
  w.eval("renderContacts();"); await sleep(150);
  ck('IB-193: contacts rows get a note button', w.document.querySelectorAll('#contactList [data-note747]').length >= 2);
  w.__v747.setContactNote('u:peerB', 'বন্ধু বি-র নোট');
  w.eval("renderContacts();"); await sleep(150);
  ck('IB-193: contacts row shows the note line', (() => { const row = w.document.querySelector('#contactList [data-note747="u:peerB"]'); const cn = row && row.closest('.row').querySelector('.cn747'); return !!cn && cn.textContent.indexOf('বন্ধু বি-র নোট') >= 0; })());
  ck('IB-193: contacts note button opens the sheet', (() => { w.eval("document.querySelector('#contactList [data-note747=\"u:peerB\"]').click();"); return !!$('noteSheet747') && $('noteTxt747').value === 'বন্ধু বি-র নোট'; })());
  w.eval("document.getElementById('noteClose747').click();"); await sleep(50);

  /* ================= IB-194: স্ট্যাটাসের ছবিতে লেখা ================= */
  ck('IB-194: v719 addPhotoStatus still exported', !!w.__v719 && typeof w.__v719.addPhotoStatus === 'function');
  const fakeImg = 'data:image/png;base64,' + 'A'.repeat(100);
  ck('IB-194: drawStatusText draws the text on canvas', (() => {
    w.__ctxCalls747.fillText = [];
    const n = w.__v747.drawStatusText(w.__fakeCtx747, 800, 600, 'শুভ সকাল');
    return n === 1 && w.__ctxCalls747.fillText.length === 1 && w.__ctxCalls747.fillText[0] === 'শুভ সকাল';
  })());
  ck('IB-194: drawStatusText empty text draws nothing', w.__v747.drawStatusText(w.__fakeCtx747, 800, 600, '   ') === 0);
  ck('IB-194: long text wraps to at most 3 lines', (() => {
    const lines = w.__v747.wrapStatusText(w.__fakeCtx747, 'এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ', 200);
    return lines.length >= 1 && lines.length <= 3;
  })());
  ck('IB-194: composite bakes text into a data URL', await (async () => {
    const out = await new Promise(res => w.__v747.compositeStatusText(fakeImg, 'শুভ সকাল', res));
    return typeof out === 'string' && out.indexOf('data:image/') === 0;
  })());
  ck('IB-194: composite with empty text returns null', await (async () => {
    const out = await new Promise(res => w.__v747.compositeStatusText(fakeImg, '   ', res));
    return out === null;
  })());
  ck('IB-194: composite with bad image returns null', await (async () => {
    const out = await new Promise(res => w.__v747.compositeStatusText('notaimage', 'শুভ সকাল', res));
    return out === null;
  })());
  /* composer sheet: send with text */
  const beforeStatus = w.eval("(S.statuses||[]).length");
  ck('IB-194: composer sheet opens with preview + input', w.__v747.openStatusTextComposer(fakeImg) === true && !!$('statusTextSheet747') && !!$('statusTxt747') && $('stPrev747').getAttribute('src') === fakeImg);
  ck('IB-194: composer carries honest limit text', $('statusTextSheet747').textContent.indexOf('ছবিতেই জমে যাবে') >= 0);
  w.eval("document.getElementById('statusTxt747').value='ঈদ মোবারক'; document.getElementById('stSend747').click();");
  await sleep(300);
  ck('IB-194: send-with-text posts an image status with overlay text', w.eval("(S.statuses||[]).length") === beforeStatus + 1 && w.eval("S.statuses[0].kind") === 'image' && w.eval("S.statuses[0].overlay747") === 'ঈদ মোবারক' && !$('statusTextSheet747'));
  /* composer sheet: plain send */
  w.__v747.openStatusTextComposer(fakeImg); await sleep(50);
  w.eval("document.getElementById('stPlain747').click();"); await sleep(150);
  ck('IB-194: plain send posts image status without overlay text', w.eval("(S.statuses||[]).length") === beforeStatus + 2 && w.eval("S.statuses[0].kind") === 'image' && w.eval("S.statuses[0].overlay747||''") === '' && !$('statusTextSheet747'));
  /* composer sheet: cancel posts nothing */
  w.__v747.openStatusTextComposer(fakeImg); await sleep(50);
  w.eval("document.getElementById('statusTxt747').value='বাতিল হবে'; document.getElementById('stCancel747').click();"); await sleep(100);
  ck('IB-194: cancel posts no status', w.eval("(S.statuses||[]).length") === beforeStatus + 2 && !$('statusTextSheet747'));
  /* rebind: openStatus wires the photo input to the composer */
  w.eval("openStatus();"); await sleep(200);
  ck('IB-194: status photo input exists after openStatus', !!$('statusImgFile719'));
  ck('IB-194: input rebound to v747 handler', w.eval("document.getElementById('statusImgFile719')._t747") === true);
  ck('IB-194: rebind is idempotent', w.__v747.rebindStatusPhotoInput() === false);
  const file = new w.File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'pic.png', { type: 'image/png' });
  w.__testFile747 = file;
  w.eval("Object.defineProperty(document.getElementById('statusImgFile719'),'files',{value:[window.__testFile747],configurable:true}); document.getElementById('statusImgFile719').dispatchEvent(new window.Event('change'));");
  await sleep(400);
  ck('IB-194: picking a photo opens the text composer', !!$('statusTextSheet747'));
  w.eval("document.getElementById('statusTxt747').value='ফাইল থেকে'; document.getElementById('stSend747').click();");
  await sleep(400);
  ck('IB-194: file-pick flow posts status with overlay text', w.eval("(S.statuses||[]).length") === beforeStatus + 3 && w.eval("S.statuses[0].overlay747") === 'ফাইল থেকে');
  w.eval("document.getElementById('statusModal').classList.remove('open');");
  /* base photo status (no text) still works directly */
  ck('IB-194: base addPhotoStatus still posts plain photo status', w.__v719.addPhotoStatus(fakeImg) === true && w.eval("S.statuses[0].kind") === 'image');

  /* ================= রিগ্রেশন: v746 + v745 + v744 + v743 + v727 + v719 চেইন অটুট ================= */
  ck('regression: v746 hooks still intact', !!w.__v746 && w.__v746.version === '7.46');
  ck('regression: v745 hooks still intact', !!w.__v745 && w.__v745.version === '7.45');
  ck('regression: v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('regression: v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('regression: v746 font face still works', w.__v746.setChatFace('serif') === true && $('msgs').classList.contains('ffSerif746') && w.__v746.setChatFace('default') === true);
  ck('regression: v746 group last-seen still works', (() => { w.eval("S.peerSeen=S.peerSeen||{}; S.peerSeen['u:peerB']=Date.now()-3600*1000; save();"); return w.__v746.grpLastSeen('u:peerB').indexOf('শেষ দেখা') === 0; })());
  ck('regression: v727 font size still works', w.__v727.setChatFont('large') === true && $('msgs').classList.contains('fsLarge727') && w.__v727.setChatFont('medium') === true && !$('msgs').classList.contains('fsLarge727'));
  ck('regression: v744 mood row still builds', !!$('profMood744') && w.__v744.setMood('😊 ভালো আছি') === true && w.__v744.getMood() === '😊 ভালো আছি');
  ck('regression: v743 unread bold still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.unread['u:peerA']=2; save(); renderChatList();"); return w.__v743.applyUnreadBold() === 1; })());
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
