/* v7.26 checks (NEXT_VERSION_SCOPE IB-85 + IB-86 + IB-88 — লুপ লাইন):
 *  IB-85: চ্যাটে তারিখে জাম্প — আগে শুধু একটাই "today" সেপারেটর থাকত।
 *         v7.26-এ renderMsgs-এর পরে প্রতি দিনের প্রথম মেসেজের আগে দিনের
 *         সেপারেটর (আজ/গতকাল/তারিখ), চ্যাট হেডে 📅 বোতাম, শিটে তারিখ
 *         বাছাই বা মেসেজ আছে এমন দিনের তালিকা, jumpToDate স্ক্রল +
 *         হাইলাইট; ওই তারিখে মেসেজ না থাকলে false + টোস্ট।
 *  IB-86: ভয়েস শুনে পাঠানো — recSend-এর হ্যান্ডলার এখন রেকর্ড শেষে
 *         প্রিভিউ শিট খোলে (অডিও প্লেয়ার + দৈর্ঘ্য + লেখা-রূপ); "পাঠান"
 *         চাপলেই আগের sendMsg('audio') পথে যাবে (১-১ + গ্রুপ, লেখা-রূপ
 *         আগের মতোই আলাদা মেসেজে), "বাতিল" চাপলে কিছুই যাবে না।
 *  IB-88: স্ট্যাটাসে লেখার রং/স্টাইল — স্ট্যাটাস মোডালে ৬টি রং প্রিসেট
 *         + বড়/মোটা লেখা; পোস্টে st726 {bg,fg,sz,wt} সেভ হয় (ডিফল্ট
 *         হলে সেভ হয় না); openStatus-এর পরে স্টাইল প্রয়োগ হয়; ছবি/
 *         ভিডিও/ভয়েস/লিংক স্ট্যাটাস ছোঁয়া হয়নি।
 * Run: node test-v726feat.js  (from ~/workspace/qa-tools)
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
      w.Peer = class FakePeer {
        constructor(id, o) { this.id = id; this._h = {}; this.destroyed = false; w.__FakePeerInstances.push(this); setTimeout(() => this.emit('open', id), 5); }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        connect() { return { on() {}, send() {}, close() {} }; }
        call() { return { on() {}, close() {} }; }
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
      w.__fakeCtx726 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx726; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

function storedState(w) { try { return JSON.parse(w.localStorage.getItem('callchat_v2')); } catch (e) { return null; } }
const DAY = 86400000;
const AUDIO76 = 'data:audio/webm;base64,' + 'A'.repeat(200);

(async () => {
  const A = makeDom();
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v726 hooks exposed', !!w.__v726 && w.__v726.version === '7.26');
  ck('v725 hooks still intact', !!w.__v725 && w.__v725.version === '7.25');
  ck('fallback web version bumped to 7.48', w.__v76 && w.__v76.WEB_VER === '7.48', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.48', w.__v77feat && w.__v77feat.WEB_VER === '7.48', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.48', !!(w.__v78reels && w.__v78reels.version === '7.48'));
  ck('WHATS_NEW77 mentions v7.26 features (source)', /WHATS_NEW77='[^']*তারিখে জাম্প[^']*ভয়েস শুনে পাঠানো[^']*স্ট্যাটাসে লেখার রং/.test(html));

  /* ================= IB-85: চ্যাটে তারিখে জাম্প ================= */
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},false);");
  w.eval("openChat('u:peer76');"); await sleep(150);
  ck('IB-85: chat head has the jump-to-date button', !!$('jumpDateBtn726') && $('jumpDateBtn726').textContent.indexOf('📅') >= 0);
  const now = Date.now();
  w.eval("pushMsg('u:peer76',{from:'them',kind:'text',text:'তিন দিন আগের কথা',ts:" + (now - 3 * DAY) + "});");
  w.eval("pushMsg('u:peer76',{from:'me',kind:'text',text:'গতকালের কথা',ts:" + (now - DAY) + "});");
  w.eval("pushMsg('u:peer76',{from:'me',kind:'text',text:'আজকের প্রথম',ts:" + (now - 60000) + "});");
  w.eval("pushMsg('u:peer76',{from:'them',kind:'text',text:'আজকের দ্বিতীয়',ts:" + now + "});");
  w.eval("renderMsgs();"); await sleep(100);
  const seps = w.document.querySelectorAll('#msgs .daysep');
  ck('IB-85: one day separator per day (3 days)', seps.length === 3, 'seps=' + seps.length);
  ck('IB-85: today separator labelled আজ', Array.from(seps).some(s => s.textContent.indexOf('আজ') >= 0));
  ck('IB-85: yesterday separator labelled গতকাল', Array.from(seps).some(s => s.textContent.indexOf('গতকাল') >= 0));
  const msgs = w.document.querySelectorAll('#msgs .msg');
  ck('IB-85: every message carries its day key', msgs.length === 4 && Array.from(msgs).every(m => /^\d{4}-\d{2}-\d{2}$/.test(m.getAttribute('data-day') || '')));
  ck('IB-85: separators carry the same day keys', Array.from(seps).every(s => /^\d{4}-\d{2}-\d{2}$/.test(s.getAttribute('data-day') || '')));
  const days = w.__v726.chatDays();
  ck('IB-85: chatDays lists 3 days newest first with counts', days.length === 3 && days[0].count === 2 && days[1].count === 1 && days[2].count === 1,
    JSON.stringify(days.map(d => [d.key, d.count])));
  const todayKey = w.__v726.dayKey(now);
  ck('IB-85: jumpToDate(today) succeeds + highlights the separator', w.__v726.jumpToDate(todayKey) === true
    && !!w.document.querySelector('.daysep[data-day="' + todayKey + '"].jdHi726'));
  ck('IB-85: jumpToDate with no messages that day refuses', w.__v726.jumpToDate('2000-01-01') === false
    && $('toast').textContent.indexOf('ওই তারিখে কোনো মেসেজ নেই') >= 0);
  ck('IB-85: jumpToDate with a bad date refuses', w.__v726.jumpToDate('not-a-date') === false);
  ck('IB-85: jump sheet opens with the day list (3 buttons) + date input', w.__v726.openJumpSheet() === true
    && $('jdModal726').classList.contains('open')
    && w.document.querySelectorAll('#jdList726 [data-jdday726]').length === 3
    && !!$('jdInput726') && ($('jdInput726').max || '') === todayKey);
  w.eval("document.querySelector('#jdList726 [data-jdday726]').click();"); await sleep(50);
  ck('IB-85: tapping a day in the sheet jumps + closes the sheet', !$('jdModal726').classList.contains('open'));
  // group chat: day separators work there too
  w.eval("window.g76=createGroup('গ্রুপ ৭৬',['u:peer76']); openGroup(window.g76.id);"); await sleep(150);
  w.eval("pushMsg('grp:'+window.g76.id,{from:'me',kind:'text',text:'গ্রুপে আজ',ts:" + now + ",who:'টেস্ট'});");
  w.eval("pushMsg('grp:'+window.g76.id,{from:'them',kind:'text',text:'গ্রুপে গতকাল',ts:" + (now - DAY) + ",who:'বন্ধু ৭৬'});");
  w.eval("renderMsgs();"); await sleep(100);
  ck('IB-85: group chat gets day separators too', w.document.querySelectorAll('#msgs .daysep').length === 2);
  ck('IB-85: jump sheet refuses with no chat open', (() => { w.eval("document.getElementById('backBtn').click();"); return w.__v726.openJumpSheet() === false; })());
  w.eval("openChat('u:peer76');"); await sleep(150);

  /* ================= IB-86: ভয়েস শুনে পাঠানো ================= */
  ck('IB-86: recSend is rebound (second rebind refused)', w.__v726.rebindRecSend() === false);
  ck('IB-86: non-audio data URL is refused', w.__v726.previewVoice('data:image/png;base64,AAAA', 5, '') === false);
  ck('IB-86: audio preview opens the sheet with player + duration', w.__v726.previewVoice(AUDIO76, 7, '') === true
    && $('pvSheet726').classList.contains('open')
    && $('pvAudio726').getAttribute('src') === AUDIO76
    && $('pvMeta726').textContent.indexOf('0:07') >= 0);
  ck('IB-86: pending voice is held, nothing sent yet', !!w.__v726.pendingVoice()
    && (w.eval("(S.chats['u:peer76']||[]).filter(function(m){return m.kind==='audio';}).length") === 0));
  w.eval("document.getElementById('pvCancel726').click();"); await sleep(50);
  ck('IB-86: cancel discards the voice + closes the sheet', w.__v726.pendingVoice() === null
    && !$('pvSheet726').classList.contains('open')
    && $('toast').textContent.indexOf('বাতিল করা হয়েছে') >= 0
    && (w.eval("(S.chats['u:peer76']||[]).filter(function(m){return m.kind==='audio';}).length") === 0));
  ck('IB-86: confirm with no pending voice refuses', w.__v726.confirmPreview() === false);
  // send 1-1 via the sheet's Send button
  w.__v726.previewVoice(AUDIO76, 12, ''); await sleep(50);
  w.eval("document.getElementById('pvSend726').click();"); await sleep(150);
  const aLast = w.eval("(S.chats['u:peer76']||[]).slice(-1)[0]");
  ck('IB-86: Send delivers the voice as an audio message (1-1)', !!aLast && aLast.kind === 'audio' && aLast.from === 'me' && aLast.text === AUDIO76);
  ck('IB-86: sheet closes after sending, pending cleared', !$('pvSheet726').classList.contains('open') && w.__v726.pendingVoice() === null);
  // with transcript: audio gets the transcript + the transcript text follows
  w.__v726.previewVoice(AUDIO76, 5, 'হ্যালো বন্ধু'); await sleep(50);
  ck('IB-86: preview shows the transcript line', $('pvTr726').textContent.indexOf('হ্যালো বন্ধু') >= 0);
  w.__v726.confirmPreview(); await sleep(150);
  const aChat = w.eval("S.chats['u:peer76']||[]");
  const aMsg = aChat.slice().reverse().find(m => m.kind === 'audio' && m.from === 'me');
  const tMsg = aChat.slice(-1)[0];
  ck('IB-86: transcript attaches to the sent audio', !!aMsg && aMsg.transcript === 'হ্যালো বন্ধু');
  ck('IB-86: transcript text message follows (old behaviour kept)', !!tMsg && tMsg.kind === 'text' && tMsg.text.indexOf('ভয়েসের লেখা: হ্যালো বন্ধু') >= 0);
  // group: preview + confirm lands in the group chat
  w.eval("openGroup(window.g76.id);"); await sleep(150);
  w.__v726.previewVoice(AUDIO76, 9, ''); await sleep(50);
  w.__v726.confirmPreview(); await sleep(150);
  const gLast = w.eval("(S.chats['grp:'+window.g76.id]||[]).slice(-1)[0]");
  ck('IB-86: voice goes to the group chat too', !!gLast && gLast.kind === 'audio' && gLast.from === 'me' && gLast.text === AUDIO76);
  $('backBtn').click(); await sleep(100);

  /* ================= IB-88: স্ট্যাটাসে লেখার রং/স্টাইল ================= */
  ck('IB-88: 6 colour presets incl. default first', w.__v726.statusPresets.length === 6 && w.__v726.statusPresets[0].id === 'default');
  ck('IB-88: unknown preset falls back to default', w.__v726.presetById('nope').id === 'default');
  ck('IB-88: default style is default/normal/normal', (() => { const s = w.__v726.curStatusStyle(); return s.preset === 'default' && s.sz === 'normal' && s.wt === 'normal'; })());
  ck('IB-88: status modal has the style row (6 swatches + 3 style buttons)', !!$('stStyleRow726')
    && w.document.querySelectorAll('#stStyleRow726 [data-stbg726]').length === 6
    && w.document.querySelectorAll('#stStyleRow726 [data-stsz726]').length === 2
    && w.document.querySelectorAll('#stStyleRow726 [data-stwt726]').length === 1);
  w.__v726.setStatusStyle('blue', 'large', 'bold');
  ck('IB-88: chosen style persists in localStorage', (() => { const s = w.__v726.curStatusStyle(); return s.preset === 'blue' && s.sz === 'large' && s.wt === 'bold'; })()
    && storedState(w).lastStatusStyle726 && storedState(w).lastStatusStyle726.preset === 'blue');
  ck('IB-88: picked swatch is outlined', (() => { const st = String(w.document.querySelector('[data-stbg726="blue"]').getAttribute('style') || ''); return st.indexOf('0b5cad') >= 0 || st.indexOf('11, 92, 173') >= 0; })());
  // post a styled status via the real Save button
  w.eval("openStatus();"); await sleep(50);
  $('statusTxt').value = 'আজ মন ভালো';
  $('statusSave').click(); await sleep(100);
  ck('IB-88: styled status saves st726 {blue/large/bold}', (() => { const s = w.eval("S.statuses[0]"); return !!s && !!s.st726 && s.st726.bg === '#0b5cad' && s.st726.fg === '#ffffff' && s.st726.sz === 'large' && s.st726.wt === 'bold'; })());
  ck('IB-88: modal closes after posting', !$('statusModal').classList.contains('open'));
  w.eval("openStatus();"); await sleep(50);
  const stView = w.document.querySelectorAll('#statusView > div');
  ck('IB-88: styled status renders with its colours + large bold text', stView.length >= 1
    && stView[0].getAttribute('data-styled726') === '1'
    && String(stView[0].style.background || stView[0].getAttribute('style') || '').indexOf('11, 92, 173') >= 0
    && stView[0].style.fontSize === '18px' && stView[0].style.fontWeight === '700');
  // post a default-style status: no st726 saved, renders unstyled
  w.__v726.setStatusStyle('default', 'normal', 'normal');
  $('statusTxt').value = 'সাধারণ স্ট্যাটাস';
  $('statusSave').click(); await sleep(100);
  ck('IB-88: default-style status saves no st726', (() => { const s = w.eval("S.statuses[0]"); return !!s && !s.st726 && s.text === 'সাধারণ স্ট্যাটাস'; })());
  w.eval("openStatus();"); await sleep(50);
  const stView2 = w.document.querySelectorAll('#statusView > div');
  ck('IB-88: plain status renders unstyled, styled one keeps its style', stView2.length >= 2
    && !stView2[0].getAttribute('data-styled726')
    && stView2[1].getAttribute('data-styled726') === '1');
  w.eval("document.getElementById('statusModal').classList.remove('open');");

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
