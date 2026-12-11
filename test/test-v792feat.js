/* v7.92 checks: IB-397 গড় অক্ষর, IB-398 প্রশ্নবোধক, IB-399 শীর্ষ শব্দ.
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.103', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v792 hooks exposed', !!w.__v792 && w.__v792.version === '7.92');
  ck('v791 hooks still intact', !!w.__v791 && w.__v791.version === '7.91');
  ck('v790 hooks still intact', !!w.__v790 && w.__v790.version === '7.90');
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'hello world hello',ts:1000},
      {from:'me',kind:'text',text:'কেমন আছো?',ts:2000},
      {from:'them',kind:'text',text:'ভালো আছি তুমি কেমন?',ts:3000},
      {from:'them',kind:'text',text:'মাঝখানে ? আছে শেষে নেই',ts:4000},
      {from:'me',kind:'text',text:'মোছা প্রশ্ন?',ts:5000,deleted:true},
      {from:'me',kind:'image',text:'ছবির ক্যাপশন প্রশ্ন?',ts:6000}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'hello মা hello 12345 ab',ts:7000},
      {from:'them',kind:'text',text:'খেয়েছো?',ts:8000}
    ];
    save();
  `);
  /* IB-397: sent texts: 17 + 9 + 23 = 49 chars, 3 msgs, avg 16.3; bondhu 26/2=13, ma 23/1=23 */
  let ac = w.__v792.avgChars();
  ck('IB-397: 3 msgs 49 chars avg16.3', ac.msgs===3&&ac.chars===49&&ac.avg===16.3, JSON.stringify(ac));
  ck('IB-397: rows ma first avg23, bondhu avg13', ac.rows.length===2&&ac.rows[0].name==='মা'&&ac.rows[0].avg===23&&ac.rows[1].avg===13, JSON.stringify(ac.rows));
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-397: card built + avg shown', !!$('avgCharCard792') && $('avgCharNow792').textContent.indexOf('১৬.৩ অক্ষর')>=0, $('avgCharNow792').textContent);
  $('avgCharBtn792').click(); await sleep(100);
  ck('IB-397: modal 2 rows + title', !!$('avgCharModal792') && w.document.querySelectorAll('#avgCharModal792 .avgCharRow792').length===2 && $('avgCharModal792').textContent.indexOf('গড় অক্ষর')>=0);
  ck('IB-397: modal honest device-only', $('avgCharModal792').textContent.indexOf('এই ডিভাইসে')>=0);
  w.document.querySelector('#avgCharModal792 [data-close792]').click();
  ck('IB-397: modal closes', !$('avgCharModal792'));
  /* IB-398: questions sent1 recv2 total3, textTotal 6, share50 */
  let qs = w.__v792.questionStats();
  ck('IB-398: total3 sent1 recv2', qs.total===3&&qs.sent===1&&qs.received===2, JSON.stringify(qs));
  ck('IB-398: textTotal6 share50', qs.textTotal===6&&qs.share===50, JSON.stringify(qs));
  ck('IB-398: rows bondhu2 ma1', qs.rows.length===2&&qs.rows[0].total===2&&qs.rows[1].total===1, JSON.stringify(qs.rows));
  ck('IB-398: card built + counts', !!$('questionCard792') && $('questionNow792').textContent.indexOf('৩টি প্রশ্ন')>=0, $('questionNow792').textContent);
  $('questionBtn792').click(); await sleep(100);
  ck('IB-398: modal 2 rows + title', !!$('questionModal792') && w.document.querySelectorAll('#questionModal792 .questionRow792').length===2 && $('questionModal792').textContent.indexOf('প্রশ্নবোধক মেসেজ')>=0);
  w.document.querySelector('#questionModal792 [data-close792]').click();
  ck('IB-398: modal closes', !$('questionModal792'));
  /* IB-399: hello x4, world x1, কেমন/আছো/মা(<3? মা=2 excluded) ; counted: hello world hello | কেমন আছো | hello hello = 7? ab excluded, 12345 excluded, মা excluded */
  let tw = w.__v792.topWords();
  ck('IB-399: top hello x4', tw.rows.length>0&&tw.rows[0].word==='hello'&&tw.rows[0].count===4, JSON.stringify(tw.rows));
  ck('IB-399: counted7 distinct4', tw.counted===7&&tw.distinct===4, JSON.stringify(tw));
  ck('IB-399: short/number excluded', !tw.rows.some(r=>r.word==='ab'||r.word==='12345'||r.word==='মা'), JSON.stringify(tw.rows));
  ck('IB-399: card built + top shown', !!$('topWordCard792') && $('topWordNow792').textContent.indexOf('hello')>=0, $('topWordNow792').textContent);
  $('topWordBtn792').click(); await sleep(100);
  ck('IB-399: modal rows + rule label', !!$('topWordModal792') && w.document.querySelectorAll('#topWordModal792 .topWordRow792').length===4 && $('topWordModal792').textContent.indexOf('৩ অক্ষরের ছোট')>=0);
  w.document.querySelector('#topWordModal792 [data-close792]').click();
  ck('IB-399: modal closes', !$('topWordModal792'));
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
