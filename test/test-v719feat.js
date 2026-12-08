/* v7.19 checks (NEXT_VERSION_SCOPE IB-61 + IB-62 + IB-63):
 *  IB-61: মেসেজে লিংক প্রিভিউ — লিংকের নিচে কার্ড (শিরোনাম থাকলে শিরোনাম +
 *         ডোমেইন, না থাকলে শুধু ডোমেইন + সৎ নোট); শিরোনাম ১ ঘণ্টা ক্যাশে।
 *  IB-62: স্ট্যাটাসে ছবি — 📷 বোতামে ছবি স্ট্যাটাস (২৪ ঘণ্টা, এই ডিভাইসে);
 *         ছবি ১.২MB-র বেশি হলে নেওয়া হয় না, ছবি নয় এমন ডেটা বাতিল।
 *  IB-63: খসড়া সংরক্ষণ — চ্যাট বদলালে লেখা খসড়া থাকে, ফিরলে আবার দেখায়;
 *         মেসেজ পাঠালে খসড়া মুছে যায়; localStorage-এ টিকে থাকে।
 * Run: node test-v719feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.55', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v719 hooks exposed', !!w.__v719 && w.__v719.version === '7.19');
  ck('fallback web version bumped to 7.55', w.__v76 && w.__v76.WEB_VER === '7.55', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.55', w.__v77feat && w.__v77feat.WEB_VER === '7.55', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.55', !!(w.__v78reels && w.__v78reels.version === '7.55'));
  ck('v718 hooks still intact', !!w.__v718 && w.__v718.version === '7.18');
  ck('v717 hooks still intact', !!w.__v717 && w.__v717.version === '7.17');
  ck('WHATS_NEW77 mentions v7.19 features (source)', /WHATS_NEW77='[^']*লিংক প্রিভিউ[^']*ছবি স্ট্যাটাস[^']*খসড়া সংরক্ষণ/.test(html));

  /* ================= IB-61: লিংক প্রিভিউ ================= */
  ck('IB-61: extractLinks finds http/https URLs, dedupes, caps at 3',
    JSON.stringify(w.__v719.extractLinks('দেখো https://example.com/sundor আর http://x.co/a আর https://example.com/sundor')) === JSON.stringify(['https://example.com/sundor', 'http://x.co/a']));
  ck('IB-61: extractLinks returns [] for plain text', JSON.stringify(w.__v719.extractLinks('কোনো লিংক নেই')) === '[]');
  ck('IB-61: domainOf strips www', w.__v719.domainOf('https://www.example.com/p?q=1') === 'example.com');
  ck('IB-61: linkCard is a safe _blank anchor with the domain', (() => {
    const h = w.__v719.linkCard('https://example.com/sundor');
    return h.indexOf('target="_blank"') >= 0 && h.indexOf('example.com') >= 0 && h.indexOf('rel="noopener noreferrer"') >= 0;
  })());
  ck('IB-61: linkCard escapes a javascript: payload (no raw <script>)', w.__v719.linkCard('https://example.com/"><script>alert(1)</script>').indexOf('<script>') < 0);

  w.eval(`openChat('demo:rafi');`); await sleep(200);
  w.eval(`sendMsg('text','এই লিংকটা দেখো https://example.com/sundor');`); await sleep(300);
  let card = w.document.querySelector('#msgs .msg.me:last-of-type .linkPrev719');
  // last-of-type is unreliable with #typingRow; find the card in the last .msg.me instead
  const meNodes = w.document.querySelectorAll('#msgs .msg.me');
  card = meNodes.length ? meNodes[meNodes.length - 1].querySelector('.linkPrev719') : null;
  ck('IB-61: sent link message renders a preview card with domain + href',
    !!card && card.getAttribute('href') === 'https://example.com/sundor' && card.textContent.indexOf('example.com') >= 0,
    card ? card.outerHTML.slice(0, 200) : 'no card');
  await sleep(600);
  const meNodes2 = w.document.querySelectorAll('#msgs .msg.me');
  const card2 = meNodes2.length ? meNodes2[meNodes2.length - 1].querySelector('.linkPrev719') : null;
  ck('IB-61: fetched title replaces the domain heading (cached)',
    !!card2 && card2.textContent.indexOf('সুন্দর পাতা') >= 0, card2 ? card2.textContent : 'no card');
  ck('IB-61: title is cached for an hour', (() => {
    const c = w.__v719.metaCache()['https://example.com/sundor'];
    return !!c && c.t === 'সুন্দর পাতা' && Date.now() - c.at < 3600000;
  })());
  // a URL the fetch mock 404s: domain-only card + honest note, no crash
  w.eval(`sendMsg('text','এটা https://no-such-site.example/abc');`); await sleep(400);
  const meNodes3 = w.document.querySelectorAll('#msgs .msg.me');
  const card3 = meNodes3.length ? meNodes3[meNodes3.length - 1].querySelector('.linkPrev719') : null;
  ck('IB-61: unfetchable link still shows a domain-only card + honest note',
    !!card3 && card3.textContent.indexOf('no-such-site.example') >= 0 && card3.textContent.indexOf('শিরোনাম পাওয়া যায়নি') >= 0,
    card3 ? card3.textContent : 'no card');
  // plain message: no card
  w.eval(`sendMsg('text','এতে কোনো লিংক নেই');`); await sleep(300);
  const meNodes4 = w.document.querySelectorAll('#msgs .msg.me');
  const card4 = meNodes4.length ? meNodes4[meNodes4.length - 1].querySelector('.linkPrev719') : null;
  ck('IB-61: plain message gets no preview card', !card4);
  // incoming message also gets a card
  const inTs = Date.now() + 7;
  w.eval(`handleData('demo:rafi',{type:'msg',kind:'text',text:'আমার লিংক https://example.com/sundor',ts:${inTs},from:{key:'demo:rafi',name:'রাফি',username:'rafi'}});`); await sleep(300);
  // find the injected node by content (not last .them — a demo auto-reply
  // may land in between, same race class as test-v35's exact-count flake)
  const themNodes = [...w.document.querySelectorAll('#msgs .msg.them')];
  const inNode = themNodes.find(n => n.textContent.indexOf('আমার লিংক') >= 0);
  const card5 = inNode ? inNode.querySelector('.linkPrev719') : null;
  ck('IB-61: incoming link message also gets a preview card', !!card5 && card5.textContent.indexOf('সুন্দর পাতা') >= 0,
    card5 ? card5.textContent : 'no card');
  // image-kind message: no link card even if the data URL looks link-ish
  w.eval(`sendMsg('image','${TINY_PNG}');`); await sleep(300);
  const meNodes6 = w.document.querySelectorAll('#msgs .msg.me');
  const lastMe6 = meNodes6.length ? meNodes6[meNodes6.length - 1] : null;
  ck('IB-61: image message gets no link card', !!lastMe6 && !lastMe6.querySelector('.linkPrev719'));

  /* ================= IB-62: স্ট্যাটাসে ছবি ================= */
  w.eval(`openStatus();`); await sleep(200);
  ck('IB-62: photo status button exists in the status modal', !!$('photoStatusBtn719'));
  ck('IB-62: hidden image file input exists', !!$('statusImgFile719') && $('statusImgFile719').accept === 'image/*');
  const stBefore = (w.eval(`S.statuses`) || []).length;
  const okPhoto = w.eval(`__v719.addPhotoStatus('${TINY_PNG}')`);
  ck('IB-62: addPhotoStatus accepts a small image', okPhoto === true && (w.eval(`S.statuses`) || []).length === stBefore + 1
    && w.eval(`S.statuses`)[0].kind === 'image' && w.eval(`S.statuses`)[0].img === TINY_PNG);
  w.eval(`openStatus();`); await sleep(200);
  const svImg = w.document.querySelector('#statusView img');
  ck('IB-62: status view renders the photo with its label',
    !!svImg && svImg.getAttribute('src') === TINY_PNG && $('statusView').textContent.indexOf('ছবি স্ট্যাটাস') >= 0);
  ck('IB-62: non-image data is rejected', w.eval(`__v719.addPhotoStatus('data:text/plain;base64,aGk=')`) === false);
  ck('IB-62: oversized image is rejected', w.eval(`__v719.addPhotoStatus('data:image/png;base64,' + 'A'.repeat(1600000))`) === false);
  const stAfterBad = (w.eval(`S.statuses`) || []).length;
  ck('IB-62: rejected photos do not grow the status list', stAfterBad === stBefore + 1);
  // 24h expiry: an old photo status is filtered out of the view
  w.eval(`S.statuses[0].ts = Date.now() - 25*3600*1000; save(); openStatus();`); await sleep(200);
  ck('IB-62: 25-hour-old photo status is not shown', !w.document.querySelector('#statusView img'));
  // text status still renders as before
  w.eval(`S.statuses=[]; save(); document.getElementById('statusTxt').value='আজ মন ভালো'; document.getElementById('statusSave').click();`); await sleep(200);
  w.eval(`openStatus();`); await sleep(200);
  ck('IB-62: text status still renders', $('statusView').textContent.indexOf('আজ মন ভালো') >= 0 && !w.document.querySelector('#statusView img'));

  /* ================= IB-63: খসড়া সংরক্ষণ ================= */
  ck('IB-63: saveDraft/draftFor roundtrip', w.eval(`__v719.saveDraft('demo:rafi','আধা লেখা'); __v719.draftFor('demo:rafi')`) === 'আধা লেখা');
  ck('IB-63: empty draft clears the key', w.eval(`__v719.saveDraft('demo:rafi','   '); __v719.draftFor('demo:rafi')`) === '');
  // typing in chat A saves a draft (debounced input listener)
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  $('msgInput').value = 'রাফিকে লিখছি…';
  $('msgInput').dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(450);
  ck('IB-63: typing saves the draft for the open chat', w.eval(`__v719.draftFor('demo:rafi')`) === 'রাফিকে লিখছি…');
  // switching chats keeps A's draft and restores it on return
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  ck('IB-63: switching to a chat without a draft clears the box', $('msgInput').value === '');
  $('msgInput').value = 'সুমিকে লিখছি';
  $('msgInput').dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(450);
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  ck('IB-63: returning to the first chat restores its draft', $('msgInput').value === 'রাফিকে লিখছি…');
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  ck('IB-63: the second chat keeps its own draft', $('msgInput').value === 'সুমিকে লিখছি');
  // draft survives in localStorage (persisted state)
  const stored = JSON.parse(w.eval(`localStorage.getItem('callchat_v2')`) || '{}');
  ck('IB-63: drafts persist in localStorage', !!(stored.drafts719 && stored.drafts719['demo:sumi'] === 'সুমিকে লিখছি' && stored.drafts719['demo:rafi'] === 'রাফিকে লিখছি…'),
    JSON.stringify(stored.drafts719 || null));
  // sending clears the draft for that chat only (via the real send button,
  // which empties the box before sendMsg — the same path the app uses)
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  $('sendBtn').click(); await sleep(200);
  ck('IB-63: sending clears the draft for that chat', w.eval(`__v719.draftFor('demo:sumi')`) === '' && $('msgInput').value === '');
  ck('IB-63: the other chat keeps its draft after sending elsewhere', w.eval(`__v719.draftFor('demo:rafi')`) === 'রাফিকে লিখছি…');
  // group draft: saved under the group chat id and restored on openGroup
  w.eval(`upsertGroup({id:'G-123456',name:'টেস্ট গ্রুপ',members:[{key:'u:test_user1',name:'টেস্ট'}]},true);`);
  w.eval(`openGroup('G-123456');`); await sleep(200);
  $('msgInput').value = 'গ্রুপে লিখছি';
  $('msgInput').dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(450);
  ck('IB-63: group draft is saved under the group id', w.eval(`__v719.draftFor('grp:G-123456')`) === 'গ্রুপে লিখছি');
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  ck('IB-63: leaving the group keeps its draft in the box swap', $('msgInput').value === 'রাফিকে লিখছি…');
  w.eval(`openGroup('G-123456');`); await sleep(200);
  ck('IB-63: reopening the group restores its draft', $('msgInput').value === 'গ্রুপে লিখছি');

  /* ================= no jsdom errors ================= */
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
