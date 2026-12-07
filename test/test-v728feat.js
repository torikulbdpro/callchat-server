/* v7.34 checks (NEXT_VERSION_SCOPE IB-113 + IB-114 + IB-115 — লুপ লাইন):
 *  IB-113: স্ট্যাটাস সংরক্ষণ — নিজের প্রতিটি স্ট্যাটাসের পাশে 💾
 *         সংরক্ষণ বোতাম (লেখা → TXT, ছবি → PNG, ভিডিও → MP4,
 *         ভয়েস → WebM, লিংক → TXT); বন্ধুর লেখা স্ট্যাটাসও শিট
 *         থেকে সংরক্ষণ করা যায়। ভুল ইনডেক্সে সংরক্ষণ হয় না।
 *  IB-114: স্ট্যাটাসে উত্তর দেওয়া — বন্ধুর স্ট্যাটাসের চিপে চাপ
 *         দিলে শিট খোলে (লেখা + উত্তর ঘর + সংরক্ষণ); উত্তর পাঠালে
 *         ১-১ চ্যাটে স্ট্যাটাসের উদ্ধৃতিসহ (replyTo) জমা হয়; খালি
 *         উত্তরে বা অজানা বন্ধুর ক্ষেত্রে পাঠানো হয় না।
 *  IB-115: বন্ধু অনলাইনে এলে জানানো — সেটিংসে রিয়েল বন্ধুদের পাশে
 *         🔔 সুইচ (S.settings.onlineAlerts728-এ সেভ হয়); বেছে রাখা
 *         বন্ধু অফলাইন → অনলাইনে এলে একবার টোস্ট আসে, ইতিমধ্যে
 *         অনলাইনে থাকলে আবার আসে না, সুইচ বন্ধ থাকলে আসে না।
 * Run: node test-v728feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.34', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
      w.__fakeCtx728 = {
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
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx728; };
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
  ck('v728 hooks exposed', !!w.__v728 && w.__v728.version === '7.28');
  ck('v727 hooks still intact', !!w.__v727 && w.__v727.version === '7.27');
  ck('v726 hooks still intact', !!w.__v726 && w.__v726.version === '7.26');
  ck('fallback web version bumped to 7.34', w.__v76 && w.__v76.WEB_VER === '7.34', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.34', w.__v77feat && w.__v77feat.WEB_VER === '7.34', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.34', !!(w.__v78reels && w.__v78reels.version === '7.34'));
  ck('WHATS_NEW77 mentions v7.34 features (source)', /WHATS_NEW77='[^']*স্ট্যাটাস সংরক্ষণ[^']*স্ট্যাটাসে উত্তর[^']*অনলাইনে এলে জানান/.test(html));

  // download spies (anchor clicks + blob capture)
  w.URL.createObjectURL = function (b) { w.__blob728 = b; return 'blob:test728'; };
  w.URL.revokeObjectURL = function () {};
  w.__dl728 = [];
  const _click = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () { w.__dl728.push({ download: this.download || '', href: this.href || '' }); };

  /* ================= IB-113: স্ট্যাটাস সংরক্ষণ ================= */
  const NOW = Date.now();
  w.eval("S.statuses=["
    + "{kind:'link',url:'https://example.com/x',text:'লিংক স্ট্যাটাস',ts:" + NOW + "},"
    + "{kind:'voice',audio:'data:audio/webm;base64,AAAA',text:'🎤 ভয়েস স্ট্যাটাস',ts:" + (NOW - 1000) + "},"
    + "{kind:'video',video:'data:video/mp4;base64,AAAA',text:'🎥 ভিডিও স্ট্যাটাস',ts:" + (NOW - 2000) + "},"
    + "{kind:'image',img:'data:image/png;base64,AAAA',text:'📷 ছবি স্ট্যাটাস',ts:" + (NOW - 3000) + "},"
    + "{text:'শুধু লেখা স্ট্যাটাস',ts:" + (NOW - 4000) + "}]; save();");
  w.eval("openStatus();"); await sleep(120);
  ck('IB-113: five statuses render (all kinds)', w.document.querySelectorAll('#statusView > *').length === 5, 'rows=' + w.document.querySelectorAll('#statusView > *').length);
  ck('IB-113: every status row has a save button', w.document.querySelectorAll('#statusView [data-savest728]').length === 5);
  ck('IB-113: save button is labelled সংরক্ষণ', (() => { const b = w.document.querySelector('#statusView [data-savest728="0"]'); return !!b && b.textContent.indexOf('সংরক্ষণ') >= 0; })());
  ck('IB-113: v7.34 delete buttons still bind alongside', w.document.querySelectorAll('#statusView [data-delst727]').length === 5);
  const infoImg = w.__v728.statusSaveInfo(w.eval("S.statuses[3]"));
  ck('IB-113: image status info — .png name + data URL href', !!infoImg && /\.png$/.test(infoImg.name) && infoImg.href === 'data:image/png;base64,AAAA' && infoImg.kind === 'image', JSON.stringify(infoImg));
  const infoVid = w.__v728.statusSaveInfo(w.eval("S.statuses[2]"));
  ck('IB-113: video status info — .mp4 name + data URL href', !!infoVid && /\.mp4$/.test(infoVid.name) && infoVid.href === 'data:video/mp4;base64,AAAA' && infoVid.kind === 'video', JSON.stringify(infoVid));
  const infoVoice = w.__v728.statusSaveInfo(w.eval("S.statuses[1]"));
  ck('IB-113: voice status info — .webm name + data URL href', !!infoVoice && /\.webm$/.test(infoVoice.name) && infoVoice.href === 'data:audio/webm;base64,AAAA' && infoVoice.kind === 'voice', JSON.stringify(infoVoice));
  const infoLink = w.__v728.statusSaveInfo(w.eval("S.statuses[0]"));
  ck('IB-113: link status info — .txt with the URL inside', !!infoLink && /\.txt$/.test(infoLink.name) && infoLink.text.indexOf('https://example.com/x') >= 0 && infoLink.text.indexOf('লিংক স্ট্যাটাস') >= 0);
  const infoTxt = w.__v728.statusSaveInfo(w.eval("S.statuses[4]"));
  ck('IB-113: text status info — .txt with the text inside', !!infoTxt && /\.txt$/.test(infoTxt.name) && infoTxt.text.indexOf('শুধু লেখা স্ট্যাটাস') >= 0);
  ck('IB-113: statusSaveInfo(null) refuses', w.__v728.statusSaveInfo(null) === null);
  ck('IB-113: saveStatus with a bad index refuses', w.__v728.saveStatus(9) === false && w.__v728.saveStatus(-1) === false);
  // click the image row's save button -> real anchor download with .png name
  w.__dl728 = [];
  w.eval("document.querySelector('#statusView [data-savest728=\"3\"]').click();"); await sleep(50);
  ck('IB-113: clicking save downloads the image with a dated .png name', w.__dl728.length === 1 && /^call-all-status-\d{4}-\d{2}-\d{2}-\d{6}\.png$/.test(w.__dl728[0].download) && w.__dl728[0].href === 'data:image/png;base64,AAAA', JSON.stringify(w.__dl728));
  ck('IB-113: save toasts confirmation', $('toast').textContent.indexOf('সংরক্ষণ হয়েছে') >= 0);
  // click the text row's save button -> blob text contains the status text
  w.__dl728 = []; w.__blob728 = null;
  w.eval("document.querySelector('#statusView [data-savest728=\"4\"]').click();"); await sleep(50);
  const blobTxt = w.__blob728 ? await w.__blob728.text() : '';
  ck('IB-113: text status downloads a .txt blob with the status text', w.__dl728.length === 1 && /\.txt$/.test(w.__dl728[0].download) && blobTxt.indexOf('শুধু লেখা স্ট্যাটাস') >= 0, JSON.stringify(w.__dl728) + ' | ' + blobTxt.slice(0, 60));
  w.eval("document.getElementById('statusModal').classList.remove('open');");

  /* ================= IB-114: স্ট্যাটাসে উত্তর দেওয়া ================= */
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},false);");
  w.eval("S.friendStatus66={'u:peer76':{text:'আজ বৃষ্টি হচ্ছে',ts:" + NOW + ",name:'বন্ধু ৭৬'}}; save();");
  w.eval("renderStatus();"); await sleep(80);
  const chips = w.document.querySelectorAll('#statusStrip .fsChip66');
  ck('IB-114: friend status chip appears in the strip', chips.length === 1 && chips[0].dataset.fs728 === 'u:peer76', 'chips=' + chips.length);
  w.eval("document.querySelector('#statusStrip .fsChip66').click();"); await sleep(80);
  ck('IB-114: chip opens the friend-status sheet with the status text', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('আজ বৃষ্টি হচ্ছে') >= 0);
  ck('IB-114: sheet has a reply box + save button', !!$('fsReplyIn728') && !!$('fsSave728') && !!$('fsReplySend728'));
  ck('IB-114: sheet states the honest limit (photo/video statuses do not arrive)', $('fsSheet728').textContent.indexOf('ছবি/ভিডিও স্ট্যাটাস এই সংস্করণে আসে না') >= 0);
  // empty reply refuses, sheet stays open
  $('fsReplyIn728').value = '   ';
  w.eval("document.querySelector('#fsReplySend728').click();"); await sleep(50);
  ck('IB-114: empty reply refuses (sheet stays, no message)', !!$('fsSheet728') && (w.eval("S.chats['u:peer76']||[]").length === 0));
  ck('IB-114: replyStatus with empty text / unknown friend refuses', w.__v728.replyStatus('u:peer76', '   ') === false && w.__v728.replyStatus('u:unknown', 'hi') === false);
  // real reply -> 1-1 chat with a status quote
  $('fsReplyIn728').value = 'বৃষ্টি তো ভালোই লাগে';
  w.eval("document.querySelector('#fsReplySend728').click();"); await sleep(80);
  ck('IB-114: reply closes the sheet', !$('fsSheet728'));
  const replied = w.eval("S.chats['u:peer76']||[]");
  ck('IB-114: reply lands in the 1-1 chat with the status quoted', replied.length === 1 && replied[0].text === 'বৃষ্টি তো ভালোই লাগে' && !!replied[0].replyTo && replied[0].replyTo.text.indexOf('বৃষ্টি হচ্ছে') >= 0 && replied[0].replyTo.who === 'বন্ধু ৭৬', JSON.stringify(replied));
  // friend status save from the sheet (blob text)
  w.eval("document.querySelector('#statusStrip .fsChip66').click();"); await sleep(80);
  w.__dl728 = []; w.__blob728 = null;
  w.eval("document.querySelector('#fsSave728').click();"); await sleep(50);
  const fblobTxt = w.__blob728 ? await w.__blob728.text() : '';
  ck('IB-113: friend text status saves from the sheet (.txt, name + text)', w.__dl728.length === 1 && /\.txt$/.test(w.__dl728[0].download) && fblobTxt.indexOf('বন্ধু ৭৬') >= 0 && fblobTxt.indexOf('আজ বৃষ্টি হচ্ছে') >= 0, JSON.stringify(w.__dl728) + ' | ' + fblobTxt.slice(0, 60));
  ck('IB-113: saveFriendStatus with an unknown key refuses', w.__v728.saveFriendStatus('u:unknown') === false);
  w.eval("document.querySelector('#fsClose728').click();"); await sleep(50);
  ck('IB-114: close button removes the sheet', !$('fsSheet728'));
  // chip still works after a re-render of the strip
  w.eval("renderStatus();"); await sleep(80);
  w.eval("document.querySelector('#statusStrip .fsChip66').click();"); await sleep(80);
  ck('IB-114: chip still opens the sheet after renderStatus again', !!$('fsSheet728'));
  w.eval("document.querySelector('#fsClose728').click();"); await sleep(50);

  /* ================= IB-115: বন্ধু অনলাইনে এলে জানানো ================= */
  w.eval("upsertContact({key:'u:peer77',name:'বন্ধু ৭৭',username:'peer77',real:true},false);");
  w.eval("showPage('settings');"); await sleep(80);
  ck('IB-115: alert card exists in settings (2 real contacts)', !!$('oaCard728')
    && w.document.querySelectorAll('#oaCard728 [data-oatoggle728]').length === 2);
  ck('IB-115: alerts start off', w.__v728.getOnlineAlerts().length === 0 && w.__v728.isOnlineAlert('u:peer76') === false);
  ck('IB-115: setOnlineAlert persists in localStorage', w.__v728.setOnlineAlert('u:peer76', true) === true
    && storedState(w).settings.onlineAlerts728.indexOf('u:peer76') >= 0);
  ck('IB-115: getOnlineAlerts returns a copy', (() => { const a = w.__v728.getOnlineAlerts(); a.push('u:x'); return w.__v728.getOnlineAlerts().indexOf('u:x') < 0; })());
  // toggle peer77 on through the card, then off again
  w.eval("document.querySelector('#oaCard728 [data-oatoggle728=\"u:peer77\"]').click();"); await sleep(50);
  ck('IB-115: card toggle switches peer77 on', w.__v728.isOnlineAlert('u:peer77') === true
    && w.document.querySelector('#oaCard728 [data-oatoggle728="u:peer77"]').textContent.indexOf('চালু') >= 0);
  w.eval("document.querySelector('#oaCard728 [data-oatoggle728=\"u:peer77\"]').click();"); await sleep(50);
  ck('IB-115: card toggle switches peer77 off again', w.__v728.isOnlineAlert('u:peer77') === false
    && w.document.querySelector('#oaCard728 [data-oatoggle728="u:peer77"]').textContent.indexOf('বন্ধ') >= 0);
  // peer76 comes online (was offline) -> one alert toast
  w.eval("contactByKey('u:peer76').online=false;");
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},true);"); await sleep(50);
  ck('IB-115: chosen friend coming online toasts once', $('toast').textContent.indexOf('বন্ধু ৭৬') >= 0 && $('toast').textContent.indexOf('এখন অনলাইনে') >= 0, $('toast').textContent);
  const toastAfterFirst = $('toast').textContent;
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},true);"); await sleep(50);
  ck('IB-115: no repeat alert while already online', $('toast').textContent === toastAfterFirst);
  // peer77 (alert off) comes online -> no alert
  w.eval("contactByKey('u:peer77').online=false;");
  w.eval("upsertContact({key:'u:peer77',name:'বন্ধু ৭৭',username:'peer77',real:true},true);"); await sleep(50);
  ck('IB-115: no alert for a friend whose switch is off', $('toast').textContent === toastAfterFirst && $('toast').textContent.indexOf('বন্ধু ৭৭') < 0);
  // switch peer76 off -> coming online again stays silent
  w.__v728.setOnlineAlert('u:peer76', false);
  w.eval("contactByKey('u:peer76').online=false;");
  w.eval("upsertContact({key:'u:peer76',name:'বন্ধু ৭৬',username:'peer76',real:true},true);"); await sleep(50);
  ck('IB-115: switching off stops the alert', $('toast').textContent === toastAfterFirst);
  ck('IB-115: setOnlineAlert with no key refuses', w.__v728.setOnlineAlert('', true) === false);
  // settings card rebuilds on showPage('settings') and reflects the toggles
  w.eval("showPage('chats'); showPage('settings');"); await sleep(80);
  ck('IB-115: card rebuilds on opening settings, toggles in sync', !!$('oaCard728')
    && w.document.querySelector('#oaCard728 [data-oatoggle728="u:peer76"]').textContent.indexOf('বন্ধ') >= 0);
  w.HTMLAnchorElement.prototype.click = _click;

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
