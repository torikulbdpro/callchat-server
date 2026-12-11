/* v7.95 checks: IB-406 গড় শব্দ, IB-407 একই মেসেজ বারবার, IB-408 মোট অক্ষর চ্যাট অনুযায়ী.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.111', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v795 hooks exposed', !!w.__v795 && w.__v795.version === '7.95');
  ck('v794 hooks still intact', !!w.__v794 && w.__v794.version === '7.94');
  ck('v793 hooks still intact', !!w.__v793 && w.__v793.version === '7.93');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'hello world',ts:1000},
      {from:'me',kind:'text',text:'hello world',ts:2000},
      {from:'them',kind:'text',text:'hi there friend',ts:3000},
      {from:'me',kind:'text',text:'ok',ts:4000},
      {from:'me',kind:'text',text:'hello world',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবি',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'hello world',ts:7000},
      {from:'me',kind:'text',text:'good morning everyone',ts:8000},
      {from:'them',kind:'text',text:'ok',ts:9000},
      {from:'me',kind:'text',text:'ok',ts:10000}
    ];
    save();
  `);
  let aw = w.__v795.avgWordStats();
  ck('IB-406: total6 words11 avg1.8', aw.total===6&&aw.words===11&&aw.avg===1.8, JSON.stringify(aw));
  ck('IB-406: rows ma first avg2', aw.rows.length===2&&aw.rows[0].avg===2&&aw.rows[1].avg===1.7, JSON.stringify(aw.rows));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-406: card built + counts', !!$('avgWordCard795') && $('avgWordNow795').textContent.indexOf('১.৮ শব্দ')>=0, $('avgWordNow795').textContent);
  $('avgWordBtn795').click(); await sleep(100);
  ck('IB-406: modal 2 rows + title', !!$('avgWordModal795') && w.document.querySelectorAll('#avgWordModal795 .avgWordRow795').length===2 && $('avgWordModal795').textContent.indexOf('আমার মেসেজের গড় শব্দ')>=0);
  ck('IB-406: modal honest device-only', $('avgWordModal795').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#avgWordModal795 [data-close795]').click();
  ck('IB-406: modal closes', !$('avgWordModal795'));
  let rp = w.__v795.repeatStats();
  ck('IB-407: total6 distinct3 kinds2 repeated5', rp.total===6&&rp.distinct===3&&rp.repeatedKinds===2&&rp.repeatedTotal===5, JSON.stringify(rp));
  ck('IB-407: top hello world 3 in 2 chats', rp.rows[0].text==='hello world'&&rp.rows[0].count===3&&rp.rows[0].chatCount===2&&rp.rows[1].count===2, JSON.stringify(rp.rows));
  ck('IB-407: card built + counts', !!$('repeatCard795') && $('repeatNow795').textContent.indexOf('৩ বার')>=0, $('repeatNow795').textContent);
  $('repeatBtn795').click(); await sleep(100);
  ck('IB-407: modal 2 rows + title', !!$('repeatModal795') && w.document.querySelectorAll('#repeatModal795 .repeatRow795').length===2 && $('repeatModal795').textContent.indexOf('একই মেসেজ বারবার')>=0);
  w.document.querySelector('#repeatModal795 [data-close795]').click();
  ck('IB-407: modal closes', !$('repeatModal795'));
  let cc = w.__v795.chatCharsStats();
  ck('IB-408: total75 sent58 recv17 msgs8', cc.total===75&&cc.sent===58&&cc.received===17&&cc.messages===8, JSON.stringify(cc));
  ck('IB-408: rows bondhu39 ma36', cc.rows.length===2&&cc.rows[0].total===39&&cc.rows[1].total===36, JSON.stringify(cc.rows));
  ck('IB-408: card built + counts', !!$('chatCharsCard795') && $('chatCharsNow795').textContent.indexOf('৭৫ অক্ষর')>=0, $('chatCharsNow795').textContent);
  $('chatCharsBtn795').click(); await sleep(100);
  ck('IB-408: modal 2 rows + title', !!$('chatCharsModal795') && w.document.querySelectorAll('#chatCharsModal795 .chatCharsRow795').length===2 && $('chatCharsModal795').textContent.indexOf('মোট অক্ষর চ্যাট অনুযায়ী')>=0);
  w.document.querySelector('#chatCharsModal795 [data-close795]').click();
  ck('IB-408: modal closes', !$('chatCharsModal795'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
