/* v7.24 checks (NEXT_VERSION_SCOPE IB-76 + IB-79 + IB-80 — লুপ লাইন):
 *  IB-76: পড়ার রসিদ বন্ধের সুইচ — v7.18-এর read-ack আগেই ছিল। ফাঁক:
 *         (ক) বন্ধ থাকলে sendReadAck718 কিছু পাঠাবে না, ackSent718-ও মার্ক
 *         করবে না; (খ) আসা read-ack উপেক্ষা হবে; (গ) renderMsgs গেটে নীল
 *         ✓✓/পড়ার সময় দেখাবে না। সৎ সীমা: ডেমো-উত্তরের ডেটা-মার্কিং
 *         (v7.18 demoReply র‍্যাপ) বন্ধ করা হয়নি — শুধু দেখানো হয় না।
 *  IB-79: চ্যাট PDF রপ্তানি — .txt এক্সপোর্ট (v6.6) আগেই ছিল। নতুন:
 *         প্রিন্ট-বান্ধব HTML + print() ('Save as PDF' বাছলেই PDF),
 *         সর্বোচ্চ ২০০০ মেসেজ, পপআপ ব্লক হলে টোস্ট। হাবের এক্সপোর্ট
 *         বোতামের পাশে 📄 PDF রপ্তানি বোতাম।
 *  IB-80: মেসেজ রিমাইন্ডার — নির্ধারিত মেসেজ (v7.18) পাঠানোর জন্য, এটা
 *         নিজের পড়ার/উত্তরের জন্য। লম্বা-চাপের শিটে ⏰ রিমাইন্ডার:
 *         ১০ মিনিট / ১ ঘণ্টা / আগামীকাল সকাল ৯টা; ৩০ সে চেকার; এক্সট্রা
 *         টুলস বারে তালিকা (চ্যাট খুলুন + মুছুন)। সৎ সীমা: অ্যাপ খোলা
 *         থাকলেই আসবে; শুধু এই ডিভাইসে।
 * Run: node test-v724feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.48', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v724 hooks exposed', !!w.__v724 && w.__v724.version === '7.24');
  ck('v723 hooks still intact', !!w.__v723 && w.__v723.version === '7.23');
  ck('fallback web version bumped to 7.48', w.__v76 && w.__v76.WEB_VER === '7.48', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.48', w.__v77feat && w.__v77feat.WEB_VER === '7.48', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.48', !!(w.__v78reels && w.__v78reels.version === '7.48'));
  ck('WHATS_NEW77 mentions v7.24 features (source)', /WHATS_NEW77='[^']*পড়ার রসিদ বন্ধ[^']*PDF রপ্তানি[^']*মেসেজ রিমাইন্ডার/.test(html));

  // sheetChoice62 stub: resolves window.__sheetPick724 (set per test)
  w.eval("window.__sheetPick724=null; sheetChoice62=function(o){ return Promise.resolve(window.__sheetPick724); };");

  /* ================= IB-76: পড়ার রসিদ বন্ধের সুইচ ================= */
  ck('IB-76: read-receipt switch defaults to OFF', w.__v724.readOff() === false && storedState(w).settings.readReceiptOff === false);
  ck('IB-76: switch card exists in settings next to the last-seen card', !!$('rrCard724') && !!$('swRr724')
    && ($('rrCard724').textContent.indexOf('পড়ার রসিদ বন্ধ') >= 0) && ($('rrCard724').textContent.indexOf('পড়ার খবর') >= 0),
    'lsCard next: ' + String($('lsCard712') && $('lsCard712').nextElementSibling && $('lsCard712').nextElementSibling.id));
  w.eval("document.getElementById('swRr724').click();"); await sleep(100);
  ck('IB-76: switching ON persists the setting', w.__v724.readOff() === true && storedState(w).settings.readReceiptOff === true);
  w.eval("document.getElementById('swRr724').click();"); await sleep(100);
  ck('IB-76: switching OFF again restores the default', w.__v724.readOff() === false && storedState(w).settings.readReceiptOff === false);

  // chat setup: one own message to observe read ticks on
  w.eval("upsertContact({key:'u:peer74',name:'বন্ধু ৭৪',username:'peer74',real:true},false);");
  w.eval("openChat('u:peer74');"); await sleep(150);
  w.eval("sendMsg('text','হ্যালো ৭৬');"); await sleep(150);
  const myTs76 = w.eval("(S.chats['u:peer74']||[]).slice(-1)[0].ts");
  ck('IB-76: own message stored for the ack tests', typeof myTs76 === 'number', String(myTs76));

  // (খ) incoming read-ack is ignored while OFF
  w.eval("__v724.setReadOff(true);");
  w.eval("__v718.onReadAck('u:peer74',{type:'read-ack',ids:[" + myTs76 + "]});"); await sleep(100);
  ck('IB-76: incoming read-ack is ignored while OFF', w.eval("(S.chats['u:peer74']||[]).find(function(m){ return m.ts===" + myTs76 + "; })").read718 !== true);
  // (খ) incoming read-ack works while ON
  w.eval("__v724.setReadOff(false);");
  w.eval("__v718.onReadAck('u:peer74',{type:'read-ack',ids:[" + myTs76 + "]});"); await sleep(100);
  ck('IB-76: incoming read-ack marks the message while ON', w.eval("(S.chats['u:peer74']||[]).find(function(m){ return m.ts===" + myTs76 + "; })").read718 === true);
  // (গ) blue tick shown while ON, hidden while OFF, back while ON
  w.eval("renderMsgs();"); await sleep(100);
  const mtOn = w.document.querySelectorAll('#msgs .msg.me .mt');
  ck('IB-76: blue tick + read time shown while ON', mtOn.length > 0 && mtOn[mtOn.length - 1].textContent.indexOf('পড়া হয়েছে') >= 0, mtOn.length ? mtOn[mtOn.length - 1].textContent : 'no .mt');
  w.eval("__v724.setReadOff(true);"); await sleep(100);
  const mtOff = w.document.querySelectorAll('#msgs .msg.me .mt');
  ck('IB-76: blue tick hidden while OFF (grey ticks stay)', mtOff.length > 0 && mtOff[mtOff.length - 1].textContent.indexOf('পড়া হয়েছে') < 0 && mtOff[mtOff.length - 1].textContent.indexOf('✓✓') >= 0, mtOff.length ? mtOff[mtOff.length - 1].textContent : 'no .mt');
  w.eval("__v724.setReadOff(false);"); await sleep(100);
  const mtBack = w.document.querySelectorAll('#msgs .msg.me .mt');
  ck('IB-76: blue tick comes back when switched ON again', mtBack.length > 0 && mtBack[mtBack.length - 1].textContent.indexOf('পড়া হয়েছে') >= 0);

  // (ক) sendReadAck sends nothing + marks nothing while OFF; sends + marks while ON
  $('backBtn').click(); await sleep(100);
  w.eval("receiveMsg('u:peer74',{type:'msg',text:'উত্তর ৭৬',ts:Date.now()});"); await sleep(100);
  const themTs76 = w.eval("(S.chats['u:peer74']||[]).filter(function(m){ return m.from==='them'; }).slice(-1)[0].ts");
  w.eval("window.__origSendTo724=sendTo; window.__sent724=[]; sendTo=function(k,p){ window.__sent724.push({k:k,p:p}); return true; };");
  w.eval("__v724.setReadOff(true);");
  w.eval("__v718.sendReadAck('u:peer74');"); await sleep(100);
  ck('IB-76: sendReadAck sends nothing while OFF', w.eval("window.__sent724.filter(function(s){ return s.p&&s.p.type==='read-ack'; }).length") === 0);
  ck('IB-76: sendReadAck marks no ackSent while OFF', w.eval("(S.chats['u:peer74']||[]).filter(function(m){ return m.from==='them'; }).every(function(m){ return !m.ackSent718; })") === true);
  w.eval("__v724.setReadOff(false);");
  w.eval("__v718.sendReadAck('u:peer74');"); await sleep(100);
  ck('IB-76: sendReadAck sends the read-ack while ON', w.eval("window.__sent724.filter(function(s){ return s.p&&s.p.type==='read-ack'; }).length") >= 1
    && w.eval("window.__sent724.filter(function(s){ return s.p&&s.p.type==='read-ack'; })[0].p.ids.indexOf(" + themTs76 + ")") >= 0);
  ck('IB-76: sendReadAck marks ackSent while ON', w.eval("(S.chats['u:peer74']||[]).filter(function(m){ return m.from==='them'; }).every(function(m){ return !!m.ackSent718; })") === true);
  w.eval("sendTo=window.__origSendTo724;");

  // (ঘ) demo-reply marking: data may be marked, but the display gate hides it while OFF
  w.eval("var c=contactByKey('u:peer74'); c.demo=true; c.replies=['হ্যাঁ, বলো!']; save();");
  w.eval("__v724.setReadOff(true);");
  w.eval("openChat('u:peer74');"); await sleep(150);
  w.eval("sendMsg('text','ডেমো টেস্ট ৭৬');"); await sleep(150);
  const demoTs76 = w.eval("(S.chats['u:peer74']||[]).slice(-1)[0].ts");
  let demoMarked = false;
  for (let i = 0; i < 18; i++) {
    await sleep(500);
    if (w.eval("var dts76=" + demoTs76 + "; (S.chats['u:peer74']||[]).some(function(m){ return m.ts===dts76&&m.read718; })")) { demoMarked = true; break; }
  }
  ck('IB-76: demo reply marks the message read in data (v7.18 sim)', demoMarked === true);
  w.eval("renderMsgs();"); await sleep(100);
  const mtDemo = w.document.querySelectorAll('#msgs .msg.me .mt');
  ck('IB-76: demo-marked message shows NO blue tick while OFF', mtDemo.length > 0 && mtDemo[mtDemo.length - 1].textContent.indexOf('পড়া হয়েছে') < 0, mtDemo.length ? mtDemo[mtDemo.length - 1].textContent : 'no .mt');
  w.eval("__v724.setReadOff(false);");

  /* ================= IB-79: চ্যাট PDF রপ্তানি ================= */
  ck('IB-79: exportChatPdf function exists', typeof w.__v724.exportChatPdf === 'function' && typeof w.__v724.buildChatPdfHtml === 'function');
  ck('IB-79: PDF button sits next to the hub export button', !!$('hubExportPdf724') && $('hubExportPdf724').textContent.indexOf('PDF') >= 0
    && $('hubExport66') && $('hubExport66').nextElementSibling && $('hubExport66').nextElementSibling.id === 'hubExportPdf724');
  const pdfHtml = w.__v724.buildChatPdfHtml('u:peer74');
  ck('IB-79: PDF html has the chat name, a message and the Save-as-PDF note', pdfHtml.indexOf('বন্ধু ৭৪') >= 0 && pdfHtml.indexOf('হ্যালো ৭৬') >= 0 && pdfHtml.indexOf('Save as PDF') >= 0);
  w.eval("S.chats['u:peer74'].push({from:'me',kind:'text',text:'<b>ইনজেকশন</b> & \"কোট\"',ts:Date.now()}); save();");
  const pdfEsc = w.__v724.buildChatPdfHtml('u:peer74');
  ck('IB-79: message text is HTML-escaped in the PDF', pdfEsc.indexOf('&lt;b&gt;ইনজেকশন&lt;/b&gt;') >= 0 && pdfEsc.indexOf('<b>ইনজেকশন</b>') < 0);
  w.eval("S.chats['u:peer74'].push({from:'me',kind:'image',text:'',ts:Date.now()+1}); S.chats['u:peer74'].push({from:'them',kind:'audio',text:'',ts:Date.now()+2}); S.chats['u:peer74'].push({from:'me',kind:'file',text:'',file:{name:'নোট.pdf'},ts:Date.now()+3}); save();");
  const pdfKinds = w.__v724.buildChatPdfHtml('u:peer74');
  ck('IB-79: image/audio/file become text placeholders', pdfKinds.indexOf('[ছবি]') >= 0 && pdfKinds.indexOf('[ভয়েস মেসেজ]') >= 0 && pdfKinds.indexOf('[ফাইল] নোট.pdf') >= 0);
  w.eval("var a=[]; for(var i=1;i<=2005;i++) a.push({from:'me',kind:'text',text:'MSG-'+i,ts:Date.now()+i}); S.chats['u:big74']=a; save();");
  const pdfBig = w.__v724.buildChatPdfHtml('u:big74');
  ck('IB-79: 2000 cap keeps the last 2000 with a note', pdfBig.indexOf('শেষ ২০০০টি') >= 0 && pdfBig.indexOf('>MSG-5<') < 0 && pdfBig.indexOf('>MSG-6<') >= 0 && pdfBig.indexOf('>MSG-2005<') >= 0);
  // window.open + print flow (mocked window)
  w.eval("window.__origOpen724=window.open; window.open=function(){ var d={html:'',write:function(s){ d.html+=s; },close:function(){}}; window.__pdfDoc724=d; return {document:d,focus:function(){},print:function(){ window.__pdfPrinted724=true; }}; };");
  w.eval("window.__sheetPick724='u:peer74';");
  await w.__v724.exportChatPdf(); await sleep(150);
  ck('IB-79: export opens a print window and calls print()', w.eval("window.__pdfPrinted724") === true
    && w.eval("window.__pdfDoc724.html").indexOf('বন্ধু ৭৪') >= 0 && w.eval("window.__pdfDoc724.html").indexOf('হ্যালো ৭৬') >= 0);
  // popup blocked -> toast
  w.eval("window.open=function(){ return null; };");
  await w.__v724.exportChatPdf(); await sleep(150);
  ck('IB-79: blocked popup is reported with a toast', $('toast').textContent.indexOf('পপআপ') >= 0, $('toast').textContent);
  w.eval("window.open=window.__origOpen724;");

  /* ================= IB-80: মেসেজ রিমাইন্ডার ================= */
  const opts80 = w.eval("__v724.remTimeOptions()");
  ck('IB-80: 10-minute option is ~10 minutes ahead', Math.abs(opts80[0].at - (Date.now() + 10 * 60 * 1000)) < 10000, String(opts80[0].at - Date.now()));
  ck('IB-80: 1-hour option is ~1 hour ahead', Math.abs(opts80[1].at - (Date.now() + 60 * 60 * 1000)) < 10000, String(opts80[1].at - Date.now()));
  ck('IB-80: tomorrow-9am option is tomorrow at 9:00', w.eval("var o=__v724.remTimeOptions(); var t9=new Date(); t9.setDate(t9.getDate()+1); t9.setHours(9,0,0,0); Math.abs(o[2].at-t9.getTime())<5000 && new Date(o[2].at).getHours()===9"));
  const idx76 = w.eval("(S.chats['u:peer74']||[]).findIndex(function(m){ return m.text==='হ্যালো ৭৬'; })");
  const rem80 = w.eval("__v724.addReminder('u:peer74'," + idx76 + ",'10m')");
  ck('IB-80: reminder is stored with chat, time and text', !!rem80 && rem80.cid === 'u:peer74' && rem80.done === false
    && (rem80.text || '').indexOf('হ্যালো ৭৬') >= 0 && Math.abs(rem80.at - (Date.now() + 10 * 60 * 1000)) < 10000
    && (storedState(w).reminders724 || []).length >= 1, JSON.stringify(rem80));
  ck('IB-80: unknown time choice adds nothing', w.__v724.addReminder('u:peer74', idx76, 'bogus') === null);
  // checker fires a past-due reminder
  w.eval("__v724.remList()[0].at=Date.now()-1000; save();");
  const fired80 = w.__v724.checkReminders();
  ck('IB-80: checker fires a due reminder (toast + done)', fired80 === true && $('toast').textContent.indexOf('রিমাইন্ডার') >= 0
    && w.eval("__v724.remList()[0].done") === true, $('toast').textContent);
  // checker ignores a future reminder
  const rem80b = w.eval("__v724.addReminder('u:peer74'," + idx76 + ",'1h')");
  ck('IB-80: checker ignores a future reminder', w.__v724.checkReminders() === false && rem80b.done === false);
  // list UI
  w.__v724.openRemList(); await sleep(100);
  ck('IB-80: reminder list opens with text, chat name and the honest limit', !!$('remSheet724')
    && $('remSheet724').textContent.indexOf('হ্যালো ৭৬') >= 0 && $('remSheet724').textContent.indexOf('বন্ধু ৭৪') >= 0
    && $('remSheet724').textContent.indexOf('অ্যাপ খোলা থাকলেই রিমাইন্ডার আসবে') >= 0);
  // delete from the list
  w.eval("document.querySelector('#remSheet724 [data-remdel724]').click();"); await sleep(150);
  ck('IB-80: delete removes the pending reminder', w.eval("__v724.remList().filter(function(r){ return !r.done; }).length") === 0
    && $('remSheet724').textContent.indexOf('কোনো রিমাইন্ডার বসানো নেই') >= 0);
  // open-chat from the list
  const rem80c = w.eval("__v724.addReminder('u:peer74'," + idx76 + ",'10m')");
  w.__v724.openRemList(); await sleep(100);
  w.eval("document.querySelector('#remSheet724 [data-remgo724]').click();"); await sleep(600);
  ck('IB-80: open-chat opens the chat and highlights the message', w.eval("activeChat") === 'u:peer74' && !$('remSheet724')
    && !!w.document.querySelector('#msgs .msg[style*="outline"]'), 'activeChat=' + w.eval("activeChat"));
  // long-press sheet button + flow
  w.eval("openStkReactSheet51('u:peer74'," + idx76 + ");"); await sleep(100);
  ck('IB-80: long-press sheet has a reminder button', !!$('stkRRem724') && $('stkRRem724').textContent.indexOf('রিমাইন্ডার') >= 0);
  const before80 = w.eval("__v724.remList().filter(function(r){ return !r.done; }).length");
  w.eval("window.__sheetPick724='1h'; document.getElementById('stkRRem724').click();"); await sleep(200);
  ck('IB-80: sheet flow adds a 1-hour reminder', w.eval("__v724.remList().filter(function(r){ return !r.done; }).length") === before80 + 1
    && $('toast').textContent.indexOf('রিমাইন্ডার বসেছে') >= 0, $('toast').textContent);
  // extra-tools button
  ck('IB-80: extra-tools bar has a reminder button that opens the list', !!$('remListBtn724')
    && (w.eval("document.getElementById('remListBtn724').click();"), true) && !!$('remSheet724'));
  w.eval("var s=document.getElementById('remSheet724'); if(s) s.remove();");
  $('backBtn').click(); await sleep(100);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
