/* v7.23 checks (NEXT_VERSION_SCOPE IB-73 + IB-74 + IB-75 — লুপ লাইন; শুধু বাকি ফাঁক):
 *  IB-73: স্ট্যাটাসে লিংক — নতুন: {kind:'link', url, text}; 🔗 বোতাম + শিট;
 *         ২৪ ঘণ্টা; ভিউতে ক্লিকযোগ্য কার্ড (নতুন ট্যাবে)। শুধু এই ডিভাইসে।
 *  IB-74: কন্ট্যাক্ট কার্ড — ১-১-এ পাঠানো/দেখা আগেই ছিল (v3.5)। ফাঁক:
 *         (ক) গ্রুপে পাঠানো যেত না (অ্যাটাচ শিট + 📇 বোতাম ব্লক করত) —
 *         এখন গ্রুপেও যায়; (খ) পাওয়া কার্ড প্লেইন টেক্সট হতো
 *         (receiveMsg/receiveGroupMsg card ফেলত) — এখন card জমা হয়।
 *  IB-75: ভয়েস তরঙ্গরূপ — v6.6-এর ক্যানভাস-বার আগেই ছিল (data: URL-এ
 *         আসল ডিকোড, নইলে একই ছক)। ফাঁক: (ক) শোনা অংশের রঙিন প্রগ্রেস;
 *         (খ) তরঙ্গে চাপ দিলে সেখান থেকে শোনা (সিক); (গ) ডিকোড না হলে
 *         ts-ভিত্তিক আলাদা স্থির ছক; (ঘ) ভয়েস স্ট্যাটাসে অডিও + তরঙ্গরূপ।
 * Run: node test-v723feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

const TINY_AUD = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwHAAAAAAAAAAA';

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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.38', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; }
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { for (let i = 0; i < arr.length; i++) arr[i] = 128; } }; }
        close() { this.state = 'closed'; }
      };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

function storedState(w) { try { return JSON.parse(w.localStorage.getItem('callchat_v2')); } catch (e) { return null; } }

(async () => {
  const A = makeDom();
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v723 hooks exposed', !!w.__v723 && w.__v723.version === '7.23');
  ck('v722ib hooks still intact', !!w.__v722ib && w.__v722ib.version === '7.22');
  ck('v722 hooks still intact', !!w.__v722 && w.__v722.version === '7.22');
  ck('fallback web version bumped to 7.38', w.__v76 && w.__v76.WEB_VER === '7.38', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.38', w.__v77feat && w.__v77feat.WEB_VER === '7.38', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.38', !!(w.__v78reels && w.__v78reels.version === '7.38'));
  ck('WHATS_NEW77 mentions v7.23 features (source)', /WHATS_NEW77='[^']*স্ট্যাটাসে লিংক[^']*গ্রুপেও[^']*তরঙ্গরূপ/.test(html));

  /* ================= IB-73: স্ট্যাটাসে লিংক ================= */
  ck('IB-73: normalize adds https to a bare domain', w.__v723.normalizeUrl('example.com') === 'https://example.com');
  ck('IB-73: normalize keeps a full https URL', w.__v723.normalizeUrl('https://x.com/a?b=1') === 'https://x.com/a?b=1');
  ck('IB-73: normalize trims whitespace', w.__v723.normalizeUrl('  example.com/path  ') === 'https://example.com/path');
  ck('IB-73: normalize rejects plain words', w.__v723.normalizeUrl('not a url') === null);
  ck('IB-73: normalize rejects javascript: URLs', w.__v723.normalizeUrl('javascript:alert(1)') === null);
  ck('IB-73: normalize rejects empty + dot-less input', w.__v723.normalizeUrl('') === null && w.__v723.normalizeUrl('hello') === null);
  ck('IB-73: normalize rejects over-long URLs', w.__v723.normalizeUrl('https://example.com/' + 'a'.repeat(600)) === null);
  ck('IB-73: domainOf strips scheme/www/path', w.__v723.domainOf('https://www.example.com/a/b') === 'example.com');
  ck('IB-73: addLinkStatus stores a link status', w.__v723.addLinkStatus('example.com', 'আমার সাইট') === true
    && (storedState(w).statuses || [])[0].kind === 'link' && (storedState(w).statuses || [])[0].url === 'https://example.com'
    && (storedState(w).statuses || [])[0].text === 'আমার সাইট', JSON.stringify((storedState(w).statuses || [])[0]));
  ck('IB-73: label falls back to the domain when empty', w.__v723.addLinkStatus('https://news.example.org/x', '') === true
    && (storedState(w).statuses || [])[0].text === 'news.example.org');
  ck('IB-73: label capped at 80 chars', w.__v723.addLinkStatus('example.com', 'অ'.repeat(120)) === true
    && (storedState(w).statuses || [])[0].text.length === 80);
  ck('IB-73: invalid URL is not stored', w.__v723.addLinkStatus('not a url', 'x') === false);
  // status modal: link button + sheet flow
  w.eval("openStatus();"); await sleep(200);
  ck('IB-73: link status button exists in the modal', !!$('linkStatusBtn723'));
  w.eval("sheetInput62=function(o){ return Promise.resolve(['https://example.org','আমার লিংক']); };");
  w.eval("document.getElementById('linkStatusBtn723').click();"); await sleep(300);
  const linkSt = (storedState(w).statuses || []).find(function(s) { return s.kind === 'link' && s.url === 'https://example.org'; });
  ck('IB-73: sheet flow posts the link status', !!linkSt && linkSt.text === 'আমার লিংক', JSON.stringify(linkSt));
  ck('IB-73: modal closes after posting', !$('statusModal').classList.contains('open'));
  ck('IB-73: status view renders a clickable link card', !!w.document.querySelector('#statusView a.linkCard723[href="https://example.org"][target="_blank"]'));
  ck('IB-73: link card shows the label + domain', (w.document.querySelector('#statusView a.linkCard723') || { textContent: '' }).textContent.indexOf('আমার লিংক') >= 0
    && (w.document.querySelector('#statusView a.linkCard723') || { textContent: '' }).textContent.indexOf('example.org') >= 0);
  // 24h expiry: an old link status is not rendered
  w.eval("S.statuses.unshift({kind:'link',url:'https://old.example.com',text:'পুরনো লিংক',ts:Date.now()-25*3600*1000}); save();");
  w.eval("__v723.renderStatusView();"); await sleep(150);
  ck('IB-73: 24h-old link status is not rendered', !$('statusView').innerHTML.includes('old.example.com'));
  ck('IB-73: fresh link status still renders', !!w.document.querySelector('#statusView a.linkCard723[href="https://example.org"]'));
  w.eval("document.getElementById('statusModal').classList.remove('open');");
  w.eval("S.statuses=(S.statuses||[]).filter(function(s){ return s.kind!=='link'; }); save();");

  /* ================= IB-74: কন্ট্যাক্ট কার্ড (গ্রুপ + পাওয়া কার্ড) ================= */
  w.eval("upsertContact({key:'u:peer74',name:'বন্ধু ৭৪',username:'peer74',real:true},false);");
  // (ক) ১-১-এ পাওয়া কার্ড এখন card হিসেবে জমা হয় (আগে প্লেইন টেক্সট হতো)
  w.eval("openChat('u:peer74');"); await sleep(150);
  w.eval("receiveMsg('u:peer74',{type:'msg',kind:'contact',text:'📇 রাফি',ts:Date.now(),card:{key:'demo:rafi',name:'রাফি',username:'',phone:'',ccid:''}});"); await sleep(150);
  const got74 = w.eval("(S.chats['u:peer74']||[]).slice(-1)[0]");
  ck('IB-74: received 1-1 contact card keeps its card payload', !!got74 && !!got74.card && got74.card.key === 'demo:rafi' && got74.card.name === 'রাফি', JSON.stringify(got74));
  ck('IB-74: received 1-1 card renders as a card box', !!w.document.querySelector('#msgs .cardBox') && w.document.querySelector('#msgs .cardBox').textContent.indexOf('রাফি') >= 0);
  // card button opens the chat with that contact
  w.eval("document.querySelector('#msgs [data-addcard]').click();"); await sleep(150);
  ck('IB-74: card button opens a chat with the shared contact', w.eval("activeChat") === 'demo:rafi');
  $('backBtn').click(); await sleep(100);
  // (খ) গ্রুপে পাওয়া কার্ডও card হিসেবে জমা হয়
  const gid74 = w.eval("var g=createGroup('কার্ড গ্রুপ ৭৪',['u:peer74']); g.id");
  await sleep(300);
  w.eval("openGroup('" + gid74 + "');"); await sleep(150);
  w.eval("receiveGroupMsg({group:S.groups.find(function(x){ return x.id==='" + gid74 + "'; }),msg:{kind:'contact',text:'📇 সুমি',ts:Date.now(),card:{key:'demo:sumi',name:'সুমি',username:'',phone:'',ccid:''}},from:{key:'u:peer74',name:'বন্ধু ৭৪'}});"); await sleep(200);
  const ggot74 = w.eval("(S.chats['grp:" + gid74 + "']||[]).filter(function(m){ return m.kind==='contact'; }).slice(-1)[0]");
  ck('IB-74: received group contact card keeps its card payload', !!ggot74 && !!ggot74.card && ggot74.card.key === 'demo:sumi', JSON.stringify(ggot74));
  ck('IB-74: received group card renders as a card box', !!w.document.querySelector('#msgs .cardBox') && w.document.querySelector('#msgs .cardBox').textContent.indexOf('সুমি') >= 0);
  // (গ) গ্রুপে পাঠানো — sendKind-এর gmsg পথে card যায়
  w.eval("window.__origSendTo723=sendTo; window.__sent723=[]; sendTo=function(k,p){ window.__sent723.push({k:k,p:p}); return true; };");
  w.eval("openContactPicker();"); await sleep(150);
  w.eval("document.querySelector('#pickList [data-pick=\"demo:rafi\"]').click();"); await sleep(200);
  const gsent74 = w.eval("window.__sent723");
  const gcard = gsent74.find(function(s) { return s.p && s.p.type === 'gmsg' && s.p.msg && s.p.msg.kind === 'contact'; });
  ck('IB-74: group contact card reaches the member as gmsg', !!gcard && gcard.k === 'u:peer74', JSON.stringify(gsent74));
  ck('IB-74: group gmsg carries the card payload', !!gcard && !!gcard.p.msg.card && gcard.p.msg.card.key === 'demo:rafi', JSON.stringify(gcard && gcard.p.msg));
  ck('IB-74: group contact card stored locally too', w.eval("(S.chats['grp:" + gid74 + "']||[]).filter(function(m){ return m.kind==='contact'; }).length") === 2);
  w.eval("sendTo=window.__origSendTo723;");
  // (ঘ) অ্যাটাচ শিট + 📇 বোতাম গ্রুপে আর ব্লক করে না
  w.eval("openAttach60();"); await sleep(100);
  w.eval("document.querySelector('#attachModal60 [data-att60=\"contact\"]').click();"); await sleep(150);
  ck('IB-74: attach-sheet contact opens the picker in a group', !!$('pickModal') && $('pickModal').classList.contains('open'));
  w.eval("document.getElementById('pickModal').classList.remove('open');");
  w.eval("document.getElementById('xtCard').click();"); await sleep(150);
  ck('IB-74: extra-tools contact button opens the picker in a group', !!$('pickModal') && $('pickModal').classList.contains('open'));
  w.eval("document.getElementById('pickModal').classList.remove('open');");
  $('backBtn').click(); await sleep(100);

  /* ================= IB-75: ভয়েস তরঙ্গরূপ ================= */
  ck('IB-75: waveSeed is deterministic', w.__v723.waveSeed(123456789) === w.__v723.waveSeed(123456789));
  const h1 = w.eval("__v723.waveHeights(5,40)"), h2 = w.eval("__v723.waveHeights(6,40)"), h3 = w.eval("__v723.waveHeights(5,40)");
  ck('IB-75: waveHeights returns 40 bars in range', h1.length === 40 && h1.every(function(v) { return v >= 4 && v <= 17; }), JSON.stringify(h1.slice(0, 6)));
  ck('IB-75: different messages get different stable shapes', JSON.stringify(h1) !== JSON.stringify(h2) && JSON.stringify(h1) === JSON.stringify(h3));
  const stubAud = { duration: 10, currentTime: 0 };
  ck('IB-75: waveSeek moves playback to the tapped fraction', w.__v723.waveSeek(null, stubAud, 0.5) === true && stubAud.currentTime === 5);
  ck('IB-75: waveSeek clamps the fraction', w.__v723.waveSeek(null, stubAud, 2) === true && stubAud.currentTime === 10);
  ck('IB-75: waveSeek refuses audio without duration', w.__v723.waveSeek(null, { duration: NaN, currentTime: 0 }, 0.5) === false);
  ck('IB-75: drawWave is safe with no canvas context (jsdom)', w.__v723.drawWave(w.document.createElement('canvas'), 3, 0) === false);
  // chat voice player: progress overlay + click-to-seek
  w.eval("openChat('u:peer74');"); await sleep(150);
  w.eval("sendMsg('audio','" + TINY_AUD + "');"); await sleep(300);
  ck('IB-75: voice player wrapper exists for the sent audio', !!w.document.querySelector('#msgs .vp66'));
  ck('IB-75: progress overlay sits over the waveform', !!w.document.querySelector('#msgs .vp66 .waveProg723'));
  ck('IB-75: waveform canvas is click-seekable', !!(w.document.querySelector('#msgs .vp66 canvas') || {})._w723
    && w.document.querySelector('#msgs .vp66 canvas').style.cursor === 'pointer');
  // voice status: audio + waveform in the status view
  w.eval("S.statuses.unshift({kind:'voice',audio:'" + TINY_AUD + "',text:'🎤 ভয়েস স্ট্যাটাস',ts:Date.now()}); save();");
  w.eval("openStatus();"); await sleep(200);
  ck('IB-75: voice status renders playable audio in the view', !!w.document.querySelector('#statusView .voiceStatus723 audio'));
  ck('IB-75: voice status renders a waveform canvas', !!w.document.querySelector('#statusView canvas.wvCv723'));
  ck('IB-75: voice status canvas is seekable', !!(w.document.querySelector('#statusView canvas.wvCv723') || {})._w723);
  w.eval("document.getElementById('statusModal').classList.remove('open');");
  $('backBtn').click(); await sleep(100);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
