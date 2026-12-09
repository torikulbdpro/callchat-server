/* v7.34 checks (NEXT_VERSION_SCOPE IB-117 + IB-119 + IB-120 — লুপ লাইন):
 *  IB-117: চলমান গ্রুপ কলে সদস্যকে ডাকা — কলে থাকা অবস্থায় এখনো যোগ
 *         দেয়নি এমন সদস্যকে এক চাপে আবার ডাকা (gcall-invite + PeerJS
 *         কল আবার)। শুধু অনলাইনে থাকা সদস্যকেই ডাকা যায়; একই সদস্যকে
 *         ৩০ সেকেন্ডের মধ্যে আবার ডাকা যায় না। ডাকা মানে রিং/
 *         নোটিফিকেশন — জোর করে যোগ করানো যায় না।
 *  IB-118: সৎ সংশোধন — গ্রুপে যোগ দেওয়ার লিংক আগেই আছে (v6.6:
 *         grpInviteLink66 + checkJoinLink66)। এই টেস্টে শুধু উপস্থিতি
 *         যাচাই করা হয়, নতুন করে বাস্তবায়ন হয়নি।
 *  IB-119: কল লগে খোঁজা — নাম/নম্বর (ইউজারনেম/ফোন) লিখে খোঁজার ঘর;
 *         শুধু এই ডিভাইসের কল লগেই খোঁজে; ফিল্টার আর খোঁজা একসাথে
 *         চলে; খালি ফলে নিজের নোট দেখায়।
 *  IB-120: চ্যাট তালিকার ওপরে "এখন অনলাইনে" সারি — অনলাইনে থাকা
 *         রিয়েল বন্ধুদের অ্যাভাটার সারি (ডেমো নয়); চাপ দিলে চ্যাট
 *         খুলবে, 📞 চাপ দিলে ভয়েস কল যাবে; কেউ অনলাইনে না থাকলে
 *         সারি দেখাবে না।
 * Run: node test-v729feat.js  (from ~/workspace/qa-tools)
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
      const noop = () => {};
      w.__fakeCtx729 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx729; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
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
  ck('v729 hooks exposed', !!w.__v729 && w.__v729.version === '7.29');
  ck('v728 hooks still intact', !!w.__v728 && w.__v728.version === '7.28');
  ck('v727 hooks still intact', !!w.__v727 && w.__v727.version === '7.27');
  ck('v726 hooks still intact', !!w.__v726 && w.__v726.version === '7.26');
  ck('fallback web version bumped to 7.65', w.__v76 && w.__v76.WEB_VER === '7.65', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.65', w.__v77feat && w.__v77feat.WEB_VER === '7.65', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.65', !!(w.__v78reels && w.__v78reels.version === '7.65'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('গ্রুপ কলে সদস্যকে ডাকা যাবে') >= 0 && html.indexOf('কল লগে নাম/নম্বর লিখে খোঁজা যাবে') >= 0 && html.indexOf('এখন অনলাইনে থাকা বন্ধুদের সারি') >= 0);
  ck('IB-118 already exists (v6.6 invite link, not re-implemented)', typeof w.eval('grpInviteLink66') === 'function' && typeof w.eval('checkJoinLink66') === 'function' && html.indexOf('#join=') >= 0);

  const visCallRows = () => Array.from(w.document.querySelectorAll('#callLogList .row')).filter(r => r.style.display !== 'none');
  const rowNames = () => visCallRows().map(r => (r.querySelector('.nm') || {}).textContent || '');

  /* ================= IB-120: এখন অনলাইনে সারি ================= */
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',real:true},false);");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',real:true},true);");
  w.eval("renderChatList();"); await sleep(80);
  ck('IB-120: online row exists with the 2 online real friends', !!$('onlineRow729')
    && w.document.querySelectorAll('#onlineRow729 [data-oc729]').length === 2, 'items=' + w.document.querySelectorAll('#onlineRow729 [data-oc729]').length);
  ck('IB-120: row shows বন্ধু এ, not the offline বন্ধু বি', $('onlineRow729').textContent.indexOf('বন্ধু এ') >= 0 && $('onlineRow729').textContent.indexOf('বন্ধু বি') < 0);
  ck('IB-120: onlineFriends() returns only real + online', (() => { const f = w.__v729.onlineFriends(); return f.length === 2 && f.some(c => c.key === 'u:peerA') && f.some(c => c.key === 'u:peerC') && !f.some(c => c.demo); })(), JSON.stringify(w.__v729.onlineFriends().map(c => c.key)));
  ck('IB-120: every row item has a call button', w.document.querySelectorAll('#onlineRow729 [data-call729]').length === 2);
  // avatar tap opens the chat
  w.eval("document.querySelector('#onlineRow729 [data-oc729=\"u:peerA\"]').click();"); await sleep(80);
  ck('IB-120: tapping an avatar opens that chat', $('chatWin').classList.contains('open') && w.eval("activeChat") === 'u:peerA');
  // call button wires to startCall (spy, no real call)
  w.eval("window.__sc729=null; var __osc729=startCall; startCall=function(k,v){ window.__sc729={k:k,v:v}; };");
  w.eval("document.querySelector('#onlineRow729 [data-call729=\"u:peerC\"]').click();"); await sleep(50);
  ck('IB-120: call button starts a voice call to that friend', !!w.__sc729 && w.__sc729.k === 'u:peerC' && w.__sc729.v === false, JSON.stringify(w.__sc729));
  w.eval("startCall=__osc729;");
  // nobody online -> row disappears
  w.eval("contactByKey('u:peerA').online=false; contactByKey('u:peerC').online=false; renderChatList();"); await sleep(80);
  ck('IB-120: row hides when nobody is online', !$('onlineRow729'));
  w.eval("contactByKey('u:peerA').online=true; contactByKey('u:peerC').online=true; renderChatList();"); await sleep(80);
  ck('IB-120: row comes back when friends are online again', !!$('onlineRow729'));

  /* ================= IB-119: কল লগে খোঁজা ================= */
  const NOW = Date.now();
  w.eval("upsertContact({key:'u:rahim',name:'রহিম উদ্দিন',username:'rahim_01',phone:'01711111111',real:true},false);");
  w.eval("upsertContact({key:'u:karim',name:'করিম',username:'karim',phone:'01822222222',real:true},false);");
  w.eval("upsertContact({key:'u:salma',name:'সালমা',username:'salma',phone:'01933333333',real:true},false);");
  w.eval("S.callLog=["
    + "{name:'রহিম উদ্দিন',dir:'missed',kind:'voice',ts:" + NOW + ",key:'u:rahim',video:false},"
    + "{name:'করিম',dir:'out',kind:'voice',ts:" + (NOW - 1000) + ",key:'u:karim',video:false},"
    + "{name:'সালমা',dir:'in',kind:'video',ts:" + (NOW - 2000) + ",key:'u:salma',video:true}]; save(); renderCallLog();"); await sleep(120);
  ck('IB-119: search box exists above the call log', !!$('callSearchIn729'));
  ck('IB-119: 3 log rows render with no query', visCallRows().length === 3, 'rows=' + visCallRows().length);
  w.__v729.setCallSearch('রহিম');
  ck('IB-119: searching by name shows only that row', visCallRows().length === 1 && rowNames()[0].indexOf('রহিম') >= 0, JSON.stringify(rowNames()));
  w.__v729.setCallSearch('017111');
  ck('IB-119: searching by phone digits matches the contact', visCallRows().length === 1 && rowNames()[0].indexOf('রহিম') >= 0, JSON.stringify(rowNames()));
  w.__v729.setCallSearch('rahim_01');
  ck('IB-119: searching by username matches the contact', visCallRows().length === 1 && rowNames()[0].indexOf('রহিম') >= 0, JSON.stringify(rowNames()));
  w.__v729.setCallSearch('করিম');
  ck('IB-119: searching করিম shows only করিম', visCallRows().length === 1 && rowNames()[0].indexOf('করিম') >= 0, JSON.stringify(rowNames()));
  w.__v729.setCallSearch('নেই এমন নাম');
  ck('IB-119: no match hides all rows and shows the empty note', visCallRows().length === 0 && !!$('callSearchEmpty729') && $('callSearchEmpty729').style.display !== 'none');
  w.__v729.setCallSearch('');
  ck('IB-119: clearing the query shows all rows again', visCallRows().length === 3);
  // real input event wiring
  $('callSearchIn729').value = 'সালমা';
  $('callSearchIn729').dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(50);
  ck('IB-119: typing in the box filters live', visCallRows().length === 1 && rowNames()[0].indexOf('সালমা') >= 0, JSON.stringify(rowNames()));
  // filter + search compose
  w.eval("document.querySelector('#callFilter79 [data-f79=\"missed\"]').click();"); await sleep(50);
  ck('IB-119: filter missed + search সালমা (not missed) shows none', visCallRows().length === 0, JSON.stringify(rowNames()));
  w.__v729.setCallSearch('রহিম');
  ck('IB-119: filter missed + search রহিম (missed) shows one', visCallRows().length === 1 && rowNames()[0].indexOf('রহিম') >= 0, JSON.stringify(rowNames()));
  w.eval("document.querySelector('#callFilter79 [data-f79=\"all\"]').click();"); await sleep(50);
  w.__v729.setCallSearch('');
  ck('IB-119: filter back to all + cleared query restores 3 rows', visCallRows().length === 3, 'rows=' + visCallRows().length);
  ck('IB-119: callSearchMatch refuses bad input safely', w.__v729.callSearchMatch(null, 'x') === false && w.__v729.callSearchMatch({ name: 'করিম' }, '') === true);

  /* ================= IB-117: চলমান গ্রুপ কলে সদস্যকে ডাকা ================= */
  const myK = w.eval("myKey()");
  w.eval("S.groups.push({id:'g729',name:'টেস্ট গ্রুপ',members:["
    + "{key:'" + myK + "',name:'টেস্ট'},"
    + "{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:peerC',name:'বন্ধু সি'},"
    + "{key:'u:peerD',name:'বন্ধু ডি'},{key:'u:peerE',name:'বন্ধু ই'}]}); save();");
  w.eval("upsertContact({key:'u:peerD',name:'বন্ধু ডি',username:'peerD',real:true},true);");
  w.eval("upsertContact({key:'u:peerE',name:'বন্ধু ই',username:'peerE',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',real:true},true);");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',real:true},false);");
  w.eval("callCtx={kind:'group',title:'টেস্ট গ্রুপ',video:false,peers:{},room:'room-g729'};");
  w.eval("gcall={room:'room-g729',members:S.groups.find(function(g){return g.id==='g729';}).members};");
  w.eval("localStream={getTracks:function(){return [];},getAudioTracks:function(){return [];},getVideoTracks:function(){return [];}};");
  await sleep(50);
  ck('IB-117: group call info reads room + members', (() => { const i = w.__v729.groupCallInfo(); return !!i && i.room === 'room-g729' && i.gid === 'g729' && i.members.length === 6; })());
  // peerA joined via answered peer, peerB joined via tile
  w.eval("callCtx.peers['u:peerA']={_answered:true,on:function(){},close:function(){}};");
  w.eval("addTile('u:peerB','বন্ধু বি',localStream,false);");
  ck('IB-117: notJoinedMembers excludes me, the answered peer and the tiled peer', (() => { const k = w.__v729.notJoinedMembers().map(m => m.key); return k.length === 3 && k.indexOf('u:peerC') >= 0 && k.indexOf('u:peerD') >= 0 && k.indexOf('u:peerE') >= 0; })(), JSON.stringify(w.__v729.notJoinedMembers().map(m => m.key)));
  ck('IB-117: inviting an offline member refuses', w.__v729.inviteToCall('u:peerC') === false && $('toast').textContent.indexOf('অফলাইনে') >= 0);
  ck('IB-117: inviting a non-member refuses', w.__v729.inviteToCall('u:unknown') === false);
  ck('IB-117: inviting an online member succeeds', w.__v729.inviteToCall('u:peerD') === true && $('toast').textContent.indexOf('ডাকা হচ্ছে') >= 0);
  ck('IB-117: invite sends a gcall-invite to the member', (() => { const q = w.eval("pending['u:peerD']") || []; return q.some(p => p && p.type === 'gcall-invite' && p.room === 'room-g729' && p.gid === 'g729'); })());
  ck('IB-117: invite places a peer call for the member', !!w.eval("callCtx.peers['u:peerD']"));
  ck('IB-117: re-inviting within 30s is refused (cooldown)', w.__v729.inviteToCall('u:peerD') === false && $('toast').textContent.indexOf('একটু আগে ডাকা হয়েছে') >= 0);
  // invite button visibility follows the call screen
  w.eval("openCallScreen('👨‍👩‍👧‍👦 টেস্ট গ্রুপ',false);"); await sleep(50);
  ck('IB-117: invite button shows on a group call screen', !!$('inviteBtn729') && $('inviteBtn729').style.display !== 'none');
  w.eval("callCtx={kind:'single',title:'একা',video:false,peers:{}}; gcall=null; openCallScreen('একা',false);"); await sleep(50);
  ck('IB-117: invite button hides on a 1-1 call screen', !!$('inviteBtn729') && $('inviteBtn729').style.display === 'none');
  // restore group call for the sheet test
  w.eval("callCtx={kind:'group',title:'টেস্ট গ্রুপ',video:false,peers:{},room:'room-g729'};");
  w.eval("gcall={room:'room-g729',members:S.groups.find(function(g){return g.id==='g729';}).members};");
  w.eval("openCallScreen('👨‍👩‍👧‍👦 টেস্ট গ্রুপ',false);"); await sleep(50);
  ck('IB-117: sheet opens with not-yet-joined members', w.__v729.openInviteSheet() === true && !!$('invSheet729') && $('invSheet729').textContent.indexOf('বন্ধু ডি') >= 0);
  ck('IB-117: sheet states the honest limit (no forced joining)', $('invSheet729').textContent.indexOf('জোর করে কলে যোগ করানো যায় না') >= 0);
  ck('IB-117: offline member row is disabled in the sheet', (() => { const b = w.document.querySelector('#invSheet729 [data-inv729="u:peerC"]'); return !!b && b.disabled === true; })());
  w.eval("document.querySelector('#invSheet729 [data-inv729=\"u:peerE\"]').click();"); await sleep(50);
  ck('IB-117: sheet invite button rings that member', (() => { const q = w.eval("pending['u:peerE']") || []; return q.some(p => p && p.type === 'gcall-invite' && p.room === 'room-g729'); })());
  // end of call -> button hides, sheet refuses without a group call
  w.eval("document.getElementById('invSheet729').remove();");
  w.eval("endCallUI();"); await sleep(50);
  ck('IB-117: invite button hides after the call ends', !!$('inviteBtn729') && $('inviteBtn729').style.display === 'none');
  ck('IB-117: sheet refuses with no group call', w.__v729.openInviteSheet() === false && !$('invSheet729'));
  ck('IB-117: invite refuses with no group call', w.__v729.inviteToCall('u:peerD') === false);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
