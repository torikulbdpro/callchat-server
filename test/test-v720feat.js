/* v7.20 checks (NEXT_VERSION_SCOPE IB-64 + IB-65 + IB-66):
 *  IB-64: শেয়ার করা মিডিয়া গ্যালারি — চ্যাট হেডের 🖼️ বোতামে ওই চ্যাটের সব
 *         ছবি এক জায়গায় (নতুন আগে); থাম্বনেইল → বড় করে দেখা + ডাউনলোড;
 *         ডিলিট করা ছবি আসে না; ছবি না থাকলে খালি অবস্থা।
 *  IB-65: কল লগে "শুধু মিসড কল" — IB-23-এর মিসড চিপ আগেই ছিল; নতুন:
 *         ফিল্টার পছন্দ মনে থাকে (রিলোডের পরেও), মিসড চিপে সংখ্যা,
 *         মিসড মোডে "মিসড মুছুন" বোতামে শুধু মিসড রেকর্ড মোছে।
 *  IB-66: ভিডিও স্ট্যাটাস — 🎥 বোতামে ছোট ভিডিও (সর্বোচ্চ ২MB) ২৪ ঘণ্টার
 *         স্ট্যাটাস (এই ডিভাইসে); বড়/ভিডিও-নয় এমন ডেটা বাতিল; ২৪ ঘণ্টা
 *         পেরোলে দেখায় না; ছবি/লেখা স্ট্যাটাস আগের মতোই চলে।
 * Run: node test-v720feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_MP4 = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAAAAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAAhtZGF0AAAAAA==';

function makeDom(opts) {
  opts = opts || {};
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.24', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        if (u === 'https://example.com/sundor') return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('<html><head><title>সুন্দর পাতা</title></head><body>x</body></html>'), json: () => Promise.resolve(null) });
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

(async () => {
  const A = makeDom({});
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v720 hooks exposed', !!w.__v720 && w.__v720.version === '7.20');
  ck('fallback web version bumped to 7.24', w.__v76 && w.__v76.WEB_VER === '7.24', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.24', w.__v77feat && w.__v77feat.WEB_VER === '7.24', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.24', !!(w.__v78reels && w.__v78reels.version === '7.24'));
  ck('v719 hooks still intact', !!w.__v719 && w.__v719.version === '7.19');
  ck('v718 hooks still intact', !!w.__v718 && w.__v718.version === '7.18');
  ck('WHATS_NEW77 mentions v7.20 features (source)', /WHATS_NEW77='[^']*শেয়ার করা মিডিয়া[^']*মিসড[^']*ভিডিও স্ট্যাটাস/.test(html));

  /* ================= IB-64: শেয়ার করা মিডিয়া গ্যালারি ================= */
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  ck('IB-64: gallery button exists in the chat head', !!$('mediaBtn720'));
  // empty chat: gallery shows the empty state, not a crash
  w.eval(`__v720.openMediaGallery();`); await sleep(150);
  ck('IB-64: empty chat gallery opens with an empty state',
    !!$('mediaGallery720') && $('mediaGallery720').classList.contains('open')
    && $('mgBody720').textContent.indexOf('এখনো কোনো ছবি') >= 0);
  ck('IB-64: mediaItems is empty before any photo', w.eval(`__v720.mediaItems('demo:rafi').length`) === 0);
  $('mgClose720').click(); await sleep(100);
  // send two photos + one text; only photos belong in the gallery
  w.eval(`sendMsg('image','${TINY_PNG}');`); await sleep(250);
  w.eval(`sendMsg('text','শুধু লেখা');`); await sleep(250);
  w.eval(`sendMsg('image','${TINY_PNG}');`); await sleep(250);
  ck('IB-64: mediaItems lists only the two photos (newest first)',
    w.eval(`__v720.mediaItems('demo:rafi').length`) === 2
    && w.eval(`__v720.mediaItems('demo:rafi').every(function(m){ return m.kind==='image'; })`) === true);
  w.eval(`__v720.openMediaGallery();`); await sleep(150);
  const thumbs = w.document.querySelectorAll('#mediaGallery720 .mgThumb720');
  ck('IB-64: gallery grid shows two thumbnails + count in the title',
    thumbs.length === 2 && $('mgTitle720').textContent.indexOf('2টি ছবি') >= 0,
    $('mgTitle720') ? $('mgTitle720').textContent : 'no title');
  thumbs[0].click(); await sleep(150);
  const bigImg = w.document.querySelector('#mgBody720 img');
  ck('IB-64: tapping a thumbnail shows the large photo + download link',
    !!bigImg && bigImg.getAttribute('src') === TINY_PNG
    && !!w.document.querySelector('#mgBody720 a[download]'),
    bigImg ? bigImg.outerHTML.slice(0, 120) : 'no image');
  $('mgBack720').click(); await sleep(150);
  ck('IB-64: back button returns to the thumbnail grid',
    w.document.querySelectorAll('#mediaGallery720 .mgThumb720').length === 2);
  // deleted photo leaves the gallery
  w.eval(`(function(){ var a=S.chats['demo:rafi']; var m=a.filter(function(x){ return x.kind==='image'; })[0]; if(m){ m.deleted=true; } save(); })();`);
  ck('IB-64: deleted photo is excluded from the gallery', w.eval(`__v720.mediaItems('demo:rafi').length`) === 1);
  // header button opens the gallery too
  $('mgClose720').click(); await sleep(100);
  $('mediaBtn720').click(); await sleep(150);
  ck('IB-64: chat-head button opens the gallery', !!$('mediaGallery720') && $('mediaGallery720').classList.contains('open')
    && w.document.querySelectorAll('#mediaGallery720 .mgThumb720').length === 1);
  $('mgClose720').click(); await sleep(100);

  /* ================= IB-65: শুধু মিসড কল ফিল্টার ================= */
  // seed: 2 missed + 1 incoming + 1 outgoing
  w.eval(`logCall('আলম','missed','demo:rafi');`);
  w.eval(`logCall('সুমি','incoming','demo:sumi');`);
  w.eval(`logCall('আলম','missed','demo:rafi');`);
  w.eval(`logCall('রাফি','out','demo:rafi');`);
  await sleep(200);
  ck('IB-65: missedCount counts only missed entries', w.eval(`__v720.missedCount()`) === 2,
    String(w.eval(`__v720.missedCount()`)));
  ck('IB-65: missed chip shows the count', (() => {
    const chip = w.document.querySelector('[data-f79="missed"]');
    return !!chip && chip.textContent.indexOf('(2)') >= 0;
  })());
  w.eval(`__v720.setCallFilter('missed');`); await sleep(150);
  ck('IB-65: setCallFilter switches to missed + persists it',
    w.eval(`__v720.callFilter()`) === 'missed' && w.eval(`localStorage.getItem('callFilter720')`) === 'missed');
  const visRows = [...w.document.querySelectorAll('#callLogList .row')].filter(r => r.style.display !== 'none');
  ck('IB-65: missed filter shows only the two missed rows', visRows.length === 2
    && visRows.every(r => r.textContent.indexOf('মিসড কল') >= 0),
    'visible=' + visRows.length);
  ck('IB-65: clear-missed button appears in missed mode',
    !!$('clearMissed720') && $('clearMissed720').style.display !== 'none'
    && $('clearMissed720').textContent.indexOf('(2)') >= 0);
  // persistence restore: reset the in-memory filter via the v79 hook, re-render, it comes back
  w.eval(`__v79.setFilter('all'); renderCallLog();`); await sleep(150);
  ck('IB-65: persisted filter is restored on re-render', w.eval(`__v720.callFilter()`) === 'missed');
  // chip click also persists (voice chip)
  w.document.querySelector('[data-f79="voice"]').click(); await sleep(150);
  ck('IB-65: clicking a chip persists the choice', w.eval(`localStorage.getItem('callFilter720')`) === 'voice');
  // clear only missed, keep the rest
  w.eval(`__v720.setCallFilter('missed');`); await sleep(150);
  const removed = w.eval(`__v720.clearMissed()`);
  ck('IB-65: clearMissed removes only missed entries and returns the count',
    removed === 2 && w.eval(`S.callLog.length`) === 2 && w.eval(`__v720.missedCount()`) === 0,
    'removed=' + removed + ' left=' + w.eval(`S.callLog.length`));
  ck('IB-65: invalid filter value is rejected', w.eval(`__v720.setCallFilter('nope')`) === false);
  w.eval(`__v720.setCallFilter('all');`); await sleep(100);

  /* ================= IB-66: ভিডিও স্ট্যাটাস ================= */
  w.eval(`openStatus();`); await sleep(200);
  ck('IB-66: video status button exists in the status modal', !!$('videoStatusBtn720'));
  ck('IB-66: hidden video file input exists', !!$('statusVidFile720') && $('statusVidFile720').accept === 'video/*');
  const stBefore = (w.eval(`S.statuses`) || []).length;
  const okVid = w.eval(`__v720.addVideoStatus('${TINY_MP4}')`);
  ck('IB-66: addVideoStatus accepts a small video', okVid === true && (w.eval(`S.statuses`) || []).length === stBefore + 1
    && w.eval(`S.statuses`)[0].kind === 'video' && w.eval(`S.statuses`)[0].video === TINY_MP4);
  w.eval(`openStatus();`); await sleep(200);
  const svVid = w.document.querySelector('#statusView video');
  ck('IB-66: status view renders the video with its label',
    !!svVid && svVid.getAttribute('src') === TINY_MP4 && svVid.hasAttribute('controls')
    && $('statusView').textContent.indexOf('ভিডিও স্ট্যাটাস') >= 0);
  ck('IB-66: non-video data is rejected', w.eval(`__v720.addVideoStatus('${TINY_PNG}')`) === false);
  ck('IB-66: oversized video is rejected', w.eval(`__v720.addVideoStatus('data:video/mp4;base64,' + 'A'.repeat(2900000))`) === false);
  ck('IB-66: rejected videos do not grow the status list', (w.eval(`S.statuses`) || []).length === stBefore + 1);
  // 24h expiry: an old video status is filtered out of the view
  w.eval(`S.statuses[0].ts = Date.now() - 25*3600*1000; save(); openStatus();`); await sleep(200);
  ck('IB-66: 25-hour-old video status is not shown', !w.document.querySelector('#statusView video'));
  // mixed statuses: text + photo + video all render together
  w.eval(`S.statuses=[]; save();`);
  w.eval(`__v719.addPhotoStatus('${TINY_PNG}');`);
  w.eval(`__v720.addVideoStatus('${TINY_MP4}');`);
  w.eval(`document.getElementById('statusTxt').value='আজ মন ভালো'; document.getElementById('statusSave').click();`); await sleep(200);
  w.eval(`openStatus();`); await sleep(200);
  ck('IB-66: photo + video + text statuses render together',
    !!w.document.querySelector('#statusView img') && !!w.document.querySelector('#statusView video')
    && $('statusView').textContent.indexOf('আজ মন ভালো') >= 0
    && $('statusView').textContent.indexOf('ছবি স্ট্যাটাস') >= 0
    && $('statusView').textContent.indexOf('ভিডিও স্ট্যাটাস') >= 0);

  /* ================= no jsdom errors ================= */
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
