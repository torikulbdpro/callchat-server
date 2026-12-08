/* v7.34 checks (NEXT_VERSION_SCOPE IB-123 + IB-124 — লুপ লাইন):
 *  IB-123: কলে থাকা অবস্থায় মেসেজ পাঠানো — কল স্ক্রিনে 💬 বোতাম;
 *         শিটে মেসেজ লিখে পাঠানো যাবে, কল চলতেই থাকবে, মেসেজ চ্যাটে
 *         জমা হবে। কলের সময় পাঠানো/আসা মেসেজ শিটের তালিকায় দেখাবে।
 *  IB-124: গ্রুপে যোগ দিতে অ্যাডমিনের অনুমোদন — গ্রুপ তথ্য শিটে
 *         অ্যাডমিনের সুইচ (ডিফল্ট বন্ধ)। চালু থাকলে লিংক দিয়ে সরাসরি
 *         ঢোকা যাবে না — অনুরোধ অ্যাডমিনের কাছে যাবে, অনুমোদন দিলে
 *         তবেই সদস্য হবে। অনুরোধের তালিকা গ্রুপ তথ্য শিটেই দেখা ও
 *         অনুমোদন/বাতিল করা যাবে।
 * Run: node test-v731feat.js  (from ~/workspace/qa-tools)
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
  ck('v731 hooks exposed', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('v729 hooks still intact', !!w.__v729 && w.__v729.version === '7.29');
  ck('v728 hooks still intact', !!w.__v728 && w.__v728.version === '7.28');
  ck('fallback web version bumped to 7.52', w.__v76 && w.__v76.WEB_VER === '7.52', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.52', w.__v77feat && w.__v77feat.WEB_VER === '7.52', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.52', !!(w.__v78reels && w.__v78reels.version === '7.52'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('কলে থাকা অবস্থায় মেসেজ পাঠানো যাবে') >= 0 && html.indexOf('গ্রুপে যোগ দিতে অ্যাডমিনের অনুমোদন') >= 0);

  // sendTo capture (IB-124 packet checks)
  w.eval("window.__sent731=[]; var __ost731=sendTo; sendTo=function(k,p){ window.__sent731.push({k:k,p:p}); return true; };");
  const sent731 = () => w.__sent731;
  const myKey731 = w.eval("myKey()");

  /* ================= IB-123: কলে থাকা অবস্থায় মেসেজ ================= */
  ck('IB-123: no call -> no target, send refuses', w.__v731.callTarget() === null && w.__v731.sendInCallMsg('হ্যালো') === false);
  ck('IB-123: empty text refuses', w.__v731.sendInCallMsg('   ') === false);
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("S.groups.push({id:'g731',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); save();");
  // fake a 1-1 call with peerA
  w.eval("callCtx={kind:'single',title:'বন্ধু এ',video:false,peers:{'u:peerA':{close:function(){}}}}; openCallScreen('বন্ধু এ',false);"); await sleep(80);
  ck('IB-123: call target resolves the peer', (() => { const t = w.__v731.callTarget(); return !!t && t.kind === 'single' && t.key === 'u:peerA' && t.name === 'বন্ধু এ'; })(), JSON.stringify(w.__v731.callTarget()));
  ck('IB-123: in-call message button appears during a call', !!$('inCallMsgBtn731') && $('inCallMsgBtn731').style.display !== 'none');
  ck('IB-123: message sheet opens with input + honest note', w.__v731.openInCallMsg() === true && !!$('icSheet731') && !!$('icIn731') && !!$('icSend731') && $('icSheet731').textContent.indexOf('চ্যাটে জমা হবে') >= 0 && $('icSheet731').textContent.indexOf('অফলাইনে থাকলে মেসেজ পৌঁছাবে না') >= 0);
  ck('IB-123: empty call log in the sheet at first', $('icList731').textContent.indexOf('এখনো কোনো মেসেজ পাঠানো হয়নি') >= 0);
  $('icIn731').value = 'হ্যালো, শুনছি';
  w.eval("document.getElementById('icSend731').click();"); await sleep(80);
  ck('IB-123: sent message lands in the chat', (() => { const arr = w.eval("S.chats['u:peerA']||[]"); return arr.length === 1 && arr[0].text === 'হ্যালো, শুনছি' && arr[0].from === 'me'; })(), JSON.stringify(w.eval("S.chats['u:peerA']||[]")));
  ck('IB-123: sent message is tracked in the call list', w.__v731.inCallMsgs().length === 1 && w.__v731.inCallMsgs()[0].dir === 'me' && $('icList731').textContent.indexOf('হ্যালো, শুনছি') >= 0);
  ck('IB-123: single-call message goes out as type msg', sent731().some(s => s.k === 'u:peerA' && s.p && s.p.type === 'msg' && s.p.text === 'হ্যালো, শুনছি'));
  // incoming message during the call
  w.eval("handleData('u:peerA',{type:'msg',kind:'text',text:'হাই, আমিও শুনছি',ts:Date.now(),from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-123: incoming message during the call joins the list', w.__v731.inCallMsgs().length === 2 && w.__v731.inCallMsgs()[1].dir === 'them' && w.__v731.inCallMsgs()[1].text === 'হাই, আমিও শুনছি' && $('icList731').textContent.indexOf('হাই, আমিও শুনছি') >= 0);
  ck('IB-123: incoming message also lands in the chat', (() => { const arr = w.eval("S.chats['u:peerA']||[]"); return arr.length === 2 && arr[1].from === 'them'; })());
  // demo call: peers empty, target resolves by title
  w.eval("callCtx={kind:'single',title:'রাফি',video:false,peers:{}};");
  ck('IB-123: demo call target resolves by title', (() => { const t = w.__v731.callTarget(); return !!t && t.kind === 'single' && t.key === 'demo:rafi'; })(), JSON.stringify(w.__v731.callTarget()));
  // group call
  w.eval("callCtx={kind:'group',title:'টেস্ট গ্রুপ',video:false,peers:{},room:'room-g731'}; openCallScreen('টেস্ট গ্রুপ',false);"); await sleep(80);
  ck('IB-123: group call target resolves the group', (() => { const t = w.__v731.callTarget(); return !!t && t.kind === 'group' && t.g.id === 'g731'; })());
  ck('IB-123: message button stays visible on a group call', !!$('inCallMsgBtn731') && $('inCallMsgBtn731').style.display !== 'none');
  ck('IB-123: group in-call message lands in the group chat', w.__v731.sendInCallMsg('গ্রুপে হ্যালো') === true && (() => { const arr = w.eval("S.chats['grp:g731']||[]"); return arr.length === 1 && arr[0].text === 'গ্রুপে হ্যালো' && arr[0].who === 'টেস্ট'; })());
  ck('IB-123: group message goes out as type gmsg', sent731().some(s => s.k === 'u:peerA' && s.p && s.p.type === 'gmsg' && s.p.msg && s.p.msg.text === 'গ্রুপে হ্যালো'));
  // incoming group message during the group call
  w.eval("handleData('u:peerA',{type:'gmsg',group:{id:'g731',name:'টেস্ট গ্রুপ',members:[]},msg:{kind:'text',text:'গ্রুপ থেকে উত্তর',ts:Date.now(),who:'বন্ধু এ'},from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-123: incoming group message joins the call list', w.__v731.inCallMsgs().some(m => m.dir === 'them' && m.text === 'গ্রুপ থেকে উত্তর'));
  // end call -> button hides, list clears, sheet closes
  w.eval("endCallUI();"); await sleep(80);
  ck('IB-123: call end hides the button and clears the call list', !!$('inCallMsgBtn731') && $('inCallMsgBtn731').style.display === 'none' && w.__v731.inCallMsgs().length === 0 && !$('icSheet731'));
  ck('IB-123: after call end there is no target again', w.__v731.callTarget() === null);
  w.eval("sendTo=__ost731;");

  /* ================= IB-124: গ্রুপে যোগ দিতে অনুমোদন ================= */
  const g731 = () => w.eval("groupById('g731')");
  ck('IB-124: approval is off by default', w.__v731.joinApprovalOn(g731()) === false);
  // non-admin cannot toggle: group where someone else is first member
  w.eval("S.groups.push({id:'g731b',name:'গ্রুপ বি',members:[{key:'u:peerA',name:'বন্ধু এ'},{key:myKey(),name:'টেস্ট'}]}); save();");
  const g731b = () => w.eval("groupById('g731b')");
  ck('IB-124: non-admin cannot turn approval on', w.__v731.setJoinApproval(g731b(), true) === false && w.__v731.joinApprovalOn(g731b()) === false);
  ck('IB-124: admin can turn approval on', w.__v731.setJoinApproval(g731(), true) === true && w.__v731.joinApprovalOn(g731()) === true);
  // group info sheet shows the approval section + toggle (admin view)
  w.eval("openGroup('g731'); openGrpInfo59();"); await sleep(250);
  ck('IB-124: group info shows the approval section', !!$('joinApprSec731') && $('joinApprSec731').textContent.indexOf('যোগ দিতে অনুমোদন') >= 0);
  ck('IB-124: section states the honest limits', $('joinApprSec731').textContent.indexOf('দুজনেই অনলাইনে থাকলে অনুরোধ পৌঁছায়') >= 0 && $('joinApprSec731').textContent.indexOf('অ্যাডমিন নিজে') >= 0);
  ck('IB-124: toggle shows approval is on', !!$('joinApprTgl731') && $('joinApprTgl731').textContent.indexOf('অনুমোদন চালু আছে') >= 0);
  ck('IB-124: pending list is empty at first', $('joinApprSec731').textContent.indexOf('কোনো অনুরোধ জমা নেই') >= 0);
  // toggle button click turns it off and back on
  w.eval("document.getElementById('joinApprTgl731').click();"); await sleep(80);
  ck('IB-124: toggle button turns approval off', w.__v731.joinApprovalOn(g731()) === false);
  w.eval("document.getElementById('joinApprTgl731').click();"); await sleep(80);
  ck('IB-124: toggle button turns approval back on', w.__v731.joinApprovalOn(g731()) === true);
  // pending request store + dedupe
  ck('IB-124: storing a join request works', w.__v731.storeJoinReq('g731', 'u:peerA', 'বন্ধু এ') === true && w.__v731.pendingReqs('g731').length === 1);
  ck('IB-124: duplicate request is not stored twice', w.__v731.storeJoinReq('g731', 'u:peerA', 'বন্ধু এ') === false && w.__v731.pendingReqs('g731').length === 1);
  // approve flow (with sendTo capture)
  w.eval("window.__sent731=[]; var __ost731b=sendTo; sendTo=function(k,p){ window.__sent731.push({k:k,p:p}); return true; };");
  ck('IB-124: approve adds the member and clears the request', w.__v731.approveJoinReq('g731', 'u:peerA') === true && g731().members.some(m => m.key === 'u:peerA') && w.__v731.pendingReqs('g731').length === 0);
  ck('IB-124: approve sends joinans ok:true + group packet to the requester', sent731().some(s => s.k === 'u:peerA' && s.p && s.p.type === 'joinans731' && s.p.ok === true) && sent731().some(s => s.k === 'u:peerA' && s.p && s.p.type === 'group' && s.p.group && s.p.group.id === 'g731'));
  ck('IB-124: approve of an unknown request refuses', w.__v731.approveJoinReq('g731', 'u:nobody') === false);
  // decline flow
  w.__v731.storeJoinReq('g731', 'u:peerB', 'বন্ধু বি');
  ck('IB-124: decline clears the request without adding the member', w.__v731.declineJoinReq('g731', 'u:peerB') === true && !g731().members.some(m => m.key === 'u:peerB') && w.__v731.pendingReqs('g731').length === 0);
  ck('IB-124: decline sends joinans ok:false to the requester', sent731().some(s => s.k === 'u:peerB' && s.p && s.p.type === 'joinans731' && s.p.ok === false));
  ck('IB-124: decline of an unknown request refuses', w.__v731.declineJoinReq('g731', 'u:nobody') === false);
  // receiver-side guard: gjoin66 with approval ON becomes a pending request, not a join
  w.eval("handleData('u:peerC',{type:'gjoin66',gid:'g731',from:{key:'u:peerC',name:'বন্ধু সি'}});"); await sleep(80);
  ck('IB-124: link-join with approval ON does not add the member', !g731().members.some(m => m.key === 'u:peerC') && w.__v731.pendingReqs('g731').some(r => r.key === 'u:peerC'));
  ck('IB-124: guard answers the joiner with pending:true', sent731().some(s => s.k === 'u:peerC' && s.p && s.p.type === 'joinans731' && s.p.pending === true));
  // requester side: pending answer drops the locally-joined group
  w.eval("S.groups.push({id:'g731x',name:'অন্য গ্রুপ',members:[{key:'u:peerA',name:'বন্ধু এ'}]}); save();");
  w.eval("handleData('u:peerA',{type:'joinans731',gid:'g731x',ok:false,pending:true,from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-124: pending answer drops the local group copy', !w.eval("groupById('g731x')") && $('toast').textContent.indexOf('অনুমোদনের অনুরোধ পাঠানো হয়েছে') >= 0);
  // requester side: approval answer re-adds the group
  w.eval("handleData('u:peerA',{type:'joinans731',gid:'g731x',ok:true,group:{id:'g731x',name:'অন্য গ্রুপ',members:[{key:'u:peerA',name:'বন্ধু এ'},{key:myKey(),name:'টেস্ট'}]},from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-124: approval answer adds the group back', !!w.eval("groupById('g731x')") && w.eval("groupById('g731x')").members.length === 2);
  // requester side: decline answer drops the group
  w.eval("handleData('u:peerA',{type:'joinans731',gid:'g731x',ok:false,from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-124: decline answer drops the local group copy', !w.eval("groupById('g731x')") && $('toast').textContent.indexOf('অনুমোদন দেওয়া হয়নি') >= 0);
  // joinreq731: admin receives -> stores; non-admin forwards to the admin
  w.eval("handleData('u:peerB',{type:'joinreq731',gid:'g731',name:'টেস্ট গ্রুপ',from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(80);
  ck('IB-124: join request to the admin is stored', w.__v731.pendingReqs('g731').some(r => r.key === 'u:peerB'));
  w.eval("window.__sent731=[];");
  w.eval("handleData('u:peerC',{type:'joinreq731',gid:'g731b',name:'গ্রুপ বি',from:{key:'u:peerC',name:'বন্ধু সি'}});"); await sleep(80);
  ck('IB-124: join request to a non-admin is forwarded to the admin', sent731().some(s => s.k === 'u:peerA' && s.p && s.p.type === 'joinreq731' && s.p.from && s.p.from.key === 'u:peerC'));
  // gadmin66 broadcast syncs the approval flag
  w.eval("handleData('u:peerA',{type:'gadmin66',gid:'g731b',joinApproval731:true,from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(80);
  ck('IB-124: gadmin66 broadcast syncs the approval flag', w.__v731.joinApprovalOn(g731b()) === true);
  // approval OFF again -> direct link-join works as before
  w.__v731.setJoinApproval(g731(), false);
  w.eval("handleData('u:peerD',{type:'gjoin66',gid:'g731',from:{key:'u:peerD',name:'বন্ধু ডি'}});"); await sleep(80);
  ck('IB-124: approval OFF keeps the old direct link-join', g731().members.some(m => m.key === 'u:peerD') && !w.__v731.pendingReqs('g731').some(r => r.key === 'u:peerD'));
  w.eval("sendTo=__ost731b;");

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v730 auto-download default still always', w.__v730.getAutoDownload() === 'always' && w.__v730.missedRemOptions().length === 3);
  ck('regression: v729 call search box still builds', (() => { w.eval("renderCallLog();"); return !!$('callSearchIn729'); })());
  ck('regression: v729 online row still builds', (() => { w.eval("renderChatList();"); return !!$('onlineRow729'); })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
