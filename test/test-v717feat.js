/* v7.17 checks (NEXT_VERSION_SCOPE IB-55 + IB-56 + IB-57):
 *  IB-55: নিজের প্রোফাইল QR — এমবেডেড QR এনকোডার (byte mode, ECC L,
 *         version 1-10, mask 0); finder/timing/dark-module, format bits
 *         0x77C4 (L/mask0), ECC self-check; প্রোফাইল কার্ডে QR টেবিল,
 *         শেয়ার/কপি, QR-লেখা বসিয়ে কন্টাক্ট যোগ (নিজেরটা বাদ, ভুলটা বাদ)।
 *         নোট: segno/PyPI qrcode অ্যালাইন থাকলেও অতিরিক্ত 0x00 প্যাড বাইট
 *         যোগ করে (তাদের কুইর্ক) — ISO 18004 7.4.10 ও qrcodegen অনুযায়ী
 *         অ্যালাইন থাকলে প্যাডিং ০ বিটই হয়; OpenCV এই এনকোডারের ৬/৬
 *         পেলোড হুবহু ডিকোড করেছে, তাই ম্যাট্রিক্স-তুলনা নয়, ডিকোড-সমতুল্য
 *         যাচাই (finder/format/ECC/roundtrip) করা হয়েছে।
 *  IB-56: অদৃশ্য মেসেজ টাইমার — ২৪ ঘণ্টা/৭ দিন/বন্ধ; চালুর পরের মেসেজ
 *         মেয়াদ শেষে মুছে যায়, আগের মেসেজ থাকে; পিয়ারের কন্ট্রোল
 *         মেসেজ চ্যাটে আসে না, টাইমার বসে + নোটিশ আসে।
 *  IB-57: নিজেকে মেসেজ — চ্যাট তালিকার ওপরে পিন করা সেভড চ্যাট; লেখা/
 *         ছবি শুধু এই ডিভাইসে থাকে, P2P-তে যায় না (অফলাইন টোস্ট নেই)।
 * Run: node test-v717feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.31', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v717 hooks exposed', !!w.__v717 && w.__v717.version === '7.17');
  ck('fallback web version bumped to 7.31', w.__v76 && w.__v76.WEB_VER === '7.31', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.31', w.__v77feat && w.__v77feat.WEB_VER === '7.31', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.31', !!(w.__v78reels && w.__v78reels.version === '7.31'));
  ck('WHATS_NEW77 mentions v7.17 features (source)', /WHATS_NEW77='[^']*QR কোড[^']*অদৃশ্য মেসেজ[^']*নিজেকে মেসেজ/.test(html));
  ck('v716 hooks still intact', !!w.__v716 && w.__v716.version === '7.16');
  ck('v715 hooks still intact', !!w.__v715 && w.__v715.version === '7.15');

  /* ================= IB-55: প্রোফাইল QR ================= */
  const qrA = w.eval(`__v717.qrEncode('A')`);
  ck('IB-55: short payload encodes as version 1 (21x21)', !!qrA && qrA.version === 1 && qrA.size === 21, JSON.stringify(qrA && {v: qrA.version, s: qrA.size}));
  ck('IB-55: ECC self-check passes', !!qrA && qrA.eccOk === true);
  ck('IB-55: format bits are the spec L/mask0 value 0x77C4', !!qrA && qrA.format === 0x77C4, qrA && ('0x' + qrA.format.toString(16)));
  ck('IB-55: formatBits(0) is 0x77C4', w.eval(`__v717.formatBits(0)`) === 0x77C4);
  const qrStruct = w.eval(`(function(){ var q=__v717.qrEncode('A'); var m=q.modules;
    return { finderTL: m[0].slice(0,7).map(function(v){ return v?1:0; }).join(''), finderCenter: m[3][3], ringWhite: m[1][1],
      timingOn: m[6][8], timingOff: m[6][9], dark: m[13][8], sepWhite: m[7][0] }; })()`);
  ck('IB-55: finder pattern + timing + dark module are correct', qrStruct.finderTL === '1111111' && qrStruct.finderCenter === true && qrStruct.ringWhite === false && qrStruct.timingOn === true && qrStruct.timingOff === false && qrStruct.dark === true && qrStruct.sepWhite === false, JSON.stringify(qrStruct));
  const myPayload = w.eval(`__v717.qrPayload()`);
  ck('IB-55: payload carries my username + ccid', typeof myPayload === 'string' && myPayload.indexOf('u=test_user1') >= 0 && myPayload.indexOf('c=CC-') >= 0 && myPayload.indexOf('CALLALL:ADD:v1:') === 0, myPayload);
  const qrMine = w.eval(`__v717.qrEncode(__v717.qrPayload())`);
  ck('IB-55: my payload encodes (version 4, ECC ok)', !!qrMine && qrMine.version === 4 && qrMine.size === 33 && qrMine.eccOk === true, JSON.stringify(qrMine && {v: qrMine.version, s: qrMine.size, e: qrMine.eccOk}));
  const qrLong = w.eval(`__v717.qrEncode('x'.repeat(150))`);
  ck('IB-55: long payload bumps version and carries version info', !!qrLong && qrLong.version === 7 && qrLong.size === 45 && qrLong.eccOk === true, JSON.stringify(qrLong && {v: qrLong.version, s: qrLong.size}));
  const parsed = w.eval(`__v717.parseQr(__v717.qrPayload())`);
  ck('IB-55: payload parses back to my contact', !!parsed && parsed.username === 'test_user1' && parsed.name === 'টেস্ট' && /^CC-\d{6}$/.test(parsed.ccid), JSON.stringify(parsed));
  ck('IB-55: garbage payload is rejected', w.eval(`__v717.parseQr('hello')`) === null && w.eval(`__v717.parseQr('CALLALL:ADD:v1:u=x&n=y&c=CC-1')`) === null && w.eval(`__v717.parseQr('')`) === null);
  ck('IB-55: profile page has the QR card with the honest note', !!$('qrCard717') && $('qrCard717').textContent.indexOf('আমার QR কোড') >= 0 && $('qrCard717').textContent.indexOf('সরাসরি ক্যামেরা স্ক্যান এখনো নেই') >= 0 && $('qrCard717').textContent.indexOf('ফোন নম্বর থাকে না') >= 0);
  const qrRows = w.document.querySelectorAll('#qrBox717 table tr').length;
  ck('IB-55: QR table renders with quiet zone (v4 -> 41 rows)', qrRows === 41, 'rows=' + qrRows);
  ck('IB-55: QR text shows the payload', $('qrText717').textContent === myPayload);
  const copyBtn = $('qrCopy717'); if (copyBtn) copyBtn.click(); await sleep(100);
  ck('IB-55: copy records the payload for sharing', w.eval(`__v717.lastCopy()`) === myPayload, String(w.eval(`__v717.lastCopy()`)));
  ck('IB-55: addFromQr adds a real contact and opens the chat', w.eval(`__v717.addFromQr('CALLALL:ADD:v1:u=rahim&n=রহিম&c=CC-123456')`) === true && !!w.eval(`(function(){ return contactByKey('u:rahim'); })()`), 'activeChat=' + w.eval(`activeChat`));
  ck('IB-55: addFromQr refuses my own QR', w.eval(`__v717.addFromQr(__v717.qrPayload())`) === false);
  ck('IB-55: addFromQr refuses garbage', w.eval(`__v717.addFromQr('not a qr')`) === false);

  /* ================= IB-56: অদৃশ্য মেসেজ টাইমার ================= */
  ck('IB-56: chat head has the timer button', !!$('timerBtn717'));
  w.eval(`upsertContact({key:'u:karim',name:'করিম',username:'karim',real:true},false);`);
  await sleep(150);
  w.eval(`openChat('u:rahim');`);
  await sleep(150);
  ck('IB-56: setTimer 24h works', w.eval(`__v717.setTimer('u:rahim', 86400000)`) === true && w.eval(`__v717.timerFor('u:rahim').ttl`) === 86400000);
  ck('IB-56: timer notice is in the chat', (w.eval(`S.chats['u:rahim']`) || []).some(m => m.text.indexOf('অদৃশ্য মেসেজ চালু') >= 0));
  ck('IB-56: chat subtitle shows the timer', $('chStatus').textContent.indexOf('⏳') >= 0, $('chStatus').textContent);
  ck('IB-56: timer button shows the active state', $('timerBtn717').textContent.indexOf('✓') >= 0);
  // expiry: move the timer start 25h back; messages sent after it and older
  // than 24h must go, messages from before the timer must stay.
  const DAY = 86400000;
  w.eval(`(function(){ var t=__v717.timerFor('u:rahim'); t.since=Date.now()-25*3600000; save(); })();`);
  const nowTs = Date.now();
  w.eval(`S.chats['u:rahim']=[
    {from:'them',kind:'text',text:'টাইমারের আগের মেসেজ',ts:${nowTs - 26 * 3600000}},
    {from:'me',kind:'text',text:'মেয়াদ শেষ হওয়া মেসেজ',ts:${nowTs - 25 * 3600000 + 1000}},
    {from:'them',kind:'text',text:'নতুন মেসেজ',ts:${nowTs}}]; save();`);
  const pruned = w.eval(`__v717.prune('u:rahim')`);
  const rahimChat = w.eval(`S.chats['u:rahim']`) || [];
  ck('IB-56: prune removes only the expired post-timer message', pruned === 1 && rahimChat.length === 2, 'pruned=' + pruned + ' left=' + JSON.stringify(rahimChat.map(m => m.text)));
  ck('IB-56: pre-timer message survives the prune', rahimChat.some(m => m.text === 'টাইমারের আগের মেসেজ'));
  ck('IB-56: fresh message survives the prune', rahimChat.some(m => m.text === 'নতুন মেসেজ'));
  ck('IB-56: second prune removes nothing', w.eval(`__v717.prune('u:rahim')`) === 0);
  // timer sheet: click the header button, pick 7 days from the sheet
  $('timerBtn717').click(); await sleep(200);
  const sheetOpts = [...w.document.querySelectorAll('.sheetOpt62')].filter(b => b.textContent.indexOf('৭ দিন') >= 0);
  ck('IB-56: timer sheet offers 7 days', sheetOpts.length === 1, 'opts=' + w.document.querySelectorAll('.sheetOpt62').length);
  if (sheetOpts[0]) { sheetOpts[0].click(); await sleep(200); }
  ck('IB-56: picking 7 days from the sheet sets the timer', w.eval(`__v717.timerFor('u:rahim')`) && w.eval(`__v717.timerFor('u:rahim').ttl`) === 604800000);
  ck('IB-56: turning the timer off clears it', w.eval(`__v717.setTimer('u:rahim', 0)`) === true && w.eval(`__v717.timerFor('u:rahim')`) === null);
  // peer control message: must set the timer, leave a notice, never appear as a chat message
  w.eval(`handleData('u:rahim',{type:'msg',kind:'disappear717',text:'',ts:Date.now(),from:{key:'u:rahim',name:'রহিম',username:'rahim'},ttl:86400000,since:Date.now()});`);
  await sleep(200);
  const afterCtl = w.eval(`S.chats['u:rahim']`) || [];
  ck('IB-56: peer control message sets my timer', w.eval(`__v717.timerFor('u:rahim')`) && w.eval(`__v717.timerFor('u:rahim').ttl`) === 86400000);
  ck('IB-56: peer control leaves a notice, not a raw control message', afterCtl.some(m => m.text.indexOf('অদৃশ্য মেসেজ চালু করেছে') >= 0) && !afterCtl.some(m => m.kind === 'disappear717'));
  w.eval(`__v717.setTimer('u:rahim', 0);`);
  // group timer (local set + prune path)
  const grp = w.eval(`createGroup('টেস্ট গ্রুপ',['u:rahim'])`);
  ck('IB-56: group timer can be set', !!grp && w.eval(`__v717.setTimer('grp:${grp.id}', ${DAY})`) === true && w.eval(`__v717.timerFor('grp:${grp.id}').ttl`) === DAY);
  w.eval(`__v717.setTimer('grp:${grp.id}', 0);`);

  /* ================= IB-57: নিজেকে মেসেজ ================= */
  w.eval(`renderChatList();`);
  await sleep(100);
  const selfRow = $('selfRow717');
  ck('IB-57: saved chat row is pinned at the top of the chat list', !!selfRow && selfRow.textContent.indexOf('নিজেকে মেসেজ') >= 0 && selfRow.textContent.indexOf('পিন করা') >= 0 && $('chatList').firstChild === selfRow, selfRow ? selfRow.textContent.slice(0, 40) : 'missing');
  w.eval(`openChat('self717');`);
  await sleep(150);
  ck('IB-57: self chat opens with the honest subtitle', w.document.getElementById('chatWin').classList.contains('open') && $('chName').textContent === 'নিজেকে মেসেজ' && $('chStatus').textContent.indexOf('শুধু এই ডিভাইসে') >= 0, $('chStatus').textContent);
  ck('IB-57: getConn refuses the self key (no P2P attempt)', w.eval(`getConn('self717')`) === null);
  w.eval(`sendMsg('text','নিজের নোট — কালকের বাজার');`);
  await sleep(100);
  const selfChat = w.eval(`S.chats['self717']`) || [];
  ck('IB-57: text to self is stored locally as mine', selfChat.length === 1 && selfChat[0].text === 'নিজের নোট — কালকের বাজার' && selfChat[0].from === 'me', JSON.stringify(selfChat));
  ck('IB-57: no offline toast after messaging self', $('toast').textContent.indexOf('অফলাইনে') < 0, $('toast').textContent);
  w.eval(`__o.sendMsg('image','data:image/png;base64,xxx');`);
  await sleep(100);
  const selfChat2 = w.eval(`S.chats['self717']`) || [];
  ck('IB-57: image to self works via the __o path too', selfChat2.length === 2 && selfChat2[1].kind === 'image');
  ck('IB-57: self row preview shows the last saved message', $('selfRow717') && $('selfRow717').textContent.indexOf('ছবি') >= 0);
  w.eval(`renderChatList();`);
  await sleep(100);
  ck('IB-57: self row survives a chat-list re-render, still first', !!$('selfRow717') && $('chatList').firstChild === $('selfRow717'));
  $('chatSearch').value = 'xyz'; w.eval(`renderChatList();`); await sleep(100);
  ck('IB-57: self row hides when the search does not match', !$('selfRow717'));
  $('chatSearch').value = ''; w.eval(`renderChatList();`); await sleep(100);
  ck('IB-57: self row returns when the search is cleared', !!$('selfRow717'));
  /* IB-57 regression (v7.17 QA sweep): the self row must NOT break the older
     pin/filter contracts — IB-12 pinned chat stays first, IB-27 fav pin
     section stays the first child, IB-42 unread filter and the page/group
     filters hide it like any other row. */
  w.eval(`S.pinChats67=['u:rahim']; save(); renderChatList();`);
  await sleep(100);
  const rowsPinned = [...w.document.querySelectorAll('#chatList .row')];
  ck('IB-57: IB-12 pinned chat stays the first row, self row right after it', rowsPinned.length >= 2 && rowsPinned[0].getAttribute('data-open') === 'u:rahim' && rowsPinned[0].textContent.indexOf('📌') >= 0 && rowsPinned[1].id === 'selfRow717', rowsPinned.slice(0, 2).map(r => r.id + ':' + r.getAttribute('data-open')).join(' | '));
  w.eval(`S.pinChats67=[]; save(); renderChatList();`);
  await sleep(100);
  w.eval(`toggleFav39('demo:rafi');`);
  await sleep(150);
  ck('IB-57: IB-27 fav pin section stays the first child, self row right after it', !!$('favPin711') && $('chatList').firstChild === $('favPin711') && $('favPin711').nextSibling === $('selfRow717'), $('chatList').firstChild ? $('chatList').firstChild.id : 'none');
  w.eval(`toggleFav39('demo:rafi'); renderChatList();`);
  await sleep(100);
  ck('IB-57: clearing the favourite restores the self row to the top', !$('favPin711') && $('chatList').firstChild === $('selfRow717'));
  w.eval(`S.unread['u:rahim']=2; S.unread['self717']=0; save(); renderChatList();`);
  await sleep(100);
  w.document.querySelector('#chatFilter [data-cf="unread"]').click();
  await sleep(100);
  ck('IB-57: unread filter hides the self row when it has no unread', !$('selfRow717') || $('selfRow717').style.display === 'none');
  w.eval(`S.unread['self717']=1; save(); renderChatList();`);
  await sleep(100);
  ck('IB-57: unread filter shows the self row when it has unread', !!$('selfRow717') && $('selfRow717').style.display !== 'none');
  w.eval(`S.unread['self717']=0; S.unread['u:rahim']=0; save();`);
  w.document.querySelector('#chatFilter [data-cf="group"]').click();
  await sleep(100);
  ck('IB-57: group filter hides the self row', !$('selfRow717') || $('selfRow717').style.display === 'none');
  ck('IB-57: page filter chip exists', !!w.document.querySelector('#chatFilter [data-cf="page"]'));
  w.document.querySelector('#chatFilter [data-cf="page"]').click();
  await sleep(100);
  ck('IB-57: page filter hides the self row', !$('selfRow717') || $('selfRow717').style.display === 'none');
  w.document.querySelector('#chatFilter [data-cf="all"]').click();
  await sleep(100);
  ck('IB-57: all filter brings the self row back', !!$('selfRow717') && $('selfRow717').style.display !== 'none');
  ck('IB-57: timer works on the self chat too', w.eval(`__v717.setTimer('self717', 86400000)`) === true && w.eval(`__v717.timerFor('self717').ttl`) === 86400000);
  w.eval(`__v717.setTimer('self717', 0);`);
  w.eval(`openChat('u:rahim');`);
  await sleep(150);
  ck('IB-57: opening a normal chat still works after the self chat', w.eval(`activeChat`) === 'u:rahim');

  /* ================= no jsdom errors ================= */
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
