/* v7.21 checks (NEXT_VERSION_SCOPE IB-67 + IB-68 + IB-69):
 *  IB-67: প্রতি চ্যাটে আলাদা নোটিফিকেশন শব্দ — ডিফল্ট/ঘণ্টা/পাখির ডাক/নরম
 *         (বিল্ট-ইন সুর); পছন্দ প্রতি চ্যাটে আলাদা, এই ডিভাইসে থাকে;
 *         মেসেজ এলে ওই চ্যাটের শব্দই বাজে; সাউন্ড পিকারে শুনে বেছে নেওয়া যায়।
 *  IB-68: ছবিতে ক্যাপশন — প্রিভিউ মোডালে ক্যাপশন ঘর (সর্বোচ্চ ২০০ অক্ষর);
 *         ছবির নিচে দেখায়, চ্যাট তালিকার প্রিভিউতে দেখায়, পাশের ডিভাইসের
 *         পেলোডেও যায়; খালি রাখলে ক্যাপশন ছাড়া যায়; লম্বা ক্যাপশন ছাঁটা হয়।
 *  IB-69: চ্যাট নীরব — হেডারের 🔔/🔕 বোতামে নীরব করা যায়; নীরব চ্যাটের
 *         মেসেজে শব্দ/ব্যাজ হয় না (চ্যাট তালিকায় 🔕 চিহ্ন), মেসেজ ঠিকই আসে;
 *         নীরব তুলে নিলে আবার আগের মতো।
 * Run: node test-v721feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.65', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v721 hooks exposed', !!w.__v721 && w.__v721.version === '7.21');
  ck('fallback web version bumped to 7.65', w.__v76 && w.__v76.WEB_VER === '7.65', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.65', w.__v77feat && w.__v77feat.WEB_VER === '7.65', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.65', !!(w.__v78reels && w.__v78reels.version === '7.65'));
  ck('v720 hooks still intact', !!w.__v720 && w.__v720.version === '7.20');
  ck('v719 hooks still intact', !!w.__v719 && w.__v719.version === '7.19');
  ck('WHATS_NEW77 mentions v7.21 features (source)', /WHATS_NEW77='[^']*নোটিফিকেশন শব্দ[^']*ছবিতে ক্যাপশন[^']*চ্যাট নীরব/.test(html));

  /* ================= IB-67: প্রতি চ্যাটে আলাদা নোটিফিকেশন শব্দ ================= */
  ck('IB-67: four built-in sounds offered', JSON.stringify(w.eval(`__v721.sounds`)) === JSON.stringify(['default', 'bell', 'chirp', 'soft']),
    String(w.eval(`__v721.sounds`)));
  ck('IB-67: new chat defaults to the default sound', w.eval(`__v721.getChatSound('demo:rafi')`) === 'default');
  ck('IB-67: setChatSound stores bell for one chat', w.eval(`__v721.setChatSound('demo:rafi','bell')`) === true
    && w.eval(`__v721.getChatSound('demo:rafi')`) === 'bell');
  ck('IB-67: other chat keeps its own sound', w.eval(`__v721.getChatSound('demo:sumi')`) === 'default');
  ck('IB-67: invalid sound is rejected and keeps the old one', w.eval(`__v721.setChatSound('demo:rafi','nope')`) === false
    && w.eval(`__v721.getChatSound('demo:rafi')`) === 'bell');
  ck('IB-67: sound choice persists in state', (() => {
    const s = w.eval(`S.notifSound721`);
    return !!s && s['demo:rafi'] === 'bell';
  })());
  // sound picker modal from the chat head
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  ck('IB-67: sound button exists in the chat head', !!$('soundBtn721'));
  $('soundBtn721').click(); await sleep(150);
  ck('IB-67: sound picker opens with four options',
    !!$('soundPicker721') && $('soundPicker721').classList.contains('open')
    && w.document.querySelectorAll('#soundPicker721 [data-play721]').length === 4
    && $('soundPicker721').textContent.indexOf('বিল্ট-ইন সুর') >= 0);
  w.document.querySelector('#soundPicker721 [data-play721="chirp"]').click(); await sleep(150);
  ck('IB-67: preview plays the tapped sound', (() => {
    const lp = w.eval(`__v721.lastPlayed()`);
    return !!lp && lp.sound === 'chirp';
  })(), JSON.stringify(w.eval(`__v721.lastPlayed()`)));
  w.document.querySelector('#soundPicker721 [data-pick721="soft"]').click(); await sleep(150);
  ck('IB-67: picking soft saves it and closes the picker',
    w.eval(`__v721.getChatSound('demo:rafi')`) === 'soft' && !$('soundPicker721').classList.contains('open'));
  // incoming message plays that chat's sound (chat not active)
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  w.eval(`receiveMsg('demo:rafi', {type:'msg',kind:'text',text:'হ্যালো',ts:Date.now(),from:{name:'রাফি'}});`); await sleep(200);
  ck('IB-67: incoming message plays the chat sound (soft)',
    (() => { const lp = w.eval(`__v721.lastPlayed()`); return !!lp && lp.sound === 'soft' && lp.cid === 'demo:rafi'; })(),
    JSON.stringify(w.eval(`__v721.lastPlayed()`)));
  w.eval(`receiveMsg('demo:sumi', {type:'msg',kind:'text',text:'হাই',ts:Date.now(),from:{name:'সুমি'}});`); await sleep(200);
  ck('IB-67: a default-sound chat plays the default tone',
    (() => { const lp = w.eval(`__v721.lastPlayed()`); return !!lp && lp.sound === 'default' && lp.cid === 'demo:sumi'; })(),
    JSON.stringify(w.eval(`__v721.lastPlayed()`)));

  /* ================= IB-68: ছবিতে ক্যাপশন ================= */
  ck('IB-68: caption input exists in the photo-send modal', !!$('imgCapInput721') && $('imgCapInput721').maxLength === 200);
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  const capOk = w.eval(`__v721.sendImageWithCaption('${TINY_PNG}', 'সুন্দর ছবি')`);
  await sleep(250);
  ck('IB-68: sendImageWithCaption sends the photo with its caption', capOk === true
    && (() => { const a = w.eval(`S.chats['demo:rafi']`); const m = a[a.length - 1]; return m && m.kind === 'image' && m.caption === 'সুন্দর ছবি'; })());
  ck('IB-68: caption shows under the photo in the chat',
    !!w.document.querySelector('#msgs .imgCap721') && w.document.querySelector('#msgs .imgCap721').textContent === 'সুন্দর ছবি');
  ck('IB-68: chat list preview shows the caption',
    w.eval(`msgPreview((function(){ var a=S.chats['demo:rafi']; return a[a.length-1]; })())`) === '📷 সুন্দর ছবি');
  // long caption is trimmed to 200 chars
  w.eval(`__v721.sendImageWithCaption('${TINY_PNG}', 'ক'.repeat(250))`); await sleep(250);
  ck('IB-68: caption longer than 200 chars is trimmed',
    (() => { const a = w.eval(`S.chats['demo:rafi']`); const m = a[a.length - 1]; return m && m.caption && m.caption.length === 200; })());
  // empty caption: no caption field
  w.eval(`__v721.sendImageWithCaption('${TINY_PNG}', '   ')`); await sleep(250);
  ck('IB-68: blank caption sends the photo without a caption',
    (() => { const a = w.eval(`S.chats['demo:rafi']`); const m = a[a.length - 1]; return m && m.kind === 'image' && !m.caption; })());
  ck('IB-68: non-image data is rejected', w.eval(`__v721.sendImageWithCaption('hello', 'x')`) === false);
  // caption via the modal input + deliverImage (the real single-photo flow)
  $('imgCapInput721').value = 'মোডাল থেকে ক্যাপশন';
  w.eval(`deliverImage('${TINY_PNG}')`); await sleep(250);
  ck('IB-68: caption from the modal input reaches the message + input clears',
    (() => { const a = w.eval(`S.chats['demo:rafi']`); const m = a[a.length - 1]; return m && m.caption === 'মোডাল থেকে ক্যাপশন'; })()
    && $('imgCapInput721').value === '');
  // peer payload carries the caption (pure applyCaption path via sendTo wrapper)
  ck('IB-68: applyCaption injects a caption into an image payload', (() => {
    const p = w.eval(`__v721.applyCaption({kind:'image',text:'x'}, 'পরীক্ষা')`);
    return p && p.kind === 'image' && p.caption === 'পরীক্ষা';
  })());
  ck('IB-68: applyCaption leaves text payloads and caption-less images alone', (() => {
    const a = w.eval(`__v721.applyCaption({kind:'text',text:'hi'})`);
    const b = w.eval(`__v721.applyCaption({kind:'image',text:'x'})`);
    return a && !a.caption && b && !b.caption;
  })());
  // incoming photo with a caption keeps it
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  w.eval(`receiveMsg('demo:rafi', {type:'msg',kind:'image',text:'${TINY_PNG}',caption:'বন্ধুর ছবি',ts:Date.now(),from:{name:'রাফি'}});`); await sleep(200);
  ck('IB-68: incoming photo keeps its caption',
    (() => { const a = w.eval(`S.chats['demo:rafi']`); const m = [...a].reverse().find(x => x.kind === 'image'); return m && m.caption === 'বন্ধুর ছবি'; })());
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  ck('IB-68: incoming caption renders under the photo',
    [...w.document.querySelectorAll('#msgs .imgCap721')].some(el => el.textContent === 'বন্ধুর ছবি'));

  /* ================= IB-69: চ্যাট নীরব (পুরনো টাইমড মিউটের ব্যাজ-ফাঁক) ================= */
  ck('IB-69: no duplicate mute button — old muteBtn2 is the mute UI', !w.document.getElementById('muteBtn721') && !!$('muteBtn2'));
  ck('IB-69: group keys can be muted too (pure check)', w.eval(`__v721.setMuted('grp:test123', true)`) === true
    && w.eval(`__v721.isMuted('grp:test123')`) === true
    && w.eval(`__v721.setMuted('grp:test123', false)`) === false
    && w.eval(`__v721.isMuted('grp:test123')`) === false);
  // mute via the old timed-mute system (1 hour, via the v7.21 helper)
  w.eval(`__v721.setMuted('demo:rafi', true);`); await sleep(150);
  ck('IB-69: old timed mute marks the chat muted (S.muted timestamp)',
    w.eval(`__v721.isMuted('demo:rafi')`) === true && w.eval(`(S.muted['demo:rafi']||0) > Date.now()`) === true);
  ck('IB-69: muted chat shows 🔕 in the chat list',
    w.eval(`renderChatList();`) === undefined
    && (() => { const row = w.document.querySelector('#chatList .row[data-open="demo:rafi"]'); return !!row && row.textContent.indexOf('🔕') >= 0; })());
  // muted incoming message: no sound, no unread growth, no badge
  // settle first: demo replies from the earlier image sends must all fire
  // (they arrive via the demoReply timeout path, not receiveMsg) — then reset
  // the counter so the muted receiveMsg below is measured cleanly.
  await sleep(2500);
  w.eval(`S.unread['demo:rafi']=0; save(); renderBadge();`); await sleep(150);
  const lpBefore = w.eval(`__v721.lastPlayed()`);
  w.eval(`openChat('demo:sumi');`); await sleep(200);
  w.eval(`receiveMsg('demo:rafi', {type:'msg',kind:'text',text:'নীরব চ্যাটের মেসেজ',ts:Date.now(),from:{name:'রাফি'}});`); await sleep(200);
  ck('IB-69: muted chat message plays no sound',
    JSON.stringify(w.eval(`__v721.lastPlayed()`)) === JSON.stringify(lpBefore));
  ck('IB-69: muted chat message adds no unread count',
    w.eval(`S.unread['demo:rafi'] || 0`) === 0, 'unread=' + w.eval(`S.unread['demo:rafi'] || 0`));
  ck('IB-69: nav badge stays hidden for muted-only unread',
    $('chatBadge').style.display === 'none' || $('chatBadge').textContent === '0');
  // display safety net: even a residue count never shows for a muted chat
  w.eval(`S.unread['demo:rafi']=3; save(); renderChatList(); renderBadge();`); await sleep(150);
  ck('IB-69: residue unread on a muted chat stays hidden in list + badge',
    (() => { const row = w.document.querySelector('#chatList .row[data-open="demo:rafi"]'); const un = row && row.querySelector('.unread'); return !un || un.style.display === 'none'; })()
    && ($('chatBadge').style.display === 'none' || $('chatBadge').textContent === '0'));
  // unmute: sound + unread + badge come back
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  w.eval(`__v721.setMuted('demo:rafi', false);`); await sleep(150);
  ck('IB-69: unmuting the chat clears the old timed mute',
    w.eval(`__v721.isMuted('demo:rafi')`) === false && w.eval(`!!S.muted['demo:rafi']`) === false);
  w.eval(`S.unread['demo:rafi']=0; save(); openChat('demo:sumi');`); await sleep(200);
  w.eval(`receiveMsg('demo:rafi', {type:'msg',kind:'text',text:'আবার সরব',ts:Date.now(),from:{name:'রাফি'}});`); await sleep(200);
  ck('IB-69: after unmute, message counts + badges + sounds again',
    w.eval(`S.unread['demo:rafi'] || 0`) === 1
    && $('chatBadge').style.display !== 'none' && $('chatBadge').textContent === '1'
    && (() => { const lp = w.eval(`__v721.lastPlayed()`); return !!lp && lp.cid === 'demo:rafi'; })());
  // demo reply to a muted chat: no badge either (async path, display net)
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  w.eval(`__v721.setMuted('demo:rafi', true);`); await sleep(150);
  w.eval(`S.unread['demo:rafi']=0; save(); renderBadge();`);
  w.eval(`sendMsg('text','হাই রাফি');`); await sleep(2800);
  ck('IB-69: demo reply to a muted chat stays badge-free',
    $('chatBadge').style.display === 'none' || $('chatBadge').textContent === '0',
    'badge=' + $('chatBadge').textContent + ' display=' + $('chatBadge').style.display);
  w.eval(`__v721.setMuted('demo:rafi', false);`); await sleep(150);

  /* ================= no jsdom errors ================= */
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
