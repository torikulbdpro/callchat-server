/* v7.34 checks (NEXT_VERSION_SCOPE IB-127 + IB-128 — লুপ লাইন):
 *  IB-127: খোলা চ্যাট থেকে সরাসরি TXT রপ্তানি — চ্যাট হেডারের 📤
 *         বোতামে এক চাপে খোলা চ্যাটের TXT; হাবের বেছে-রপ্তানি
 *         (exportChatPick66) থেকে আলাদা — চ্যাট না বদলে সরাসরি।
 *  IB-128: অটো জবাব — সেটিংসে সুইচ + নিজের বার্তা; চালু থাকলে
 *         ১-১ চ্যাটে আসা মেসেজে নিজে থেকে জবাব (চ্যাট খোলা না
 *         থাকলে, একই বন্ধুকে ৫ মিনিটে একবারের বেশি নয়, অটো
 *         জবাবের উত্তরে আর নয়, গ্রুপে/ডেমো/ব্লকে নয়)।
 * Run: node test-v733feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.43', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      // IB-127: capture the downloaded blob instead of a real download
      w.__dlBlob733 = null;
      w.URL.createObjectURL = function (b) { w.__dlBlob733 = b; return 'blob:fake733'; };
      w.URL.revokeObjectURL = function () {};
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

async function blobText(w) {
  const b = w.__dlBlob733;
  if (!b) return null;
  try { return await b.text(); } catch (e) {}
  return await new Promise((res, rej) => {
    const r = new w.FileReader();
    r.onload = () => res(r.result); r.onerror = () => rej(new Error('read fail'));
    r.readAsText(b);
  });
}

(async () => {
  const A = makeDom();
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v733 hooks exposed', !!w.__v733 && w.__v733.version === '7.33');
  ck('v732 hooks still intact', !!w.__v732 && w.__v732.version === '7.32');
  ck('v731 hooks still intact', !!w.__v731 && w.__v731.version === '7.31');
  ck('v730 hooks still intact', !!w.__v730 && w.__v730.version === '7.30');
  ck('v729 hooks still intact', !!w.__v729 && w.__v729.version === '7.29');
  ck('fallback web version bumped to 7.43', w.__v76 && w.__v76.WEB_VER === '7.43', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.43', w.__v77feat && w.__v77feat.WEB_VER === '7.43', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.43', !!(w.__v78reels && w.__v78reels.version === '7.43'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', html.indexOf('খোলা চ্যাট থেকে সরাসরি TXT রপ্তানি') >= 0 && html.indexOf('অটো জবাব') >= 0 && html.indexOf('৫ মিনিটে একবারের বেশি নয়') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true},true);");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true},true);");
  w.eval("window.__sent733=[]; conns['u:peerA']={open:true,send:function(p){ window.__sent733.push(p); }}; conns['u:peerB']={open:true,send:function(p){ window.__sent733.push(p); }}; conns['u:peerC']={open:true,send:function(p){ window.__sent733.push(p); }};");
  // NOTE: other modules also send packets on receive (read/delivered receipts),
  // so auto-reply checks count only packets with auto:true.
  const sentCount = () => w.eval("window.__sent733.filter(function(p){return p&&p.auto===true;}).length");
  const lastSent = () => w.eval("window.__sent733.filter(function(p){return p&&p.auto===true;}).slice(-1)[0]");
  const recv = (key, extra) => w.eval("receiveMsg('" + key + "',Object.assign({type:'msg',kind:'text',text:'হ্যালো',ts:Date.now(),from:{key:'" + key + "',name:'বন্ধু'}} ," + (extra || '{}') + "));");
  const resetCooldown = key => w.eval("if(S.settings&&S.settings.autoReplySent733){ S.settings.autoReplySent733['" + key + "']=Date.now()-6*60*1000; save(); }");

  /* ================= IB-127: খোলা চ্যাটের TXT রপ্তানি ================= */
  ck('IB-127: no chat open yet, export returns false', w.__v733.exportOpenChatTxt() === false);
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'এক',ts:1700000000000},{from:'me',kind:'text',text:'দুই',ts:1700000001000},{from:'them',kind:'image',text:'',ts:1700000002000},{from:'me',kind:'audio',text:'',ts:1700000003000},{from:'them',kind:'file',text:'',file:{name:'নোট.pdf'},ts:1700000004000}]; save();");
  const txtA = w.__v733.buildChatTxt('u:peerA');
  ck('IB-127: buildChatTxt returns name + count + text', !!txtA && txtA.name === 'বন্ধু এ' && txtA.count === 5 && typeof txtA.text === 'string', JSON.stringify(txtA && { name: txtA.name, count: txtA.count }));
  ck('IB-127: text lines carry both speakers and kind labels', !!txtA && txtA.text.indexOf('বন্ধু এ: এক') >= 0 && txtA.text.indexOf('টেস্ট: দুই') >= 0 && txtA.text.indexOf('[ছবি]') >= 0 && txtA.text.indexOf('[ভয়েস মেসেজ]') >= 0 && txtA.text.indexOf('[ফাইল] নোট.pdf') >= 0, txtA ? txtA.text.slice(0, 200) : '');
  ck('IB-127: empty chat builds nothing', w.__v733.buildChatTxt('u:peerB') === null);
  // header button + one-tap download (বোতাম অ্যাপের ৭০০ms টাইমারে বসে — buildChatBtns64 IIFE-স্কোপে, বাইরে থেকে ডাকা যায় না)
  await sleep(900);
  ck('IB-127: export button appears in the chat header', !!$('expBtn733') && $('expBtn733').textContent === '📤');
  w.eval("openChat('u:peerA');"); await sleep(80);
  w.eval("document.getElementById('expBtn733').click();"); await sleep(60);
  const dlTxt = await blobText(w);
  ck('IB-127: one tap downloads the open chat as TXT', !!dlTxt && dlTxt.indexOf('Call All — বন্ধু এ') >= 0 && dlTxt.indexOf('বন্ধু এ: এক') >= 0 && dlTxt.indexOf('টেস্ট: দুই') >= 0 && dlTxt.indexOf('[ছবি]') >= 0, dlTxt ? dlTxt.slice(0, 160) : 'no blob');
  // group chat export
  w.eval("S.groups.push({id:'g733',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'}]}); S.chats['grp:g733']=[{from:'them',kind:'text',text:'গ্রুপে হাই',ts:1700000005000,who:'বন্ধু এ'}]; save(); openGroup('g733');"); await sleep(80);
  w.eval("window.__dlBlob733=null; document.getElementById('expBtn733').click();"); await sleep(60);
  const dlGrp = await blobText(w);
  ck('IB-127: group chat exports too', !!dlGrp && dlGrp.indexOf('টেস্ট গ্রুপ') >= 0 && dlGrp.indexOf('গ্রুপে হাই') >= 0, dlGrp ? dlGrp.slice(0, 120) : 'no blob');
  // empty chat -> no download, honest toast
  w.eval("openChat('u:peerB');"); await sleep(80);
  w.eval("window.__dlBlob733=null; document.getElementById('expBtn733').click();"); await sleep(60);
  ck('IB-127: empty chat exports nothing', w.__dlBlob733 === null && $('toast').textContent.indexOf('মেসেজ নেই') >= 0);

  /* ================= IB-128: অটো জবাব ================= */
  ck('IB-128: auto-reply is off by default', w.__v733.autoReplyCfg().on === false);
  ck('IB-128: default message is the honest busy line', w.__v733.autoReplyCfg().msg === w.__v733.autoDefault());
  w.eval("showPage('settings');"); await sleep(120);
  ck('IB-128: settings card shows with honest limits', !!$('autoReplyCard733') && $('autoReplyCard733').textContent.indexOf('অটো জবাব') >= 0 && $('autoReplyCard733').textContent.indexOf('গ্রুপে নয়') >= 0 && $('autoReplyCard733').textContent.indexOf('৫ মিনিটে একবারের বেশি নয়') >= 0 && $('autoReplyCard733').textContent.indexOf('চ্যাট খোলা নেই') >= 0 && $('autoReplyCard733').textContent.indexOf('ডেমো বন্ধুর ক্ষেত্রে নয়') >= 0);
  ck('IB-128: toggle shows the off state at first', !!$('autoReplyTgl733') && $('autoReplyTgl733').textContent.indexOf('বন্ধ আছে') >= 0);
  ck('IB-128: message input holds the default', !!$('autoReplyMsg733') && $('autoReplyMsg733').value === w.__v733.autoDefault());
  // incoming while off -> no auto-reply
  w.eval("openChat('u:peerB');"); await sleep(60);
  const n0 = sentCount();
  recv('u:peerA'); await sleep(60);
  ck('IB-128: no auto-reply while switched off', sentCount() === n0 && w.eval("S.chats['u:peerA'].filter(function(m){return m.auto;}).length") === 0);
  // turn on + custom message
  w.eval("document.getElementById('autoReplyMsg733').value='মিটিংয়ে আছি, পরে কথা হবে।'; document.getElementById('autoReplyMsg733').dispatchEvent(new window.Event('input',{bubbles:true}));"); await sleep(40);
  ck('IB-128: editing the message saves it', w.__v733.autoReplyCfg().msg === 'মিটিংয়ে আছি, পরে কথা হবে।');
  w.eval("showPage('settings');"); await sleep(80);
  w.eval("document.getElementById('autoReplyTgl733').click();"); await sleep(80);
  ck('IB-128: toggle turns auto-reply on and saves it', w.__v733.autoReplyCfg().on === true && w.eval("!!(S.settings&&S.settings.autoReply733&&S.settings.autoReply733.on)") === true && $('autoReplyTgl733').textContent.indexOf('অটো জবাব চালু আছে') >= 0);
  // incoming while chat B is open (A is not open) -> auto-reply fires
  w.eval("openChat('u:peerB');"); await sleep(60);
  const beforeA = w.eval("S.chats['u:peerA'].length");
  recv('u:peerA'); await sleep(60);
  ck('IB-128: auto-reply packet sent when the chat is not open', sentCount() === n0 + 1 && lastSent().type === 'msg' && lastSent().auto === true && lastSent().text === 'মিটিংয়ে আছি, পরে কথা হবে।', JSON.stringify(lastSent()));
  ck('IB-128: auto-reply is stored in the chat as my message', w.eval("S.chats['u:peerA'].length") === beforeA + 2 && w.eval("S.chats['u:peerA'][S.chats['u:peerA'].length-1].from") === 'me' && w.eval("S.chats['u:peerA'][S.chats['u:peerA'].length-1].auto") === true && w.eval("S.chats['u:peerA'][S.chats['u:peerA'].length-1].text") === 'মিটিংয়ে আছি, পরে কথা হবে।');
  // cooldown: second message within 5 minutes -> no reply
  recv('u:peerA'); await sleep(60);
  ck('IB-128: no second reply inside the 5-minute cooldown', sentCount() === n0 + 1, 'sent=' + sentCount());
  // loop prevention: an incoming auto message never triggers a reply (fresh contact)
  recv('u:peerC', "{auto:true}"); await sleep(60);
  ck('IB-128: incoming auto message gets no auto-reply (loop guard)', sentCount() === n0 + 1, 'sent=' + sentCount());
  // chat open -> no auto-reply (cooldown reset first, so the guard is what blocks it)
  resetCooldown('u:peerA');
  w.eval("openChat('u:peerA');"); await sleep(60);
  recv('u:peerA'); await sleep(60);
  ck('IB-128: no auto-reply while the chat is open', sentCount() === n0 + 1, 'sent=' + sentCount());
  // blocked contact -> no reply
  resetCooldown('u:peerA');
  w.eval("if(!S.blocked) S.blocked=[]; if(S.blocked.indexOf('u:peerA')<0) S.blocked.push('u:peerA'); save(); openChat('u:peerB');"); await sleep(60);
  recv('u:peerA'); await sleep(60);
  ck('IB-128: no auto-reply to a blocked contact', sentCount() === n0 + 1, 'sent=' + sentCount());
  w.eval("S.blocked=S.blocked.filter(function(k){return k!=='u:peerA';}); save();");
  // demo contact -> no reply
  w.eval("S.contacts.push({key:'u:demo1',name:'ডেমো বন্ধু',demo:true}); save(); conns['u:demo1']={open:true,send:function(p){ window.__sent733.push(p); }};");
  recv('u:demo1'); await sleep(60);
  ck('IB-128: no auto-reply to a demo contact', sentCount() === n0 + 1, 'sent=' + sentCount());
  // group message -> no auto-reply
  w.eval("handleData('u:peerA',{type:'gmsg',group:{id:'g733',name:'টেস্ট গ্রুপ',members:[]},msg:{kind:'text',text:'গ্রুপে মেসেজ',ts:Date.now(),who:'বন্ধু এ'},from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(60);
  ck('IB-128: group message gets no auto-reply', sentCount() === n0 + 1, 'sent=' + sentCount());
  // cooldown expiry -> replies again
  resetCooldown('u:peerA');
  recv('u:peerA'); await sleep(60);
  ck('IB-128: replies again after the cooldown expires', sentCount() === n0 + 2 && lastSent().text === 'মিটিংয়ে আছি, পরে কথা হবে।', 'sent=' + sentCount());
  // toggle back off
  w.eval("showPage('settings');"); await sleep(80);
  w.eval("document.getElementById('autoReplyTgl733').click();"); await sleep(80);
  ck('IB-128: toggle turns auto-reply back off', w.__v733.autoReplyCfg().on === false && $('autoReplyTgl733').textContent.indexOf('বন্ধ আছে') >= 0);

  /* ================= পুরনো ফিচার না ভাঙা ================= */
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
