/* v7.121 checks: IB-481 গাছ শব্দ, IB-482 পাতা শব্দ, IB-483 ঘাস শব্দ (older hooks too).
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
  ck('v7121 hooks exposed', !!w.__v7121 && w.__v7121.version === '7.121');
  ck('v7120 hooks still intact', !!w.__v7120 && w.__v7120.version === '7.120');
  ck('v7119 hooks still intact', !!w.__v7119 && w.__v7119.version === '7.119');
  ck('v7118 hooks still intact', !!w.__v7118 && w.__v7118.version === '7.118');
  ck('v7117 hooks still intact', !!w.__v7117 && w.__v7117.version === '7.117');
  ck('v7116 hooks still intact', !!w.__v7116 && w.__v7116.version === '7.116');
  ck('v7115 hooks still intact', !!w.__v7115 && w.__v7115.version === '7.115');
  ck('v7114 hooks still intact', !!w.__v7114 && w.__v7114.version === '7.114');
  ck('v7113 hooks still intact', !!w.__v7113 && w.__v7113.version === '7.113');
  ck('v7112 hooks still intact', !!w.__v7112 && w.__v7112.version === '7.112');
  ck('v7111 hooks still intact', !!w.__v7111 && w.__v7111.version === '7.111');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'আজ tree আছে',ts:1000},
      {from:'them',kind:'text',text:'পাতা কবে ঝরবে',ts:2000},
      {from:'me',kind:'text',text:'ঘাস কাটবো',ts:3000},
      {from:'me',kind:'text',text:'পাতানো খেলা আছে',ts:4000},
      {from:'me',kind:'text',text:'মোছা গাছ পাতা ঘাস',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবি tree leaf grass',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'গাছে উঠবো',ts:7000},
      {from:'me',kind:'text',text:'leaf ভালো লাগে',ts:8000},
      {from:'them',kind:'text',text:'grass দিতে হবে',ts:9000},
      {from:'me',kind:'text',text:'ঠিক আছে',ts:10000}
    ];
    save();
  `);
  w.eval(`showPage('settings');`); await sleep(250);
  let pc = w.__v7121.treeMsgStats();
  ck('IB-481: total2 sent1 recv1 text8 share25', pc.total===2&&pc.sent===1&&pc.received===1&&pc.textTotal===8&&pc.share===25, JSON.stringify(pc));
  ck('IB-481: rows 2 chats 1 each', pc.rows.length===2&&pc.rows[0].total===1&&pc.rows[1].total===1, JSON.stringify(pc.rows));
  ck('IB-481: card built + counts', !!$('treeMsgCard7121') && $('treeMsgNow7121').textContent.indexOf('মোট ২টি')>=0, $('treeMsgNow7121').textContent);
  $('treeMsgBtn7121').click(); await sleep(100);
  ck('IB-481: modal 2 rows + title', !!$('treeMsgModal7121') && w.document.querySelectorAll('#treeMsgModal7121 .treeMsgRow7121').length===2 && $('treeMsgModal7121').textContent.indexOf('গাছ শব্দ আছে এমন মেসেজ')>=0);
  ck('IB-481: modal honest label', $('treeMsgModal7121').textContent.indexOf('জায়গা যাচাই করা হয় না')>=0 && $('treeMsgModal7121').textContent.indexOf('শুধু শব্দ দেখা হয়')>=0);
  w.document.querySelector('#treeMsgModal7121 [data-close7121]').click();
  ck('IB-481: modal closes', !$('treeMsgModal7121'));
  let mn = w.__v7121.leafMsgStats();
  ck('IB-482: total2 sent1 recv1 text8', mn.total===2&&mn.sent===1&&mn.received===1&&mn.textTotal===8, JSON.stringify(mn));
  ck('IB-482: card built + counts', !!$('leafMsgCard7121') && $('leafMsgNow7121').textContent.indexOf('মোট ২টি')>=0, $('leafMsgNow7121').textContent);
  $('leafMsgBtn7121').click(); await sleep(100);
  ck('IB-482: modal 2 rows + title', !!$('leafMsgModal7121') && w.document.querySelectorAll('#leafMsgModal7121 .leafMsgRow7121').length===2 && $('leafMsgModal7121').textContent.indexOf('পাতা শব্দ আছে এমন মেসেজ')>=0);
  ck('IB-482: modal honest label', $('leafMsgModal7121').textContent.indexOf('জায়গা যাচাই করা হয় না')>=0 && $('leafMsgModal7121').textContent.indexOf('শুধু শব্দ দেখা হয়')>=0);
  w.document.querySelector('#leafMsgModal7121 [data-close7121]').click();
  ck('IB-482: modal closes', !$('leafMsgModal7121'));
  let q = w.__v7121.grassMsgStats();
  ck('IB-483: total2 sent1 recv1 text8', q.total===2&&q.sent===1&&q.received===1&&q.textTotal===8, JSON.stringify(q));
  ck('IB-483: card built + counts', !!$('grassMsgCard7121') && $('grassMsgNow7121').textContent.indexOf('মোট ২টি')>=0, $('grassMsgNow7121').textContent);
  $('grassMsgBtn7121').click(); await sleep(100);
  ck('IB-483: modal 2 rows + title', !!$('grassMsgModal7121') && w.document.querySelectorAll('#grassMsgModal7121 .grassMsgRow7121').length===2 && $('grassMsgModal7121').textContent.indexOf('ঘাস শব্দ আছে এমন মেসেজ')>=0);
  ck('IB-483: modal honest label', $('grassMsgModal7121').textContent.indexOf('জায়গা যাচাই করা হয় না')>=0 && $('grassMsgModal7121').textContent.indexOf('শুধু শব্দ দেখা হয়')>=0);
  w.document.querySelector('#grassMsgModal7121 [data-close7121]').click();
  ck('IB-483: modal closes', !$('grassMsgModal7121'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
