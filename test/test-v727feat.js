/* v7.34 checks (NEXT_VERSION_SCOPE IB-89 + IB-91 + IB-92 — লুপ লাইন):
 *  IB-89: নিজের স্ট্যাটাস মুছে ফেলা — স্ট্যাটাস মোডালে প্রতিটি
 *         স্ট্যাটাসের পাশে 🗑️ মুছুন বোতাম; চাপ দিলে ওই স্ট্যাটাসটাই
 *         S.statuses থেকে মুছে যায় (সেভসহ), স্ট্রিপের রিং আপডেট হয়;
 *         লেখা/ছবি — সব ধরনের স্ট্যাটাসেই বোতাম বসে।
 *  IB-91: কল লগ রপ্তানি — কল পেজে 📤 রপ্তানি বার (TXT/CSV); টেক্সটে
 *         নাম/দিক/ধরন/তারিখ-সময়/স্থায়িত্ব থাকে; খালি লগে রপ্তানি হয়
 *         না; ডাউনলোডে call-all-call-log-YYYY-MM-DD নাম হয়।
 *  IB-92: চ্যাটের লেখার আকার — সেটিংসে ছোট/মাঝারি/বড়; পছন্দ
 *         S.settings.chatFont727-এ সেভ হয়; #msgs-এ fsSmall727/
 *         fsLarge727 ক্লাস বসে; renderMsgs-এর পরেও ক্লাস থাকে।
 * Run: node test-v727feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.70', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      w.__fakeCtx727 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx727; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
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
  ck('v727 hooks exposed', !!w.__v727 && w.__v727.version === '7.27');
  ck('v726 hooks still intact', !!w.__v726 && w.__v726.version === '7.26');
  ck('fallback web version bumped to 7.70', w.__v76 && w.__v76.WEB_VER === '7.70', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.70', w.__v77feat && w.__v77feat.WEB_VER === '7.70', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.70', !!(w.__v78reels && w.__v78reels.version === '7.70'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', /WHATS_NEW77='[^']*স্ট্যাটাস মোছা[^']*কল লগ রপ্তানি[^']*লেখার আকার/.test(html));

  /* ================= IB-89: নিজের স্ট্যাটাস মুছে ফেলা ================= */
  w.eval("openStatus();"); await sleep(50);
  $('statusTxt').value = 'প্রথম স্ট্যাটাস';
  $('statusSave').click(); await sleep(100);
  w.eval("openStatus();"); await sleep(50);
  $('statusTxt').value = 'দ্বিতীয় স্ট্যাটাস';
  $('statusSave').click(); await sleep(100);
  ck('IB-89: two statuses posted', (() => { const a = w.eval("S.statuses||[]"); return a.length === 2; })());
  w.eval("openStatus();"); await sleep(80);
  let stBtns = w.document.querySelectorAll('#statusView [data-delst727]');
  ck('IB-89: every status row has a delete button', stBtns.length === 2, 'btns=' + stBtns.length);
  ck('IB-89: delete button is labelled মুছুন', stBtns.length === 2 && stBtns[0].textContent.indexOf('মুছুন') >= 0);
  // delete the older one (index 1 in the view = 'প্রথম স্ট্যাটাস')
  w.eval("document.querySelector('#statusView [data-delst727=\"1\"]').click();"); await sleep(100);
  ck('IB-89: deleting one status removes only that one', (() => {
    const a = w.eval("S.statuses||[]");
    return a.length === 1 && a[0].text === 'দ্বিতীয় স্ট্যাটাস';
  })());
  ck('IB-89: toast confirms the delete', $('toast').textContent.indexOf('মোছা হয়েছে') >= 0);
  ck('IB-89: view re-renders with one row + one delete button', (() => {
    const rows = w.document.querySelectorAll('#statusView > div');
    return rows.length === 1 && w.document.querySelectorAll('#statusView [data-delst727]').length === 1;
  })());
  ck('IB-89: deleteStatus with a bad index refuses', w.__v727.deleteStatus(5) === false && w.__v727.deleteStatus(-1) === false);
  ck('IB-89: deleting the last status empties the strip ring', (() => {
    const ok = w.__v727.deleteStatus(0) === true;
    const ring = w.document.querySelector('#myStatusBtn .ring');
    return ok && w.eval("(S.statuses||[]).length") === 0 && !!ring && ring.classList.contains('none');
  })());
  // image status: renderStatusView719 path also binds delete buttons
  w.eval("S.statuses.unshift({kind:'image',img:'data:image/png;base64,AAAA',text:'📷 ছবি স্ট্যাটাস',ts:Date.now()}); save();");
  w.eval("openStatus();"); await sleep(80);
  const imgRows = w.document.querySelectorAll('#statusView > div');
  ck('IB-89: image status renders with a delete button too', imgRows.length === 1
    && !!w.document.querySelector('#statusView img')
    && w.document.querySelectorAll('#statusView [data-delst727]').length === 1);
  w.eval("document.querySelector('#statusView [data-delst727=\"0\"]').click();"); await sleep(100);
  ck('IB-89: image status deletes through its button', w.eval("(S.statuses||[]).length") === 0);
  w.eval("document.getElementById('statusModal').classList.remove('open');");

  /* ================= IB-91: কল লগ রপ্তানি ================= */
  ck('IB-91: export bar exists on the calls page (2 format buttons)', !!$('callExp727')
    && w.document.querySelectorAll('#callExp727 [data-exp727]').length === 2);
  const NOW = Date.now();
  w.eval("S.callLog=["
    + "{name:'বন্ধু ক',dir:'out',kind:'voice',ts:" + (NOW - 3600000) + ",key:'u:peer76',video:false,dur67:65},"
    + "{name:'বন্ধু খ',dir:'missed',kind:'video',ts:" + (NOW - 7200000) + ",key:null,video:true},"
    + "{name:'গ্রুপ গ',dir:'in',kind:'voice',ts:" + (NOW - 86400000) + ",key:null,gid:'g1'}]; renderCallLog();");
  await sleep(80);
  const txt = w.__v727.callLogText('txt');
  ck('IB-91: TXT export lists all 3 entries with names', typeof txt === 'string'
    && txt.indexOf('বন্ধু ক') >= 0 && txt.indexOf('বন্ধু খ') >= 0 && txt.indexOf('গ্রুপ গ') >= 0);
  ck('IB-91: TXT export has direction, kind and duration', txt.indexOf('মিসড') >= 0
    && txt.indexOf('ভিডিও') >= 0 && txt.indexOf('আউটগোয়িং') >= 0 && txt.indexOf('1:05') >= 0);
  const csv = w.__v727.callLogText('csv');
  ck('IB-91: CSV export has a header + quoted rows', typeof csv === 'string'
    && csv.indexOf('নাম,দিক,ধরন,তারিখ,সময়,স্থায়িত্ব') >= 0
    && csv.indexOf('"বন্ধু খ"') >= 0 && csv.indexOf('"65"') >= 0
    && csv.split('\n').length === 4);
  ck('IB-91: unknown format falls back to TXT', w.__v727.callLogText('zzz').indexOf('বন্ধু ক') >= 0);
  w.eval("S.callLog=[];");
  ck('IB-91: empty log exports nothing + download refuses', w.__v727.callLogText('txt') === ''
    && w.__v727.downloadCallLog('txt') === false);
  // download path with stubbed blob URL + click spy
  w.eval("S.callLog=[{name:'বন্ধু ক',dir:'out',kind:'voice',ts:" + NOW + ",key:'u:peer76',video:false,dur67:65}];");
  w.URL.createObjectURL = function () { return 'blob:test727'; };
  w.URL.revokeObjectURL = function () {};
  w.__dl727 = [];
  const _click = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () { w.__dl727.push(this.download || ''); };
  ck('IB-91: downloadCallLog returns true + dated filename', w.__v727.downloadCallLog('txt') === true
    && w.__dl727.length === 1 && /^call-all-call-log-\d{4}-\d{2}-\d{2}\.txt$/.test(w.__dl727[0]), JSON.stringify(w.__dl727));
  ck('IB-91: CSV download names a .csv file', w.__v727.downloadCallLog('csv') === true
    && /\.csv$/.test(w.__dl727[1] || ''));
  w.HTMLAnchorElement.prototype.click = _click;
  // the export bar's TXT button triggers a real download through the same path
  w.__dl727 = [];
  w.HTMLAnchorElement.prototype.click = function () { w.__dl727.push(this.download || ''); };
  w.eval("document.querySelector('#callExp727 [data-exp727=\"txt\"]').click();"); await sleep(50);
  ck('IB-91: TXT button on the bar downloads the log', w.__dl727.length === 1 && /\.txt$/.test(w.__dl727[0] || ''));
  w.HTMLAnchorElement.prototype.click = _click;

  /* ================= IB-92: চ্যাটের লেখার আকার ================= */
  ck('IB-92: font card exists in settings (3 sizes)', !!$('fsCard727')
    && w.document.querySelectorAll('#fsCard727 [data-fspick727]').length === 3);
  ck('IB-92: style727 rule exists', !!$('style727') && $('style727').textContent.indexOf('fsLarge727') >= 0);
  ck('IB-92: default is medium, no size class on #msgs', w.__v727.getChatFont() === 'medium'
    && !$('msgs').classList.contains('fsSmall727') && !$('msgs').classList.contains('fsLarge727'));
  ck('IB-92: large applies fsLarge727 + persists in localStorage', w.__v727.setChatFont('large') === true
    && $('msgs').classList.contains('fsLarge727')
    && storedState(w).settings.chatFont727 === 'large');
  ck('IB-92: small swaps the class', w.__v727.setChatFont('small') === true
    && $('msgs').classList.contains('fsSmall727') && !$('msgs').classList.contains('fsLarge727'));
  ck('IB-92: unknown size refuses, keeps small', w.__v727.setChatFont('huge') === false
    && w.__v727.getChatFont() === 'small' && $('msgs').classList.contains('fsSmall727'));
  w.eval("document.querySelector('#fsCard727 [data-fspick727=\"medium\"]').click();"); await sleep(50);
  ck('IB-92: tapping medium on the card clears the class + syncs the dot', w.__v727.getChatFont() === 'medium'
    && !$('msgs').classList.contains('fsSmall727') && !$('msgs').classList.contains('fsLarge727')
    && (() => { const st = String(w.document.querySelector('[data-fsdot727="medium"]').getAttribute('style') || ''); return st.indexOf('0b5cad') >= 0 || st.indexOf('11, 92, 173') >= 0; })());
  // the class survives a re-render of the messages
  w.__v727.setChatFont('large');
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},false);");
  w.eval("openChat('u:peer76');"); await sleep(150);
  w.eval("pushMsg('u:peer76',{from:'me',kind:'text',text:'বড় লেখা দেখা যাচ্ছে?',ts:" + NOW + "});");
  w.eval("renderMsgs();"); await sleep(100);
  ck('IB-92: font class survives renderMsgs', $('msgs').classList.contains('fsLarge727')
    && w.document.querySelectorAll('#msgs .msg').length >= 1);
  w.eval("document.getElementById('backBtn').click();"); await sleep(100);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
