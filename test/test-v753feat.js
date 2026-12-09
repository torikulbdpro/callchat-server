/* v7.62 checks (NEXT_VERSION_SCOPE IB-223 + IB-224 — লুপ লাইন):
 *  IB-223: জন্মদিনে অটো শুভেচ্ছা — জন্মদিনের দিন অ্যাপ খোলা থাকলে
 *         নিজে থেকে শুভেচ্ছা মেসেজ পাঠাবে (বছরে একবার, প্রতি বন্ধুকে
 *         একবার); সেটিংসে চালু/বন্ধ ও লেখা বদলানো যায়; অফলাইনে
 *         থাকলে আউটবক্সে জমে নেট এলে যাবে; ডেমো বন্ধুতে নয়।
 *  IB-224: স্ট্যাটাসে লাইক — বন্ধুর লেখা স্ট্যাটাসে একবারই লাইক
 *         দেওয়া যাবে, সংখ্যা দেখাবে; নিজের স্ট্যাটাসে কারা লাইক
 *         দিয়েছে (নামসহ) দেখা যাবে; লাইকের সংখ্যা সম্প্রচার হবে।
 *  রিগ্রেশন: v752 ভোট/জরিপ + কল প্রোফাইল, v751 সদস্য খোঁজা +
 *         স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ + নীরব পাঠানো,
 *         v749 স্ট্যাটাস লুকানো, v748 মাইক মিটার, v747 কন্ট্যাক্ট
 *         নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v753feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.62', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v751 hooks still intact', !!w.__v751 && w.__v751.version === '7.51');
  ck('v750 hooks still intact', !!w.__v750 && w.__v750.version === '7.50');
  ck('v749 hooks still intact', !!w.__v749 && w.__v749.version === '7.49');
  ck('v748 hooks still intact', !!w.__v748 && w.__v748.version === '7.48');
  ck('v747 hooks still intact', !!w.__v747 && w.__v747.version === '7.47');
  ck('v752 hooks still intact', !!w.__v752 && w.__v752.version === '7.52');
  ck('fallback web version bumped to 7.62', w.__v76 && w.__v76.WEB_VER === '7.62', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.62', w.__v77feat && w.__v77feat.WEB_VER === '7.62', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.62', !!(w.__v78reels && w.__v78reels.version === '7.62'));
  ck('v753 hooks exposed at load', !!w.__v753 && w.__v753.version === '7.53');
  ck('WHATS_NEW77 mentions birthday auto-wish + status like', html.indexOf('জন্মদিনে অটো শুভেচ্ছা') >= 0 && html.indexOf('স্ট্যাটাসে লাইক') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-223: জন্মদিনে অটো শুভেচ্ছা ================= */
  ck('IB-223: v753 hooks exposed', !!w.__v753 && w.__v753.version === '7.53');
  ck('IB-223: auto-wish on by default', w.__v753.bdayAutoOn() === true);
  ck('IB-223: default wish template has the name slot', w.__v753.bdayMsgTpl().indexOf('{name}') >= 0);
  w.eval("showPage('settings');"); await sleep(150);
  ck('IB-223: settings card exists', !!$('bdayAutoCard753') && !!$('swBdayAuto753'));
  /* keep the module 6s timer quiet until the explicit checks run */
  w.eval("S.settings.bdayAuto753=false; save();");
  ck('IB-223: auto-off is honoured by the getter', w.__v753.bdayAutoOn() === false);
  /* wait for the peer (sendTo needs it for the pending queue) */
  for (let i = 0; i < 30 && !w.eval("peerReady"); i++) await sleep(100);
  ck('IB-223: peer comes up in jsdom', w.eval("peerReady") === true);
  const md753 = (() => { const d = new Date(); const p = x => String(x).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
  const mdOther753 = (() => { const d = new Date(Date.now() + 86400000); const p = x => String(x).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
  w.eval("S.bdays67={'u:peerA':{name:'বন্ধু এ',md:'" + md753 + "'}}; save();");
  w.eval("S.chats['u:peerA']=[]; S.settings.bdaySent753={}; save();");
  ck('IB-223: auto-off blocks the check', w.__v753.bdayAutoCheck() === 0 && w.eval("(S.chats['u:peerA']||[]).length") === 0);
  w.__v753.setBdayAuto(true);
  ck('IB-223: auto-on is honoured by the getter', w.__v753.bdayAutoOn() === true);
  const sent753 = w.__v753.bdayAutoCheck();
  ck('IB-223: birthday check sends one wish', sent753 === 1, 'sent=' + sent753);
  const wish753 = w.eval("S.chats['u:peerA']");
  ck('IB-223: wish lands in the chat', wish753.length === 1 && wish753[0].from === 'me' && wish753[0].text.indexOf('শুভ জন্মদিন') >= 0 && wish753[0].text.indexOf('বন্ধু এ') >= 0);
  ck('IB-223: wish is stamped for this year', w.__v753.sentStamp('u:peerA') === w.__v753.todayStamp());
  const pendW753 = w.eval("pending['u:peerA']");
  const outW753 = Array.isArray(pendW753) ? pendW753.filter(p => p.type === 'msg' && (p.text || '').indexOf('শুভ জন্মদিন') >= 0).pop() : null;
  const boxW753 = w.eval("(S.outbox66||[])").filter(e => e.key === 'u:peerA' && e.payload && e.payload.type === 'msg' && (e.payload.text || '').indexOf('শুভ জন্মদিন') >= 0).pop();
  ck('IB-223: wish packet queued/sent to the friend', !!outW753 || !!boxW753, 'pending=' + JSON.stringify(outW753) + ' outbox=' + JSON.stringify(boxW753));
  ck('IB-223: second check in the same year sends nothing', w.__v753.bdayAutoCheck() === 0 && w.eval("(S.chats['u:peerA']||[]).length") === 1);
  ck('IB-223: demo contact gets no auto wish', w.__v753.sendBdayWish('demo:rafi') === false);
  /* template edit */
  ck('IB-223: custom template is saved', w.__v753.setBdayMsg('শুভ জন্মদিন {name} — টেস্ট') === true && w.__v753.bdayMsgTpl().indexOf('টেস্ট') >= 0);
  w.eval("S.settings.bdaySent753={}; S.chats['u:peerA']=[]; save();");
  w.__v753.bdayAutoCheck();
  const wish2_753 = w.eval("S.chats['u:peerA']");
  ck('IB-223: custom template is used in the wish', wish2_753.length === 1 && wish2_753[0].text.indexOf('টেস্ট') >= 0 && wish2_753[0].text.indexOf('বন্ধু এ') >= 0);
  /* a birthday that is not today does not trigger */
  w.eval("S.bdays67={'u:peerB':{name:'বন্ধু বি',md:'" + mdOther753 + "'}}; S.settings.bdaySent753={}; save();");
  ck('IB-223: other-day birthday stays silent', w.__v753.bdayAutoCheck() === 0);
  w.eval("S.bdays67={}; save();");

  /* ================= IB-224: স্ট্যাটাসে লাইক ================= */
  ck('IB-224: friend like UI hooks exposed', typeof w.__v753.castLike === 'function' && typeof w.__v753.injectFriendLike === 'function');
  /* post my own status first */
  w.eval("openStatus();"); await sleep(150);
  $('statusTxt').value = 'আজ ভালো আছি';
  $('statusSave').click(); await sleep(200);
  const myTs753 = w.eval("S.statuses[0].ts");
  ck('IB-224: my status posted', !!myTs753 && w.eval("(S.statuses||[]).length") >= 1);
  /* friend status arrives */
  const fts753 = Date.now();
  w.eval("handleData('u:peerA',{type:'status66',status:{text:'বন্ধুর স্ট্যাটাস',ts:" + fts753 + "},from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(150);
  ck('IB-224: friend status stored', !!w.eval("S.friendStatus66['u:peerA']") && w.eval("S.friendStatus66['u:peerA'].ts") === fts753);
  w.__v728.openFriendStatus('u:peerA'); await sleep(250);
  ck('IB-224: like box appears in the friend sheet', !!$('fsLike753') && !!$('fsLikeBtn753'));
  ck('IB-224: like box shows no likes yet', !!$('fsLike753') && $('fsLike753').textContent.indexOf('এখনো কেউ লাইক দেয়নি') >= 0);
  $('fsLikeBtn753').click(); await sleep(150);
  ck('IB-224: my like is recorded locally', w.__v753.hasLiked('u:peerA') === true);
  ck('IB-224: liked state shows in the sheet', !!$('fsLike753') && $('fsLike753').textContent.indexOf('আপনি লাইক দিয়েছেন') >= 0);
  ck('IB-224: like count shows one', !!$('fsLike753') && $('fsLike753').textContent.indexOf('১ জন লাইক দিয়েছে') >= 0);
  const pendL753 = w.eval("pending['u:peerA']");
  const likePkt753 = Array.isArray(pendL753) ? pendL753.filter(p => p.type === 'statusLike753').pop() : null;
  ck('IB-224: like packet sent to the friend', !!likePkt753 && likePkt753.sts === fts753, JSON.stringify(likePkt753));
  ck('IB-224: double like is refused', w.__v753.castLike('u:peerA') === false);
  const pendL2 = w.eval("pending['u:peerA']");
  ck('IB-224: no second like packet', Array.isArray(pendL2) ? pendL2.filter(p => p.type === 'statusLike753').length === 1 : false);
  /* a friend likes my status */
  w.eval("S.settings.statusShare66='all'; save();");
  w.eval("getConn('u:peerA'); getConn('u:peerB');");
  w.eval("handleData('u:peerA',{type:'statusLike753',sts:" + myTs753 + ",from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(150);
  ck('IB-224: incoming like recorded on my status', w.__v753.myLikeCount(myTs753) === 1 && w.__v753.statusLikers(myTs753).indexOf('u:peerA') >= 0);
  w.eval("handleData('u:peerA',{type:'statusLike753',sts:" + myTs753 + ",from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(100);
  ck('IB-224: the same liker cannot like twice', w.__v753.myLikeCount(myTs753) === 1);
  const pendB753 = w.eval("pending['u:peerB']");
  const bc753 = Array.isArray(pendB753) ? pendB753.filter(p => p.type === 'statusLikeCount753').pop() : null;
  ck('IB-224: like counts broadcast to other friends', !!bc753 && bc753.sts === myTs753 && bc753.n === 1, JSON.stringify(bc753));
  w.eval("openStatus();"); await sleep(150);
  ck('IB-224: my like results render under my status', !!w.document.querySelector('[data-mylike753]'));
  ck('IB-224: results show the liker name', (w.document.querySelector('[data-mylike753]') || { textContent: '' }).textContent.indexOf('বন্ধু এ') >= 0);
  /* count packet before the status (pending attach) */
  const fts2_753 = Date.now() + 1000;
  w.eval("handleData('u:peerB',{type:'statusLikeCount753',sts:" + fts2_753 + ",n:5,from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(100);
  w.eval("handleData('u:peerB',{type:'status66',status:{text:'আরেক স্ট্যাটাস',ts:" + fts2_753 + "},from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(150);
  ck('IB-224: pending like count attaches when the status arrives', w.eval("S.friendStatus66['u:peerB']") && w.eval("S.friendStatus66['u:peerB'].likes") === 5);
  w.__v728.openFriendStatus('u:peerB'); await sleep(250);
  ck('IB-224: friend sheet shows the broadcast count', !!$('fsLike753') && $('fsLike753').textContent.indexOf('৫ জন লাইক দিয়েছে') >= 0);
  /* chip mark */
  w.eval("renderStatus();"); await sleep(150);
  const chipA753 = Array.prototype.slice.call(w.document.querySelectorAll('#statusStrip .fsChip66')).find(function(el){ return el.textContent.indexOf('বন্ধু এ') >= 0; });
  ck('IB-224: liked friend chip shows the heart mark', !!chipA753 && chipA753.textContent.indexOf('❤️') >= 0);
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");

  /* ================= রিগ্রেশন: v752 ================= */
  ck('regression: v752 poll composer still exists', !!$('pollBox752') && !!$('pollToggle752'));
  ck('regression: v752 profile button still injected', !!$('callProfileBtn752'));
  ck('regression: v752 hooks still intact', !!w.__v752 && w.__v752.version === '7.52');

  /* ================= রিগ্রেশন: v751 + v750 ================= */
  ck('regression: v751 hooks still intact', !!w.__v751 && w.__v751.version === '7.51');
  w.eval("upsertContact({key:'u:peerC',name:'বন্ধু সি',username:'peerC',phone:'01733333333',real:true});");
  w.eval("S.friendStatus66={'u:peerA':{text:'ভালো আছি',ts:Date.now()},'u:peerB':{text:'আজ দারুণ দিন',ts:Date.now()},'u:peerC':{text:'ব্যস্ত আছি',ts:Date.now()}}; save(); renderStatus();");
  await sleep(100);
  ck('regression: v751 status nav still works', w.document.querySelectorAll('#statusStrip .fsChip66').length === 3);
  const chipR751 = w.document.querySelectorAll('#statusStrip .fsChip66')[0];
  chipR751.click(); await sleep(350);
  ck('regression: v751 nav bar still appears', !!$('fsNav751'));
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");
  w.eval("S.friendStatus66={}; save(); renderStatus();");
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
