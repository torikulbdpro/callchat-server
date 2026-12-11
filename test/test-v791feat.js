/* v7.91 checks: IB-394 গত ৭ দিনের হিসাব, IB-395 গত ৩০ দিনের হিসাব,
 * IB-396 সবচেয়ে বেশি মেসেজের ঘণ্টা.
 * Run: node test-v791feat.js  (from ~/workspace/qa-tools)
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
  ck('v791 hooks exposed', !!w.__v791 && w.__v791.version === '7.91');
  ck('v790 hooks still intact', !!w.__v790 && w.__v790.version === '7.90');
  ck('v789 hooks still intact', !!w.__v789 && w.__v789.version === '7.89');
  const now = new Date();
  const dAt = (daysAgo, hh, mi) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'them',kind:'text',text:'আজ পেয়েছি',ts:${dAt(0,9,0)}},
      {from:'me',kind:'text',text:'আজ পাঠিয়েছি',ts:${dAt(0,9,30)}},
      {from:'me',kind:'text',text:'গতকাল',ts:${dAt(1,9,0)}},
      {from:'them',kind:'text',text:'ছয় দিন আগে',ts:${dAt(6,10,0)}},
      {from:'me',kind:'text',text:'সাত দিন আগে',ts:${dAt(7,10,0)}},
      {from:'them',kind:'text',text:'ঊনত্রিশ দিন আগে',ts:${dAt(29,11,0)}},
      {from:'me',kind:'text',text:'ত্রিশ দিন আগে',ts:${dAt(30,11,0)}},
      {from:'me',kind:'text',text:'মোছা',ts:${dAt(2,9,0)},deleted:true}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'মাকে',ts:${dAt(3,9,0)}},
      {from:'them',kind:'text',text:'মায়ের উত্তর',ts:${dAt(3,9,15)}}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'out',ts:${dAt(0,12,0)},video:true,dur67:600},
      {name:'বন্ধু',dir:'in',ts:${dAt(5,12,0)},video:false,dur67:300},
      {name:'মা',dir:'missed',ts:${dAt(10,12,0)},video:false},
      {name:'মা',dir:'out',ts:${dAt(40,12,0)},video:false,dur67:60}
    ];
    save();
  `);

  /* IB-394: 7d msgs 6 sent3 recv3 chats2 activeDays4 perDay0.9 calls2 video1 missed0 */
  let r7 = w.__v791.rangeStats(7);
  ck('IB-394: 7d 6 msgs sent3 recv3', r7.msgs===6&&r7.sent===3&&r7.received===3, JSON.stringify(r7));
  ck('IB-394: chats2 activeDays4 perDay0.9', r7.activeChats===2&&r7.activeDays===4&&r7.perDay===0.9, JSON.stringify(r7));
  ck('IB-394: calls2 video1 missed0', r7.calls===2&&r7.video===1&&r7.missed===0, JSON.stringify(r7));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-394: card built + counts', !!$('range7Card791') && $('range7Now791').textContent.indexOf('৬ মেসেজ')>=0, $('range7Now791').textContent);
  $('range7Btn791').click(); await sleep(100);
  ck('IB-394: modal 8 rows + title', !!$('range7Modal791')
    && w.document.querySelectorAll('#range7Modal791 .rangeRow791').length===8
    && $('range7Modal791').textContent.indexOf('গত ৭ দিনের হিসাব')>=0);
  ck('IB-394: modal honest device-only', $('range7Modal791').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#range7Modal791 [data-close791]').click();
  ck('IB-394: modal closes', !$('range7Modal791'));

  /* IB-395: 30d msgs 8 sent4 recv4 activeDays6 perDay0.3 calls3 missed1 */
  let r30 = w.__v791.rangeStats(30);
  ck('IB-395: 30d 8 msgs sent4 recv4', r30.msgs===8&&r30.sent===4&&r30.received===4, JSON.stringify(r30));
  ck('IB-395: activeDays6 perDay0.3', r30.activeDays===6&&r30.perDay===0.3, JSON.stringify(r30));
  ck('IB-395: calls3 video1 missed1', r30.calls===3&&r30.video===1&&r30.missed===1, JSON.stringify(r30));
  ck('IB-395: card built + counts', !!$('range30Card791') && $('range30Now791').textContent.indexOf('৮ মেসেজ')>=0, $('range30Now791').textContent);
  $('range30Btn791').click(); await sleep(100);
  ck('IB-395: modal 8 rows + title', !!$('range30Modal791')
    && w.document.querySelectorAll('#range30Modal791 .rangeRow791').length===8
    && $('range30Modal791').textContent.indexOf('গত ৩০ দিনের হিসাব')>=0);
  w.document.querySelector('#range30Modal791 [data-close791]').click();
  ck('IB-395: modal closes', !$('range30Modal791'));

  /* IB-396: total 9, peak hour9 msgs5 sent3 recv2 share55.6, 24 rows */
  let ph = w.__v791.peakHour();
  ck('IB-396: total9 peak9 msgs5', ph.total===9&&ph.peak&&ph.peak.hour===9&&ph.peak.msgs===5, JSON.stringify(ph.peak));
  ck('IB-396: peak sent3 recv2 share55.6', ph.peak.sent===3&&ph.peak.received===2&&ph.peakShare===55.6, JSON.stringify(ph));
  ck('IB-396: 24 hours, hour10=2 hour11=2', ph.hours.length===24&&ph.hours[10].msgs===2&&ph.hours[11].msgs===2);
  ck('IB-396: card built + peak shown', !!$('peakHourCard791') && $('peakHourNow791').textContent.indexOf('সবচেয়ে বেশি')>=0, $('peakHourNow791').textContent);
  $('peakHourBtn791').click(); await sleep(100);
  ck('IB-396: modal 24 rows + title', !!$('peakHourModal791')
    && w.document.querySelectorAll('#peakHourModal791 .peakHourRow791').length===24
    && $('peakHourModal791').textContent.indexOf('সবচেয়ে বেশি মেসেজের ঘণ্টা')>=0);
  ck('IB-396: modal honest device time', $('peakHourModal791').textContent.indexOf('এই ডিভাইসের সময়')>=0);
  w.document.querySelector('#peakHourModal791 [data-close791]').click();
  ck('IB-396: modal closes', !$('peakHourModal791'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
