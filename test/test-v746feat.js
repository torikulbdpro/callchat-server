/* v7.54 checks (NEXT_VERSION_SCOPE IB-191 + IB-192 — লুপ লাইন):
 *  IB-191: গ্রুপ তথ্য শিটে অফলাইন সদস্যের শেষ দেখা — lastSeenText712
 *         আগেই আছে (১-১), তথ্য শিটে ছিল না। v7.54-এ: অফলাইন সদস্যের
 *         সারিতে "· শেষ দেখা আজ ..." বসে; অনলাইন/নিজের/ডেমো/তথ্য-নেই
 *         সারিতে কিছু বসে না; "কেউ দেখবে না" গোপনীয়তা মানা হয়।
 *  IB-192: চ্যাটের লেখার ফন্ট — আকার (IB-92) আগেই আছে, ফন্টের ধরন
 *         ছিল না। v7.54-এ: স্বাভাবিক/সেরিফ/মনোস্পেস/হাতের লেখার ধাঁচ
 *         — S.settings.chatFace746-এ সেভ, শুধু চ্যাটের বুদবুদে,
 *         renderMsgs মোড়া।
 *  রিগ্রেশন: v745 কল অপেক্ষা + v744 গোপনীয়তা/মেজাজ + v743 চেইন +
 *         v727 ফন্ট-আকার + v741 অনলাইন চিহ্ন + v712 শেষ দেখা অটুট।
 * Run: node test-v746feat.js  (from ~/workspace/qa-tools)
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
      /* Rich fake PeerJS media call: on/emit, answer, close (open flag),
       * peerConnection.getSenders with replaceTrack recording. */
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
      /* Stable fake media stream: same track objects across getUserMedia
       * calls, so replaceTrack identity can be checked. */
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
  /* initPeers has a 450ms delay before creating peers: wait for peerReady. */
  for (let i = 0; i < 30 && !w.eval('peerReady'); i++) await sleep(100);
  ck('peer ready before call tests', w.eval('peerReady') === true);
  ck('v745 hooks exposed', !!w.__v745 && w.__v745.version === '7.45');
  ck('v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('v742 hooks still intact', !!w.__v742 && w.__v742.version === '7.42');
  ck('fallback web version bumped to 7.54', w.__v76 && w.__v76.WEB_VER === '7.54', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.54', w.__v77feat && w.__v77feat.WEB_VER === '7.54', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.54', !!(w.__v78reels && w.__v78reels.version === '7.54'));
  ck('WHATS_NEW77 mentions IB-191 + IB-192', html.indexOf('শেষ দেখা দেখাবে') >= 0 && html.indexOf('লেখার ফন্ট বদলানো যাবে') >= 0);
  ck('v746 hooks exposed', !!w.__v746 && w.__v746.version === '7.46');

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  w.eval("S.contacts.push({key:'u:demo746',name:'ডেমো সদস্য',demo:true}); save();");
  w.eval("S.groups.push({id:'g746',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:demo746',name:'ডেমো সদস্য'}]}); save();");
  const T0 = 1750000000000;
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.chats['u:peerB']=[{from:'them',kind:'text',text:'হাই',ts:" + (T0 + 1000) + "}]; save(); renderChatList();");
  w.eval("S.peerSeen=S.peerSeen||{}; S.peerSeen['u:peerB']=Date.now()-3600*1000; save();");

  /* ================= IB-191: গ্রুপ তথ্য শিটে অফলাইন সদস্যের শেষ দেখা ================= */
  ck('IB-191: grpLastSeen returns text for offline peerB', w.__v746.grpLastSeen('u:peerB').indexOf('শেষ দেখা') === 0, w.__v746.grpLastSeen('u:peerB'));
  ck('IB-191: grpLastSeen empty for online peerA', w.__v746.grpLastSeen('u:peerA') === '');
  ck('IB-191: grpLastSeen empty for self', w.__v746.grpLastSeen(w.eval('myKey()')) === '');
  ck('IB-191: grpLastSeen empty for demo member', w.__v746.grpLastSeen('u:demo746') === '');
  ck('IB-191: grpLastSeen empty for unknown key', w.__v746.grpLastSeen('u:nobody') === '');
  w.eval("openGroup('g746'); openGrpInfo59();"); await sleep(150);
  ck('IB-191: group info sheet opens with 4 member rows', w.document.querySelectorAll('#grpInfoSheet59 [data-gmb741]').length === 4);
  ck('IB-191: offline row shows last-seen span', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:peerB"]'); const s = r && r.querySelector('.ls746'); return !!s && s.textContent.indexOf('শেষ দেখা') >= 0; })());
  ck('IB-191: online row has no last-seen span', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:peerA"]'); return !!r && !r.querySelector('.ls746'); })());
  ck('IB-191: self row has no last-seen span', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="' + w.eval('myKey()') + '"]'); return !!r && !r.querySelector('.ls746'); })());
  ck('IB-191: demo row has no last-seen span', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:demo746"]'); return !!r && !r.querySelector('.ls746'); })());
  ck('IB-191: note line present with honest limit', !!$('lsNote746') && $('lsNote746').textContent.indexOf('শুধু এই ডিভাইসে') >= 0);
  ck('IB-191: inject is idempotent (still exactly 1 span)', w.__v746.injectGrpLastSeen() === 1 && w.document.querySelectorAll('#grpInfoSheet59 .ls746').length === 1);
  /* privacy: "nobody" hides last-seen everywhere, including the sheet */
  w.eval("__v712.setLastSeenPref('nobody');"); await sleep(100);
  ck('IB-191: last-seen hidden when pref is nobody', w.__v746.grpLastSeen('u:peerB') === '');
  w.eval("openGrpInfo59();"); await sleep(150);
  ck('IB-191: sheet shows no last-seen spans when pref is nobody', w.document.querySelectorAll('#grpInfoSheet59 .ls746').length === 0 && !$('lsNote746'));
  w.eval("__v712.setLastSeenPref('everyone');"); await sleep(100);
  w.eval("openGrpInfo59();"); await sleep(150);
  ck('IB-191: last-seen returns after pref back to everyone', w.document.querySelectorAll('#grpInfoSheet59 .ls746').length === 1 && !!$('lsNote746'));
  w.eval("document.getElementById('grpInfoModal59').classList.remove('open');");

  /* ================= IB-192: চ্যাটের লেখার ফন্ট ================= */
  ck('IB-192: default face is default', w.__v746.getChatFace() === 'default');
  ck('IB-192: four faces defined', Object.keys(w.__v746.chatFaces).length === 4);
  ck('IB-192: setChatFace serif applies class', w.__v746.setChatFace('serif') === true && $('msgs').classList.contains('ffSerif746'));
  ck('IB-192: face persists in settings', w.eval("S.settings.chatFace746") === 'serif');
  ck('IB-192: setChatFace mono switches class', w.__v746.setChatFace('mono') === true && $('msgs').classList.contains('ffMono746') && !$('msgs').classList.contains('ffSerif746'));
  ck('IB-192: setChatFace hand switches class', w.__v746.setChatFace('hand') === true && $('msgs').classList.contains('ffHand746') && !$('msgs').classList.contains('ffMono746'));
  ck('IB-192: setChatFace default clears classes', w.__v746.setChatFace('default') === true && !$('msgs').classList.contains('ffSerif746') && !$('msgs').classList.contains('ffMono746') && !$('msgs').classList.contains('ffHand746'));
  ck('IB-192: invalid face rejected, face unchanged', w.__v746.setChatFace('nope') === false && w.__v746.getChatFace() === 'default');
  ck('IB-192: settings card exists with 4 pick buttons', !!$('ffCard746') && w.document.querySelectorAll('#ffCard746 [data-ffpick746]').length === 4);
  ck('IB-192: card sits after font-size card in settings', (() => { const kids = [...w.document.querySelectorAll('#page-settings > .card')].map(c => c.id); const a = kids.indexOf('fsCard727'), b = kids.indexOf('ffCard746'); return a >= 0 && b > a; })());
  ck('IB-192: buildChatFaceCard twice is safe (already built)', w.__v746.buildChatFaceCard() === false);
  ck('IB-192: card carries honest limit text', $('ffCard746').textContent.indexOf('কাছাকাছি ফন্টে') >= 0);
  w.eval("document.querySelector('#ffCard746 [data-ffpick746=\"mono\"]').click();"); await sleep(100);
  ck('IB-192: card button click sets mono', w.__v746.getChatFace() === 'mono' && $('msgs').classList.contains('ffMono746'));
  w.eval("document.querySelector('#ffCard746 [data-ffpick746=\"default\"]').click();"); await sleep(100);
  ck('IB-192: card button click back to default', w.__v746.getChatFace() === 'default' && !$('msgs').classList.contains('ffMono746'));
  /* renderMsgs re-applies the face when a chat opens */
  w.__v746.setChatFace('serif');
  w.eval("openChat('u:peerA');"); await sleep(300);
  ck('IB-192: face class survives openChat (renderMsgs wrapper)', $('msgs').classList.contains('ffSerif746'));
  w.__v746.setChatFace('default');
  w.eval("openChat('u:peerA');"); await sleep(300);
  ck('IB-192: default face leaves no class after openChat', !$('msgs').classList.contains('ffSerif746'));
  ck('IB-192: font CSS rules present in source', html.indexOf('#msgs.ffSerif746 .msg') >= 0 && html.indexOf('#msgs.ffMono746 .msg') >= 0 && html.indexOf('#msgs.ffHand746 .msg') >= 0);

  /* ================= রিগ্রেশন: v745 + v744 + v743 + v727 + v741 + v712 চেইন অটুট ================= */
  ck('regression: v745 hooks still intact', !!w.__v745 && w.__v745.version === '7.45');
  ck('regression: v744 hooks still intact', !!w.__v744 && w.__v744.version === '7.44');
  ck('regression: v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
  ck('regression: v744 privacy row still builds', !!$('stPrivRow744') && w.__v744.buildPrivRow() === false);
  ck('regression: v744 mood row still builds', !!$('profMood744') && w.__v744.setMood('😊 ভালো আছি') === true && w.__v744.getMood() === '😊 ভালো আছি');
  ck('regression: v743 music row still builds', !!$('stMusicRow743') && w.__v743.buildMusicRow() === false);
  ck('regression: v743 blur button still builds', !!$('blurBgBtn743') && w.__v743.buildBlurBtn() === false);
  ck('regression: v743 blur unsupported in jsdom', w.__v743.blurSupported() === false);
  ck('regression: v727 font size still works', w.__v727.setChatFont('large') === true && $('msgs').classList.contains('fsLarge727') && w.__v727.setChatFont('medium') === true && !$('msgs').classList.contains('fsLarge727'));
  ck('regression: v741 online dot still works', w.__v741.grpMemberOnlineDot({ key: 'u:peerA', name: 'বন্ধু এ' }).indexOf('🟢') >= 0 && w.__v741.grpMemberOnlineDot({ key: 'u:peerB', name: 'বন্ধু বি' }).indexOf('⚪') >= 0);
  ck('regression: v712 lastSeenText still feeds IB-191', w.__v712.lastSeenText('u:peerB').indexOf('শেষ দেখা') === 0);
  w.eval("S.unread['u:peerA']=2; S.unread['u:peerB']=0; save(); renderChatList();"); await sleep(150);
  ck('regression: v743 unread bold still works', w.__v743.applyUnreadBold() === 1 && w.document.querySelector('#chatList [data-open="u:peerA"]').querySelector('.sub').style.fontWeight === '700');
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());
  ck('regression: #51 sticker reaction still toggles', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:1750000000000}]; save();"); w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const on = w.eval("S.chats['u:peerA'][0].stkReact && S.chats['u:peerA'][0].stkReact.length") === 1; w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const off = w.eval("S.chats['u:peerA'][0].stkReact.length") === 0; return on && off; })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
