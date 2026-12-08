/* v7.25 checks (NEXT_VERSION_SCOPE IB-81 ফাঁক + IB-82 + IB-83 — লুপ লাইন):
 *  IB-81: চ্যাটে দ্রুত উত্তর — S.quick + ⚡ বোতাম আগেই ছিল, কিন্তু চাপ দিলে
 *         জবাব শুধু লেখার ঘরে বসত (আবার Send চাপতে হতো)। ফাঁক: চাপ দিলেই
 *         sendMsg পথে পাঠানো (১-১ + গ্রুপ); চ্যাটের শিটেই নিজের জবাব
 *         যোগ/মোছা (S.quickReplies725, সর্বোচ্চ ২০টি, প্রতিটি সর্বোচ্চ
 *         ১০০ অক্ষর)। ডিফল্ট ৫টি; বিজনেস জবাব (S.quick) শিটে থাকে।
 *  IB-82: কাস্টম কল রিংটোন — ডিফল্ট/ঘণ্টা/নরম/পাখির ডাক (WebAudio টোন,
 *         কোনো কপি করা অডিও নয়)। সেটিংসে বাছাই + প্রতিটি সুরের পাশে 🔊
 *         শুনুন; পছন্দ localStorage-এ সেভ। সৎ লেবেল: শুধু এই অ্যাপের ভেতরে
 *         বাজবে, ফোনের রিংটোন বদলাবে না। startRing র‍্যাপ — stopRing আগের
 *         মতোই থামায়। নোটিফিকেশন শব্দ (IB-67) আলাদা।
 *  IB-83: ডুডল পাঠানো (ফাঁক) — v4.2 openDraw42 আগেই ছিল (ক্যানভাস, রং,
 *         মুছুন, sendKind-এ পাঠানো)। ফাঁক: অ্যাটাচ শিটে প্রবেশপথ ছিল না,
 *         ↩️ আবার করুন (undo) ছিল না, ৬০০KB সীমা মানা হতো না। v7.25-এ শুধু
 *         এই ফাঁক: অ্যাটাচ শিটে ✏️ ডুডল, স্ট্রোক-ইতিহাসসহ undo, সাদা
 *         পটভূমিতে PNG + বড় হলে JPEG-এ ছোট করা (৬০০KB), deliverImage পথে
 *         পাঠানো (১-১ + গ্রুপ)। পুরনো draw42 ছোঁয়া হয়নি।
 * Run: node test-v725feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.54', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      // Canvas stub: jsdom has no 2d context without the canvas package.
      // Fake no-op context + controllable toDataURL (window.__dlToData725).
      const noop = () => {};
      w.__fakeCtx725 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx725; };
      w.HTMLCanvasElement.prototype.toDataURL = function (type) {
        if (typeof w.__dlToData725 === 'function') return w.__dlToData725(type);
        return 'data:image/png;base64,' + 'A'.repeat(100);
      };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

function storedState(w) { try { return JSON.parse(w.localStorage.getItem('callchat_v2')); } catch (e) { return null; } }
function quickBtn(w) {
  const btns = Array.from(w.document.querySelectorAll('.cbtn'));
  return btns.find(b => (b.textContent || '').trim() === '⚡') || null;
}

(async () => {
  const A = makeDom();
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v725 hooks exposed', !!w.__v725 && w.__v725.version === '7.25');
  ck('v724 hooks still intact', !!w.__v724 && w.__v724.version === '7.24');
  ck('fallback web version bumped to 7.54', w.__v76 && w.__v76.WEB_VER === '7.54', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.54', w.__v77feat && w.__v77feat.WEB_VER === '7.54', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.54', !!(w.__v78reels && w.__v78reels.version === '7.54'));
  ck('WHATS_NEW77 mentions v7.25 features (source)', /WHATS_NEW77='[^']*দ্রুত উত্তর[^']*রিংটোন[^']*ডুডল/.test(html));

  // beep call log (ringtone tones really attempt to play)
  w.eval("window.__beepLog725=[]; window.__origBeep725=beep; beep=function(f,d){ window.__beepLog725.push([f,d]); return window.__origBeep725(f,d); };");

  /* ================= IB-81: চ্যাটে দ্রুত উত্তর ================= */
  ck('IB-81: no chat open yet, quick send refuses', w.__v725.sendQuickReply('ঠিক আছে') === false);
  ck('IB-81: 5 default replies incl. ঠিক আছে / পরে কথা বলি / ধন্যবাদ / আসছি', w.__v725.quickDefaults.length === 5
    && w.__v725.quickDefaults.indexOf('ঠিক আছে') >= 0 && w.__v725.quickDefaults.indexOf('পরে কথা বলি') >= 0
    && w.__v725.quickDefaults.indexOf('ধন্যবাদ') >= 0 && w.__v725.quickDefaults.indexOf('আসছি') >= 0);
  ck('IB-81: quick list starts with the defaults', w.__v725.quickList().length === 5 && w.__v725.quickList()[0].text === 'ঠিক আছে');

  w.eval("upsertContact({key:'u:peer75',name:'বন্ধু ৭৫',username:'peer75',real:true},false);");
  w.eval("openChat('u:peer75');"); await sleep(150);
  ck('IB-81: composer has the ⚡ quick button', !!quickBtn(w));
  const qb = quickBtn(w);
  qb.click(); await sleep(100);
  ck('IB-81: ⚡ opens the quick sheet with defaults + the one-tap note', $('qrModal').classList.contains('open')
    && $('qrList').textContent.indexOf('ঠিক আছে') >= 0 && $('qrList').textContent.indexOf('চাপ দিলেই চ্যাটে পাঠানো হবে') >= 0);
  // tap the first default -> sent via sendMsg path, input stays empty
  w.eval("document.querySelector('#qrList [data-qrsend725]').click();"); await sleep(150);
  const last75 = w.eval("(S.chats['u:peer75']||[]).slice(-1)[0]");
  ck('IB-81: tapping a default sends it at once (1-1, sendMsg path)', !!last75 && last75.kind === 'text' && last75.text === 'ঠিক আছে' && last75.from === 'me');
  ck('IB-81: quick tap does NOT just fill the input (old behaviour gone)', ($('msgInput').value || '') === '');
  ck('IB-81: sheet closes after sending', !$('qrModal').classList.contains('open'));

  // add a custom reply from the sheet
  w.__v725.openQuickSheet(); await sleep(50);
  w.eval("document.getElementById('qrAddInput725').value='আসছি, ৫ মিনিট'; document.getElementById('qrAddBtn725').click();"); await sleep(50);
  ck('IB-81: custom reply added + persisted in localStorage', w.__v725.quickCustom().indexOf('আসছি, ৫ মিনিট') >= 0
    && (storedState(w).quickReplies725 || []).indexOf('আসছি, ৫ মিনিট') >= 0
    && $('qrList').textContent.indexOf('আসছি, ৫ মিনিট') >= 0);
  ck('IB-81: duplicate custom reply is refused', w.__v725.addQuickReply('আসছি, ৫ মিনিট') === null);
  ck('IB-81: custom reply longer than 100 chars is sliced to 100', (w.__v725.addQuickReply('অ'.repeat(150)) || '').length === 100
    && w.__v725.quickCustom().some(t => t.length === 100));
  // delete the custom reply from the sheet (✕ button)
  const delBtn = w.document.querySelector('#qrList [data-qrdel725]');
  ck('IB-81: custom reply has a delete button in the sheet', !!delBtn);
  if (delBtn) { delBtn.click(); await sleep(50); }
  ck('IB-81: delete removes the custom reply', w.__v725.quickCustom().indexOf('আসছি, ৫ মিনিট') < 0
    && (storedState(w).quickReplies725 || []).indexOf('আসছি, ৫ মিনিট') < 0);
  ck('IB-81: removing a missing reply returns false', w.__v725.removeQuickReply('আসছি, ৫ মিনিট') === false);
  w.eval("var s=document.getElementById('qrModal'); if(s) s.classList.remove('open');");
  // business replies (S.quick) still appear in the sheet, marked
  w.eval("S.quick=['জি, পণ্যটি আছে।']; save();");
  w.__v725.openQuickSheet(); await sleep(50);
  ck('IB-81: business reply (S.quick) still shows in the sheet, marked বিজনেস', $('qrList').textContent.indexOf('জি, পণ্যটি আছে।') >= 0
    && $('qrList').textContent.indexOf('বিজনেস') >= 0);
  w.eval("S.quick=[]; save(); var s=document.getElementById('qrModal'); if(s) s.classList.remove('open');");
  // group: quick reply lands in the group chat
  w.eval("window.g75=createGroup('গ্রুপ ৭৫',['u:peer75']); openGroup(window.g75.id);"); await sleep(150);
  w.__v725.sendQuickReply('ধন্যবাদ'); await sleep(150);
  const gLast = w.eval("(S.chats['grp:'+window.g75.id]||[]).slice(-1)[0]");
  ck('IB-81: quick reply goes to the group chat too', !!gLast && gLast.kind === 'text' && gLast.text === 'ধন্যবাদ' && gLast.from === 'me');
  // 20-cap: fill the custom list, 21st refused, then reset
  w.eval("S.quickReplies725=[]; save();");
  for (let i = 1; i <= 20; i++) w.__v725.addQuickReply('জবাব ' + i);
  ck('IB-81: custom list holds at most 20', w.__v725.quickCustom().length === 20 && w.__v725.addQuickReply('জবাব ২১') === null);
  w.eval("S.quickReplies725=[]; save();");
  $('backBtn').click(); await sleep(100);

  /* ================= IB-82: কাস্টম কল রিংটোন ================= */
  ck('IB-82: ringtone defaults to default', w.__v725.getRingtone() === 'default');
  ck('IB-82: settings card exists with the honest label + 4 tones', !!$('rtCard725')
    && $('rtCard725').textContent.indexOf('ফোনের রিংটোন বদলাবে না') >= 0
    && $('rtCard725').textContent.indexOf('শুধু এই অ্যাপের ভেতরে বাজবে') >= 0
    && w.document.querySelectorAll('#rtCard725 [data-rtprev725]').length === 4
    && w.document.querySelectorAll('#rtCard725 [data-rtpick725]').length === 4);
  ck('IB-82: all four tones are built-in WebAudio (no audio files)', Object.keys(w.__v725.ringtones).join(',') === 'default,bell,soft,chirp');
  w.eval("document.querySelector('#rtCard725 [data-rtpick725=\"bell\"]').click();"); await sleep(50);
  ck('IB-82: picking bell persists the choice', w.__v725.getRingtone() === 'bell' && storedState(w).settings.ringtone725 === 'bell');
  ck('IB-82: picked tone dot is highlighted', (() => { const st = String(w.document.querySelector('[data-rtdot725="bell"]').getAttribute('style') || ''); return st.indexOf('0b5cad') >= 0 || st.indexOf('11, 92, 173') >= 0; })());
  ck('IB-82: unknown tone is refused, choice unchanged', w.__v725.setRingtone('nope') === false && w.__v725.getRingtone() === 'bell');
  w.eval("window.__beepLog725=[];");
  w.eval("document.querySelector('#rtCard725 [data-rtprev725=\"chirp\"]').click();"); await sleep(250);
  ck('IB-82: preview plays the tone (chirp beeps 1560)', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'chirp'
    && w.eval("window.__beepLog725.some(function(b){ return b[0]===1560; })") === true);
  w.eval("window.__beepLog725=[];");
  w.eval("__v725.setRingtone('soft'); startRing();"); await sleep(100);
  ck('IB-82: startRing plays the chosen tone (soft, 520)', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'soft'
    && w.eval("window.__beepLog725.some(function(b){ return b[0]===520; })") === true
    && w.eval("typeof ringTimer!=='undefined' && ringTimer!==null") === true);
  w.eval("stopRing();"); await sleep(50);
  ck('IB-82: stopRing stops the ringtone timer', w.eval("ringTimer") === null);
  w.eval("window.__beepLog725=[];");
  w.eval("__v725.setRingtone('default'); startRing();"); await sleep(100);
  ck('IB-82: default ringtone is still the 440 beep', w.__v725.lastRingtone() && w.__v725.lastRingtone().id === 'default'
    && w.eval("window.__beepLog725.some(function(b){ return b[0]===440; })") === true);
  w.eval("stopRing(); __v725.setRingtone('default');");

  /* ================= IB-83: ডুডল পাঠানো ================= */
  ck('IB-83: attach sheet has a doodle button', !!w.document.querySelector('#attachModal60 [data-att60="doodle"]')
    && w.document.querySelector('#attachModal60 [data-att60="doodle"]').textContent.indexOf('ডুডল') >= 0);
  w.eval("document.querySelector('#attachModal60 [data-att60=\"doodle\"]').click();"); await sleep(100);
  ck('IB-83: doodle sheet opens with canvas, 5 colours, undo/clear/send', !!$('dlSheet725') && !!$('dlCanvas725')
    && w.document.querySelectorAll('#dlSheet725 [data-dlcolor725]').length === 5
    && !!$('dlUndo725') && !!$('dlClear725') && !!$('dlSend725')
    && $('dlSheet725').textContent.indexOf('সর্বোচ্চ ৬০০KB') >= 0);
  // mouse-event wiring: a press on the canvas records a stroke
  w.eval("var cv=document.getElementById('dlCanvas725'); cv.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,clientX:10,clientY:10})); cv.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:20,clientY:20})); cv.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));");
  ck('IB-83: mouse press on the canvas draws (stroke recorded)', w.__v725.doodleHasDrawing() === true);
  ck('IB-83: bad colour is refused, good colour accepted', w.__v725.doodleSetColor('#zzz') === false && w.__v725.doodleSetColor('#d33a2c') === true);
  w.eval("document.querySelector('#dlSheet725 [data-dlcolor725=\"#d33a2c\"]').click();"); await sleep(50);
  ck('IB-83: tapping a colour marks it selected', (() => { const st = String(w.document.querySelector('[data-dlcolor725="#d33a2c"]').getAttribute('style') || ''); return st.indexOf('0b5cad') >= 0 || st.indexOf('11, 92, 173') >= 0; })());
  // API strokes: two strokes, undo once -> still drawing, undo again -> empty
  w.__v725.doodleStart([5, 5]); w.__v725.doodleMove([15, 15]); w.__v725.doodleEnd();
  w.__v725.doodleStart([50, 50]); w.__v725.doodleMove([60, 60]); w.__v725.doodleEnd();
  ck('IB-83: undo removes only the last stroke', w.__v725.doodleUndo() === true && w.__v725.doodleHasDrawing() === true);
  ck('IB-83: undo on the last stroke empties the canvas', w.__v725.doodleUndo() === true && w.__v725.doodleUndo() === true && w.__v725.doodleHasDrawing() === false);
  ck('IB-83: undo on empty returns false', w.__v725.doodleUndo() === false);
  w.__v725.doodleStart([5, 5]); w.__v725.doodleMove([9, 9]); w.__v725.doodleEnd();
  w.__v725.doodleClear();
  ck('IB-83: clear empties the canvas', w.__v725.doodleHasDrawing() === false);
  // encode: small PNG passes through under the limit
  w.__v725.doodleStart([5, 5]); w.__v725.doodleMove([9, 9]); w.__v725.doodleEnd();
  const encSmall = w.__v725.doodleEncode();
  ck('IB-83: encode returns a small PNG data URL under 600KB', typeof encSmall === 'string' && encSmall.indexOf('data:image/png') === 0 && encSmall.length < 600000);
  // encode: oversized PNG falls back to a small JPEG
  w.eval("window.__dlToData725=function(t){ return t==='image/png' ? 'data:image/png;base64,'+'B'.repeat(700000) : 'data:image/jpeg;base64,'+'C'.repeat(100); };");
  const encBig = w.__v725.doodleEncode();
  ck('IB-83: oversized PNG is downscaled to a JPEG under 600KB', typeof encBig === 'string' && encBig.indexOf('data:image/jpeg') === 0 && encBig.length < 600000);
  w.eval("window.__dlToData725=null;");
  // send 1-1 (via the sheet's Send button, which also closes the sheet)
  w.eval("openChat('u:peer75');"); await sleep(150);
  w.eval("document.getElementById('dlSend725').click();"); await sleep(150);
  const dLast = w.eval("(S.chats['u:peer75']||[]).slice(-1)[0]");
  ck('IB-83: doodle sends as an image message (1-1)', !!dLast && dLast.kind === 'image' && dLast.from === 'me'
    && typeof dLast.text === 'string' && dLast.text.indexOf('data:image/') === 0 && dLast.text.length < 600000);
  ck('IB-83: sheet closes after sending', !$('dlSheet725'));
  // send group
  w.eval("openGroup(window.g75.id);"); await sleep(150);
  w.__v725.openDoodle(); await sleep(50);
  w.__v725.doodleStart([3, 3]); w.__v725.doodleMove([8, 8]); w.__v725.doodleEnd();
  const sentGrp = w.__v725.doodleSend(); await sleep(150);
  const gdLast = w.eval("(S.chats['grp:'+window.g75.id]||[]).slice(-1)[0]");
  ck('IB-83: doodle sends as an image message in the group too', sentGrp === true && !!gdLast && gdLast.kind === 'image' && gdLast.from === 'me');
  // empty canvas refuses
  w.__v725.openDoodle(); await sleep(50);
  ck('IB-83: empty canvas refuses to send', w.__v725.doodleSend() === false && $('toast').textContent.indexOf('আগে কিছু আঁকুন') >= 0);
  w.eval("var s=document.getElementById('dlSheet725'); if(s) s.remove();");
  $('backBtn').click(); await sleep(100);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
