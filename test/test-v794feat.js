/* v7.94 checks: IB-403 এক শব্দ, IB-404 সবচেয়ে ছোট, IB-405 লম্বা মেসেজ.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.130', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v794 hooks exposed', !!w.__v794 && w.__v794.version === '7.94');
  ck('v793 hooks still intact', !!w.__v793 && w.__v793.version === '7.93');
  ck('v792 hooks still intact', !!w.__v792 && w.__v792.version === '7.92');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'হ্যাঁ',ts:1000},
      {from:'them',kind:'text',text:'ঠিক',ts:2000},
      {from:'me',kind:'text',text:'আসছি এখনই',ts:3000},
      {from:'them',kind:'text',text:'ক'.repeat(120),ts:4000},
      {from:'me',kind:'text',text:'খ'.repeat(101),ts:5000},
      {from:'me',kind:'text',text:'না',ts:6000,deleted:true},
      {from:'me',kind:'image',text:'ছবি',ts:7000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'ওকে',ts:8000},
      {from:'them',kind:'text',text:'কাল সকালে দেখা হবে',ts:9000}
    ];
    save();
  `);
  let ow = w.__v794.oneWordStats();
  ck('IB-403: total5 sent3 recv2 (long no-space counts)', ow.total===5&&ow.sent===3&&ow.received===2, JSON.stringify(ow));
  ck('IB-403: textTotal7 share71.4', ow.textTotal===7&&ow.share===71.4, JSON.stringify(ow));
  ck('IB-403: rows 2 chats', ow.rows.length===2, JSON.stringify(ow.rows));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-403: card built + counts', !!$('oneWordCard794') && $('oneWordNow794').textContent.indexOf('৫টি এক শব্দের')>=0, $('oneWordNow794').textContent);
  $('oneWordBtn794').click(); await sleep(100);
  ck('IB-403: modal 2 rows + title', !!$('oneWordModal794') && w.document.querySelectorAll('#oneWordModal794 .oneWordRow794').length===2 && $('oneWordModal794').textContent.indexOf('এক শব্দের মেসেজ')>=0);
  ck('IB-403: modal honest device-only', $('oneWordModal794').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#oneWordModal794 [data-close794]').click();
  ck('IB-403: modal closes', !$('oneWordModal794'));
  let sh = w.__v794.shortestStats();
  ck('IB-404: total4 sent only', sh.total===4, JSON.stringify(sh.rows.map(x=>x.len)));
  ck('IB-404: shortestLen3 rows sorted', sh.shortestLen===3 && sh.rows[0].len===3 && sh.rows.every((x,i,a)=>i===0||a[i-1].len<=x.len), JSON.stringify(sh.rows.map(x=>x.len)));
  ck('IB-404: card built + counts', !!$('shortestCard794') && $('shortestNow794').textContent.indexOf('৩ অক্ষরের')>=0, $('shortestNow794').textContent);
  $('shortestBtn794').click(); await sleep(100);
  ck('IB-404: modal 4 rows + title', !!$('shortestModal794') && w.document.querySelectorAll('#shortestModal794 .shortestRow794').length===4 && $('shortestModal794').textContent.indexOf('সবচেয়ে ছোট মেসেজ')>=0);
  w.document.querySelector('#shortestModal794 [data-close794]').click();
  ck('IB-404: modal closes', !$('shortestModal794'));
  let lg = w.__v794.longStats();
  ck('IB-405: total2 sent1 recv1', lg.total===2&&lg.sent===1&&lg.received===1, JSON.stringify(lg));
  ck('IB-405: share28.6 longest120', lg.share===28.6&&lg.longestLen===120, JSON.stringify(lg));
  ck('IB-405: card built + counts', !!$('longCard794') && $('longNow794').textContent.indexOf('২টি লম্বা মেসেজ')>=0, $('longNow794').textContent);
  $('longBtn794').click(); await sleep(100);
  ck('IB-405: modal 1 row + title', !!$('longModal794') && w.document.querySelectorAll('#longModal794 .longRow794').length===1 && $('longModal794').textContent.indexOf('লম্বা মেসেজের হিসাব')>=0);
  w.document.querySelector('#longModal794 [data-close794]').click();
  ck('IB-405: modal closes', !$('longModal794'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
