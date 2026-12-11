/* v7.98 checks: IB-412 সবচেয়ে বেশি লাইনের মেসেজ, IB-413 প্রতি মেসেজে গড় লাইন, IB-414 বড় হরফের মেসেজ.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.112', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v797 hooks exposed', !!w.__v797 && w.__v797.version === '7.97');
  ck('v796 hooks still intact', !!w.__v796 && w.__v796.version === '7.96');
  ck('v795 hooks still intact', !!w.__v795 && w.__v795.version === '7.95');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'HELLO WORLD',ts:1000},
      {from:'me',kind:'text',text:'line1\\nline2\\nline3',ts:2000},
      {from:'them',kind:'text',text:'OK BOSS',ts:3000},
      {from:'me',kind:'text',text:'Hello',ts:4000},
      {from:'me',kind:'text',text:'A\\nB\\nC\\nD',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবি',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'a\\nb\\nc\\nd',ts:7000},
      {from:'them',kind:'text',text:'x\\ny',ts:8000},
      {from:'me',kind:'text',text:'বাংলা লেখা',ts:9000},
      {from:'them',kind:'text',text:'A',ts:10000},
      {from:'me',kind:'text',text:'YES',ts:11000}
    ];
    save();
  `);
  let ml = w.__v797.mostLinesStats();
  ck('IB-412: total9 max4 rows9', ml.total===9&&ml.max===4&&ml.rows.length===9, JSON.stringify(ml));
  ck('IB-412: top a 4lines ma, second 3', ml.rows[0].lines===4&&ml.rows[0].snippet==='a'&&ml.rows[1].lines===3, JSON.stringify(ml.rows.slice(0,2)));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-412: card built + counts', !!$('mostLinesCard797') && $('mostLinesNow797').textContent.indexOf('সবচেয়ে বেশি ৪ লাইন')>=0, $('mostLinesNow797').textContent);
  $('mostLinesBtn797').click(); await sleep(100);
  ck('IB-412: modal 9 rows + title', !!$('mostLinesModal797') && w.document.querySelectorAll('#mostLinesModal797 .mostLinesRow797').length===9 && $('mostLinesModal797').textContent.indexOf('সবচেয়ে বেশি লাইনের মেসেজ')>=0);
  ck('IB-412: modal honest device-only', $('mostLinesModal797').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#mostLinesModal797 [data-close797]').click();
  ck('IB-412: modal closes', !$('mostLinesModal797'));
  let av = w.__v797.avgLinesStats();
  ck('IB-413: total6 lines11 avg1.83', av.total===6&&av.lines===11&&av.avg===1.83, JSON.stringify(av));
  ck('IB-413: rows ma2 bondhu1.67', av.rows.length===2&&av.rows[0].avg===2&&av.rows[0].total===3&&av.rows[1].avg===1.67&&av.rows[1].total===3, JSON.stringify(av.rows));
  ck('IB-413: card built + counts', !!$('avgLinesCard797') && $('avgLinesNow797').textContent.indexOf('গড় ১.৮৩ লাইন')>=0, $('avgLinesNow797').textContent);
  $('avgLinesBtn797').click(); await sleep(100);
  ck('IB-413: modal 2 rows + title', !!$('avgLinesModal797') && w.document.querySelectorAll('#avgLinesModal797 .avgLinesRow797').length===2 && $('avgLinesModal797').textContent.indexOf('প্রতি মেসেজে গড় লাইন')>=0);
  w.document.querySelector('#avgLinesModal797 [data-close797]').click();
  ck('IB-413: modal closes', !$('avgLinesModal797'));
  let cp = w.__v797.capsMsgStats();
  ck('IB-414: total3 sent2 recv1 text9 share33.3', cp.total===3&&cp.sent===2&&cp.received===1&&cp.textTotal===9&&cp.share===33.3, JSON.stringify(cp));
  ck('IB-414: rows bondhu2 ma1', cp.rows.length===2&&cp.rows[0].total===2&&cp.rows[1].total===1, JSON.stringify(cp.rows));
  ck('IB-414: card built + counts', !!$('capsMsgCard797') && $('capsMsgNow797').textContent.indexOf('মোট ৩টি')>=0, $('capsMsgNow797').textContent);
  $('capsMsgBtn797').click(); await sleep(100);
  ck('IB-414: modal 2 rows + title', !!$('capsMsgModal797') && w.document.querySelectorAll('#capsMsgModal797 .capsMsgRow797').length===2 && $('capsMsgModal797').textContent.indexOf('বড় হরফের মেসেজ')>=0);
  w.document.querySelector('#capsMsgModal797 [data-close797]').click();
  ck('IB-414: modal closes', !$('capsMsgModal797'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
