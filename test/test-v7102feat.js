/* v7.103 checks: IB-424 ঢেউ, IB-425 আন্ডারস্কোর, IB-426 ক্যারেট (v7.103 hooks too).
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
  ck('v7102 hooks exposed', !!w.__v7102 && w.__v7102.version === '7.102');
  ck('v7101 hooks still intact', !!w.__v7101 && w.__v7101.version === '7.101');
  ck('v7100 hooks still intact', !!w.__v7100 && w.__v7100.version === '7.100');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'আনুমানিক ~৫০০ টাকা',ts:1000},
      {from:'them',kind:'text',text:'ইউজারনেম test_user',ts:2000},
      {from:'me',kind:'text',text:'ঘাত ২^৩',ts:3000},
      {from:'me',kind:'text',text:'সাধারণ লেখা',ts:4000},
      {from:'me',kind:'text',text:'মোছা ~ _ ^',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবি ~ _ ^',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'সময় ~৯টা',ts:7000},
      {from:'me',kind:'text',text:'লিংক example.com/a_b',ts:8000},
      {from:'them',kind:'text',text:'হিসাব ১০^২',ts:9000},
      {from:'me',kind:'text',text:'ঠিক আছে',ts:10000}
    ];
    save();
  `);
  w.eval(`showPage('settings');`); await sleep(250);
  let ti = w.__v7102.tildeMsgStats();
  ck('IB-424: total2 sent1 recv1 text8 share25', ti.total===2&&ti.sent===1&&ti.received===1&&ti.textTotal===8&&ti.share===25, JSON.stringify(ti));
  ck('IB-424: rows 2 chats 1 each', ti.rows.length===2&&ti.rows[0].total===1&&ti.rows[1].total===1, JSON.stringify(ti.rows));
  ck('IB-424: card built + counts', !!$('tildeMsgCard7102') && $('tildeMsgNow7102').textContent.indexOf('মোট ২টি')>=0, $('tildeMsgNow7102').textContent);
  $('tildeMsgBtn7102').click(); await sleep(100);
  ck('IB-424: modal 2 rows + title', !!$('tildeMsgModal7102') && w.document.querySelectorAll('#tildeMsgModal7102 .tildeMsgRow7102').length===2 && $('tildeMsgModal7102').textContent.indexOf('ঢেউ চিহ্ন আছে এমন মেসেজ')>=0);
  ck('IB-424: modal honest device-only', $('tildeMsgModal7102').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#tildeMsgModal7102 [data-close7102]').click();
  ck('IB-424: modal closes', !$('tildeMsgModal7102'));
  let un = w.__v7102.underscoreMsgStats();
  ck('IB-425: total2 sent1 recv1 text8', un.total===2&&un.sent===1&&un.received===1&&un.textTotal===8, JSON.stringify(un));
  ck('IB-425: card built + counts', !!$('underscoreMsgCard7102') && $('underscoreMsgNow7102').textContent.indexOf('মোট ২টি')>=0, $('underscoreMsgNow7102').textContent);
  $('underscoreMsgBtn7102').click(); await sleep(100);
  ck('IB-425: modal 2 rows + title', !!$('underscoreMsgModal7102') && w.document.querySelectorAll('#underscoreMsgModal7102 .underscoreMsgRow7102').length===2 && $('underscoreMsgModal7102').textContent.indexOf('আন্ডারস্কোর আছে এমন মেসেজ')>=0);
  ck('IB-425: modal honest username/link label', $('underscoreMsgModal7102').textContent.indexOf('ইউজারনেম ও লিংকের')>=0);
  w.document.querySelector('#underscoreMsgModal7102 [data-close7102]').click();
  ck('IB-425: modal closes', !$('underscoreMsgModal7102'));
  let ca = w.__v7102.caretMsgStats();
  ck('IB-426: total2 sent1 recv1 text8', ca.total===2&&ca.sent===1&&ca.received===1&&ca.textTotal===8, JSON.stringify(ca));
  ck('IB-426: card built + counts', !!$('caretMsgCard7102') && $('caretMsgNow7102').textContent.indexOf('মোট ২টি')>=0, $('caretMsgNow7102').textContent);
  $('caretMsgBtn7102').click(); await sleep(100);
  ck('IB-426: modal 2 rows + title', !!$('caretMsgModal7102') && w.document.querySelectorAll('#caretMsgModal7102 .caretMsgRow7102').length===2 && $('caretMsgModal7102').textContent.indexOf('ক্যারেট চিহ্ন আছে এমন মেসেজ')>=0);
  w.document.querySelector('#caretMsgModal7102 [data-close7102]').click();
  ck('IB-426: modal closes', !$('caretMsgModal7102'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
