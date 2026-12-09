/* v7.66 checks (NEXT_VERSION_SCOPE IB-219 + IB-220 — লুপ লাইন):
 *  IB-219: গ্রুপে সদস্য খোঁজা — গ্রুপের তথ্য শিটে নাম লিখে সদস্য খোঁজা;
 *         মিলের গণনা, "কেউ মেলেনি" জানানো, খোঁজা শিট আবার আঁকা হলেও
 *         মনে থাকে; সদস্য-ব্যবস্থাপনা সেকশনেও একই ফিল্টার।
 *  IB-220: বন্ধুর স্ট্যাটাস একটার পর একটা দেখা — স্ট্যাটাসের শিটে
 *         "আগের / পরের" বোতাম + "২ / ৩" গণনা; প্রান্তে বোতাম নেভে;
 *         লুকানো বন্ধু নেভিগেশনে আসে না; একটাই স্ট্যাটাসে নেভিগেশন নেই।
 *  রিগ্রেশন: v750 পড়ার শব্দ + নীরব পাঠানো, v749 স্ট্যাটাস লুকানো,
 *         v748 মাইক মিটার, v747 কন্ট্যাক্ট নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v751feat.js  (from ~/workspace/qa-tools)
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
      w.__FakePeerCalls = [];
      class FakeCall {
        constructor(key, name) {
          this.key = key; this.name = name; this._h = {}; this.open = true;
          this.answerCalls = []; this.closeCalls = 0; this._answered = false;
          const mkTr = kind => ({ kind, enabled: true, stop() {} });
          this._senders = [
            { track: mkTr('audio'), replaceTrack(t) { this.track = t; } },
            { track: mkTr('video'), replaceTrack(t) { this.track = t; } }
          ];
          this.peerConnection = { getSenders: () => this._senders };
          this.metadata = { from: { key, name, username: '', ccid: '' }, video: false, kind: 'single' };
        }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        answer(s) { this.answerCalls.push(s); }
        close() { if (!this.open) return; this.open = false; this.closeCalls++; this.emit('close'); }
      }
      w.__FakeCall745 = FakeCall;
      w.Peer = class FakePeer {
        constructor(id, o) { this.id = id; this._h = {}; this.destroyed = false; w.__FakePeerInstances.push(this); setTimeout(() => this.emit('open', id), 5); }
        on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
        emit(ev, arg) { (this._h[ev] || []).slice().forEach(f => { try { f(arg); } catch (e) {} }); }
        connect() { return { on() {}, send() {}, close() {} }; }
        call(peerId) { const c = new FakeCall(peerId, peerId); w.__FakePeerCalls.push(c); return c; }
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.66', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; }
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { var v = (typeof w.__micVal748 === 'number') ? w.__micVal748 : 128; for (let i = 0; i < arr.length; i++) arr[i] = v; } }; }
        createOscillator() { return { frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
        createGain() { return { gain: { value: 0, exponentialRampToValueAtTime() {} }, connect() {} }; }
        close() { this.state = 'closed'; }
      };
      w.Image = class FakeImage747 {
        constructor() { this.width = 0; this.height = 0; this._src = ''; this.onload = null; this.onerror = null; }
        set src(v) {
          this._src = String(v);
          const self = this;
          setTimeout(() => {
            if (self._src.indexOf('data:image/') === 0) {
              self.width = 800; self.height = 600;
              if (typeof self.onload === 'function') { try { self.onload(); } catch (e) {} }
            } else if (typeof self.onerror === 'function') { try { self.onerror(); } catch (e) {} }
          }, 5);
        }
        get src() { return this._src; }
      };
      const noop = () => {};
      w.__ctxCalls747 = { fillText: [], drawImage: 0, fillRect: 0 };
      w.__fakeCtx747 = {
        fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
        font: '', textAlign: '', textBaseline: '', shadowColor: '', shadowBlur: 0,
        fillRect() { w.__ctxCalls747.fillRect++; }, clearRect: noop,
        drawImage() { w.__ctxCalls747.drawImage++; },
        beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop,
        save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
        arc: noop,
        fillText(t) { w.__ctxCalls747.fillText.push(String(t)); },
        strokeText: noop,
        measureText: () => ({ width: 10 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createPattern: () => null,
        getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
        putImageData: noop, setLineDash: noop, closePath: noop, clip: noop, rect: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, setTransform: noop
      };
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx747; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      w.URL.createObjectURL = function (b) { return 'blob:fake737'; };
      w.URL.revokeObjectURL = function () {};
      const auT = { kind: 'audio', enabled: true, stop() {} };
      const viT = { kind: 'video', enabled: true, stop() {} };
      w.__fakeAuT745 = auT; w.__fakeViT745 = viT;
      const fakeStream = { getTracks: () => [auT, viT], getAudioTracks: () => [auT], getVideoTracks: () => [viT] };
      w.__fakeStream745 = fakeStream;
      const rAu = { kind: 'audio', enabled: true, stop() {} };
      const rVi = { kind: 'video', enabled: true, stop() {} };
      w.__fakeRemote745 = { getTracks: () => [rAu, rVi], getAudioTracks: () => [rAu], getVideoTracks: () => [rVi] };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => fakeStream }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => fakeStream }; }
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
  ck('v751 hooks exposed', !!w.__v751 && w.__v751.version === '7.51');
  ck('v750 hooks still intact', !!w.__v750 && w.__v750.version === '7.50');
  ck('v749 hooks still intact', !!w.__v749 && w.__v749.version === '7.49');
  ck('v748 hooks still intact', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('fallback web version bumped to 7.66', w.__v76 && w.__v76.WEB_VER === '7.66', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.66', w.__v77feat && w.__v77feat.WEB_VER === '7.66', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.66', !!(w.__v78reels && w.__v78reels.version === '7.66'));
  ck('WHATS_NEW77 mentions member search + status nav', html.indexOf('গ্রুপে সদস্য খোঁজা যাবে') >= 0 && html.indexOf('বন্ধুর স্ট্যাটাস একটার পর একটা') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-219: গ্রুপে সদস্য খোঁজা ================= */
  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true});");
  w.eval("S.groups.push({id:'g751',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'},{key:'u:peerC',name:'বন্ধু সি'},{key:'u:demo751',name:'ডেমো সদস্য'}]}); save();");
  w.eval("openGroup('g751'); openGrpInfo59();"); await sleep(150);
  ck('IB-219: group info sheet opens', !!$('grpInfoSheet59'));
  ck('IB-219: member search box exists', !!$('memberSearch751'));
  ck('IB-219: member rows present (5)', w.document.querySelectorAll('#grpInfoSheet59 [data-gmb741]').length === 5);
  ck('IB-219: count label shows all 5 members', ($('memberSearchCount751') || { textContent: '' }).textContent.indexOf('৫ জন সদস্য') >= 0, ($('memberSearchCount751') || { textContent: '' }).textContent);
  const visRows751 = () => Array.prototype.filter.call(w.document.querySelectorAll('#grpInfoSheet59 [data-gmb741]'), el => el.style.display !== 'none');
  const setQ751 = async q => { const inp = $('memberSearch751'); inp.value = q; inp.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(50); };
  await setQ751('বন্ধু বি');
  ck('IB-219: search filters to the matching member', visRows751().length === 1 && visRows751()[0].textContent.indexOf('বন্ধু বি') >= 0, 'visible=' + visRows751().length);
  ck('IB-219: count label shows 1 of 5 matched', ($('memberSearchCount751') || { textContent: '' }).textContent.indexOf('১ / ৫ জন মিলেছে') >= 0, ($('memberSearchCount751') || { textContent: '' }).textContent);
  ck('IB-219: query is remembered in the module', w.__v751.memberSearchQ() === 'বন্ধু বি');
  await setQ751('বন্ধু');
  ck('IB-219: partial name matches three friends', visRows751().length === 3, 'visible=' + visRows751().length);
  await setQ751('xyz');
  ck('IB-219: no match hides every row', visRows751().length === 0);
  ck('IB-219: empty note shows on no match', ($('memberSearchEmpty751') || { style: {} }).style.display !== 'none');
  await setQ751('');
  ck('IB-219: clearing restores every row', visRows751().length === 5);
  ck('IB-219: empty note hides after clearing', ($('memberSearchEmpty751') || { style: {} }).style.display === 'none');
  /* query persists across a re-render of the sheet */
  await setQ751('বন্ধু এ');
  w.eval("renderGrpInfo59();"); await sleep(100);
  ck('IB-219: search box survives re-render with the query', !!$('memberSearch751') && $('memberSearch751').value === 'বন্ধু এ');
  ck('IB-219: filter still applied after re-render', visRows751().length === 1 && visRows751()[0].textContent.indexOf('বন্ধু এ') >= 0);
  await setQ751('');
  /* admin section rows are filtered the same way */
  w.eval("injectGrpAdmin66();"); await sleep(100);
  ck('IB-219: admin section renders', !!$('grpAdminSec66'));
  const visAdmin751 = () => Array.prototype.filter.call(w.document.querySelectorAll('#grpAdminSec66 div > span'), el => el.parentNode && el.parentNode.style.display !== 'none');
  ck('IB-219: admin rows present (5)', visAdmin751().length === 5, 'admin rows=' + visAdmin751().length);
  await setQ751('বন্ধু সি');
  ck('IB-219: admin section filters to the match', visAdmin751().length === 1 && visAdmin751()[0].textContent.indexOf('বন্ধু সি') >= 0, 'visible=' + visAdmin751().length);
  await setQ751('');
  ck('IB-219: admin rows restore after clearing', visAdmin751().length === 5);
  w.eval("document.getElementById('grpInfoModal59').classList.remove('open');");

  /* ================= IB-220: বন্ধুর স্ট্যাটাস একটার পর একটা দেখা ================= */
  w.eval("S.friendStatus66={'u:peerA':{text:'ভালো আছি',ts:Date.now()},'u:peerB':{text:'আজ দারুণ দিন',ts:Date.now()},'u:peerC':{text:'ব্যস্ত আছি',ts:Date.now()}}; save(); renderStatus();");
  await sleep(100);
  ck('IB-220: three friend chips render', w.document.querySelectorAll('#statusStrip .fsChip66').length === 3);
  ck('IB-220: nav keys cover all three friends', JSON.stringify(w.__v751.statusNavKeys()) === JSON.stringify(['u:peerA', 'u:peerB', 'u:peerC']), JSON.stringify(w.__v751.statusNavKeys()));
  const chip751 = i => w.document.querySelectorAll('#statusStrip .fsChip66')[i];
  chip751(0).click(); await sleep(350);
  ck('IB-220: chip click opens the friend sheet', !!$('fsSheet728'));
  ck('IB-220: nav bar appears in the sheet', !!$('fsNav751') && !!$('fsPrev751') && !!$('fsNext751'));
  ck('IB-220: counter shows 1 of 3', ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '১ / ৩', ($('fsNavCount751') || { textContent: '' }).textContent);
  ck('IB-220: prev is disabled on the first status', $('fsPrev751').disabled === true);
  ck('IB-220: next is enabled on the first status', $('fsNext751').disabled === false);
  ck('IB-220: first sheet shows friend A', ($('fsSheet728') || { textContent: '' }).textContent.indexOf('বন্ধু এ') >= 0);
  $('fsNext751').click(); await sleep(200);
  ck('IB-220: next moves to friend B', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('বন্ধু বি') >= 0);
  ck('IB-220: counter shows 2 of 3', ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '২ / ৩', ($('fsNavCount751') || { textContent: '' }).textContent);
  $('fsNext751').click(); await sleep(200);
  ck('IB-220: next moves to friend C', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('বন্ধু সি') >= 0);
  ck('IB-220: counter shows 3 of 3', ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '৩ / ৩');
  ck('IB-220: next is disabled on the last status', $('fsNext751').disabled === true);
  $('fsPrev751').click(); await sleep(200);
  ck('IB-220: prev moves back to friend B', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('বন্ধু বি') >= 0);
  ck('IB-220: counter back to 2 of 3', ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '২ / ৩');
  $('fsPrev751').click(); await sleep(200);
  ck('IB-220: prev moves back to friend A', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('বন্ধু এ') >= 0);
  ck('IB-220: goStatus out of range is safe', w.__v751.goStatus(99) === false && w.__v751.goStatus(-1) === false);
  ck('IB-220: sheet still open after a bad goStatus', !!$('fsSheet728'));
  /* hidden friend is skipped by navigation */
  w.eval("document.getElementById('fsSheet728').remove();");
  w.__v749.hideFriendStatus('u:peerB');
  w.eval("renderStatus();"); await sleep(100);
  ck('IB-220: hidden friend leaves the nav list', JSON.stringify(w.__v751.statusNavKeys()) === JSON.stringify(['u:peerA', 'u:peerC']), JSON.stringify(w.__v751.statusNavKeys()));
  chip751(0).click(); await sleep(350);
  ck('IB-220: nav opens with hidden friend excluded', !!$('fsNav751') && ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '১ / ২');
  $('fsNext751').click(); await sleep(200);
  ck('IB-220: next skips the hidden friend to C', !!$('fsSheet728') && $('fsSheet728').textContent.indexOf('বন্ধু সি') >= 0);
  w.__v749.unhideFriendStatus('u:peerB');
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");
  /* programmatic open via the v728 export also gets navigation */
  w.__v728.openFriendStatus('u:peerB'); await sleep(200);
  ck('IB-220: export open gets the nav bar', !!$('fsSheet728') && !!$('fsNav751'));
  ck('IB-220: export open starts at the right position', ($('fsNavCount751') || { textContent: '' }).textContent.trim() === '২ / ৩');
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");
  /* a single status shows no navigation */
  w.eval("S.friendStatus66={'u:peerA':{text:'ভালো আছি',ts:Date.now()}}; save(); renderStatus();");
  await sleep(100);
  w.__v728.openFriendStatus('u:peerA'); await sleep(200);
  ck('IB-220: single status shows no nav bar', !!$('fsSheet728') && !$('fsNav751'));
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");
  w.eval("S.friendStatus66={}; save(); renderStatus();");

  /* ================= রিগ্রেশন: v750 + v749 + v748 + v747 ================= */
  ck('regression: v750 read-sound card + switch exist', !!$('rsCard750') && !!$('swReadSnd750'));
  ck('regression: v750 silent button exists', !!$('silentBtn750'));
  w.eval("pushMsg('u:peerA',{from:'me',kind:'text',text:'হ্যালো',ts:123456});");
  w.eval("handleData('u:peerA',{type:'read-ack',ids:[123456],from:{key:'u:peerA',name:'বন্ধু এ'}});");
  await sleep(150);
  ck('regression: v750 read-ack plays the read sound', w.__v750.readSoundPlays() === 1, 'plays=' + w.__v750.readSoundPlays());
  w.eval("openChat('u:peerA');");
  $('silentBtn750').click();
  w.eval("sendMsg('text','নীরব টেস্ট');");
  await sleep(150);
  const pendA = w.eval("pending['u:peerA']");
  const lastMsgA = Array.isArray(pendA) ? pendA.filter(p => p.type === 'msg').pop() : null;
  ck('regression: v750 armed send queues a silent payload', !!lastMsgA && lastMsgA.silent === true, 'last msg silent=' + (lastMsgA && lastMsgA.silent));
  ck('regression: v749 hideFriendStatus still works', w.__v749.hideFriendStatus('u:peerB') === true && w.__v749.isStatusHidden('u:peerB') === true);
  w.__v749.unhideFriendStatus('u:peerB');
  ck('regression: v748 mic meter still works', w.__v748.startMicMeter() === true && w.__v748.getMicState().on === true && w.__v748.stopMicMeter() === true);
  ck('regression: v747 contact note still works', w.__v747.setContactNote('u:peerA', 'রাখার নোট') === true && w.__v747.getContactNote('u:peerA') === 'রাখার নোট');
  ck('regression: v718 read ack still marks read', w.eval("S.chats['u:peerA']").filter(m => m.from === 'me' && m.ts === 123456 && m.read718).length === 1);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.indexOf('PASS') === 0).length;
  console.log(passed + '/' + results.length + ' checks passed');
  results.forEach(r => console.log(r));
  if (A.errors.length) { console.log('JSERRORS:'); A.errors.forEach(e => console.log('  ' + e)); process.exitCode = 1; }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
