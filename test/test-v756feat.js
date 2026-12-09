/* v7.68 checks (NEXT_VERSION_SCOPE IB-267 + IB-268 — লুপ লাইন):
 *  IB-267: মাল্টি-সিলেক্টে "সবার জন্য মুছুন" — v66 sel66-র বাছাই +
 *         ফরওয়ার্ড + স্থানীয় মোছা আগেই ছিল; v7.68-এ নতুন: সিলেকশন
 *         বারে 🌐 বোতাম — নিজের নতুন মেসেজ (২৪ ঘণ্টার মধ্যে)
 *         deleteForEveryone ({type:'del'}) দিয়ে সবার জন্য মোছা;
 *         গ্রুপে অ্যাডমিন/মডারেটর অন্যের মেসেজ gmsgdel755-এ মোছে;
 *         পুরনো/অন্যের (১-১) মেসেজ শুধু স্থানীয় মোছা — শিটে
 *         সংখ্যাসহ সৎভাবে জানানো হয়।
 *  IB-268: গ্রুপের সদস্য তালিকা রপ্তানি — গ্রুপের তথ্য শিটে 📤
 *         সেকশন; TXT ফাইল (নাম + @ইউজারনেম + ভূমিকা) বা কপি;
 *         ফোন নম্বর কখনো থাকে না।
 *  রিগ্রেশন: v755 ভিডিও ফিল্টার + মডারেটর, v754 স্প্যাম রিপোর্ট +
 *         জন্মদিনের কাউন্টডাউন, v753 জন্মদিন অটো-শুভেচ্ছা + স্ট্যাটাসে
 *         লাইক, v752 ভোট/জরিপ + কল প্রোফাইল, v751 সদস্য খোঁজা +
 *         স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ + নীরব পাঠানো, v749
 *         স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747 কন্ট্যাক্ট নোট,
 *         v718 পড়ার রসিদ অটুট।
 * Run: node test-v756feat.js  (from ~/workspace/qa-tools)
 */
/* v7.68 checks (NEXT_VERSION_SCOPE IB-264 + IB-266 — লুপ লাইন):
 *  IB-264: ভিডিও কলে নিজের ছবিতে রঙের ফিল্টার — কল স্ক্রিনের
 *         🎨 ফিল্টার বোতাম + শিট; স্বাভাবিক/উজ্জ্বল/উষ্ণ/ঠান্ডা/
 *         সাদা-কালো; পছন্দ মনে থাকবে (শুধু এই ডিভাইসে); শুধু
 *         নিজের দেখায় (CSS ফিল্টার .tile.me video-তে)।
 *  IB-266: গ্রুপে মডারেটর — অ্যাডমিন মডারেটর বানাতে/সরাতে
 *         পারবে; মডারেটর সদস্য যোগ ও মেসেজ মুছতে পারবে;
 *         গ্রুপের তথ্য শিটে 🛡️ চিহ্ন/তালিকা; সিঙ্ক gadmin66-এর
 *         mods ফিল্ডে, মোছা gmsgdel755-এ।
 *  রিগ্রেশন: v754 স্প্যাম রিপোর্ট + জন্মদিনের কাউন্টডাউন, v753
 *         জন্মদিন অটো-শুভেচ্ছা + স্ট্যাটাসে লাইক, v752 ভোট/
 *         জরিপ + কল প্রোফাইল, v751 সদস্য খোঁজা + স্ট্যাটাস
 *         নেভিগেশন, v750 পড়ার শব্দ + নীরব পাঠানো, v749 স্ট্যাটাস
 *         লুকানো, v748 মাইক মিটার, v747 কন্ট্যাক্ট নোট, v718 পড়ার
 *         রসিদ অটুট।
 * Run: node test-v755feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.68', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.68', w.__v76 && w.__v76.WEB_VER === '7.68', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.68', w.__v77feat && w.__v77feat.WEB_VER === '7.68', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.68', !!(w.__v78reels && w.__v78reels.version === '7.68'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-267: মাল্টি-সিলেক্টে "সবার জন্য মুছুন" ================= */
  ck('IB-267: v756 hooks exposed', !!w.__v756 && w.__v756.version === '7.56');
  ck('IB-267: select button exists', !!$('xtSelect66'));
  /* 1-1 chat: recent own + old own (25h) + peer message */
  w.eval("openChat('u:peerA');"); await sleep(200);
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'নতুন নিজের মেসেজ',ts:Date.now()});");
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'পুরনো নিজের মেসেজ',ts:Date.now()-25*3600*1000});");
  w.eval("pushMsg('u:peerA',{from:'them',kind:'text',text:'বন্ধুর মেসেজ',ts:Date.now()});");
  w.eval("renderMsgs();"); await sleep(150);
  ck('IB-267: three messages rendered', w.document.querySelectorAll('#msgs .msg').length === 3);
  if (!w.eval("sel66.on")) $('xtSelect66').click();
  await sleep(100);
  w.document.querySelectorAll('#msgs .msg').forEach(function(el){ el.click(); });
  await sleep(100);
  ck('IB-267: three messages selected', Object.keys(w.eval("sel66.set")).length === 3);
  ck('IB-267: selection bar exists', !!$('selBar66'));
  ck('IB-267: delete-for-everyone button appears (one eligible)', !!$('selDelAll756'));
  const sheetP267 = w.__v756.openDelAllSheet();
  await sleep(150);
  const opts267 = w.document.querySelectorAll('.sheetOpt62');
  let allOpt267 = null, meOpt267 = null;
  opts267.forEach(function(b){ if (b.textContent.indexOf('সবার জন্য মুছুন') >= 0) allOpt267 = b; if (b.textContent.indexOf('শুধু আমার ডিভাইস') >= 0) meOpt267 = b; });
  ck('IB-267: sheet offers delete-for-everyone for the 1 eligible message', !!allOpt267 && allOpt267.textContent.indexOf('(1টি)') >= 0);
  ck('IB-267: sheet offers delete-only-for-me for all 3', !!meOpt267 && meOpt267.textContent.indexOf('(3টি)') >= 0);
  if (allOpt267) allOpt267.click();
  await sheetP267; await sleep(150);
  const arr267 = w.eval("S.chats['u:peerA']");
  ck('IB-267: recent own message deleted for everyone', arr267[0].deleted === true && arr267[0].text.indexOf('ডিলিট করা হয়েছে') >= 0);
  ck('IB-267: old own message NOT deleted for everyone', arr267[1].deleted !== true);
  ck('IB-267: peer message NOT deleted for everyone', arr267[2].deleted !== true);
  const pendA267 = w.eval("pending['u:peerA']") || [];
  const delPkt267 = Array.isArray(pendA267) ? pendA267.filter(function(p){ return p && p.type === 'del'; }).pop() : null;
  ck('IB-267: del packet sent to peer', !!delPkt267 && delPkt267.msgId === arr267[0].id);
  ck('IB-267: deleted message left the selection, others stay selected', Object.keys(w.eval("sel66.set")).length === 2);
  ck('IB-267: selection bar still shows (2 remain)', !!$('selBar66'));
  /* second sheet: nothing eligible left -> no 'for everyone' option */
  const sheetP267b = w.__v756.openDelAllSheet();
  await sleep(150);
  const opts267b = w.document.querySelectorAll('.sheetOpt62');
  let allOpt267b = null, meOpt267b = null;
  opts267b.forEach(function(b){ if (b.textContent.indexOf('সবার জন্য মুছুন') >= 0) allOpt267b = b; if (b.textContent.indexOf('শুধু আমার ডিভাইস') >= 0) meOpt267b = b; });
  ck('IB-267: no delete-for-everyone option when nothing is eligible', !allOpt267b);
  ck('IB-267: delete-only-for-me still offered for the 2 left', !!meOpt267b && meOpt267b.textContent.indexOf('(2টি)') >= 0);
  if (meOpt267b) meOpt267b.click();
  await sheetP267b; await sleep(150);
  ck('IB-267: local delete removed the rest', w.eval("S.chats['u:peerA'].length") === 1);
  ck('IB-267: selection cleared after local delete', Object.keys(w.eval("sel66.set")).length === 0);
  ck('IB-267: selection bar gone', !$('selBar66'));

  /* ================= IB-267: গ্রুপে অ্যাডমিন/মডারেটর পথ ================= */
  const myKey756 = w.eval("myKey()");
  w.eval("var g756=createGroup('টেস্ট গ্রুপ ৭৫৬',['u:peerA','u:peerB']);");
  w.eval("openGroup(g756.id);"); await sleep(200);
  w.eval("S.grpAdmins66[g756.id]=['" + myKey756 + "']; save();");
  w.eval("pushMsg('grp:'+g756.id,{from:'me',kind:'text',text:'নিজের গ্রুপ মেসেজ',ts:Date.now()});");
  w.eval("pushMsg('grp:'+g756.id,{from:'them',kind:'text',text:'বন্ধু বির মেসেজ',ts:Date.now(),who:'বন্ধু বি'});");
  w.eval("renderMsgs();"); await sleep(150);
  const gOwnId756 = w.eval("S.chats['grp:'+g756.id].filter(function(m){return m.text==='নিজের গ্রুপ মেসেজ';})[0].id");
  const gPeerId756 = w.eval("S.chats['grp:'+g756.id].filter(function(m){return m.text==='বন্ধু বির মেসেজ';})[0].id");
  if (!w.eval("sel66.on")) $('xtSelect66').click();
  await sleep(100);
  w.document.querySelectorAll('#msgs .msg').forEach(function(el){
    if (el.textContent.indexOf('নিজের গ্রুপ মেসেজ') >= 0 || el.textContent.indexOf('বন্ধু বির মেসেজ') >= 0) el.click();
  });
  await sleep(100);
  ck('IB-267 group: two group messages selected', Object.keys(w.eval("sel66.set")).length === 2);
  ck('IB-267 group: delete-for-everyone button appears (admin: own + member)', !!$('selDelAll756'));
  const sheetP267g = w.__v756.openDelAllSheet();
  await sleep(150);
  const opts267g = w.document.querySelectorAll('.sheetOpt62');
  let allOpt267g = null;
  opts267g.forEach(function(b){ if (b.textContent.indexOf('সবার জন্য মুছুন') >= 0) allOpt267g = b; });
  ck('IB-267 group: sheet offers delete-for-everyone for 2', !!allOpt267g && allOpt267g.textContent.indexOf('(2টি)') >= 0);
  if (allOpt267g) allOpt267g.click();
  await sheetP267g; await sleep(200);
  const gArr756 = w.eval("S.chats['grp:'+g756.id]");
  const gOwn756 = gArr756.filter(function(m){ return m.id === gOwnId756; })[0];
  const gPeer756 = gArr756.filter(function(m){ return m.id === gPeerId756; })[0];
  ck('IB-267 group: own message deleted for everyone', !!gOwn756 && gOwn756.deleted === true);
  ck('IB-267 group: member message deleted by admin', !!gPeer756 && gPeer756.deleted === true);
  const pendB267 = w.eval("pending['u:peerB']") || [];
  const delGrp267 = Array.isArray(pendB267) ? pendB267.filter(function(p){ return p && p.type === 'del' && p.gid === w.eval("g756").id; }).pop() : null;
  const gdel267 = Array.isArray(pendB267) ? pendB267.filter(function(p){ return p && p.type === 'gmsgdel755' && p.mid === gPeerId756; }).pop() : null;
  ck('IB-267 group: del packet sent for own message', !!delGrp267 && delGrp267.msgId === gOwnId756);
  ck('IB-267 group: gmsgdel755 sent for member message', !!gdel267);
  /* non-admin cannot delete others' messages for everyone */
  w.eval("S.grpAdmins66[g756.id]=['u:peerA']; save();");
  w.eval("pushMsg('grp:'+g756.id,{from:'them',kind:'text',text:'আরেকটি বন্ধুর মেসেজ',ts:Date.now(),who:'বন্ধু বি'});");
  w.eval("renderMsgs();"); await sleep(150);
  if (!w.eval("sel66.on")) $('xtSelect66').click();
  await sleep(100);
  w.document.querySelectorAll('#msgs .msg').forEach(function(el){
    if (el.textContent.indexOf('আরেকটি বন্ধুর মেসেজ') >= 0) el.click();
  });
  await sleep(100);
  ck('IB-267 group: non-admin selecting only a member message gets no button', !$('selDelAll756'));
  const sheetP267n = w.__v756.openDelAllSheet();
  await sleep(150);
  const opts267n = w.document.querySelectorAll('.sheetOpt62');
  let allOpt267n = null;
  opts267n.forEach(function(b){ if (b.textContent.indexOf('সবার জন্য মুছুন') >= 0) allOpt267n = b; });
  ck('IB-267 group: non-admin sheet has no delete-for-everyone option', !allOpt267n);
  let cancel267n = null;
  opts267n.forEach(function(b){ if (b.textContent.indexOf('বাতিল') >= 0) cancel267n = b; });
  if (cancel267n) cancel267n.click();
  await sheetP267n; await sleep(100);
  w.eval("sel66.on=false; sel66.set={}; applySelectMarks66();");

  /* ================= IB-268: গ্রুপের সদস্য তালিকা রপ্তানি ================= */
  w.eval("S.grpAdmins66[g756.id]=['" + myKey756 + "']; save();");
  w.eval("openGrpInfo59();"); await sleep(300);
  ck('IB-268: export section exists in group info', !!$('grpExportSec756'));
  ck('IB-268: export button exists', !!$('grpExportBtn756'));
  ck('IB-268: v756 moderator hooks exposed', typeof w.__v755.setMod === 'function' && typeof w.__v756.memberRole === 'function');
  ck('IB-268: admin can make peerA a moderator', w.__v755.setMod(w.eval("g756").id, 'u:peerA', true) === true);
  const txt756 = w.__v756.buildMemberListText(w.eval("g756"));
  ck('IB-268: list has the group name', txt756.indexOf('টেস্ট গ্রুপ ৭৫৬') >= 0);
  ck('IB-268: list has member names', txt756.indexOf('বন্ধু এ') >= 0 && txt756.indexOf('বন্ধু বি') >= 0);
  const myLine756 = txt756.split('\n').filter(function(l){ return l.indexOf('টেস্ট') >= 0 && l.indexOf('—') >= 0; })[0] || '';
  ck('IB-268: list marks me as admin', myLine756.indexOf('অ্যাডমিন') >= 0, myLine756);
  const peerALine756 = txt756.split('\n').filter(function(l){ return l.indexOf('বন্ধু এ') >= 0; })[0] || '';
  ck('IB-268: list marks peerA as moderator', peerALine756.indexOf('মডারেটর') >= 0);
  const peerBLine756 = txt756.split('\n').filter(function(l){ return l.indexOf('বন্ধু বি') >= 0; })[0] || '';
  ck('IB-268: list marks peerB as member', peerBLine756.indexOf('সদস্য') >= 0);
  ck('IB-268: list has @username', txt756.indexOf('@peerA') >= 0 && txt756.indexOf('@peerB') >= 0);
  ck('IB-268: list says phone numbers are not included', txt756.indexOf('ফোন নম্বর অন্তর্ভুক্ত নয়') >= 0);
  ck('IB-268: list has no phone number', txt756.indexOf('01711111111') < 0 && txt756.indexOf('01722222222') < 0);
  /* download path */
  const expP756 = w.__v756.openExportSheet();
  await sleep(150);
  const expOpts756 = w.document.querySelectorAll('.sheetOpt62');
  let fileOpt756 = null, copyOpt756 = null;
  expOpts756.forEach(function(b){ if (b.textContent.indexOf('TXT ফাইল নামান') >= 0) fileOpt756 = b; if (b.textContent.indexOf('তালিকা কপি করুন') >= 0) copyOpt756 = b; });
  ck('IB-268: export sheet offers file download', !!fileOpt756);
  ck('IB-268: export sheet offers copy', !!copyOpt756);
  if (fileOpt756) fileOpt756.click();
  await expP756; await sleep(100);
  ck('IB-268: download recorded with txt filename', !!w.__v756.lastDownload756 && /^callall-members-\d{4}-\d{2}-\d{2}\.txt$/.test(w.__v756.lastDownload756.filename));
  ck('IB-268: downloaded text is the member list', !!w.__v756.lastDownload756 && w.__v756.lastDownload756.text.indexOf('টেস্ট গ্রুপ ৭৫৬') >= 0 && w.__v756.lastDownload756.text.indexOf('মডারেটর') >= 0);
  /* copy path (no clipboard in jsdom -> fallback stores the text) */
  const expP756b = w.__v756.openExportSheet();
  await sleep(150);
  const expOpts756b = w.document.querySelectorAll('.sheetOpt62');
  let copyOpt756b = null;
  expOpts756b.forEach(function(b){ if (b.textContent.indexOf('তালিকা কপি করুন') >= 0) copyOpt756b = b; });
  if (copyOpt756b) copyOpt756b.click();
  await expP756b; await sleep(200);
  ck('IB-268: copy path stores the list text', !!w.__v756.lastCopy756 && w.__v756.lastCopy756.indexOf('টেস্ট গ্রুপ ৭৫৬') >= 0);
  w.document.querySelectorAll('.modal.open').forEach(function(m){ m.classList.remove('open'); });
  w.eval("document.getElementById('grpInfoModal59').classList.remove('open');");

  /* ================= রিগ্রেশন: v755 + v754 ================= */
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
