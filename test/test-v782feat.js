/* v7.87 checks: IB-367 সাপ্তাহিক সারাংশ, IB-368 সবচেয়ে বেশি কথা বলা বন্ধু,
 * IB-369 দীর্ঘতম কল.
 * Run: node test-v782feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.103', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; this.closed = false; }
        createMediaStreamSource(stream) { return { stream, connect() {} }; }
        createMediaStreamDestination() { const t = { kind: 'audio', enabled: true, stop() {} }; return { stream: { getAudioTracks() { return [t]; } }, connect() {} }; }
        createBiquadFilter() { return { type: '', frequency: { value: 0 }, connect() {} }; }
        createGain() { return { gain: { value: 1, exponentialRampToValueAtTime() {} }, connect() {} }; }
        createDelay() { return { delayTime: { value: 0 }, connect() {} }; }
        createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() { w.__oscStarts776 = (w.__oscStarts776 || 0) + 1; }, stop() { w.__oscStops776 = (w.__oscStops776 || 0) + 1; } }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { for (let i = 0; i < arr.length; i++) arr[i] = 128; } }; }
        close() { this.state = 'closed'; this.closed = true; }
      };
      w.MediaRecorder = class FakeMR {
        constructor(stream, opts) { this.stream = stream; this.state = 'inactive'; this.ondataavailable = null; this.onstop = null; this.mimeType = (opts && opts.mimeType) || 'video/webm'; }
        static isTypeSupported(t) { const s = String(t || ''); return s.indexOf('video/webm') === 0 || s.indexOf('video/mp4') === 0; }
        start() {
          this.state = 'recording';
          const self = this;
          setTimeout(() => { if (self.ondataavailable) self.ondataavailable({ data: new w.Blob(['0123456789ABCDEF'], { type: 'video/webm' }) }); }, 10);
        }
        pause() { if (this.state === 'recording') this.state = 'paused'; }
        resume() { if (this.state === 'paused') this.state = 'recording'; }
        stop() { this.state = 'inactive'; if (this.onstop) this.onstop(); }
      };
      w.Image = class FakeImage769 {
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
      w.__ctxCalls769 = { drawImage: 0 };
      w.__fakeCtx769 = {
        fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
        fillRect: noop, clearRect: noop,
        drawImage() { w.__ctxCalls769.drawImage++; },
        beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop,
        save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
        arc: noop, fillText: noop, strokeText: noop,
        measureText: () => ({ width: 10 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createPattern: () => null,
        getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
        putImageData: noop, setLineDash: noop, closePath: noop, clip: noop, rect: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, setTransform: noop
      };
      w.HTMLCanvasElement.prototype.getContext = function () { return w.__fakeCtx769; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,' + 'A'.repeat(100); };
      w.URL.createObjectURL = function (b) { return 'blob:fake769'; };
      w.URL.revokeObjectURL = function () {};
      w.confirm = () => false;
      w.__sinkCalls769 = [];
      w.HTMLMediaElement.prototype.setSinkId = function (id) {
        w.__sinkCalls769.push({ el: this, id: String(id) });
        return Promise.resolve();
      };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: {
          getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }),
          enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'default', label: '' }, { kind: 'audiooutput', deviceId: 'spk1', label: 'Speaker' }]
        }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => [] }) }; }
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
  ck('v782 hooks exposed', !!w.__v782 && w.__v782.version === '7.82');
  ck('v781 hooks still intact', !!w.__v781 && w.__v781.version === '7.81');
  const now = Date.now();
  const h = 3600000, d = 86400000;
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'হ্যালো',ts:${now - h}},
      {from:'them',kind:'text',text:'কেমন আছো',ts:${now - h + 1000}},
      {from:'me',kind:'text',text:'ভালো',ts:${now - 2 * d}},
      {from:'them',kind:'text',text:'পুরনো',ts:${now - 10 * d}},
      {from:'me',kind:'text',text:'মোছা',ts:${now - h},deleted:true}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'খেয়েছো?',ts:${now - 3 * h}},
      {from:'me',kind:'text',text:'হ্যাঁ',ts:${now - 3 * h + 1000}}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'in',ts:${now - 2 * h},key:'u:bondhu',video:false,gid:null,dur67:3725},
      {name:'মা',dir:'out',ts:${now - 4 * h},key:'u:ma',video:true,gid:null,dur67:600},
      {name:'বন্ধু',dir:'missed',ts:${now - 5 * h},key:'u:bondhu',video:false,gid:null},
      {name:'মা',dir:'in',ts:${now - 9 * d},key:'u:ma',video:false,gid:null,dur67:9999}
    ];
    S.statuses=[{text:'আজকের স্ট্যাটাস',ts:${now - h}},{text:'পুরনো স্ট্যাটাস',ts:${now - 8 * d}}];
    save();
  `);

  /* IB-367 */
  let wk = w.__v782.weeklySummary(now);
  ck('IB-367: sent in 7 days (deleted+old excluded)', wk.sent === 3, 'sent=' + wk.sent);
  ck('IB-367: received in 7 days', wk.received === 2, 'recv=' + wk.received);
  ck('IB-367: calls + missed in 7 days', wk.calls === 3 && wk.missedCalls === 1);
  ck('IB-367: call seconds summed', wk.callSeconds === 4325, 'sec=' + wk.callSeconds);
  ck('IB-367: statuses + active chats', wk.statuses === 1 && wk.activeChats === 2);
  ck('IB-367: perDay has 7 entries summing to totals',
    wk.perDay.length === 7
    && wk.perDay.reduce((a, x) => a + x.sent, 0) === 3
    && wk.perDay.reduce((a, x) => a + x.calls, 0) === 3);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-367: settings card built', !!$('weeklySummaryCard782') && !!$('weeklySummaryBtn782'));
  ck('IB-367: card shows totals', $('weeklySummaryNow782').textContent.indexOf('৫টি মেসেজ') >= 0, $('weeklySummaryNow782').textContent);
  $('weeklySummaryBtn782').click(); await sleep(100);
  ck('IB-367: summary modal opens with rows', !!$('weeklySummaryModal782')
    && w.document.querySelectorAll('#weeklySummaryModal782 .weekRow782').length === 7
    && w.document.querySelectorAll('#weeklySummaryModal782 .weekDay782').length === 7);
  ck('IB-367: modal honest device-only', $('weeklySummaryModal782').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#weeklySummaryModal782 [data-close782]').click();
  ck('IB-367: modal closes', !$('weeklySummaryModal782'));

  /* IB-368 */
  let top = w.__v782.topFriends(10);
  ck('IB-368: two chats ranked', top.length === 2);
  ck('IB-368: top is bondhu with 4 (deleted excluded)', top[0].name === 'বন্ধু' && top[0].total === 4 && top[0].sent === 2 && top[0].received === 2);
  ck('IB-368: second is ma with 2', top[1].name === 'মা' && top[1].total === 2);
  ck('IB-368: limit respected', w.__v782.topFriends(1).length === 1);
  ck('IB-368: settings card built + top shown', !!$('topFriendsCard782')
    && $('topFriendsNow782').textContent.indexOf('বন্ধু') >= 0);
  $('topFriendsBtn782').click(); await sleep(100);
  ck('IB-368: modal lists 2 rows', !!$('topFriendsModal782')
    && w.document.querySelectorAll('#topFriendsModal782 .topFriendRow782').length === 2);
  ck('IB-368: modal honest device-only', $('topFriendsModal782').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#topFriendsModal782 [data-close782]').click();
  ck('IB-368: modal closes', !$('topFriendsModal782'));

  /* IB-369 */
  let lc = w.__v782.longestCalls(10);
  ck('IB-369: only measured calls listed', lc.length === 3, 'n=' + lc.length);
  ck('IB-369: longest first (old 9999 still counts in log)', lc[0].seconds === 9999 && lc[1].seconds === 3725 && lc[2].seconds === 600);
  ck('IB-369: limit respected', w.__v782.longestCalls(2).length === 2);
  ck('IB-369: duration format h:mm:ss + m:ss', w.__v782.fmtDur(3725).indexOf('১:০২:০৫') >= 0 && w.__v782.fmtDur(600).indexOf('১০:০০') >= 0, w.__v782.fmtDur(3725));
  ck('IB-369: settings card built + longest shown', !!$('longestCallsCard782')
    && $('longestCallsNow782').textContent.indexOf('মা') >= 0);
  $('longestCallsBtn782').click(); await sleep(100);
  ck('IB-369: modal lists 3 rows', !!$('longestCallsModal782')
    && w.document.querySelectorAll('#longestCallsModal782 .longCallRow782').length === 3);
  ck('IB-369: modal honest measured-only', $('longestCallsModal782').textContent.indexOf('মাপা হয়েছে') >= 0);
  w.document.querySelector('#longestCallsModal782 [data-close782]').click();
  ck('IB-369: modal closes', !$('longestCallsModal782'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
