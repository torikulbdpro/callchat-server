/* v7.52 checks (NEXT_VERSION_SCOPE IB-187 + IB-190 — লুপ লাইন):
 *  IB-187: স্ট্যাটাসের গোপনীয়তা — ৩টি বাছাই (সবাই/শুধু কন্টাক্ট/
 *         কেউ না); স্ট্যাটাস পোস্টে priv বসে; স্ট্যাটাস দেখার সময়
 *         চিপে চাপ দিলে গোপনীয়তা বদলায়; 'কেউ না' করলে শেয়ার হয় না
 *         (shareStatusTo66 মোড়া); ডিফল্ট মনে থাকে।
 *  IB-190: প্রোফাইলে নিজের অবস্থা/মেজাজ — ৭টি বাছাই (কিছু না + ৬
 *         প্রিসেট) + নিজের মতো লেখা (সর্বোচ্চ ৪০ অক্ষর); প্রোফাইল
 *         পেজে দেখাবে; myInfo-তে যায়; বন্ধুর মেজাজ চ্যাট হেডে দেখাবে।
 *  রিগ্রেশন: v743-র সুর/ঝাপসা/মোটা-প্রিভিউ চেইন অটুট।
 * Run: node test-v744feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.52', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v744 hooks exposed', !!w.__v744 && w.__v744.version === '7.44');
  ck('v743 hooks still intact', !!w.__v743 && w.__v743.version === '7.43');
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
  ck('fallback web version bumped to 7.52', w.__v76 && w.__v76.WEB_VER === '7.52', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.52', w.__v77feat && w.__v77feat.WEB_VER === '7.52', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.52', !!(w.__v78reels && w.__v78reels.version === '7.52'));
  ck('WHATS_NEW77 mentions v7.52 features (source)', html.indexOf('গোপনীয়তা') >= 0 && html.indexOf('অবস্থা') >= 0 && html.indexOf('স্ট্যাটাসে সুর') >= 0 && html.indexOf('ফোকাস সময়সূচি') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const T0 = 1750000000000;
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.chats['u:peerB']=[{from:'them',kind:'text',text:'হাই',ts:" + (T0 + 1000) + "}]; save(); renderChatList();");

  /* ================= IB-187: স্ট্যাটাসের গোপনীয়তা ================= */
  ck('IB-187: three privacy options', w.__v744.privs.length === 3);
  ck('IB-187: privacy ids unique', (() => { const ids = w.__v744.privs.map(p => p.id); return new Set(ids).size === 3; })());
  ck('IB-187: privLabel everyone/contacts/nobody', w.__v744.privLabel('everyone').indexOf('সবাই') >= 0 && w.__v744.privLabel('contacts').indexOf('শুধু কন্টাক্ট') >= 0 && w.__v744.privLabel('nobody').indexOf('কেউ না') >= 0);
  ck('IB-187: privLabel unknown falls back to everyone', w.__v744.privLabel('bad').indexOf('সবাই') >= 0);
  ck('IB-187: default privacy is everyone', w.__v744.getStatusPriv() === 'everyone');
  ck('IB-187: setStatusPriv rejects bad value', w.__v744.setStatusPriv('bad') === false && w.__v744.getStatusPriv() === 'everyone');
  ck('IB-187: setStatusPriv contacts persists', w.__v744.setStatusPriv('contacts') === true && w.__v744.getStatusPriv() === 'contacts' && w.eval("S.settings.statusPrivacy744") === 'contacts');
  ck('IB-187: privacy row builds in status modal', !!$('stPrivRow744') && w.__v744.buildPrivRow() === false);
  ck('IB-187: privacy row has 3 chips', w.document.querySelectorAll('#stPrivRow744 [data-priv744]').length === 3);
  ck('IB-187: privacy row carries honest limit', $('stPrivRow744').textContent.indexOf('কেউ না') >= 0 && $('stPrivRow744').textContent.indexOf('শেয়ার হবে না') >= 0);
  ck('IB-187: row reflects stored default', w.__v744.selPriv() === 'contacts');
  w.eval("document.querySelector('#stPrivRow744 [data-priv744=\"contacts\"]').click();");
  ck('IB-187: chip click keeps contacts selected', w.__v744.selPriv() === 'contacts');
  w.eval("document.querySelector('#stMusicRow743 [data-tune743=\"calm\"]').click();");
  const nSt0 = w.eval("(S.statuses||[]).length");
  w.eval("document.getElementById('statusTxt').value='প্রথম স্ট্যাটাস'; document.getElementById('statusSave').click();"); await sleep(200);
  ck('IB-187: status posted with chosen privacy + tune chained', w.eval("(S.statuses||[]).length") === nSt0 + 1 && w.eval("S.statuses[0].priv") === 'contacts' && w.eval("S.statuses[0].music") === 'calm' && w.eval("S.statuses[0].text") === 'প্রথম স্ট্যাটাস');
  w.eval("document.querySelector('#stPrivRow744 [data-priv744=\"nobody\"]').click();");
  w.eval("document.querySelector('#stMusicRow743 [data-tune743=\"\"]').click();");
  const nSt1 = w.eval("(S.statuses||[]).length");
  w.eval("document.getElementById('statusTxt').value='দ্বিতীয় স্ট্যাটাস'; document.getElementById('statusSave').click();"); await sleep(200);
  ck('IB-187: nobody status posted with priv nobody', w.eval("(S.statuses||[]).length") === nSt1 + 1 && w.eval("S.statuses[0].priv") === 'nobody' && !w.eval("S.statuses[0].music"));
  ck('IB-187: default privacy now nobody (last choice remembered)', w.__v744.getStatusPriv() === 'nobody');
  w.eval("openStatus();"); await sleep(200);
  ck('IB-187: status view shows a privacy chip per status', w.document.querySelectorAll('#statusView [data-priv744]').length === 2);
  ck('IB-187: latest chip shows nobody', w.document.querySelector('#statusView [data-priv744="0"]').textContent.indexOf('কেউ না') >= 0);
  ck('IB-187: older chip shows contacts', w.document.querySelector('#statusView [data-priv744="1"]').textContent.indexOf('শুধু কন্টাক্ট') >= 0);
  w.eval("document.querySelector('#statusView [data-priv744=\"0\"]').click();"); await sleep(200);
  ck('IB-187: chip click cycles nobody to everyone', w.eval("S.statuses[0].priv") === 'everyone');
  ck('IB-187: privOf falls back to default for old statuses', w.eval("(function(){ S.statuses.push({text:'পুরনো স্ট্যাটাস',ts:Date.now()}); save(); return S.statuses.length; })()") === 3 && w.__v744.privOf(w.eval("S.statuses[2]")) === 'nobody');
  w.eval("S.statuses.pop(); save();");
  ck('IB-187: share wrapper installed', w.shareStatusTo66._w744 === true && w.__v744.wrapShare() === false);
  w.eval("S.settings.statusShare66='all'; save();");
  w.__spy66 = [];
  w.__st66 = function (k, p) { w.__spy66.push(k); };
  w.eval("shareStatusTo66('u:peerA');");
  ck('IB-187: everyone status is shared', w.__spy66.length === 1 && w.__spy66[0] === 'u:peerA');
  w.eval("S.statuses[0].priv='nobody'; save();");
  w.eval("shareStatusTo66('u:peerA');");
  ck('IB-187: nobody status is NOT shared', w.__spy66.length === 1);
  w.eval("S.statuses[0].priv='contacts'; save();");
  w.eval("shareStatusTo66('u:peerA');");
  ck('IB-187: contacts status is shared to a real contact', w.__spy66.length === 2);
  w.eval("S.settings.statusShare66='off'; save();");
  w.eval("shareStatusTo66('u:peerA');");
  ck('IB-187: global share off still blocks everything', w.__spy66.length === 2);
  w.eval("S.settings.statusShare66='all'; save();");
  ck('IB-187: wrapStatusSave is idempotent', w.__v744.wrapStatusSave() === false);

  /* ================= IB-190: প্রোফাইলে নিজের অবস্থা/মেজাজ ================= */
  ck('IB-190: seven mood options (none + 6 presets)', w.__v744.moods.length === 7);
  ck('IB-190: moodText happy', w.__v744.moodText(w.__v744.moods[1]).indexOf('ভালো আছি') >= 0);
  ck('IB-190: moodText none is empty', w.__v744.moodText(w.__v744.moods[0]) === '');
  ck('IB-190: no mood at start', w.__v744.getMood() === '');
  ck('IB-190: mood row builds on profile page', !!$('profMood744') && !!$('moodEditBtn744') && w.__v744.buildMood() === undefined);
  ck('IB-190: only one mood row after rebuild', w.document.querySelectorAll('#profMood744').length === 1 && w.document.querySelectorAll('#moodEditBtn744').length === 1);
  ck('IB-190: mood placeholder shown when empty', $('profMood744').textContent.indexOf('অবস্থা কেমন') >= 0);
  ck('IB-190: setMood stores + shows mood', w.__v744.setMood('😊 ভালো আছি') === true && w.eval("S.profile.mood") === '😊 ভালো আছি' && $('profMood744').textContent.indexOf('ভালো আছি') >= 0);
  ck('IB-190: myInfo carries mood', w.eval("myInfo().mood") === '😊 ভালো আছি');
  ck('IB-190: setMood trims + truncates to 40 chars', w.__v744.setMood('  ' + 'অ'.repeat(50) + '  ') === true && w.__v744.getMood().length === 40);
  ck('IB-190: setMood clears on empty', w.__v744.setMood('') === true && w.__v744.getMood() === '' && w.eval("S.profile.mood") === '');
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true,mood:'🔕 ব্যস্ত আছি'},true);");
  ck('IB-190: peer mood stored on contact', w.eval("(S.contacts.find(function(c){return c.key==='u:peerA';})||{}).mood") === '🔕 ব্যস্ত আছি');
  w.eval("openChat('u:peerA');"); await sleep(200);
  ck('IB-190: peer mood shows in chat head', $('chStatus').textContent.indexOf('ব্যস্ত আছি') >= 0);
  ck('IB-190: mood editor opens', w.__v744.openMoodEditor() === true);
  await sleep(150);
  ck('IB-190: editor lists 8 options (7 presets + custom)', w.document.querySelectorAll('#sheetBody62 .sheetOpt62').length === 8);
  w.eval("document.querySelectorAll('#sheetBody62 .sheetOpt62')[3].click();"); await sleep(200);
  ck('IB-190: preset pick sets sleep mood', w.__v744.getMood() === '😴 ঘুমাচ্ছি');
  ck('IB-190: mood editor opens again', w.__v744.openMoodEditor() === true);
  await sleep(150);
  w.eval("document.querySelectorAll('#sheetBody62 .sheetOpt62')[7].click();"); await sleep(200);
  ck('IB-190: custom option opens text input', !!w.document.querySelector('#sheetBody62 .sheetIn62'));
  w.eval("document.querySelector('#sheetBody62 .sheetIn62').value='চা খাচ্ছি'; document.querySelector('#sheetBody62 .sheetOk62').click();"); await sleep(200);
  ck('IB-190: custom mood saved', w.__v744.getMood() === 'চা খাচ্ছি');

  /* ================= রিগ্রেশন: v743 চেইন অটুট ================= */
  ck('regression: v743 music row still builds', !!$('stMusicRow743') && w.__v743.buildMusicRow() === false);
  ck('regression: v743 blur button still builds', !!$('blurBgBtn743') && w.__v743.buildBlurBtn() === false);
  ck('regression: v743 blur unsupported in jsdom', w.__v743.blurSupported() === false);
  w.eval("S.unread['u:peerA']=2; S.unread['u:peerB']=0; save(); renderChatList();"); await sleep(150);
  ck('regression: v743 unread bold still works', w.__v743.applyUnreadBold() === 1 && w.document.querySelector('#chatList [data-open="u:peerA"]').querySelector('.sub').style.fontWeight === '700');
  ck('regression: v742 focus in-window', (() => { const d = new Date().getDay(); w.eval("S.focusSched742={family:{on:true,days:[" + d + "],start:'00:00',end:'23:59',action:'mute'}}; save();"); return w.__v742.focusState('family') === 'in'; })());
  ck('regression: v741 muteAll still works', w.__v741.muteAllChats('8') === 2 && w.__v741.allMuted() === true && w.__v741.unmuteAllChats() === 2);
  ck('regression: #51 sticker reaction still toggles', (() => { w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const on = w.eval("S.chats['u:peerA'][0].stkReact && S.chats['u:peerA'][0].stkReact.length") === 1; w.eval("toggleStkReact51('u:peerA',0,'❤️');"); const off = w.eval("S.chats['u:peerA'][0].stkReact.length") === 0; return on && off; })());
  ck('regression: #80 @all mention still detected', w.eval("hasAll54('সবাই শুনুন @all')") === true && w.eval("hasAll54('সাধারণ মেসেজ')") === false);
  ck('regression: IB-71 bio row still present', !!$('profBio722') && $('profBio722').textContent.length > 0);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
