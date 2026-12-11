/* v7.87 checks: IB-373 সবচেয়ে সক্রিয় ঘণ্টা, IB-374 আমার সবচেয়ে লম্বা মেসেজ,
 * IB-375 বন্ধুত্বের বয়স.
 * Run: node test-v784feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.102', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v784 hooks exposed', !!w.__v784 && w.__v784.version === '7.84');
  ck('v783 hooks still intact', !!w.__v783 && w.__v783.version === '7.83');
  const T = (y, mo, da, hh, mi) => new Date(y, mo, da, hh, mi || 0).getTime();
  const nowFixed = T(2026, 3, 9, 12, 0);
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার',members:[]});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'অ'.repeat(50),ts:${T(2026, 0, 5, 21, 15)}},
      {from:'them',kind:'text',text:'আ'.repeat(100),ts:${T(2026, 0, 5, 21, 20)}},
      {from:'me',kind:'text',text:'ছোট',ts:${T(2026, 0, 5, 21, 25)}},
      {from:'them',kind:'text',text:'হুম',ts:${T(2026, 0, 5, 21, 30)}},
      {from:'me',kind:'text',text:'ম'.repeat(200),ts:${T(2025, 0, 1, 3, 0)},deleted:true}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'খেয়েছো?',ts:${T(2026, 2, 10, 9, 0)}},
      {from:'me',kind:'text',text:'ক'.repeat(30),ts:${T(2026, 2, 10, 9, 5)}},
      {from:'me',kind:'image',text:'ছ'.repeat(80),ts:${T(2026, 2, 10, 9, 6)}}
    ];
    S.chats['grp:g1']=[
      {from:'me',kind:'text',text:'খ'.repeat(10),ts:${T(2026, 3, 9, 10, 0)}}
    ];
    save();
  `);

  /* IB-373 */
  let ah = w.__v784.activeHours();
  ck('IB-373: total 8 non-deleted messages', ah.total === 8, 'total=' + ah.total);
  ck('IB-373: top hour 21 with 4', ah.top && ah.top.hour === 21 && ah.top.count === 4, JSON.stringify(ah.top));
  ck('IB-373: hour buckets 9=3, 10=1, 3=0 (deleted excluded)',
    ah.hours[9] === 3 && ah.hours[10] === 1 && ah.hours[3] === 0);
  ck('IB-373: ranked has 3 active hours', ah.ranked.length === 3);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-373: settings card built', !!$('activeHoursCard784') && !!$('activeHoursBtn784'));
  ck('IB-373: card shows top hour', $('activeHoursNow784').textContent.indexOf('৯টা') >= 0, $('activeHoursNow784').textContent);
  $('activeHoursBtn784').click(); await sleep(100);
  ck('IB-373: modal lists 3 hour rows', !!$('activeHoursModal784')
    && w.document.querySelectorAll('#activeHoursModal784 .activeHourRow784').length === 3);
  ck('IB-373: modal honest device-only', $('activeHoursModal784').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#activeHoursModal784 [data-close784]').click();
  ck('IB-373: modal closes', !$('activeHoursModal784'));

  /* IB-374 */
  let lm = w.__v784.longestMsgs(10);
  ck('IB-374: four own text messages ranked', lm.length === 4, 'n=' + lm.length);
  ck('IB-374: longest is 50 chars to bondhu', lm[0].len === 50 && lm[0].name === 'বন্ধু');
  ck('IB-374: second 30 to ma, image caption excluded', lm[1].len === 30 && lm[1].name === 'মা');
  ck('IB-374: group message named, limit respected',
    lm[2].len === 10 && lm[2].name === 'পরিবার' && w.__v784.longestMsgs(2).length === 2);
  ck('IB-374: settings card built + longest shown', !!$('longestMsgsCard784')
    && $('longestMsgsNow784').textContent.indexOf('৫০ অক্ষর') >= 0, $('longestMsgsNow784').textContent);
  $('longestMsgsBtn784').click(); await sleep(100);
  ck('IB-374: modal lists 4 rows', !!$('longestMsgsModal784')
    && w.document.querySelectorAll('#longestMsgsModal784 .longestMsgRow784').length === 4);
  ck('IB-374: modal honest own-messages-only', $('longestMsgsModal784').textContent.indexOf('নিজের পাঠানো') >= 0);
  w.document.querySelector('#longestMsgsModal784 [data-close784]').click();
  ck('IB-374: modal closes', !$('longestMsgsModal784'));

  /* IB-375 */
  let fa = w.__v784.friendshipAge(nowFixed);
  ck('IB-375: three chats listed', fa.length === 3, 'n=' + fa.length);
  ck('IB-375: oldest bondhu 93 days, deleted first ignored',
    fa[0].name === 'বন্ধু' && fa[0].days === 93 && fa[0].count === 4, JSON.stringify(fa[0]));
  ck('IB-375: ma 30 days', fa[1].name === 'মা' && fa[1].days === 30);
  ck('IB-375: group started today', fa[2].name === 'পরিবার' && fa[2].days === 0);
  ck('IB-375: settings card built + oldest shown', !!$('friendAgeCard784')
    && $('friendAgeNow784').textContent.indexOf('বন্ধু') >= 0, $('friendAgeNow784').textContent);
  $('friendAgeBtn784').click(); await sleep(100);
  ck('IB-375: modal lists 3 rows with day labels', !!$('friendAgeModal784')
    && w.document.querySelectorAll('#friendAgeModal784 .friendAgeRow784').length === 3
    && $('friendAgeModal784').textContent.indexOf('দিনের পরিচয়') >= 0);
  ck('IB-375: modal honest device-only', $('friendAgeModal784').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#friendAgeModal784 [data-close784]').click();
  ck('IB-375: modal closes', !$('friendAgeModal784'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
