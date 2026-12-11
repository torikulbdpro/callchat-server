/* v7.93 checks: IB-400 বিস্ময়বোধক, IB-401 লিংক, IB-402 সংখ্যা.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.113', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v793 hooks exposed', !!w.__v793 && w.__v793.version === '7.93');
  ck('v792 hooks still intact', !!w.__v792 && w.__v792.version === '7.92');
  ck('v791 hooks still intact', !!w.__v791 && w.__v791.version === '7.91');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'দারুণ!',ts:1000},
      {from:'them',kind:'text',text:'অভিনন্দন! কাল ৫টায় দেখা',ts:2000},
      {from:'me',kind:'text',text:'দেখো https://www.example.com/page?a=1 আর www.example.com',ts:3000},
      {from:'them',kind:'text',text:'এটা দেখো https://news.site.com/x.',ts:4000},
      {from:'me',kind:'text',text:'মোছা!',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ক্যাপশন! 123',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'আমি 10 মিনিটে আসছি!',ts:7000},
      {from:'them',kind:'text',text:'ঠিক আছে বাবা',ts:8000}
    ];
    save();
  `);
  /* IB-400: exclam sent2 (দারুণ!, আসছি!) recv0? অভিনন্দন! মাঝখানে শেষে নয় -> total2 textTotal7 share28.6 */
  let ex = w.__v793.exclamStats();
  ck('IB-400: total2 sent2 recv0', ex.total===2&&ex.sent===2&&ex.received===0, JSON.stringify(ex));
  ck('IB-400: textTotal6 share33.3', ex.textTotal===6&&ex.share===33.3, JSON.stringify(ex));
  ck('IB-400: rows 2 chats', ex.rows.length===2, JSON.stringify(ex.rows));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-400: card built + counts', !!$('exclamCard793') && $('exclamNow793').textContent.indexOf('২টি বিস্ময়বোধক')>=0, $('exclamNow793').textContent);
  $('exclamBtn793').click(); await sleep(100);
  ck('IB-400: modal 2 rows + title', !!$('exclamModal793') && w.document.querySelectorAll('#exclamModal793 .exclamRow793').length===2 && $('exclamModal793').textContent.indexOf('বিস্ময়বোধক মেসেজ')>=0);
  ck('IB-400: modal honest device-only', $('exclamModal793').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#exclamModal793 [data-close793]').click();
  ck('IB-400: modal closes', !$('exclamModal793'));
  /* IB-401: link msgs total2 sent1 recv1 links3 domains example.com x2, news.site.com x1 */
  let lk = w.__v793.linkStats();
  ck('IB-401: total2 sent1 recv1 links3', lk.total===2&&lk.sent===1&&lk.received===1&&lk.links===3, JSON.stringify(lk));
  ck('IB-401: domains example2 news1', lk.domains.length===2&&lk.domains[0].domain==='example.com'&&lk.domains[0].count===2&&lk.domains[1].domain==='news.site.com', JSON.stringify(lk.domains));
  ck('IB-401: card built + counts', !!$('linkCard793') && $('linkNow793').textContent.indexOf('৩টি লিংক')>=0, $('linkNow793').textContent);
  $('linkBtn793').click(); await sleep(100);
  ck('IB-401: modal rows+domains', !!$('linkModal793') && w.document.querySelectorAll('#linkModal793 .linkRow793').length===1 && w.document.querySelectorAll('#linkModal793 .linkDomainRow793').length===2);
  w.document.querySelector('#linkModal793 [data-close793]').click();
  ck('IB-401: modal closes', !$('linkModal793'));
  /* IB-402: digit msgs: কাল ৫টায় (recv), link msg? no digit... a=1 has digit1 (sent), 10 মিনিটে (sent) -> total3 sent2 recv1 share42.9 */
  let dg = w.__v793.digitStats();
  ck('IB-402: total3 sent2 recv1', dg.total===3&&dg.sent===2&&dg.received===1, JSON.stringify(dg));
  ck('IB-402: share50', dg.share===50, JSON.stringify(dg));
  ck('IB-402: card built + counts', !!$('digitCard793') && $('digitNow793').textContent.indexOf('৩টি মেসেজে সংখ্যা')>=0, $('digitNow793').textContent);
  $('digitBtn793').click(); await sleep(100);
  ck('IB-402: modal 2 rows + title', !!$('digitModal793') && w.document.querySelectorAll('#digitModal793 .digitRow793').length===2 && $('digitModal793').textContent.indexOf('সংখ্যা আছে এমন মেসেজ')>=0);
  w.document.querySelector('#digitModal793 [data-close793]').click();
  ck('IB-402: modal closes', !$('digitModal793'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
