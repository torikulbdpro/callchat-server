/* v7.87 checks: IB-382 টানা কথা বলার দিন, IB-383 উত্তরের গতি,
 * IB-384 সাপ্তাহিক ছুটি বনাম কর্মদিবস.
 * Run: node test-v787feat.js  (from ~/workspace/qa-tools)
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
  ck('v787 hooks exposed', !!w.__v787 && w.__v787.version === '7.87');
  ck('v786 hooks still intact', !!w.__v786 && w.__v786.version === '7.86');
  const T = (y, mo, da, hh, mi) => new Date(y, mo, da, hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার',members:[]});
    S.chats['u:bondhu']=[
      {from:'them',kind:'text',text:'হাই',ts:${T(2026, 3, 3, 10, 0)}},
      {from:'me',kind:'text',text:'হ্যালো',ts:${T(2026, 3, 3, 10, 10)}},
      {from:'them',kind:'text',text:'কেমন',ts:${T(2026, 3, 4, 10, 0)}},
      {from:'me',kind:'text',text:'ভালো',ts:${T(2026, 3, 4, 10, 30)}},
      {from:'me',kind:'text',text:'রবিবার',ts:${T(2026, 3, 5, 10, 0)}},
      {from:'them',kind:'text',text:'সোমবার',ts:${T(2026, 3, 6, 10, 0)}},
      {from:'me',kind:'text',text:'বুধবার',ts:${T(2026, 3, 8, 10, 0)}},
      {from:'them',kind:'text',text:'বৃহস্পতিবার',ts:${T(2026, 3, 9, 10, 0)}},
      {from:'me',kind:'text',text:'উত্তর',ts:${T(2026, 3, 9, 10, 5)}}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'খেয়েছো?',ts:${T(2026, 3, 8, 9, 0)}},
      {from:'me',kind:'text',text:'খেয়েছি',ts:${T(2026, 3, 8, 10, 0)}},
      {from:'them',kind:'text',text:'শুক্রবার',ts:${T(2026, 3, 10, 9, 0)}},
      {from:'me',kind:'text',text:'আসছি',ts:${T(2026, 3, 10, 9, 20)}},
      {from:'me',kind:'text',text:'মোছা',ts:${T(2026, 3, 10, 9, 25)},deleted:true}
    ];
    S.chats['grp:g1']=[
      {from:'them',kind:'text',text:'সবাই',ts:${T(2026, 3, 9, 12, 0)}},
      {from:'me',kind:'text',text:'পরের দিন',ts:${T(2026, 3, 10, 12, 30)}}
    ];
    save();
  `);

  /* IB-382: days Apr3,4,5,6,8,9,10; now Apr10 */
  let st = w.__v787.streak(T(2026, 3, 10, 15, 0));
  ck('IB-382: total 7 chat days', st.totalDays === 7, JSON.stringify(st));
  ck('IB-382: longest 4 (Apr3-6), current 3 (Apr8-10)',
    st.longest === 4 && st.current === 3, JSON.stringify(st));
  ck('IB-382: far future current streak 0', w.__v787.streak(T(2026, 4, 1, 10, 0)).current === 0);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-382: settings card built', !!$('streakCard787') && !!$('streakBtn787'));
  ck('IB-382: card shows longest 4 in Bangla digits',
    $('streakNow787').textContent.indexOf('সবচেয়ে লম্বা ৪ দিন') >= 0, $('streakNow787').textContent);
  $('streakBtn787').click(); await sleep(100);
  ck('IB-382: modal lists 3 streak rows', !!$('streakModal787')
    && w.document.querySelectorAll('#streakModal787 .streakRow787').length === 3
    && $('streakModal787').textContent.indexOf('সবচেয়ে লম্বা ধারা') >= 0);
  ck('IB-382: modal honest device-only', $('streakModal787').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#streakModal787 [data-close787]').click();
  ck('IB-382: modal closes', !$('streakModal787'));

  /* IB-383: bondhu gaps 10,30,5 median10; ma 60,20 median40; group >24h excluded */
  let rs = w.__v787.replySpeed(10);
  ck('IB-383: two chats measured, group excluded', rs.length === 2, JSON.stringify(rs));
  ck('IB-383: bondhu fastest median 10min, 3 samples',
    rs[0].name === 'বন্ধু' && rs[0].medianMs === 10 * 60000 && rs[0].samples === 3, JSON.stringify(rs[0]));
  ck('IB-383: ma median 40min, 2 samples',
    rs[1].name === 'মা' && rs[1].medianMs === 40 * 60000 && rs[1].samples === 2, JSON.stringify(rs[1]));
  ck('IB-383: limit respected', w.__v787.replySpeed(1).length === 1);
  ck('IB-383: settings card built + fastest shown', !!$('replySpeedCard787')
    && $('replySpeedNow787').textContent.indexOf('বন্ধু') >= 0, $('replySpeedNow787').textContent);
  $('replySpeedBtn787').click(); await sleep(100);
  ck('IB-383: modal lists 2 rows, approximate label', !!$('replySpeedModal787')
    && w.document.querySelectorAll('#replySpeedModal787 .replySpeedRow787').length === 2
    && $('replySpeedModal787').textContent.indexOf('আনুমানিক') >= 0);
  ck('IB-383: modal honest device-only', $('replySpeedModal787').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#replySpeedModal787 [data-close787]').click();
  ck('IB-383: modal closes', !$('replySpeedModal787'));

  /* IB-384: weekend Apr3,4,10 =7; workday Apr5,6,8,9 =8; total15 */
  let wm = w.__v787.weekendMsgs();
  ck('IB-384: total 15 non-deleted', wm.total === 15, JSON.stringify(wm));
  ck('IB-384: weekend 7 (sent4 received3, 3 active days)',
    wm.weekend.count === 7 && wm.weekend.sent === 4 && wm.weekend.received === 3 && wm.weekend.activeDays === 3,
    JSON.stringify(wm.weekend));
  ck('IB-384: workday 8 (sent4 received4, 4 active days)',
    wm.workday.count === 8 && wm.workday.sent === 4 && wm.workday.received === 4 && wm.workday.activeDays === 4,
    JSON.stringify(wm.workday));
  ck('IB-384: settings card built + counts shown', !!$('weekendMsgsCard787')
    && $('weekendMsgsNow787').textContent.indexOf('ছুটিতে ৭') >= 0, $('weekendMsgsNow787').textContent);
  $('weekendMsgsBtn787').click(); await sleep(100);
  ck('IB-384: modal lists 2 rows with split', !!$('weekendMsgsModal787')
    && w.document.querySelectorAll('#weekendMsgsModal787 .weekendRow787').length === 2
    && $('weekendMsgsModal787').textContent.indexOf('পাঠিয়েছেন') >= 0);
  ck('IB-384: modal honest device-only', $('weekendMsgsModal787').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#weekendMsgsModal787 [data-close787]').click();
  ck('IB-384: modal closes', !$('weekendMsgsModal787'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
