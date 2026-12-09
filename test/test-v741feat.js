/* v7.63 checks (NEXT_VERSION_SCOPE IB-167 + IB-181 + IB-182 — লুপ লাইন):
 *  IB-167: এক চাপে সব চ্যাট নীরব — #chatFilter-এ "🔕 সব নীরব" বোতাম;
 *         সময় বেছে সব চ্যাটে (১-১ + গ্রুপ) একসাথে S.muted; সব নীরব
 *         থাকলে বোতাম "🔔 সব নীরব তুলুন" হয়ে এক চাপে তুলে ফেলে।
 *  IB-181: গ্রুপের তথ্য শিটে সদস্যের অনলাইন চিহ্ন — 🟢 অনলাইন / ⚪
 *         অফলাইন (আসল কন্টাক্টে, ডেমো/নিজের নামে নয়) + সৎ হিন্ট।
 *  IB-182: মেসেজের লিংকে সতর্কবার্তা — #msgs-এর http(s) লিংকে চাপলে
 *         ডোমেইন দেখিয়ে জিজ্ঞেস করবে; .mact / tel: লিংকে নয়।
 * Run: node test-v741feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.63', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v741 hooks exposed', !!w.__v741 && w.__v741.version === '7.41');
  ck('v740 hooks still intact', !!w.__v740 && w.__v740.version === '7.40');
  ck('v739 hooks still intact', !!w.__v739 && w.__v739.version === '7.39');
  ck('v738 hooks still intact', !!w.__v738 && w.__v738.version === '7.38');
  ck('v737 hooks still intact', !!w.__v737 && w.__v737.version === '7.37');
  ck('v736 hooks still intact', !!w.__v736 && w.__v736.version === '7.36');
  ck('v735 hooks still intact', !!w.__v735 && w.__v735.version === '7.35');
  ck('v734 hooks still intact', !!w.__v734 && w.__v734.version === '7.34');
  ck('v733 hooks still intact', !!w.__v733 && w.__v733.version === '7.33');
  ck('fallback web version bumped to 7.63', w.__v76 && w.__v76.WEB_VER === '7.63', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.63', w.__v77feat && w.__v77feat.WEB_VER === '7.63', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.63', !!(w.__v78reels && w.__v78reels.version === '7.63'));
  ck('WHATS_NEW77 mentions v7.63 features (source)', html.indexOf('এক চাপে সব চ্যাট নীরব') >= 0 && html.indexOf('সদস্য অনলাইনে থাকলে') >= 0 && html.indexOf('সতর্কবার্তা দেবে') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  w.eval("S.contacts.push({key:'u:demo741',name:'ডেমো সদস্য',demo:true}); save();");
  w.eval("S.groups.push({id:'g741',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:demo741',name:'ডেমো সদস্য'}]}); save();");
  const T0 = 1750000000000;
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'হ্যালো',ts:" + T0 + "}]; S.chats['u:peerB']=[{from:'them',kind:'text',text:'হাই',ts:" + (T0 + 1000) + "}]; S.chats['grp:g741']=[{from:'them',kind:'text',text:'গ্রুপে হ্যালো',ts:" + (T0 + 2000) + ",who:'বন্ধু এ'}]; save(); renderChatList();");

  /* ================= IB-167: এক চাপে সব চ্যাট নীরব ================= */
  ck('IB-167: chatKeys covers 1-1 + group', (() => { const ks = w.__v741.chatKeys(); return ks.indexOf('u:peerA') >= 0 && ks.indexOf('u:peerB') >= 0 && ks.indexOf('grp:g741') >= 0; })());
  ck('IB-167: mute button builds next to mark-all-read', !!$('muteAllBtn741') && !!$('markAllReadBtn734') && $('muteAllBtn741').textContent.indexOf('সব নীরব') >= 0);
  ck('IB-167: not all muted at start', w.__v741.allMuted() === false);
  ck('IB-167: durLabel 8h', w.__v741.durLabel('8') === '৮ ঘণ্টা');
  ck('IB-167: muteExpiry 1h in range', (() => { const e = w.__v741.muteExpiry('1'); const n = Date.now(); return e > n && e <= n + 3600000; })());
  ck('IB-167: muteExpiry tonight in range', (() => { const e = w.__v741.muteExpiry('2'); const d = new Date(); d.setHours(23, 59, 59, 999); return Math.abs(e - d.getTime()) < 2000; })());
  ck('IB-167: muteExpiry always is far-future', w.__v741.muteExpiry('3') === 9999999999999);
  ck('IB-167: muteExpiry invalid is 0', w.__v741.muteExpiry('x') === 0 && w.__v741.muteExpiry('') === 0);
  ck('IB-167: muteAll invalid dur changes nothing', w.__v741.muteAllChats('x') === 0 && w.__v741.allMuted() === false);
  const N167 = w.__v741.muteAllChats('8');
  ck('IB-167: muteAll mutes every chat', N167 === 3 && w.__v741.allMuted() === true);
  ck('IB-167: every chat isMuted after muteAll', w.eval("isMuted('u:peerA') && isMuted('u:peerB') && isMuted('grp:g741')") === true);
  ck('IB-167: button label flips to unmute-all', $('muteAllBtn741').textContent.indexOf('সব নীরব তুলুন') >= 0);
  ck('IB-167: muted chat shows no unread badge path (isMuted)', w.eval("isMuted('u:peerA')") === true);
  const U167 = w.__v741.unmuteAllChats();
  ck('IB-167: unmuteAll clears every chat', U167 === 3 && w.__v741.allMuted() === false);
  ck('IB-167: no chat isMuted after unmuteAll', w.eval("!isMuted('u:peerA') && !isMuted('u:peerB') && !isMuted('grp:g741')") === true);
  ck('IB-167: button label back to mute-all', $('muteAllBtn741').textContent.indexOf('🔕 সব নীরব') >= 0);
  ck('IB-167: unmuteAll twice is safe (0 second time)', w.__v741.unmuteAllChats() === 0);
  // button click flow with stubbed sheetChoice62
  w.eval("window.__sheetPick741='8'; sheetChoice62=function(o){ return Promise.resolve(window.__sheetPick741); };");
  w.eval("document.getElementById('muteAllBtn741').click();"); await sleep(300);
  ck('IB-167: button click mutes all via sheet pick', w.__v741.allMuted() === true);
  w.eval("window.__sheetPick741='0'; document.getElementById('muteAllBtn741').click();"); await sleep(300);
  ck('IB-167: button click unmutes all via sheet pick', w.__v741.allMuted() === false);
  w.eval("window.__sheetPick741=null; document.getElementById('muteAllBtn741').click();"); await sleep(200);
  ck('IB-167: sheet cancel (null) changes nothing', w.__v741.allMuted() === false);

  /* ================= IB-181: গ্রুপ সদস্যের অনলাইন চিহ্ন ================= */
  ck('IB-181: online member gets green dot', w.__v741.grpMemberOnlineDot({ key: 'u:peerA', name: 'বন্ধু এ' }).indexOf('🟢') >= 0);
  ck('IB-181: offline real member gets white dot', w.__v741.grpMemberOnlineDot({ key: 'u:peerB', name: 'বন্ধু বি' }).indexOf('⚪') >= 0);
  ck('IB-181: self gets no dot', w.__v741.grpMemberOnlineDot({ key: w.eval('myKey()'), name: 'টেস্ট' }) === '');
  ck('IB-181: demo member gets no dot', w.__v741.grpMemberOnlineDot({ key: 'u:demo741', name: 'ডেমো সদস্য' }) === '');
  ck('IB-181: unknown member gets no dot', w.__v741.grpMemberOnlineDot({ key: 'u:nobody', name: 'অচেনা' }) === '');
  ck('IB-181: hint text carries honest limit', w.__v741.grpMemberHint().indexOf('শুধু চেনা তথ্য') >= 0 && w.__v741.grpMemberHint().indexOf('ডেমো সদস্যে চিহ্ন নেই') >= 0);
  w.eval("openGroup('g741'); openGrpInfo59();"); await sleep(150);
  ck('IB-181: group info sheet opens', !!$('grpInfoSheet59'));
  ck('IB-181: member rows carry data-gmb741', w.document.querySelectorAll('#grpInfoSheet59 [data-gmb741]').length === 4);
  ck('IB-181: online row shows green in sheet', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:peerA"]'); return !!r && r.textContent.indexOf('🟢') >= 0; })());
  ck('IB-181: offline row shows white in sheet', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:peerB"]'); return !!r && r.textContent.indexOf('⚪') >= 0; })());
  ck('IB-181: self row shows no dot in sheet', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="' + w.eval('myKey()') + '"]'); return !!r && r.textContent.indexOf('🟢') < 0 && r.textContent.indexOf('⚪') < 0; })());
  ck('IB-181: demo row shows no dot in sheet', (() => { const r = w.document.querySelector('#grpInfoSheet59 [data-gmb741="u:demo741"]'); return !!r && r.textContent.indexOf('🟢') < 0 && r.textContent.indexOf('⚪') < 0; })());
  ck('IB-181: hint line present in sheet', $('grpInfoSheet59').textContent.indexOf('শুধু চেনা তথ্য') >= 0);
  w.eval("document.getElementById('grpInfoModal59').classList.remove('open');");

  /* ================= IB-182: মেসেজের লিংকে সতর্কবার্তা ================= */
  ck('IB-182: linkDomain strips www + path', w.__v741.linkDomain('https://www.example.com/x?y=1') === 'example.com');
  ck('IB-182: linkDomain keeps subdomain', w.__v741.linkDomain('http://sub.site.org/') === 'sub.site.org');
  ck('IB-182: linkDomain falls back to raw', w.__v741.linkDomain('not a url') === 'not a url');
  ck('IB-182: bindMsgLinkWarn binds once', w.__v741.bindMsgLinkWarn() === true && $('msgs').dataset.linkWarn741 === '1');
  w.eval("window.__opened741=null; window.open=function(u){ window.__opened741=u; };");
  w.eval("window.__sheetPick741='open'; sheetChoice62=function(o){ window.__lastSheet741=o; return Promise.resolve(window.__sheetPick741); };");
  const okOpen = await w.__v741.showLinkWarn('https://example.com/page');
  ck('IB-182: confirm opens the link', okOpen === true && w.__opened741 === 'https://example.com/page');
  ck('IB-182: sheet title shows domain', w.eval("window.__lastSheet741 && window.__lastSheet741.options && window.__lastSheet741.options[0] && window.__lastSheet741.options[0].label.indexOf('example.com')>=0") === true);
  w.eval("window.__opened741=null; window.__sheetPick741='x';");
  const okCancel = await w.__v741.showLinkWarn('https://example.com/other');
  ck('IB-182: cancel does not open', okCancel === false && w.__opened741 === null);
  // integration: real link in a message -> click -> warn -> open
  w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'দেখুন https://example.com/page',ts:" + (T0 + 5000) + "}]; save(); openChat('u:peerA');"); await sleep(300);
  ck('IB-182: link preview card renders in chat', !!w.document.querySelector('#msgs .linkPrev719'));
  w.eval("window.__opened741=null; window.__sheetPick741='open';");
  w.eval("document.querySelector('#msgs .linkPrev719').click();"); await sleep(300);
  ck('IB-182: clicking message link warns then opens', w.__opened741 === 'https://example.com/page');
  w.eval("window.__opened741=null; window.__sheetPick741='x';");
  w.eval("document.querySelector('#msgs .linkPrev719').click();"); await sleep(300);
  ck('IB-182: clicking message link + cancel keeps closed', w.__opened741 === null);
  // .mact action links and tel: links are NOT intercepted
  w.eval("window.__opened741=null; window.__sheetPick741='open'; var a=document.createElement('a'); a.className='mact'; a.href='https://wa.me/8801711111111'; a.textContent='WA'; document.getElementById('msgs').appendChild(a); a.click();"); await sleep(200);
  ck('IB-182: .mact action link not intercepted', w.__opened741 === null);
  w.eval("var b=document.createElement('a'); b.href='tel:01711111111'; b.textContent='call'; document.getElementById('msgs').appendChild(b); b.click();"); await sleep(200);
  ck('IB-182: tel link not intercepted', w.__opened741 === null);

  /* ================= v740 রিগ্রেশন (IB-163/164/166 আগের মতোই) ================= */
  const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  ck('regression: v740 group preview still shows sender', w.__v740.msgPreview({ from: 'them', kind: 'text', text: 'হ্যালো', ts: T0, who: 'বন্ধু এ' }) === 'বন্ধু এ: হ্যালো');
  ck('regression: v740 single emoji still detected', w.__v740.isSingleEmoji('😀') === true && w.__v740.isSingleEmoji('😀😀') === false);
  ck('regression: v740 statusSeenList still works', (() => { const sts = Date.now() - 3600000; w.__v740.recordSeen('u:peerA', { sts: sts, from: { key: 'u:peerA', name: 'বন্ধু এ' } }); return w.__v740.statusSeenList(sts).length === 1; })());
  ck('regression: v739 group photo set/read still works', w.__v739.setGrpPhoto('g739r', IMG) === true && w.__v739.grpPhoto('g739r') === IMG);
  ck('regression: v734 mark-all-read button still builds', !!$('markAllReadBtn734'));
  ck('regression: v734 quote jump still works', (() => { w.eval("S.chats['u:peerA']=[{from:'them',kind:'text',text:'মূল বার্তা এক',ts:" + T0 + "},{from:'me',kind:'text',text:'জবাব দিলাম',ts:" + (T0 + 1000) + ",replyTo:{mts:" + T0 + ",text:'মূল বার্তা এক',who:'বন্ধু এ'}}]; save(); openChat('u:peerA');"); const q = w.document.querySelector('#msgs .qReply'); if (!q) return false; q.click(); const ms = w.document.querySelectorAll('#msgs .msg'); return ms.length === 2 && ms[0].classList.contains('msgHitCur713'); })());

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
