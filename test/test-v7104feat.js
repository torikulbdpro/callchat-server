/* v7.104 checks: IB-430 ডলার চিহ্ন, IB-431 অ্যাট চিহ্ন, IB-432 হ্যাশ চিহ্ন (v7.104 hooks too).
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.105', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v7104 hooks exposed', !!w.__v7104 && w.__v7104.version === '7.104');
  ck('v7103 hooks still intact', !!w.__v7103 && w.__v7103.version === '7.103');
  ck('v7102 hooks still intact', !!w.__v7102 && w.__v7102.version === '7.102');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'দাম $50',ts:1000},
      {from:'them',kind:'text',text:'ইমেইল a@b.com',ts:2000},
      {from:'me',kind:'text',text:'ট্যাগ #খবর',ts:3000},
      {from:'me',kind:'text',text:'সাধারণ লেখা',ts:4000},
      {from:'me',kind:'text',text:'মোছা $ @ #',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবি $ @ #',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'$10 পাঠাও',ts:7000},
      {from:'me',kind:'text',text:'@bondhu দেখো',ts:8000},
      {from:'them',kind:'text',text:'নম্বর #1',ts:9000},
      {from:'me',kind:'text',text:'ঠিক আছে',ts:10000}
    ];
    save();
  `);
  w.eval(`showPage('settings');`); await sleep(250);
  let do1 = w.__v7104.dollarMsgStats();
  ck('IB-430: total2 sent1 recv1 text8 share25', do1.total===2&&do1.sent===1&&do1.received===1&&do1.textTotal===8&&do1.share===25, JSON.stringify(do1));
  ck('IB-430: rows 2 chats 1 each', do1.rows.length===2&&do1.rows[0].total===1&&do1.rows[1].total===1, JSON.stringify(do1.rows));
  ck('IB-430: card built + counts', !!$('dollarMsgCard7104') && $('dollarMsgNow7104').textContent.indexOf('মোট ২টি')>=0, $('dollarMsgNow7104').textContent);
  $('dollarMsgBtn7104').click(); await sleep(100);
  ck('IB-430: modal 2 rows + title', !!$('dollarMsgModal7104') && w.document.querySelectorAll('#dollarMsgModal7104 .dollarMsgRow7104').length===2 && $('dollarMsgModal7104').textContent.indexOf('ডলার চিহ্ন আছে এমন মেসেজ')>=0);
  ck('IB-430: modal honest money label', $('dollarMsgModal7104').textContent.indexOf('টাকার অঙ্কের')>=0);
  w.document.querySelector('#dollarMsgModal7104 [data-close7104]').click();
  ck('IB-430: modal closes', !$('dollarMsgModal7104'));
  let at = w.__v7104.atMsgStats();
  ck('IB-431: total2 sent1 recv1 text8', at.total===2&&at.sent===1&&at.received===1&&at.textTotal===8, JSON.stringify(at));
  ck('IB-431: card built + counts', !!$('atMsgCard7104') && $('atMsgNow7104').textContent.indexOf('মোট ২টি')>=0, $('atMsgNow7104').textContent);
  $('atMsgBtn7104').click(); await sleep(100);
  ck('IB-431: modal 2 rows + title', !!$('atMsgModal7104') && w.document.querySelectorAll('#atMsgModal7104 .atMsgRow7104').length===2 && $('atMsgModal7104').textContent.indexOf('অ্যাট চিহ্ন আছে এমন মেসেজ')>=0);
  ck('IB-431: modal honest email label', $('atMsgModal7104').textContent.indexOf('ইমেইল ঠিকানার')>=0);
  w.document.querySelector('#atMsgModal7104 [data-close7104]').click();
  ck('IB-431: modal closes', !$('atMsgModal7104'));
  let ha = w.__v7104.hashMsgStats();
  ck('IB-432: total2 sent1 recv1 text8', ha.total===2&&ha.sent===1&&ha.received===1&&ha.textTotal===8, JSON.stringify(ha));
  ck('IB-432: card built + counts', !!$('hashMsgCard7104') && $('hashMsgNow7104').textContent.indexOf('মোট ২টি')>=0, $('hashMsgNow7104').textContent);
  $('hashMsgBtn7104').click(); await sleep(100);
  ck('IB-432: modal 2 rows + title', !!$('hashMsgModal7104') && w.document.querySelectorAll('#hashMsgModal7104 .hashMsgRow7104').length===2 && $('hashMsgModal7104').textContent.indexOf('হ্যাশ চিহ্ন আছে এমন মেসেজ')>=0);
  ck('IB-432: modal honest number label', $('hashMsgModal7104').textContent.indexOf('নম্বরের আগে')>=0);
  w.document.querySelector('#hashMsgModal7104 [data-close7104]').click();
  ck('IB-432: modal closes', !$('hashMsgModal7104'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
