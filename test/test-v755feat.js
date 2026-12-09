/* v7.66 checks (NEXT_VERSION_SCOPE IB-264 + IB-266 — লুপ লাইন):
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.66', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.66', w.__v76 && w.__v76.WEB_VER === '7.66', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.66', w.__v77feat && w.__v77feat.WEB_VER === '7.66', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.66', !!(w.__v78reels && w.__v78reels.version === '7.66'));
  ck('v753 hooks still intact at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('v754 hooks exposed at load', !!w.__v754 && w.__v754.version === '7.54');
  ck('v755 hooks exposed at load', !!w.__v755 && w.__v755.version === '7.55');
  ck('WHATS_NEW77 mentions video filter + moderator', html.indexOf('রঙের ফিল্টার') >= 0 && html.indexOf('মডারেটর') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-264: ভিডিও কলে নিজের ছবিতে রঙের ফিল্টার ================= */
  ck('IB-264: v755 hooks exposed', !!w.__v755 && w.__v755.version === '7.55');
  ck('IB-264: default filter is normal', w.__v755.getVideoFilter() === 'normal');
  ck('IB-264: filter button exists in call buttons', !!$('vfBtn755'));
  ck('IB-264: filter style element injected', !!w.document.getElementById('vfStyle755'));
  /* start a real (non-demo) video call: peer wait-loop is mandatory */
  for (let i = 0; i < 30 && !w.eval("peerReady"); i++) await sleep(100);
  ck('IB-264: peer comes up in jsdom', w.eval("peerReady") === true);
  w.eval("startCall('u:peerA', true);"); await sleep(400);
  ck('IB-264: self tile video exists in video call', !!w.document.querySelector('#tileGrid .tile.me video'));
  ck('IB-264: setting warm filter works', w.__v755.setVideoFilter('warm') === true && w.__v755.getVideoFilter() === 'warm');
  ck('IB-264: warm class applied to call screen', $('callScr').classList.contains('vf755-warm'));
  ck('IB-264: choice is remembered in settings', w.eval("S.settings.videoFilter755") === 'warm');
  ck('IB-264: switching to bw replaces the class', w.__v755.setVideoFilter('bw') === true && $('callScr').classList.contains('vf755-bw') && !$('callScr').classList.contains('vf755-warm'));
  ck('IB-264: button label follows the filter', $('vfBtn755').textContent.indexOf('সাদা-কালো') >= 0);
  ck('IB-264: bad filter is refused', w.__v755.setVideoFilter('nope') === false && w.__v755.getVideoFilter() === 'bw');
  /* sheet flow: pick "ঠান্ডা" from the sheet */
  const sheetP264 = w.__v755.openVideoFilterSheet();
  await sleep(150);
  const opts264 = w.document.querySelectorAll('.sheetOpt62');
  ck('IB-264: filter sheet shows five options', opts264.length === 5);
  let coolBtn264 = null; opts264.forEach(function(b){ if(b.textContent.indexOf('ঠান্ডা') >= 0) coolBtn264 = b; });
  ck('IB-264: sheet has the cool option', !!coolBtn264);
  if (coolBtn264) coolBtn264.click();
  await sheetP264; await sleep(50);
  ck('IB-264: picking from the sheet applies the filter', w.__v755.getVideoFilter() === 'cool' && $('callScr').classList.contains('vf755-cool'));
  ck('IB-264: back to normal clears the class', w.__v755.setVideoFilter('normal', true) === true && !$('callScr').className.match(/vf755-/));
  w.eval("endCallUI();"); await sleep(100);
  ck('IB-264: call ended cleanly', w.eval("!callCtx") === true);

  /* ================= IB-266: গ্রুপে মডারেটর ভূমিকা ================= */
  const myKey755 = w.eval("myKey()");
  w.eval("var g755=createGroup('টেস্ট গ্রুপ ৭৫৫',['u:peerA','u:peerB']);");
  w.eval("openGroup(g755.id);"); await sleep(200);
  ck('IB-266: v755 moderator hooks exposed', typeof w.__v755.grpMods === 'function' && typeof w.__v755.setMod === 'function' && typeof w.__v755.deleteGroupMsg === 'function');
  ck('IB-266: no moderators at first', w.eval("window.__v755.grpMods(g755).length") === 0);
  ck('IB-266: peerA is not a moderator yet', w.eval("window.__v755.isGrpMod(g755,'u:peerA')") === false);
  /* non-admin cannot make a moderator: hand admin to peerA */
  w.eval("S.grpAdmins66[g755.id]=['u:peerA']; save();");
  ck('IB-266: non-admin cannot make a moderator', w.__v755.setMod(w.eval("g755").id, 'u:peerB', true) === false && w.eval("window.__v755.grpMods(g755).length") === 0);
  w.eval("S.grpAdmins66[g755.id]=['" + myKey755 + "']; save();");
  /* admin makes peerA a moderator */
  ck('IB-266: admin can make a moderator', w.__v755.setMod(w.eval("g755").id, 'u:peerA', true) === true);
  ck('IB-266: peerA is now a moderator', w.eval("window.__v755.isGrpMod(g755,'u:peerA')") === true);
  ck('IB-266: duplicate make is refused', w.__v755.setMod(w.eval("g755").id, 'u:peerA', true) === false);
  ck('IB-266: unknown member cannot be made moderator', w.__v755.setMod(w.eval("g755").id, 'u:nobody', true) === false);
  ck('IB-266: self cannot be made moderator', w.__v755.setMod(w.eval("g755").id, myKey755, true) === false);
  /* broadcast: the gadmin66 payload carries the mods list */
  const pendA755 = w.eval("pending['u:peerA']") || [];
  const lastMod755 = Array.isArray(pendA755) ? pendA755.filter(function(p){ return p && p.type === 'gadmin66' && p.mods; }).pop() : null;
  ck('IB-266: moderator change is broadcast with the mods list', !!lastMod755 && lastMod755.mods.indexOf('u:peerA') >= 0);
  /* group info sheet: badge + section + make-moderator picker */
  w.eval("openGrpInfo59();"); await sleep(300);
  ck('IB-266: moderator section exists in group info', !!$('grpModSec755'));
  ck('IB-266: section lists the moderator', !!$('grpModSec755') && $('grpModSec755').textContent.indexOf('বন্ধু এ') >= 0);
  ck('IB-266: member row shows the moderator badge', !!w.document.querySelector('[data-modbadge755]'));
  const mkBtn755 = $('grpMakeMod755');
  ck('IB-266: make-moderator button exists for admin', !!mkBtn755);
  if (mkBtn755) { mkBtn755.click(); await sleep(150); }
  const modOpts755 = w.document.querySelectorAll('.sheetOpt62');
  let peerBBtn755 = null; modOpts755.forEach(function(b){ if(b.textContent.indexOf('বন্ধু বি') >= 0) peerBBtn755 = b; });
  ck('IB-266: moderator picker lists the other member', !!peerBBtn755);
  if (peerBBtn755) peerBBtn755.click();
  await sleep(200);
  ck('IB-266: picking from the sheet makes a moderator', w.eval("window.__v755.isGrpMod(g755,'u:peerB')") === true);
  w.eval("document.getElementById('grpInfoModal59').classList.remove('open');");
  /* moderator add-member: me becomes moderator (not first member), peerA admin */
  w.eval("g755.members=[g755.members[1],g755.members[0]].concat(g755.members.slice(2)); save();");
  w.eval("S.grpAdmins66[g755.id]=['u:peerA']; S.grpMods755[g755.id]=['" + myKey755 + "']; save();");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true});");
  ck('IB-266: add-member button exists', !!$('addMemberBtn710'));
  $('addMemberBtn710').click(); await sleep(250);
  const addOpts755 = w.document.querySelectorAll('.sheetOpt62');
  let peerCBtn755 = null; addOpts755.forEach(function(b){ if(b.textContent.indexOf('বন্ধু সি') >= 0) peerCBtn755 = b; });
  ck('IB-266: moderator sees the add-member sheet', !!peerCBtn755);
  if (peerCBtn755) peerCBtn755.click();
  await sleep(300);
  ck('IB-266: moderator added the member', w.eval("g755.members.some(function(m){return m.key==='u:peerC';})") === true);
  /* moderator deletes a member message */
  w.eval("pushMsg('grp:'+g755.id,{from:'them',kind:'text',text:'মুছতে হবে এই মেসেজ',ts:Date.now(),who:'বন্ধু বি'});");
  const midDel755 = w.eval("S.chats['grp:'+g755.id][S.chats['grp:'+g755.id].length-1].id");
  ck('IB-266: moderator can delete a member message', w.__v755.deleteGroupMsg(w.eval("g755").id, midDel755) === true);
  ck('IB-266: deleted message is marked', w.eval("S.chats['grp:'+g755.id].filter(function(m){return m.id==='" + midDel755 + "';})[0].deleted") === true);
  ck('IB-266: deleting it again is refused', w.__v755.deleteGroupMsg(w.eval("g755").id, midDel755) === false);
  const pendB755 = w.eval("pending['u:peerB']") || [];
  const lastDel755 = Array.isArray(pendB755) ? pendB755.filter(function(p){ return p && p.type === 'gmsgdel755'; }).pop() : null;
  ck('IB-266: delete is broadcast to members', !!lastDel755 && lastDel755.mid === midDel755);
  /* plain member cannot delete */
  w.eval("S.grpMods755[g755.id]=[]; save();");
  w.eval("pushMsg('grp:'+g755.id,{from:'them',kind:'text',text:'থাকবে এই মেসেজ',ts:Date.now(),who:'বন্ধু বি'});");
  const midKeep755 = w.eval("S.chats['grp:'+g755.id][S.chats['grp:'+g755.id].length-1].id");
  ck('IB-266: plain member cannot delete', w.__v755.deleteGroupMsg(w.eval("g755").id, midKeep755) === false);
  ck('IB-266: message stays when delete is refused', w.eval("S.chats['grp:'+g755.id].filter(function(m){return m.id==='" + midKeep755 + "';})[0].deleted") !== true);
  /* admin can delete too */
  w.eval("S.grpAdmins66[g755.id]=['" + myKey755 + "']; save();");
  ck('IB-266: admin can delete a member message', w.__v755.deleteGroupMsg(w.eval("g755").id, midKeep755) === true);
  /* incoming delete: from a moderator applies, from a plain member is ignored */
  w.eval("S.grpMods755[g755.id]=['u:peerB']; save();");
  w.eval("pushMsg('grp:'+g755.id,{from:'them',kind:'text',text:'দূর থেকে মুছবে',ts:Date.now(),who:'বন্ধু এ'});");
  const midIn755 = w.eval("S.chats['grp:'+g755.id][S.chats['grp:'+g755.id].length-1].id");
  w.eval("handleData('u:peerB',{type:'gmsgdel755',gid:g755.id,mid:'" + midIn755 + "',from:{key:'u:peerB',name:'বন্ধু বি'}});");
  ck('IB-266: incoming delete from a moderator applies', w.eval("S.chats['grp:'+g755.id].filter(function(m){return m.id==='" + midIn755 + "';})[0].deleted") === true);
  w.eval("pushMsg('grp:'+g755.id,{from:'them',kind:'text',text:'দূর থেকে মুছবে না',ts:Date.now(),who:'বন্ধু এ'});");
  const midIn2_755 = w.eval("S.chats['grp:'+g755.id][S.chats['grp:'+g755.id].length-1].id");
  w.eval("handleData('u:peerC',{type:'gmsgdel755',gid:g755.id,mid:'" + midIn2_755 + "',from:{key:'u:peerC',name:'বন্ধু সি'}});");
  ck('IB-266: incoming delete from a plain member is ignored', w.eval("S.chats['grp:'+g755.id].filter(function(m){return m.id==='" + midIn2_755 + "';})[0].deleted") !== true);
  /* removal: non-admin refused, admin works */
  ck('IB-266: non-admin cannot remove a moderator', (function(){ w.eval("S.grpAdmins66[g755.id]=['u:peerA']; save();"); return w.__v755.setMod(w.eval("g755").id, 'u:peerB', false); })() === false);
  w.eval("S.grpAdmins66[g755.id]=['" + myKey755 + "']; save();");
  ck('IB-266: admin can remove a moderator', w.__v755.setMod(w.eval("g755").id, 'u:peerB', false) === true && w.eval("window.__v755.grpMods(g755).length") === 0);
  /* incoming gadmin66 with mods applies the list */
  w.eval("handleData('u:peerA',{type:'gadmin66',gid:g755.id,members:g755.members,admins:['u:peerA'],adminOnly:false,mods:['u:peerB'],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  ck('IB-266: incoming admin sync applies the mods list', w.eval("window.__v755.grpMods(g755)").indexOf('u:peerB') >= 0);

  /* ================= রিগ্রেশন: v754 ================= */
  ck('regression: v754 hooks still intact', !!w.__v754 && w.__v754.version === '7.54');
  ck('regression: v754 spam report still works', w.__v754.reportSpam('u:peerA', 'স্প্যাম/বিজ্ঞাপন', false) === true && w.__v754.spamReports().length === 1);
  w.__v754.removeReport('u:peerA');
  ck('regression: v754 birthday countdown hooks still intact', typeof w.__v754.daysToBday === 'function' && typeof w.__v754.bdayCountdowns === 'function');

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
