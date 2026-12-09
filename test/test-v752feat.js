/* v7.69 checks (NEXT_VERSION_SCOPE IB-221 + IB-222 — লুপ লাইন):
 *  IB-221: কল স্ক্রিন থেকে বন্ধুর প্রোফাইল — কলে থাকা অবস্থায় নাম/
 *         প্রোফাইল বোতামে চাপ দিলে বন্ধুর প্রোফাইল শিট (নাম, ছবি,
 *         নম্বর/আইডি, অনলাইন অবস্থা, চ্যাটে যাওয়ার বোতাম); কল চলতে
 *         থাকবে; গ্রুপ কলে বোতাম নেই; ডেমো বন্ধুর ক্ষেত্রে ডেমো তথ্য।
 *  IB-222: স্ট্যাটাসে ভোট/জরিপ — নিজের স্ট্যাটাসে ২–৪টি অপশনের ভোট,
 *         বন্ধুর ভোট-স্ট্যাটাসে ভোট দেওয়া যাবে (একবারই), সংখ্যা ও
 *         শতাংশ দেখাবে; ভোটের সংখ্যা সম্প্রচার হবে।
 *  রিগ্রেশন: v751 সদস্য খোঁজা + স্ট্যাটাস নেভিগেশন, v750 পড়ার শব্দ +
 *         নীরব পাঠানো, v749 স্ট্যাটাস লুকানো, v748 মাইক মিটার,
 *         v747 কন্ট্যাক্ট নোট, v718 পড়ার রসিদ অটুট।
 * Run: node test-v752feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.69', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('fallback web version bumped to 7.69', w.__v76 && w.__v76.WEB_VER === '7.69', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.69', w.__v77feat && w.__v77feat.WEB_VER === '7.69', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.69', !!(w.__v78reels && w.__v78reels.version === '7.69'));
  ck('WHATS_NEW77 mentions call profile + status poll', html.indexOf('কল স্ক্রিন থেকে বন্ধুর প্রোফাইল') >= 0 && html.indexOf('স্ট্যাটাসে ভোট/জরিপ') >= 0);

  w.eval("upsertContact({key:'u:peerA',name:'বন্ধু এ',username:'peerA',phone:'01711111111',real:true},true);");
  w.eval("upsertContact({key:'u:peerB',name:'বন্ধু বি',username:'peerB',phone:'01722222222',real:true});");
  const IMG = 'data:image/png;base64,' + 'B'.repeat(200);

  /* ================= IB-221: কল স্ক্রিন থেকে বন্ধুর প্রোফাইল ================= */
  ck('IB-221: v752 hooks exposed', !!w.__v752 && w.__v752.version === '7.52');
  ck('IB-221: profile button injected in call screen', !!$('callProfileBtn752'));
  ck('IB-221: profile button hidden before a call', ($('callProfileBtn752') || { style: {} }).style.display === 'none');
  /* real 1-1 call (jsdom FakePeer + fake media) */
  /* wait for the peer to come up (initPeers defers 450ms after onboarding) */
  for (let i = 0; i < 30 && !w.eval("peerReady"); i++) await sleep(100);
  ck('IB-221: peer comes up in jsdom', w.eval("peerReady") === true);
  w.eval("startCall('u:peerA', false);"); await sleep(300);
  ck('IB-221: call screen opens', ($('callScr') || { classList: { contains() { return false; } } }).classList.contains('open'));
  ck('IB-221: profile button shows on a 1-1 call', ($('callProfileBtn752') || { style: {} }).style.display !== 'none');
  ck('IB-221: call peer key tracked', w.__v752.callProfileKey() === 'u:peerA');
  $('callProfileBtn752').click(); await sleep(100);
  ck('IB-221: profile sheet opens from the button', !!$('callProfileSheet752'));
  ck('IB-221: sheet shows the friend name', ($('callProfileSheet752') || { textContent: '' }).textContent.indexOf('বন্ধু এ') >= 0);
  ck('IB-221: sheet shows the phone number', ($('callProfileSheet752') || { textContent: '' }).textContent.indexOf('01711111111') >= 0);
  ck('IB-221: sheet shows the username', ($('callProfileSheet752') || { textContent: '' }).textContent.indexOf('@peerA') >= 0);
  ck('IB-221: sheet shows online state', ($('callProfileSheet752') || { textContent: '' }).textContent.indexOf('অনলাইন') >= 0);
  ck('IB-221: call still running with the sheet open', !!w.eval("callCtx") && ($('callScr') || { classList: { contains() { return false; } } }).classList.contains('open'));
  $('cpClose752').click(); await sleep(50);
  ck('IB-221: closing the sheet returns to the call', !$('callProfileSheet752') && $('callScr').classList.contains('open'));
  /* tapping the call name also opens the profile */
  $('callName').click(); await sleep(100);
  ck('IB-221: tapping the call name opens the profile', !!$('callProfileSheet752'));
  $('cpChat752').click(); await sleep(100);
  ck('IB-221: go-to-chat closes the sheet', !$('callProfileSheet752'));
  ck('IB-221: go-to-chat waits for the call to end', w.__v752.pendingChatAfterCall() === 'u:peerA');
  ck('IB-221: chat does not open while the call runs', w.eval("activeChat") !== 'u:peerA');
  w.eval("endCallUI();"); await sleep(150);
  ck('IB-221: call ends', !$('callScr').classList.contains('open'));
  ck('IB-221: chat opens after the call ends', w.eval("activeChat") === 'u:peerA');
  ck('IB-221: profile button hides after the call', ($('callProfileBtn752') || { style: {} }).style.display === 'none');
  /* demo call shows demo info */
  w.eval("startCall('demo:rafi', false);"); await sleep(300);
  ck('IB-221: demo call shows the profile button', ($('callProfileBtn752') || { style: {} }).style.display !== 'none');
  $('callProfileBtn752').click(); await sleep(100);
  ck('IB-221: demo profile sheet shows the demo tag', !!$('callProfileSheet752') && $('callProfileSheet752').textContent.indexOf('ডেমো') >= 0);
  ck('IB-221: demo profile shows the name', $('callProfileSheet752').textContent.indexOf('রাফি') >= 0);
  w.eval("endCallUI();"); await sleep(100);
  /* group call shows no profile button */
  w.eval("S.groups.push({id:'g752',name:'টেস্ট গ্রুপ',members:[{key:myKey(),name:'টেস্ট'},{key:'u:peerA',name:'বন্ধু এ'},{key:'u:peerB',name:'বন্ধু বি'}]}); save();");
  w.eval("startGroupCall(groupById('g752'), false);"); await sleep(300);
  ck('IB-221: group call opens the call screen', $('callScr').classList.contains('open'));
  ck('IB-221: group call shows no profile button', ($('callProfileBtn752') || { style: {} }).style.display === 'none');
  w.eval("endCallUI();"); await sleep(100);

  /* ================= IB-222: স্ট্যাটাসে ভোট/জরিপ ================= */
  ck('IB-222: poll composer injected in the status modal', !!$('pollBox752') && !!$('pollToggle752'));
  w.eval("openStatus();"); await sleep(150);
  ck('IB-222: status modal opens', ($('statusModal') || { classList: { contains() { return false; } } }).classList.contains('open'));
  const stCount752 = () => w.eval("(S.statuses||[]).length");
  const before752 = stCount752();
  $('pollToggle752').click(); await sleep(50);
  ck('IB-222: poll options show after toggle', ($('pollOpts752') || { style: {} }).style.display !== 'none');
  const optIns752 = () => Array.prototype.slice.call(w.document.querySelectorAll('#pollBox752 .pollOptIn752'));
  optIns752()[0].value = 'হ্যাঁ';
  $('statusTxt').value = 'আজ বিকেলে ক্রিকেট?';
  $('statusSave').click(); await sleep(150);
  ck('IB-222: one option blocks the post', stCount752() === before752);
  optIns752()[1].value = 'না';
  $('statusTxt').value = 'আজ বিকেলে ক্রিকেট?';
  $('statusSave').click(); await sleep(200);
  ck('IB-222: two options post the status', stCount752() === before752 + 1);
  const myPoll752 = w.eval("S.statuses[0].poll");
  ck('IB-222: poll attached to the new status', !!myPoll752 && myPoll752.opts.length === 2 && myPoll752.q === 'আজ বিকেলে ক্রিকেট?', JSON.stringify(myPoll752 && myPoll752.opts));
  ck('IB-222: poll id matches the status time', !!myPoll752 && myPoll752.id === 'p' + w.eval("S.statuses[0].ts"));
  ck('IB-222: composer resets after posting', ($('pollToggle752') || { textContent: '' }).textContent.indexOf('ভোট যোগ করুন') >= 0 && optIns752()[0].value === '');
  w.eval("openStatus();"); await sleep(150);
  ck('IB-222: my poll results render under the status', !!w.document.querySelector('[data-mypoll752]'));
  ck('IB-222: results show zero votes at first', (w.document.querySelector('[data-mypoll752]') || { textContent: '' }).textContent.indexOf('মোট ০ ভোট') >= 0);
  const myPollId752 = w.eval("S.statuses[0].poll.id");
  /* a friend votes on my poll */
  w.eval("S.settings.statusShare66='all'; save();");
  w.eval("getConn('u:peerA'); getConn('u:peerB');");
  w.eval("handleData('u:peerA',{type:'statusPollVote752',pollId:'" + myPollId752 + "',opt:1,from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(150);
  ck('IB-222: friend vote recorded on my poll', w.eval("S.statuses[0].poll.opts[1].v").indexOf('u:peerA') >= 0);
  w.eval("handleData('u:peerA',{type:'statusPollVote752',pollId:'" + myPollId752 + "',opt:1,from:{key:'u:peerA',name:'বন্ধু এ'}});"); await sleep(100);
  ck('IB-222: the same voter cannot vote twice', w.eval("S.statuses[0].poll.opts[1].v").length === 1);
  const pendB752 = w.eval("pending['u:peerB']");
  const bc752 = Array.isArray(pendB752) ? pendB752.filter(p => p.type === 'statusPoll752').pop() : null;
  ck('IB-222: vote counts broadcast to other friends', !!bc752 && bc752.poll && bc752.poll.opts[1].n === 1, JSON.stringify(bc752 && bc752.poll));
  w.eval("openStatus();"); await sleep(150);
  ck('IB-222: my results update to 1 vote', (w.document.querySelector('[data-mypoll752]') || { textContent: '' }).textContent.indexOf('মোট ১ ভোট') >= 0);
  ck('IB-222: results show the voted option at 100 percent', (w.document.querySelector('[data-mypoll752]') || { textContent: '' }).textContent.indexOf('১০০%') >= 0);
  /* friend poll: poll packet before the status (pending attach) */
  const fts752 = Date.now();
  w.eval("handleData('u:peerB',{type:'statusPoll752',poll:{id:'p" + fts752 + "',q:'চা না কফি?',opts:[{t:'চা',n:2},{t:'কফি',n:1}]},from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(100);
  w.eval("handleData('u:peerB',{type:'status66',status:{text:'চা না কফি?',ts:" + fts752 + "},from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(150);
  ck('IB-222: pending poll attaches when the status arrives', !!w.__v752.friendPoll('u:peerB') && w.__v752.friendPoll('u:peerB').opts[0].n === 2);
  w.eval("renderStatus();"); await sleep(150);
  const chipB752 = Array.prototype.slice.call(w.document.querySelectorAll('#statusStrip .fsChip66')).find(function(el){ return el.textContent.indexOf('বন্ধু বি') >= 0; });
  ck('IB-222: poll friend chip shows the poll mark', !!chipB752 && chipB752.textContent.indexOf('📊') >= 0);
  w.__v728.openFriendStatus('u:peerB'); await sleep(250);
  ck('IB-222: friend poll UI appears in the sheet', !!$('fsPoll752'));
  ck('IB-222: poll UI shows both options with counts', !!$('fsPoll752') && $('fsPoll752').textContent.indexOf('চা') >= 0 && $('fsPoll752').textContent.indexOf('কফি') >= 0 && $('fsPoll752').textContent.indexOf('মোট ৩ ভোট') >= 0);
  const voteBtns752 = () => Array.prototype.slice.call(w.document.querySelectorAll('#fsPoll752 [data-pi752]'));
  ck('IB-222: two vote buttons render', voteBtns752().length === 2);
  voteBtns752()[0].click(); await sleep(150);
  ck('IB-222: my vote is recorded locally', w.eval("S.pollVotes752")['p' + fts752] === 0);
  const pendA752 = w.eval("pending['u:peerB']");
  const votePkt752 = Array.isArray(pendA752) ? pendA752.filter(p => p.type === 'statusPollVote752').pop() : null;
  ck('IB-222: vote packet sent to the friend', !!votePkt752 && votePkt752.opt === 0 && votePkt752.pollId === 'p' + fts752, JSON.stringify(votePkt752));
  ck('IB-222: voted option shows my mark', !!$('fsPoll752') && $('fsPoll752').textContent.indexOf('আপনি ভোট দিয়েছেন') >= 0);
  ck('IB-222: vote buttons disable after voting', voteBtns752().every(function(b){ return b.disabled; }));
  ck('IB-222: double vote is refused', w.__v752.castVote('u:peerB', 'p' + fts752, 1) === false);
  /* poll counts update from the owner broadcast */
  w.eval("handleData('u:peerB',{type:'statusPoll752',poll:{id:'p" + fts752 + "',q:'চা না কফি?',opts:[{t:'চা',n:3},{t:'কফি',n:1}]},from:{key:'u:peerB',name:'বন্ধু বি'}});"); await sleep(150);
  ck('IB-222: broadcast counts refresh the sheet', !!$('fsPoll752') && $('fsPoll752').textContent.indexOf('মোট ৪ ভোট') >= 0);
  w.eval("if(document.getElementById('fsSheet728')) document.getElementById('fsSheet728').remove();");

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
