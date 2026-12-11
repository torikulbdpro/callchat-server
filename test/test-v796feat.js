/* v7.98 checks: IB-409 মধ্যমা অক্ষর, IB-410 ইমোজি আছে এমন মেসেজ, IB-411 একাধিক লাইনের মেসেজ.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.120', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v796 hooks exposed', !!w.__v796 && w.__v796.version === '7.96');
  ck('v795 hooks still intact', !!w.__v795 && w.__v795.version === '7.95');
  ck('v794 hooks still intact', !!w.__v794 && w.__v794.version === '7.94');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'ab',ts:1000},
      {from:'me',kind:'text',text:'abcd',ts:2000},
      {from:'them',kind:'text',text:'hi 😀',ts:3000},
      {from:'me',kind:'text',text:'line1\\nline2',ts:4000},
      {from:'me',kind:'text',text:'😀😀',ts:5000},
      {from:'me',kind:'text',text:'x\\n😀',ts:6000,deleted:true},
      {from:'me',kind:'image',text:'ছবি',ts:7000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'abcdef',ts:8000},
      {from:'me',kind:'text',text:'a\\nb\\nc',ts:9000},
      {from:'them',kind:'text',text:'one\\ntwo 😀',ts:10000},
      {from:'them',kind:'text',text:'plain',ts:11000},
      {from:'me',kind:'text',text:'xy',ts:12000}
    ];
    save();
  `);
  let md = w.__v796.medianCharStats();
  ck('IB-409: total7 median4 min2 max11', md.total===7&&md.median===4&&md.min===2&&md.max===11, JSON.stringify(md));
  ck('IB-409: rows ma median5 first, bondhu4', md.rows.length===2&&md.rows[0].median===5&&md.rows[0].total===3&&md.rows[1].median===4&&md.rows[1].total===4, JSON.stringify(md.rows));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-409: card built + counts', !!$('medianCharCard796') && $('medianCharNow796').textContent.indexOf('মধ্যমা ৪ অক্ষর')>=0, $('medianCharNow796').textContent);
  $('medianCharBtn796').click(); await sleep(100);
  ck('IB-409: modal 2 rows + title', !!$('medianCharModal796') && w.document.querySelectorAll('#medianCharModal796 .medianCharRow796').length===2 && $('medianCharModal796').textContent.indexOf('আমার মেসেজের মধ্যমা অক্ষর')>=0);
  ck('IB-409: modal honest device-only', $('medianCharModal796').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#medianCharModal796 [data-close796]').click();
  ck('IB-409: modal closes', !$('medianCharModal796'));
  let em = w.__v796.emojiMsgStats();
  ck('IB-410: total3 sent1 recv2 text10 share30', em.total===3&&em.sent===1&&em.received===2&&em.textTotal===10&&em.share===30, JSON.stringify(em));
  ck('IB-410: rows bondhu2 ma1', em.rows.length===2&&em.rows[0].total===2&&em.rows[1].total===1, JSON.stringify(em.rows));
  ck('IB-410: card built + counts', !!$('emojiMsgCard796') && $('emojiMsgNow796').textContent.indexOf('মোট ৩টি')>=0, $('emojiMsgNow796').textContent);
  $('emojiMsgBtn796').click(); await sleep(100);
  ck('IB-410: modal 2 rows + title', !!$('emojiMsgModal796') && w.document.querySelectorAll('#emojiMsgModal796 .emojiMsgRow796').length===2 && $('emojiMsgModal796').textContent.indexOf('ইমোজি আছে এমন মেসেজ')>=0);
  w.document.querySelector('#emojiMsgModal796 [data-close796]').click();
  ck('IB-410: modal closes', !$('emojiMsgModal796'));
  let ml = w.__v796.multiLineStats();
  ck('IB-411: total3 sent2 recv1 text10 share30', ml.total===3&&ml.sent===2&&ml.received===1&&ml.textTotal===10&&ml.share===30, JSON.stringify(ml));
  ck('IB-411: rows ma2 bondhu1', ml.rows.length===2&&ml.rows[0].total===2&&ml.rows[1].total===1, JSON.stringify(ml.rows));
  ck('IB-411: card built + counts', !!$('multiLineCard796') && $('multiLineNow796').textContent.indexOf('মোট ৩টি')>=0, $('multiLineNow796').textContent);
  $('multiLineBtn796').click(); await sleep(100);
  ck('IB-411: modal 2 rows + title', !!$('multiLineModal796') && w.document.querySelectorAll('#multiLineModal796 .multiLineRow796').length===2 && $('multiLineModal796').textContent.indexOf('একাধিক লাইনের মেসেজ')>=0);
  w.document.querySelector('#multiLineModal796 [data-close796]').click();
  ck('IB-411: modal closes', !$('multiLineModal796'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
