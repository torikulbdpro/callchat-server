/* v7.90 checks: IB-385 রাত জাগা মেসেজ, IB-386 কলের সক্রিয় দিন,
 * IB-387 দীর্ঘতম নীরবতা.
 * Run: node test-v788feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.129', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v788 hooks exposed', !!w.__v788 && w.__v788.version === '7.88');
  ck('v787 hooks still intact', !!w.__v787 && w.__v787.version === '7.87');
  ck('v786 hooks still intact', !!w.__v786 && w.__v786.version === '7.86');
  const T = (y, mo, da, hh, mi) => new Date(y, mo, da, hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার',members:[]});
    S.chats['u:bondhu']=[
      {from:'them',kind:'text',text:'রাত ১টা',ts:${T(2026, 3, 3, 1, 0)}},
      {from:'me',kind:'text',text:'রাত ১টা উত্তর',ts:${T(2026, 3, 3, 1, 30)}},
      {from:'them',kind:'text',text:'ভোর ৪টা',ts:${T(2026, 3, 4, 4, 0)}},
      {from:'me',kind:'text',text:'দিনে',ts:${T(2026, 3, 4, 10, 0)}},
      {from:'me',kind:'text',text:'অনেক পরে',ts:${T(2026, 3, 14, 10, 0)}}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'রাত ১২টা',ts:${T(2026, 3, 5, 0, 15)}},
      {from:'me',kind:'text',text:'সকালে',ts:${T(2026, 3, 5, 9, 0)}},
      {from:'me',kind:'text',text:'মোছা রাত',ts:${T(2026, 3, 5, 2, 0)},deleted:true}
    ];
    S.chats['grp:g1']=[
      {from:'them',kind:'text',text:'সবাই',ts:${T(2026, 3, 6, 12, 0)}},
      {from:'me',kind:'text',text:'পরের দিন',ts:${T(2026, 3, 7, 12, 0)}}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'out',ts:${T(2026, 3, 3, 11, 0)},video:true},
      {name:'বন্ধু',dir:'in',ts:${T(2026, 3, 3, 12, 0)},video:false},
      {name:'মা',dir:'missed',ts:${T(2026, 3, 10, 9, 0)},video:false},
      {name:'মা',dir:'out',ts:${T(2026, 3, 5, 9, 0)},video:false}
    ];
    save();
  `);

  /* IB-385: night = Apr3 01:00,01:30 + Apr4 04:00 + Apr5 00:15 =4; all=9 */
  let nm = w.__v788.nightMsgs();
  ck('IB-385: total night 4 of 9, pct 44', nm.total === 4 && nm.all === 9 && nm.pct === 44, JSON.stringify(nm));
  ck('IB-385: sent 1 received 3, active nights 3',
    nm.sent === 1 && nm.received === 3 && nm.activeNights === 3, JSON.stringify(nm));
  ck('IB-385: byHour [1,2,0,0,1], busiest 1AM',
    JSON.stringify(nm.byHour) === '[1,2,0,0,1]' && nm.busiestHour === 1, JSON.stringify(nm.byHour));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-385: settings card built', !!$('nightMsgsCard788') && !!$('nightMsgsBtn788'));
  ck('IB-385: card shows 4 in Bangla digits',
    $('nightMsgsNow788').textContent.indexOf('রাত জাগা মেসেজ ৪টি') >= 0, $('nightMsgsNow788').textContent);
  $('nightMsgsBtn788').click(); await sleep(100);
  ck('IB-385: modal lists summary + 5 hour rows', !!$('nightMsgsModal788')
    && w.document.querySelectorAll('#nightMsgsModal788 .nightRow788').length === 6
    && $('nightMsgsModal788').textContent.indexOf('রাত জাগা') >= 0);
  ck('IB-385: modal honest device-only', $('nightMsgsModal788').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#nightMsgsModal788 [data-close788]').click();
  ck('IB-385: modal closes', !$('nightMsgsModal788'));

  /* IB-386: Apr3 2026 = Friday x2, Apr5 Sunday, Apr10 Friday */
  let cd = w.__v788.callDays();
  ck('IB-386: total 4 calls', cd.total === 4, JSON.stringify(cd));
  ck('IB-386: Friday busiest with 3 (out1 in1 missed1 video1)',
    cd.busiest === 5 && cd.days[5].count === 3 && cd.days[5].out === 1
    && cd.days[5].incoming === 1 && cd.days[5].missed === 1 && cd.days[5].video === 1,
    JSON.stringify(cd.days[5]));
  ck('IB-386: Sunday 1 outgoing', cd.days[0].count === 1 && cd.days[0].out === 1, JSON.stringify(cd.days[0]));
  ck('IB-386: settings card built + Friday shown', !!$('callDaysCard788')
    && $('callDaysNow788').textContent.indexOf('শুক্রবার') >= 0, $('callDaysNow788').textContent);
  $('callDaysBtn788').click(); await sleep(100);
  ck('IB-386: modal lists 7 day rows', !!$('callDaysModal788')
    && w.document.querySelectorAll('#callDaysModal788 .callDayRow788').length === 7
    && $('callDaysModal788').textContent.indexOf('শুক্রবার') >= 0);
  ck('IB-386: modal honest recent-log limit', $('callDaysModal788').textContent.indexOf('সাম্প্রতিক') >= 0);
  w.document.querySelector('#callDaysModal788 [data-close788]').click();
  ck('IB-386: modal closes', !$('callDaysModal788'));

  /* IB-387: bondhu Apr4 10:00 -> Apr14 10:00 = 10 days longest */
  let ls = w.__v788.longestSilence(10);
  ck('IB-387: three chats measured', ls.length === 3, JSON.stringify(ls));
  ck('IB-387: bondhu longest 10 days first',
    ls[0].name === 'বন্ধু' && ls[0].gapMs === 10 * 86400000, JSON.stringify(ls[0]));
  ck('IB-387: group 1 day second', ls[1].gapMs === 86400000, JSON.stringify(ls[1]));
  ck('IB-387: limit respected', w.__v788.longestSilence(1).length === 1);
  ck('IB-387: settings card built + longest shown', !!$('silenceCard788')
    && $('silenceNow788').textContent.indexOf('বন্ধু') >= 0, $('silenceNow788').textContent);
  $('silenceBtn788').click(); await sleep(100);
  ck('IB-387: modal lists 3 rows with dates', !!$('silenceModal788')
    && w.document.querySelectorAll('#silenceModal788 .silenceRow788').length === 3
    && $('silenceModal788').textContent.indexOf('১০ দিন') >= 0);
  ck('IB-387: modal honest device-only', $('silenceModal788').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#silenceModal788 [data-close788]').click();
  ck('IB-387: modal closes', !$('silenceModal788'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
