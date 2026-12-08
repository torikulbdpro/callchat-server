/* v7.38 checks (NEXT_VERSION_SCOPE IB-156 + IB-157 — লুপ লাইন):
 *  IB-156: গ্রুপে কে টাইপ করছে — গ্রুপ চ্যাটে লিখলে সদস্যদের কাছে
 *         'gtyping' যায়; পেলে চ্যাটের নিচে "নাম টাইপ করছে…" দেখায়,
 *         একাধিক টাইপার হলে নামগুলো কমা দিয়ে; ২.২ সেকেন্ড পর নাম
 *         নিজে মুছে যায়; ভুল গ্রুপের gtyping ধরা হয় না; টাইপিং
 *         লুকানো থাকলে (v7.32 সুইচ) পাঠায় না; ১–১ টাইপিং আগের মতোই।
 *  IB-157: গ্রুপে কে পড়েছে — গ্রুপ খুললে 'gread' যায় (পড়া মেসেজের
 *         ts-সহ); পেলে নিজের মেসেজে পাঠকের নাম জমে (readBy736) আর
 *         মেসেজের নিচে "👁️ নাম পড়েছে" দেখায় (৩ জন হলে "আর ১ জন");
 *         গ্রুপে নতুন মেসেজ এলেও gread যায়; পড়ার রসিদ বন্ধের সুইচ
 *         চালু থাকলে পাঠায় না/ধরে না।
 * Run: node test-v736feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.39', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      w.URL.createObjectURL = function (b) { return 'blob:fake736'; };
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
  ck('v736 hooks exposed', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('fallback web version bumped to 7.39', w.__v76 && w.__v76.WEB_VER === '7.39', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.39', w.__v77feat && w.__v77feat.WEB_VER === '7.39', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.39', !!(w.__v78reels && w.__v78reels.version === '7.39'));
  ck('WHATS_NEW77 mentions v7.38 features (source)', html.indexOf('গ্রুপে কে টাইপ করছে দেখা যাবে') >= 0 && html.indexOf('গ্রুপে নিজের মেসেজ কে পড়েছে দেখা যাবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true},true);");
  // sendTo spy — records every outgoing P2P packet
  w.eval("window.__sent736=[]; window.__origSendTo736=sendTo; sendTo=function(k,p){ window.__sent736.push({k:k,p:p}); return true; };");
  const sent = () => w.__sent736;
  const clearSent = () => { w.__sent736 = []; };
  const gtypings = () => sent().filter(s => s.p && s.p.type === 'gtyping');
  const greads = () => sent().filter(s => s.p && s.p.type === 'gread');

  w.eval("S.groups.push({id:'g736',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:peerC',name:'বন্ধু সি'}]}); save();");
  w.eval("S.chats['grp:g736']=[{from:'them',kind:'text',text:'সবাই কেমন?',ts:1700000030000,who:'বন্ধু এ'},{from:'them',kind:'text',text:'ভালো!',ts:1700000031000,who:'বন্ধু বি'}]; save();");
  clearSent();
  w.eval("openGroup('g736');"); await sleep(150);

  /* ================= IB-156: গ্রুপে কে টাইপ করছে ================= */
  ck('IB-157: readLabel 1 reader', w.__v736.readLabel(['বন্ধু এ']) === '👁️ বন্ধু এ পড়েছে', w.__v736.readLabel(['বন্ধু এ']));
  ck('IB-157: readLabel 2 readers', w.__v736.readLabel(['বন্ধু এ', 'বন্ধু বি']) === '👁️ বন্ধু এ, বন্ধু বি পড়েছে', w.__v736.readLabel(['বন্ধু এ', 'বন্ধু বি']));
  ck('IB-157: readLabel 3 readers shows +1 (Bengali digit)', w.__v736.readLabel(['বন্ধু এ', 'বন্ধু বি', 'বন্ধু সি']) === '👁️ বন্ধু এ, বন্ধু বি আর ১ জন পড়েছে', w.__v736.readLabel(['বন্ধু এ', 'বন্ধু বি', 'বন্ধু সি']));
  // typing in the open group -> gtyping to all 3 non-demo members (not to self)
  clearSent();
  w.eval("var mi=document.getElementById('msgInput'); mi.value='হ'; mi.dispatchEvent(new Event('input',{bubbles:true}));"); await sleep(80);
  ck('IB-156: typing in group sends gtyping to every member', gtypings().length === 3, 'n=' + gtypings().length + ' ' + JSON.stringify(gtypings().map(s => s.k)));
  ck('IB-156: gtyping carries the group id', gtypings().length === 3 && gtypings().every(s => s.p.gid === 'g736'));
  ck('IB-156: gtyping is not sent to self', gtypings().every(s => s.k !== w.eval('myKey()')));
  // incoming gtyping from peerA -> typing row shows the name
  w.eval("handleData('u:peerA',{type:'gtyping',gid:'g736',from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(60);
  ck('IB-156: incoming gtyping shows the typer name', $('typingRow').style.display === 'block' && $('typingRow').textContent.indexOf('বন্ধু এ') >= 0 && $('typingRow').textContent.indexOf('টাইপ করছে') >= 0, $('typingRow').textContent);
  // second typer joins -> both names
  w.eval("handleData('u:peerB',{type:'gtyping',gid:'g736',from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(60);
  ck('IB-156: two typers show both names', $('typingRow').textContent.indexOf('বন্ধু এ') >= 0 && $('typingRow').textContent.indexOf('বন্ধু বি') >= 0, $('typingRow').textContent);
  // re-render keeps the typing row visible (renderMsgs wrapper re-shows)
  w.eval("renderMsgs();"); await sleep(60);
  ck('IB-156: typing row survives re-render', $('typingRow').style.display === 'block' && $('typingRow').textContent.indexOf('বন্ধু এ') >= 0);
  // gtyping for another group is ignored
  ck('IB-156: gtyping for another group returns false', w.__v736.onGroupTyping('u:peerA', { type: 'gtyping', gid: 'other', from: { key: 'u:peerA', name: 'বন্ধু এ' } }) === false);
  ck('IB-156: wrong-group gtyping does not change the row', $('typingRow').textContent.indexOf('বন্ধু এ') >= 0 && $('typingRow').textContent.indexOf('বন্ধু বি') >= 0);
  // typers expire after ~2.2s
  await sleep(2400);
  ck('IB-156: typers expire and the row hides', $('typingRow').style.display === 'none', $('typingRow').style.display);
  // typing-off switch blocks sending
  w.eval("__v732.setTypingOff(true);"); clearSent();
  w.eval("var mi2=document.getElementById('msgInput'); mi2.value='হা'; mi2.dispatchEvent(new Event('input',{bubbles:true}));"); await sleep(80);
  ck('IB-156: typing-off switch blocks gtyping send', gtypings().length === 0, 'n=' + gtypings().length);
  w.eval("__v732.setTypingOff(false);");
  // 1-1 typing still works (regression)
  w.eval("openChat('u:peerA');"); await sleep(120);
  w.eval("handleData('u:peerA',{type:'typing',from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(60);
  ck('IB-156: 1-1 typing still shows the name', $('typingRow').style.display === 'block' && $('typingRow').textContent.indexOf('বন্ধু এ') >= 0, $('typingRow').textContent);
  await sleep(2400);
  ck('IB-156: 1-1 typing row hides after timeout', $('typingRow').style.display === 'none');

  /* ================= IB-157: গ্রুপে কে পড়েছে ================= */
  // opening the group sent a gread for the two unread them-messages
  clearSent();
  w.eval("S.chats['grp:g736']=[{from:'them',kind:'text',text:'সবাই কেমন?',ts:1700000030000,who:'বন্ধু এ'},{from:'them',kind:'text',text:'ভালো!',ts:1700000031000,who:'বন্ধু বি'},{from:'me',kind:'text',text:'আমি ভালো',ts:1700000032000,who:'টেস্ট'}]; save(); openGroup('g736');"); await sleep(150);
  ck('IB-157: opening group sends gread to members', greads().length === 3, 'n=' + greads().length);
  ck('IB-157: gread carries the read message ts list', greads().length > 0 && JSON.stringify(greads()[0].p.ids) === JSON.stringify([1700000030000, 1700000031000]), JSON.stringify(greads()[0] && greads()[0].p.ids));
  ck('IB-157: gread carries the group id', greads().length > 0 && greads()[0].p.gid === 'g736');
  // second open sends nothing (already acked)
  clearSent();
  w.eval("openGroup('g736');"); await sleep(120);
  ck('IB-157: re-opening sends no duplicate gread', greads().length === 0, 'n=' + greads().length);
  // incoming gread from peerA marks my message read by peerA
  w.eval("handleData('u:peerA',{type:'gread',gid:'g736',ids:[1700000032000],from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(120);
  ck('IB-157: incoming gread records the reader', (() => { const a = w.eval("S.chats['grp:g736']"); const m = a.find(x => x.ts === 1700000032000); return m && m.readBy736 && m.readBy736['u:peerA'] === 'বন্ধু এ'; })());
  ck('IB-157: my message shows who read it', (() => { const ms = w.document.querySelectorAll('#msgs .msg.me .mt'); return ms.length === 1 && ms[0].textContent.indexOf('বন্ধু এ পড়েছে') >= 0; })(), w.document.querySelector('#msgs .msg.me .mt') && w.document.querySelector('#msgs .msg.me .mt').textContent);
  // second reader -> both names
  w.eval("handleData('u:peerB',{type:'gread',gid:'g736',ids:[1700000032000],from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(120);
  ck('IB-157: second reader joins the label', (() => { const ms = w.document.querySelectorAll('#msgs .msg.me .mt'); return ms.length === 1 && ms[0].textContent.indexOf('বন্ধু এ, বন্ধু বি পড়েছে') >= 0; })());
  // third reader -> "আর ১ জন"
  w.eval("handleData('u:peerC',{type:'gread',gid:'g736',ids:[1700000032000],from:{key:'u:peerC',name:'বন্ধু সি'}});"); await sleep(120);
  ck('IB-157: third reader collapses to +1 (Bengali digit)', (() => { const ms = w.document.querySelectorAll('#msgs .msg.me .mt'); return ms.length === 1 && ms[0].textContent.indexOf('আর ১ জন পড়েছে') >= 0; })(), w.document.querySelector('#msgs .msg.me .mt') && w.document.querySelector('#msgs .msg.me .mt').textContent);
  // duplicate gread from the same reader does not duplicate the label
  w.eval("handleData('u:peerA',{type:'gread',gid:'g736',ids:[1700000032000],from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(120);
  ck('IB-157: duplicate gread does not duplicate the label', (() => { const ms = w.document.querySelectorAll('#msgs .msg.me .mt'); return ms.length === 1 && (ms[0].textContent.match(/বন্ধু এ/g) || []).length === 1; })());
  // gread for another group is ignored
  ck('IB-157: gread for another group returns false', w.__v736.onGroupRead('u:peerA', { type: 'gread', gid: 'other', ids: [1700000032000], from: { key: 'u:peerA', name: 'বন্ধু এ' } }) === false);
  // a new group message arriving while the group is open triggers a gread
  clearSent();
  w.eval("handleData('u:peerA',{type:'gmsg',group:{id:'g736',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:peerC',name:'বন্ধু সি'}]},msg:{kind:'text',text:'নতুন মেসেজ',ts:1700000033000,who:'বন্ধু এ'},from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(150);
  ck('IB-157: new group message while open triggers gread', greads().length === 3 && JSON.stringify(greads()[0].p.ids) === JSON.stringify([1700000033000]), JSON.stringify(greads().map(s => s.p.ids)));
  // read-receipt-off switch blocks both directions
  w.eval("S.settings.readReceiptOff=true; save();"); clearSent();
  ck('IB-157: readReceiptOff blocks sending gread', w.__v736.sendGroupReadAck('g736') === false && greads().length === 0);
  ck('IB-157: readReceiptOff blocks receiving gread', w.__v736.onGroupRead('u:peerB', { type: 'gread', gid: 'g736', ids: [1700000032000], from: { key: 'u:peerB', name: 'বন্ধু বি' } }) === false);
  w.eval("S.settings.readReceiptOff=false; save();");
  // unknown gid send returns false
  ck('IB-157: sendGroupReadAck for unknown group is false', w.__v736.sendGroupReadAck('nope') === false);
  ck('IB-156: sendGroupTyping with no group open is false', (() => { w.eval("document.getElementById('backBtn').click();"); return w.__v736.sendGroupTyping() === false; })());

  /* ================= পুরনো ফিচার না ভাঙা ================= */
  ck('regression: v735 image zoom still works', (() => { const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='; w.eval("S.chats['u:peerA']=[{from:'them',kind:'image',text:'" + IMG + "',ts:1700000011000}]; save(); openChat('u:peerA');"); const im = w.document.querySelector('#msgs .msg img[data-z735="1"]'); if (!im) return false; im.click(); return $('imgZoom735').style.display === 'flex'; })());
  ck('regression: v735 status countdown still builds', (() => { w.eval("S.statuses=[{text:'আজ ভালো লাগছে',ts:Date.now()-5400000}]; save(); renderStatus();"); const l = $('myStatusBtn').querySelector('.stLeft735'); return !!l && l.textContent === 'আর ২২ ঘণ্টা'; })());
  ck('regression: v734 mark-all-read button still builds', !!$('markAllReadBtn734'));
  ck('regression: v734 quote jump still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'মূল বার্তা এক',ts:1700000010000},{from:'me',kind:'text',text:'জবাব দিলাম',ts:1700000011000,replyTo:{mts:1700000010000,text:'মূল বার্তা এক',who:'বন্ধু এ'}}]; save(); openChat('u:peerA');"); const q = w.document.querySelector('#msgs .qReply'); if (!q) return false; q.click(); const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 2 && ms[0].classList.contains('msgHitCur713'); })());
  ck('regression: v733 export button still in header', !!$('expBtn733') && $('expBtn733').textContent === '📤');
  ck('regression: v733 auto-reply still off by default', w.__v733.autoReplyCfg().on === false);
  ck('regression: v732 jump-to-unread still works', (() => { w.eval("S.chats['u:peerB']=[{from:'them',kind:'text',text:'ক',ts:1},{from:'them',kind:'text',text:'খ',ts:2},{from:'me',kind:'text',text:'গ',ts:3}]; S.unread['u:peerB']=2; save(); openChat('u:peerB');"); return !!w.__v732.lastJump() && w.__v732.lastJump().idx === 1; })());
  ck('regression: v731 in-call hooks still intact', !!w.__v731 && w.__v731.version === '7.31' && typeof w.__v731.sendInCallMsg === 'function');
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
