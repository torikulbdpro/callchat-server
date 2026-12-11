/* v7.90 checks: IB-388 প্রথম কথা বলার দিন, IB-389 কলের ধরনের হিসাব,
 * IB-390 আজকের হিসাব.
 * Run: node test-v789feat.js  (from ~/workspace/qa-tools)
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
  ck('v789 hooks exposed', !!w.__v789 && w.__v789.version === '7.89');
  ck('v788 hooks still intact', !!w.__v788 && w.__v788.version === '7.88');
  ck('v787 hooks still intact', !!w.__v787 && w.__v787.version === '7.87');
  const T = (y, mo, da, hh, mi) => new Date(y, mo, da, hh, mi || 0).getTime();
  const now = new Date();
  const todayAt = (hh, mi) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার',members:[]});
    S.chats['u:bondhu']=[
      {from:'them',kind:'text',text:'প্রথম',ts:${T(2026, 0, 5, 10, 0)}},
      {from:'me',kind:'text',text:'উত্তর',ts:${T(2026, 0, 6, 10, 0)}},
      {from:'me',kind:'text',text:'মোছা পুরনো',ts:${T(2025, 11, 1, 10, 0)},deleted:true},
      {from:'them',kind:'text',text:'আজ পেয়েছি',ts:${todayAt(9, 0)}},
      {from:'me',kind:'text',text:'আজ পাঠিয়েছি',ts:${todayAt(10, 0)}}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'মায়ের প্রথম',ts:${T(2026, 2, 1, 9, 0)}},
      {from:'me',kind:'text',text:'আজ মাকে',ts:${todayAt(11, 0)}}
    ];
    S.chats['grp:g1']=[
      {from:'them',kind:'text',text:'গ্রুপ প্রথম',ts:${T(2026, 1, 10, 12, 0)}}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'out',ts:${todayAt(12, 0)},video:true,dur67:600},
      {name:'বন্ধু',dir:'in',ts:${T(2026, 3, 3, 12, 0)},video:false,dur67:300},
      {name:'মা',dir:'missed',ts:${todayAt(13, 0)},video:false},
      {name:'মা',dir:'out',ts:${T(2026, 3, 5, 9, 0)},video:true,dur67:900}
    ];
    save();
  `);

  /* IB-388: oldest first: bondhu Jan5, group Feb10, ma Mar1 (deleted Dec excluded) */
  let ft = w.__v789.firstTalk(10);
  ck('IB-388: three chats listed', ft.length === 3, JSON.stringify(ft));
  ck('IB-388: bondhu oldest Jan 5 first, 4 msgs',
    ft[0].name === 'বন্ধু' && ft[0].firstTs === T(2026, 0, 5, 10, 0) && ft[0].count === 4,
    JSON.stringify(ft[0]));
  ck('IB-388: group second, ma third',
    ft[1].name === 'পরিবার' && ft[2].name === 'মা', JSON.stringify(ft.map(x => x.name)));
  ck('IB-388: limit respected', w.__v789.firstTalk(1).length === 1);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-388: settings card built + oldest shown', !!$('firstTalkCard789') && !!$('firstTalkBtn789')
    && $('firstTalkNow789').textContent.indexOf('বন্ধু') >= 0, $('firstTalkNow789').textContent);
  $('firstTalkBtn789').click(); await sleep(100);
  ck('IB-388: modal lists 3 rows', !!$('firstTalkModal789')
    && w.document.querySelectorAll('#firstTalkModal789 .firstTalkRow789').length === 3
    && $('firstTalkModal789').textContent.indexOf('প্রথম কথা') >= 0);
  ck('IB-388: modal honest device-only', $('firstTalkModal789').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#firstTalkModal789 [data-close789]').click();
  ck('IB-388: modal closes', !$('firstTalkModal789'));

  /* IB-389: total 4, voice 2, video 2 (50%), out 2, in 1, missed 1, secs 1800 */
  let ct = w.__v789.callTypes();
  ck('IB-389: total 4, voice 2, video 2, pct 50',
    ct.total === 4 && ct.voice === 2 && ct.video === 2 && ct.videoPct === 50, JSON.stringify(ct));
  ck('IB-389: out 2, in 1, missed 1', ct.out === 2 && ct.incoming === 1 && ct.missed === 1, JSON.stringify(ct));
  ck('IB-389: measured 3 calls, 1800 secs', ct.measured === 3 && ct.totalSecs === 1800, JSON.stringify(ct));
  ck('IB-389: settings card built + totals shown', !!$('callTypesCard789')
    && $('callTypesNow789').textContent.indexOf('৪ কল') >= 0, $('callTypesNow789').textContent);
  $('callTypesBtn789').click(); await sleep(100);
  ck('IB-389: modal lists 5 rows', !!$('callTypesModal789')
    && w.document.querySelectorAll('#callTypesModal789 .callTypeRow789').length === 5
    && $('callTypesModal789').textContent.indexOf('ভিডিও') >= 0);
  ck('IB-389: modal honest recent-log limit', $('callTypesModal789').textContent.indexOf('সাম্প্রতিক') >= 0);
  w.document.querySelector('#callTypesModal789 [data-close789]').click();
  ck('IB-389: modal closes', !$('callTypesModal789'));

  /* IB-390: today msgs 3 (sent 2, received 1), active chats 2, calls 2 (video 1, missed 1) */
  let td = w.__v789.todayStats();
  ck('IB-390: today 3 msgs, sent 2, received 1',
    td.msgs === 3 && td.sent === 2 && td.received === 1, JSON.stringify(td));
  ck('IB-390: active chats 2', td.activeChats === 2, JSON.stringify(td));
  ck('IB-390: today calls 2, video 1, missed 1',
    td.calls === 2 && td.video === 1 && td.missed === 1, JSON.stringify(td));
  ck('IB-390: settings card built + today shown', !!$('todayCard789')
    && $('todayNow789').textContent.indexOf('৩ মেসেজ') >= 0, $('todayNow789').textContent);
  $('todayBtn789').click(); await sleep(100);
  ck('IB-390: modal lists 7 rows', !!$('todayModal789')
    && w.document.querySelectorAll('#todayModal789 .todayRow789').length === 7
    && $('todayModal789').textContent.indexOf('আজকের হিসাব') >= 0);
  ck('IB-390: modal honest device-only', $('todayModal789').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#todayModal789 [data-close789]').click();
  ck('IB-390: modal closes', !$('todayModal789'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
