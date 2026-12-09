/* v7.22ib checks (NEXT_VERSION_SCOPE IB-70 + IB-71 + IB-72 — লুপ লাইন; শুধু বাকি ফাঁক):
 *  IB-70: একসাথে ছবি — মূল কাজ v6.7 (__ms67) আগেই আছে। ফাঁক: (ক) একসাথে
 *         পাঠানো ছবিতে ক্যাপশন (স্ট্রিপে ঘর, প্রথম ছবিতে বসে); (খ) গ্রুপে
 *         ছবি যেত না — এখন সদস্যদের কাছে gmsg-এ ছবি যায় (৬০০KB সীমাসহ)।
 *  IB-71: প্রোফাইল বায়ো — S.profile.bio (সর্বোচ্চ ১৪০ অক্ষর), প্রোফাইল
 *         পেজে দেখায় + বদলানো যায়; myInfo-তে যায়, বন্ধুর ডিভাইসে
 *         কন্ট্যাক্টে জমা হয়; চ্যাট হেডে বন্ধুর বায়ো দেখায়।
 *  IB-72: অফলাইন কিউ — সব মেসেজের: (ক) ছবি কিউ হয় (⏳ চিহ্ন, dataUrl
 *         ডুপ্লিকেট ছাড়া, ফ্লাশে চ্যাট থেকে খুঁজে পাঠানো); (খ) ভয়েস
 *         মেসেজ এখন আসলেই পাঠানো হয় (আগে শুধু "বন্ধু অফলাইনে" নোট),
 *         ব্যর্থ হলে কিউয়ে জমে; (গ) ⏳ কিউ বোতাম + মোডাল (এখনই পাঠান /
 *         কিউ থেকে মুছুন)।
 * Run: node test-v722ibfeat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.63', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v722ib hooks exposed', !!w.__v722ib && w.__v722ib.version === '7.22');
  ck('v722 hooks still intact', !!w.__v722 && w.__v722.version === '7.22');
  ck('v721 hooks still intact', !!w.__v721 && w.__v721.version === '7.21');
  ck('v720 hooks still intact', !!w.__v720 && w.__v720.version === '7.20');
  ck('fallback web version bumped to 7.63', w.__v76 && w.__v76.WEB_VER === '7.63', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.63', w.__v77feat && w.__v77feat.WEB_VER === '7.63', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.63', !!(w.__v78reels && w.__v78reels.version === '7.63'));
  ck('WHATS_NEW77 mentions v7.22 features (source)', /WHATS_NEW77='[^']*ক্যাপশনসহ[^']*আমার সম্পর্কে[^']*অফলাইন কিউ এখন সব মেসেজের/.test(html));

  /* ================= IB-71: প্রোফাইল বায়ো ================= */
  ck('IB-71: bio empty at first', w.__v722ib.getBio() === '');
  ck('IB-71: bio placeholder shown', !!$('profBio722') && $('profBio722').textContent.indexOf('আমার সম্পর্কে কিছু লিখুন') >= 0);
  ck('IB-71: bio edit button exists', !!$('bioEditBtn722'));
  w.eval("__v722ib.setBio('ঢাকায় থাকি, গান শুনতে ভালোবাসি');");
  ck('IB-71: setBio/getBio round-trip', w.__v722ib.getBio() === 'ঢাকায় থাকি, গান শুনতে ভালোবাসি');
  ck('IB-71: bio shown on the profile page', $('profBio722').textContent === 'ঢাকায় থাকি, গান শুনতে ভালোবাসি');
  ck('IB-71: bio persisted in state', (storedState(w).profile || {}).bio === 'ঢাকায় থাকি, গান শুনতে ভালোবাসি', JSON.stringify((storedState(w) || {}).profile));
  ck('IB-71: myInfo carries the bio', w.eval("myInfo().bio") === 'ঢাকায় থাকি, গান শুনতে ভালোবাসি');
  w.eval("__v722ib.setBio('" + 'অ'.repeat(200) + "');");
  ck('IB-71: bio capped at 140 chars', w.__v722ib.getBio().length === 140, 'len=' + w.__v722ib.getBio().length);
  w.eval("__v722ib.setBio('');");
  ck('IB-71: bio cleared back to placeholder', $('profBio722').textContent.indexOf('আমার সম্পর্কে কিছু লিখুন') >= 0);
  // peer bio: stored via upsertContact, shown in the chat head
  w.eval("upsertContact({key:'u:peer1',name:'বন্ধু',username:'peer1',bio:'ক্রিকেট ভালোবাসি'},true);");
  ck('IB-71: peer bio stored on the contact', (w.eval("S.contacts.find(function(c){ return c.key==='u:peer1'; })") || {}).bio === 'ক্রিকেট ভালোবাসি');
  w.eval("openChat('u:peer1');"); await sleep(150);
  ck('IB-71: peer bio shown in the chat head', $('chStatus').textContent.indexOf('ক্রিকেট ভালোবাসি') >= 0, $('chStatus').textContent);
  $('backBtn').click(); await sleep(100);

  /* ================= IB-70 (ক): একসাথে ছবিতে ক্যাপশন ================= */
  w.eval("upsertContact({key:'u:cap1',name:'ক্যাপ বন্ধু',username:'cap1',real:true},false);");
  w.eval("openChat('u:cap1'); pendingQ='orig';"); await sleep(150);
  w.eval(`(function(){
    var inp=document.getElementById('imgFile');
    var fs=[new File(['AAA'],'a.png',{type:'image/png'}), new File(['BBB'],'b.png',{type:'image/png'})];
    Object.defineProperty(inp,'files',{value:fs,configurable:true});
    inp.dispatchEvent(new window.Event('change',{bubbles:true}));
  })()`);
  await sleep(600);
  ck('IB-70: multi-pick preview shows 2 thumbnails', w.document.querySelectorAll('#msThumbs67 img').length === 2);
  ck('IB-70: multi caption input appears in the strip', !!$('msCapInput722'));
  $('msCapInput722').value = 'আমার ক্যাপশন';
  w.eval("document.getElementById('msSend67').click();"); await sleep(300);
  const capImgs = w.eval("(S.chats['u:cap1']||[]).filter(function(m){ return m.kind==='image'; })");
  ck('IB-70: both images sent', capImgs.length === 2, 'n=' + capImgs.length);
  ck('IB-70: caption sits on the FIRST image only', capImgs.length === 2 && capImgs[0].caption === 'আমার ক্যাপশন' && !capImgs[1].caption, JSON.stringify(capImgs.map(function(m){ return m.caption || null; })));
  ck('IB-70: caption input cleared after send', $('msCapInput722') ? $('msCapInput722').value === '' : true);
  $('backBtn').click(); await sleep(100);

  /* ================= IB-70 (খ): গ্রুপে ছবি ================= */
  const gid70 = w.eval("var g=createGroup('টেস্ট গ্রুপ ৭২২',['u:cap1']); g.id");
  await sleep(300);
  w.eval("openGroup('" + gid70 + "');"); await sleep(150);
  w.eval("window.__sent722=[]; window.__origSendTo722=sendTo; sendTo=function(k,p){ window.__sent722.push({k:k,p:p}); return true; };");
  w.eval("deliverImage('" + TINY_PNG + "','গ্রুপ ক্যাপশন');"); await sleep(200);
  const gsent = w.eval("window.__sent722");
  const gimg = gsent.find(function(s) { return s.p && s.p.type === 'gmsg' && s.p.msg && s.p.msg.kind === 'image'; });
  ck('IB-70: group image reaches the member as gmsg', !!gimg && gimg.k === 'u:cap1', JSON.stringify(gsent));
  ck('IB-70: group image carries the caption', !!gimg && gimg.p.msg.caption === 'গ্রুপ ক্যাপশন', JSON.stringify(gimg && gimg.p.msg));
  ck('IB-70: group image stored locally too', w.eval("(S.chats['grp:" + gid70 + "']||[]).filter(function(m){ return m.kind==='image'; }).length") === 1);
  w.eval("sendTo=window.__origSendTo722;");
  $('backBtn').click(); await sleep(100);

  /* ================= IB-72 (ক): ছবির অফলাইন কিউ ================= */
  w.eval("upsertContact({key:'u:qimg1',name:'কিউ বন্ধু',username:'qimg1',real:true},false);");
  w.eval("openChat('u:qimg1');"); await sleep(150);
  w.eval("window.__origGetConn722=getConn; getConn=function(){ return null; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:false,configurable:true});");
  w.eval("deliverImage('" + TINY_PNG + "');"); await sleep(250);
  const q72 = storedState(w).offQ || [];
  ck('IB-72: offline image queued (media entry)', q72.length === 1 && q72[0].kind === 'image' && q72[0].media === true && q72[0].cid === 'u:qimg1', JSON.stringify(q72));
  ck('IB-72: image dataUrl NOT duplicated in the queue entry', q72.length === 1 && !q72[0].text, JSON.stringify(q72[0] && Object.keys(q72[0])));
  ck('IB-72: queued flag sits on the image message', w.eval("S.chats['u:qimg1'][0].queued") === true);
  ck('IB-72: waiting label on the image message', !!w.document.querySelector('#msgs .qTag714'));
  ck('IB-72: queue button visible with count', !!$('queueBtn722') && $('queueBtn722').style.display !== 'none' && $('queueBtn722').textContent.indexOf('⏳') >= 0, $('queueBtn722') ? $('queueBtn722').textContent : 'no btn');
  // queue modal lists the image; manual flush sends it (backfill from the chat)
  w.eval("document.getElementById('queueBtn722').click();"); await sleep(150);
  ck('IB-72: queue modal opens and lists the image', !!$('queueModal722') && $('queueModal722').classList.contains('open') && $('qBody722').textContent.indexOf('📷 ছবি') >= 0, $('qBody722') ? $('qBody722').textContent.slice(0, 80) : 'no body');
  w.eval("window.__sent722=[]; sendTo=function(k,p){ window.__sent722.push({k:k,p:p}); return true; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:true,configurable:true});");
  w.eval("document.getElementById('qFlush722').click();"); await sleep(250);
  const sentImg = w.eval("window.__sent722");
  ck('IB-72: manual flush sends the queued image (text backfilled)', sentImg.length === 1 && sentImg[0].p.type === 'msg' && sentImg[0].p.kind === 'image' && sentImg[0].p.text === TINY_PNG, JSON.stringify(sentImg));
  ck('IB-72: queue empty after image flush', (storedState(w).offQ || []).length === 0);
  ck('IB-72: queued flag cleared after image flush', w.eval("S.chats['u:qimg1'][0].queued") !== true);
  ck('IB-72: queue button hidden when the queue is empty', $('queueBtn722').style.display === 'none');
  w.eval("sendTo=window.__origSendTo722; getConn=window.__origGetConn722;");
  $('backBtn').click(); await sleep(100);

  /* ================= IB-72 (খ): ভয়েস মেসেজ আসলেই যায় + ব্যর্থ হলে কিউ ================= */
  w.eval("upsertContact({key:'u:aud1',name:'ভয়েস বন্ধু',username:'aud1',real:true},false);");
  w.eval("openChat('u:aud1');"); await sleep(150);
  w.eval("window.__sent722=[]; sendTo=function(k,p){ window.__sent722.push({k:k,p:p}); return true; };");
  w.eval("sendMsg('audio','" + TINY_AUD + "');"); await sleep(200);
  const sentAud = w.eval("window.__sent722");
  ck('IB-72: voice message is REALLY sent (sendTo called)', sentAud.length === 1 && sentAud[0].p.type === 'msg' && sentAud[0].p.kind === 'audio' && sentAud[0].p.text === TINY_AUD, JSON.stringify(sentAud));
  ck('IB-72: sent voice message is not queued', (storedState(w).offQ || []).length === 0);
  // __o.sendMsg path (recorder flow) also sends
  w.eval("window.__sent722=[];");
  w.eval("__o.sendMsg('audio','" + TINY_AUD + "');"); await sleep(200);
  ck('IB-72: __o.sendMsg audio path also sends', w.eval("window.__sent722").length === 1 && w.eval("window.__sent722")[0].p.kind === 'audio');
  // offline voice queues
  w.eval("sendTo=function(k,p){ return false; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:false,configurable:true});");
  w.eval("sendMsg('audio','" + TINY_AUD + "');"); await sleep(250);
  const qAud = storedState(w).offQ || [];
  ck('IB-72: offline voice message queued', qAud.length === 1 && qAud[0].kind === 'audio' && qAud[0].media === true, JSON.stringify(qAud));
  ck('IB-72: offline voice shows the waiting label', !!w.document.querySelector('#msgs .qTag714'));
  // per-item delete from the queue modal
  w.eval("document.getElementById('queueBtn722').click();"); await sleep(150);
  ck('IB-72: queue modal lists the voice message', $('qBody722').textContent.indexOf('🎤 ভয়েস মেসেজ') >= 0);
  w.eval("document.querySelector('#qBody722 [data-qdel722=\"0\"]').click();"); await sleep(150);
  ck('IB-72: queue item deleted from the modal', (storedState(w).offQ || []).length === 0);
  ck('IB-72: deleted queue item loses its queued flag', w.eval("S.chats['u:aud1'].slice().reverse().find(function(m){ return m.kind==='audio'; }).queued") !== true);
  // flush the voice message via the modal button after re-queueing
  w.eval("sendMsg('audio','" + TINY_AUD + "');"); await sleep(250);
  ck('IB-72: voice re-queued', (storedState(w).offQ || []).length === 1);
  w.eval("window.__sent722=[]; sendTo=function(k,p){ window.__sent722.push({k:k,p:p}); return true; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:true,configurable:true});");
  w.eval("document.getElementById('queueBtn722').click();"); await sleep(150);
  w.eval("document.getElementById('qFlush722').click();"); await sleep(250);
  ck('IB-72: modal flush sends the queued voice message', w.eval("window.__sent722").length === 1 && w.eval("window.__sent722")[0].p.kind === 'audio');
  ck('IB-72: queue empty after voice flush', (storedState(w).offQ || []).length === 0);
  // demo contact is never queued (image + voice)
  w.eval("sendTo=window.__origSendTo722; getConn=window.__origGetConn722;");
  w.eval("openChat('demo:rafi');"); await sleep(150);
  w.eval("Object.defineProperty(navigator,'onLine',{value:false,configurable:true});");
  w.eval("deliverImage('" + TINY_PNG + "');"); await sleep(200);
  ck('IB-72: demo image is not queued', (storedState(w).offQ || []).length === 0);
  w.eval("Object.defineProperty(navigator,'onLine',{value:true,configurable:true});");
  $('backBtn').click(); await sleep(100);

  /* ================= IB-72 regression: text queue still flushes ================= */
  w.eval("openChat('u:qimg1');"); await sleep(150);
  w.eval("getConn=function(){ return null; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:false,configurable:true});");
  $('msgInput').value = 'টেক্সট কিউ পরীক্ষা';
  $('sendBtn').click(); await sleep(200);
  ck('IB-72: offline text still queues (v7.14 path)', (storedState(w).offQ || []).length === 1 && (storedState(w).offQ || [])[0].kind === 'text');
  w.eval("window.__sent722=[]; sendTo=function(k,p){ window.__sent722.push({k:k,p:p}); return true; };");
  w.eval("Object.defineProperty(navigator,'onLine',{value:true,configurable:true});");
  w.eval("__v714.flushOffQ(true);"); await sleep(200);
  ck('IB-72: text flush still sends via the wrapped flush', w.eval("window.__sent722").length === 1 && w.eval("window.__sent722")[0].p.text === 'টেক্সট কিউ পরীক্ষা');
  ck('IB-72: text queue empty after flush', (storedState(w).offQ || []).length === 0);
  w.eval("sendTo=window.__origSendTo722; getConn=window.__origGetConn722;");
  $('backBtn').click(); await sleep(100);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
