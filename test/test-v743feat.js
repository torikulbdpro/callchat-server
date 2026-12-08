/* v7.55 checks (NEXT_VERSION_SCOPE IB-168 + IB-184 + IB-186 — লুপ লাইন):
 *  IB-168: স্ট্যাটাসে গান/সুর — ৫টি বিল্ট-ইন WebAudio সুর; স্ট্যাটাস
 *         পোস্টে সুর বসে (S.statuses[0].music); স্ট্যাটাস দেখার সময়
 *         🎵 চিপ + ▶ শুনুন বোতাম; ভুল id-তে বাজে না।
 *  IB-184: কলে ভিডিও ব্যাকগ্রাউন্ড ঝাপসা — jsdom-এ captureStream নেই
 *         বলে সাপোর্ট false, কল ছাড়া চালু হয় না; বোতাম বসে; উপবৃত্ত
 *         জ্যামিতি শুদ্ধ; বন্ধ করা নিরাপদ।
 *  IB-186: অপঠিত চ্যাটের শেষ মেসেজ মোটা অক্ষরে — অপঠিত সারির .sub
 *         font-weight 700, পড়া সারিতে নয়; চ্যাট খুললে মোটা ভাব যায়।
 *  স্কোপ সংশোধন: IB-183 (#51 স্টিকার রিঅ্যাকশন) ও IB-185 (#80 @all)
 *         আগেই ছিল — রিগ্রেশন হিসেবে যাচাই করা হয়েছে।
 * Run: node test-v743feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.55', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      w.__fakeCtx730 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx730; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      w.URL.createObjectURL = function (b) { return 'blob:fake737'; };
      w.URL.revokeObjectURL = function () {};
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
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
  ck('v743 hooks exposed', !!w.__v743 && w.__v743.version === '7.43');
  ck('v742 hooks still intact', !!w.__v742 && w.__v742.version === '7.42');
  ck('v741 hooks still intact', !!w.__v741 && w.__v741.version === '7.41');
  ck('v740 hooks still intact', !!w.__v740 && w.__v740.version === '7.40');
  ck('v739 hooks still intact', !!w.__v739 && w.__v739.version === '7.39');
  ck('v738 hooks still intact', !!w.__v738 && w.__v738.version === '7.38');
  ck('v737 hooks still intact', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('fallback web version bumped to 7.55', w.__v76 && w.__v76.WEB_VER === '7.55', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.55', w.__v77feat && w.__v77feat.WEB_VER === '7.55', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.55', !!(w.__v78reels && w.__v78reels.version === '7.55'));
  ck('WHATS_NEW77 mentions v7.55 features (source)', html.indexOf('স্ট্যাটাসে সুর') >= 0 && html.indexOf('পেছন ঝাপসা') >= 0 && html.indexOf('মোটা অক্ষরে') >= 0 && html.indexOf('ফোকাস সময়সূচি') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  w.eval("S.contacts.push({key:'u:demo743',name:'ডেমো সদস্য',demo:true}); save();");
  w.eval("S.groups.push({id:'g743',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:demo743',name:'ডেমো সদস্য'}]}); save();");
  const T0 = 1750000000000;
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.chats['u:peerB']=[{from:'them',kind:'text',text:'হাই',ts:" + (T0 + 1000) + "}]; S.chats['grp:g743']=[{from:'them',kind:'text',text:'গ্রুপে হ্যালো',ts:" + (T0 + 2000) + ",who:'বন্ধু এ'}]; save(); renderChatList();");

  /* ================= IB-168: স্ট্যাটাসে গান/সুর ================= */
  ck('IB-168: five built-in tunes', w.__v743.tunes.length === 5);
  ck('IB-168: tune ids unique', (() => { const ids = w.__v743.tunes.map(t => t.id); return new Set(ids).size === 5; })());
  ck('IB-168: every tune has name + valid notes', w.__v743.tunes.every(t => t.name && t.notes && t.notes.length >= 4 && t.notes.every(n => n[0] > 200 && n[0] < 2000 && n[1] > 0 && n[1] <= 3)));
  ck('IB-168: tuneName morning', w.__v743.tuneName('morning').indexOf('সকাল') >= 0);
  ck('IB-168: tuneName empty is none', w.__v743.tuneName('') === 'কোনোটা নয়' && w.__v743.tuneName('bad') === 'কোনোটা নয়');
  ck('IB-168: tuneById unknown is null', w.__v743.tuneById('bad') === null);
  ck('IB-168: playTune valid returns true', w.__v743.playTune('morning') === true);
  ck('IB-168: playTune invalid returns false', w.__v743.playTune('bad') === false && w.__v743.playTune('') === false);
  ck('IB-168: music row builds in status modal', !!$('stMusicRow743') && w.__v743.buildMusicRow() === false);
  ck('IB-168: music row has 6 chips (none + 5 tunes)', w.document.querySelectorAll('#stMusicRow743 [data-tune743]').length === 6);
  ck('IB-168: music row carries honest limit', $('stMusicRow743').textContent.indexOf('ডাউনলোড করা গান নয়') >= 0 && $('stMusicRow743').textContent.indexOf('শুধু এই ডিভাইসে') >= 0);
  ck('IB-168: no tune selected at start', w.__v743.selTune() === '');
  w.eval("document.querySelector('#stMusicRow743 [data-tune743=\"calm\"]').click();");
  ck('IB-168: chip click selects tune', w.__v743.selTune() === 'calm');
  const nSt0 = w.eval("(S.statuses||[]).length");
  w.eval("document.getElementById('statusTxt').value='আজ মন ভালো'; document.getElementById('statusSave').click();"); await sleep(200);
  ck('IB-168: status posted with selected tune', w.eval("(S.statuses||[]).length") === nSt0 + 1 && w.eval("S.statuses[0].music") === 'calm' && w.eval("S.statuses[0].text") === 'আজ মন ভালো');
  w.eval("document.querySelector('#stMusicRow743 [data-tune743=\"\"]').click();");
  ck('IB-168: none chip clears selection', w.__v743.selTune() === '');
  const nSt1 = w.eval("(S.statuses||[]).length");
  w.eval("document.getElementById('statusTxt').value='সুর ছাড়া স্ট্যাটাস'; document.getElementById('statusSave').click();"); await sleep(200);
  ck('IB-168: status without tune has no music', w.eval("(S.statuses||[]).length") === nSt1 + 1 && !w.eval("S.statuses[0].music"));
  const nSt2 = w.eval("(S.statuses||[]).length");
  w.eval("document.getElementById('statusTxt').value=''; document.getElementById('statusSave').click();"); await sleep(150);
  ck('IB-168: empty status posts nothing', w.eval("(S.statuses||[]).length") === nSt2);
  w.eval("openStatus();"); await sleep(200);
  ck('IB-168: status view shows music chip for tuned status', !!w.document.querySelector('#statusView [data-mus743="calm"]'));
  ck('IB-168: status view has play button', !!w.document.querySelector('#statusView [data-play743="calm"]'));
  ck('IB-168: untuned status has no music chip', w.document.querySelectorAll('#statusView [data-mus743]').length === 1);
  w.eval("document.querySelector('#statusView [data-play743=\"calm\"]').click();"); await sleep(100);
  ck('IB-168: play button click does not crash', true);
  ck('IB-168: wrapStatusSave is idempotent', w.__v743.wrapStatusSave() === false);

  /* ================= IB-186: অপঠিত চ্যাটের শেষ মেসেজ মোটা ================= */
  w.eval("S.unread['u:peerA']=2; S.unread['u:peerB']=0; S.unread['grp:g743']=0; save(); renderChatList();"); await sleep(150);
  ck('IB-186: applyUnreadBold counts unread rows', w.__v743.applyUnreadBold() === 1);
  ck('IB-186: unread row preview is bold', (() => { const r = w.document.querySelector('#chatList [data-open="u:peerA"]'); return !!r && r.querySelector('.sub').style.fontWeight === '700'; })());
  ck('IB-186: read row preview is not bold', (() => { const r = w.document.querySelector('#chatList [data-open="u:peerB"]'); return !!r && r.querySelector('.sub').style.fontWeight === ''; })());
  ck('IB-186: unread group row preview is bold', (() => { w.eval("S.unread['grp:g743']=3; save(); renderChatList();"); const r = w.document.querySelector('#chatList [data-group="g743"]'); return !!r && r.querySelector('.sub').style.fontWeight === '700'; })());
  w.eval("openChat('u:peerA');"); await sleep(200);
  ck('IB-186: opening the chat clears its bold', (() => { const r = w.document.querySelector('#chatList [data-open="u:peerA"]'); return !!r && r.querySelector('.sub').style.fontWeight === ''; })());
  w.eval("S.unread['grp:g743']=0; save(); renderChatList();");

  /* ================= IB-184: কলে ভিডিও ব্যাকগ্রাউন্ড ঝাপসা ================= */
  ck('IB-184: blur unsupported in jsdom (no captureStream)', w.__v743.blurSupported() === false);
  ck('IB-184: blur button builds next to av switch', !!$('blurBgBtn743') && w.__v743.buildBlurBtn() === false);
  ck('IB-184: blur button carries honest limit in title', $('blurBgBtn743').title.indexOf('আসল ব্যাকগ্রাউন্ড আলাদা করা নয়') >= 0);
  ck('IB-184: blur off at start', w.__v743.isBlurOn() === false);
  ck('IB-184: startBlur with no call returns false', w.__v743.startBlur() === false);
  ck('IB-184: toggleBlur with no call returns false', w.__v743.toggleBlur() === false && w.__v743.isBlurOn() === false);
  ck('IB-184: stopBlur when off is safe', w.__v743.stopBlur(true) === true && w.__v743.isBlurOn() === false);
  ck('IB-184: blur ellipse geometry', (() => { const e = w.__v743.blurEllipse(640, 480); return e.cx === 320 && Math.abs(e.cy - 220.8) < 0.01 && e.rx === 192 && Math.abs(e.ry - 172.8) < 0.01; })());
  ck('IB-184: selfVideo absent without a call tile', w.__v743.selfVideo() === null);
  w.eval("document.getElementById('blurBgBtn743').click();"); await sleep(150);
  ck('IB-184: button click with no call stays off', w.__v743.isBlurOn() === false);
  ck('IB-184: syncBlurBtn reflects off state', w.__v743.syncBlurBtn() === true && $('blurBgBtn743').textContent === '🌫️');

  /* ================= রিগ্রেশন: IB-183 / IB-185 আগেই ছিল ================= */
  ck('regression: #51 sticker reaction still toggles', (() => { w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const on = w.eval("S.chats['u:peerA'][0].stkReact && S.chats['u:peerA'][0].stkReact.length") === 1; w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const off = w.eval("S.chats['u:peerA'][0].stkReact.length") === 0; return on && off; })());
  ck('regression: #80 @all mention still detected', w.eval("hasAll54('সবাই শুনুন @all')") === true && w.eval("hasAll54('সাধারণ মেসেজ')") === false);
  ck('regression: v741 muteAll still works', w.__v741.muteAllChats('8') === 3 && w.__v741.allMuted() === true && w.__v741.unmuteAllChats() === 3);
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());
  ck('regression: v742 focus out-of-window', (() => { w.eval("S.focusSched742={family:{on:true,days:[],start:'00:00',end:'23:59',action:'mute'}}; save();"); const r = w.__v742.focusState('family') === 'out'; w.eval("S.focusSched742={}; save();"); return r; })());
  ck('regression: v740 group preview still shows sender', w.__v740.msgPreview({ from: 'them', kind: 'text', text: 'হ্যালো', ts: T0, who: 'বন্ধু এ' }) === 'বন্ধু এ: হ্যালো');
  ck('regression: v740 single emoji still detected', w.__v740.isSingleEmoji('😀') === true && w.__v740.isSingleEmoji('😀😀') === false);
  ck('regression: v734 mark-all-read button still builds', !!$('markAllReadBtn734'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
