/* v7.90 checks: IB-391 গতকালের হিসাব, IB-392 কলের গড় সময়,
 * IB-393 সবচেয়ে লম্বা ভয়েস মেসেজ.
 * Run: node test-v790feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.118', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v790 hooks exposed', !!w.__v790 && w.__v790.version === '7.90');
  ck('v789 hooks still intact', !!w.__v789 && w.__v789.version === '7.89');
  ck('v788 hooks still intact', !!w.__v788 && w.__v788.version === '7.88');
  const now = new Date();
  const yAt = (hh, mi) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, hh, mi || 0).getTime();
  const tAt = (hh, mi) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'them',kind:'text',text:'গতকাল পেয়েছি',ts:${yAt(9, 0)}},
      {from:'me',kind:'text',text:'গতকাল পাঠিয়েছি',ts:${yAt(10, 0)}},
      {from:'me',kind:'text',text:'গতকাল মোছা',ts:${yAt(11, 0)},deleted:true},
      {from:'me',kind:'text',text:'আজকের',ts:${tAt(9, 0)}},
      {from:'them',kind:'voice',ts:${yAt(12, 0)},dur:125},
      {from:'me',kind:'voice',ts:${yAt(13, 0)},dur:45},
      {from:'them',kind:'voice',ts:${tAt(10, 0)}}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'গতকাল মাকে',ts:${yAt(14, 0)}},
      {from:'me',kind:'voice',ts:${yAt(15, 0)},durationSec:300},
      {from:'them',kind:'voice',ts:${yAt(16, 0)},dur:60,deleted:true}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'out',ts:${yAt(12, 0)},video:true,dur67:600},
      {name:'বন্ধু',dir:'in',ts:${yAt(13, 0)},video:false,dur67:300},
      {name:'মা',dir:'missed',ts:${yAt(14, 0)},video:false},
      {name:'মা',dir:'out',ts:${tAt(9, 0)},video:true,dur67:900},
      {name:'মা',dir:'in',ts:${tAt(10, 0)},video:false,dur67:120}
    ];
    save();
  `);

  /* IB-391: yesterday msgs 6 (sent 4? bondhu me text+voice=2, ma me text+voice=2 =>4; received bondhu them text+voice=2), chats 2, calls 3 video1 missed1 */
  let yd = w.__v790.yesterdayStats();
  ck('IB-391: yesterday 6 msgs, sent 4, received 2',
    yd.msgs === 6 && yd.sent === 4 && yd.received === 2, JSON.stringify(yd));
  ck('IB-391: active chats 2', yd.activeChats === 2, JSON.stringify(yd));
  ck('IB-391: yesterday calls 3, video 1, missed 1',
    yd.calls === 3 && yd.video === 1 && yd.missed === 1, JSON.stringify(yd));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-391: settings card built + counts shown', !!$('yesterdayCard790') && !!$('yesterdayBtn790')
    && $('yesterdayNow790').textContent.indexOf('৬ মেসেজ') >= 0, $('yesterdayNow790').textContent);
  $('yesterdayBtn790').click(); await sleep(100);
  ck('IB-391: modal lists 7 rows', !!$('yesterdayModal790')
    && w.document.querySelectorAll('#yesterdayModal790 .yesterdayRow790').length === 7
    && $('yesterdayModal790').textContent.indexOf('গতকালের হিসাব') >= 0);
  ck('IB-391: modal honest device-only', $('yesterdayModal790').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#yesterdayModal790 [data-close790]').click();
  ck('IB-391: modal closes', !$('yesterdayModal790'));

  /* IB-392: measured 4, total 1920, avg 480; voice 2 avg 210; video 2 avg 750; longest 900 */
  let ac = w.__v790.avgCall();
  ck('IB-392: measured 4, total 1920, avg 480',
    ac.measured === 4 && ac.totalSecs === 1920 && ac.avgSecs === 480, JSON.stringify(ac));
  ck('IB-392: voice avg 210, video avg 750',
    ac.voiceMeasured === 2 && ac.voiceAvg === 210 && ac.videoMeasured === 2 && ac.videoAvg === 750, JSON.stringify(ac));
  ck('IB-392: longest 900', ac.longest === 900, JSON.stringify(ac));
  ck('IB-392: settings card built + avg shown', !!$('avgCallCard790')
    && $('avgCallNow790').textContent.indexOf('গড় কল') >= 0, $('avgCallNow790').textContent);
  $('avgCallBtn790').click(); await sleep(100);
  ck('IB-392: modal lists 4 rows', !!$('avgCallModal790')
    && w.document.querySelectorAll('#avgCallModal790 .avgCallRow790').length === 4
    && $('avgCallModal790').textContent.indexOf('গড়') >= 0);
  ck('IB-392: modal honest recent-log limit', $('avgCallModal790').textContent.indexOf('সাম্প্রতিক') >= 0);
  w.document.querySelector('#avgCallModal790 [data-close790]').click();
  ck('IB-392: modal closes', !$('avgCallModal790'));

  /* IB-393: voice total 4 (deleted excluded), known 3 (300 ma,125 bondhu,45), unknown 1 */
  let lv = w.__v790.longestVoice(10);
  ck('IB-393: total 4, known 3, unknown 1',
    lv.total === 4 && lv.known === 3 && lv.unknown === 1, JSON.stringify(lv));
  ck('IB-393: longest ma 300 first, bondhu 125 second',
    lv.list[0].name === 'মা' && lv.list[0].secs === 300 && lv.list[1].secs === 125,
    JSON.stringify(lv.list));
  ck('IB-393: limit respected', w.__v790.longestVoice(1).list.length === 1);
  ck('IB-393: settings card built + longest shown', !!$('longVoiceCard790')
    && $('longVoiceNow790').textContent.indexOf('মা') >= 0, $('longVoiceNow790').textContent);
  $('longVoiceBtn790').click(); await sleep(100);
  ck('IB-393: modal lists 3 rows', !!$('longVoiceModal790')
    && w.document.querySelectorAll('#longVoiceModal790 .longVoiceRow790').length === 3
    && $('longVoiceModal790').textContent.indexOf('ভয়েস') >= 0);
  ck('IB-393: modal honest unknown-length label', $('longVoiceModal790').textContent.indexOf('জানা নেই') >= 0);
  w.document.querySelector('#longVoiceModal790 [data-close790]').click();
  ck('IB-393: modal closes', !$('longVoiceModal790'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
