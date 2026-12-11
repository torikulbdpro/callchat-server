/* v7.87 checks: IB-379 মিডিয়া হিসাব, IB-380 মাস অনুযায়ী মেসেজ,
 * IB-381 সবচেয়ে নীরব চ্যাট.
 * Run: node test-v786feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.125', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v786 hooks exposed', !!w.__v786 && w.__v786.version === '7.86');
  ck('v785 hooks still intact', !!w.__v785 && w.__v785.version === '7.85');
  const T = (y, mo, da, hh, mi) => new Date(y, mo, da, hh, mi || 0).getTime();
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার',members:[]});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'হ্যালো',ts:${T(2026, 0, 5, 21, 15)}},
      {from:'them',kind:'text',text:'হাই',ts:${T(2026, 0, 5, 21, 20)}},
      {from:'me',kind:'image',text:'ছবি',ts:${T(2026, 0, 5, 21, 25)}},
      {from:'them',kind:'audio',ts:${T(2026, 0, 5, 21, 30)}},
      {from:'me',kind:'video',ts:${T(2026, 0, 5, 21, 35)}},
      {from:'me',kind:'image',ts:${T(2026, 0, 5, 22, 0)},deleted:true}
    ];
    S.chats['u:ma']=[
      {from:'them',kind:'text',text:'খেয়েছো?',ts:${T(2026, 2, 10, 9, 0)}},
      {from:'them',kind:'image',ts:${T(2026, 2, 10, 9, 1)}},
      {from:'me',kind:'sticker',ts:${T(2026, 2, 10, 9, 2)}},
      {from:'me',kind:'file',ts:${T(2026, 2, 10, 9, 3)}}
    ];
    S.chats['grp:g1']=[
      {from:'me',kind:'text',text:'সবাই কেমন আছো',ts:${T(2026, 3, 9, 10, 0)}},
      {from:'them',kind:'voice',ts:${T(2026, 3, 9, 10, 1)}},
      {from:'me',kind:'loc',ts:${T(2026, 3, 9, 10, 2)}}
    ];
    save();
  `);

  /* IB-379 */
  let mc = w.__v786.mediaCounts();
  ck('IB-379: total 12 non-deleted messages', mc.total === 12, 'total=' + mc.total);
  ck('IB-379: text 4 (2 sent 2 received), top is text',
    mc.byKind.text.count === 4 && mc.byKind.text.sent === 2 && mc.byKind.text.received === 2
    && mc.top.kind === 'text', JSON.stringify(mc.byKind.text));
  ck('IB-379: image 2, voice 2 (audio+voice), video/file/sticker/other 1 each',
    mc.byKind.image.count === 2 && mc.byKind.voice.count === 2 && mc.byKind.video.count === 1
    && mc.byKind.file.count === 1 && mc.byKind.sticker.count === 1 && mc.byKind.other.count === 1,
    JSON.stringify(mc.byKind));
  ck('IB-379: seven kind rows', mc.rows.length === 7);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-379: settings card built', !!$('mediaCountsCard786') && !!$('mediaCountsBtn786'));
  ck('IB-379: card shows total 12 in Bangla digits',
    $('mediaCountsNow786').textContent.indexOf('১২ মেসেজ') >= 0, $('mediaCountsNow786').textContent);
  $('mediaCountsBtn786').click(); await sleep(100);
  ck('IB-379: modal lists 7 kind rows with split', !!$('mediaCountsModal786')
    && w.document.querySelectorAll('#mediaCountsModal786 .mediaRow786').length === 7
    && $('mediaCountsModal786').textContent.indexOf('পাঠিয়েছেন') >= 0);
  ck('IB-379: modal honest device-only', $('mediaCountsModal786').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#mediaCountsModal786 [data-close786]').click();
  ck('IB-379: modal closes', !$('mediaCountsModal786'));

  /* IB-380 */
  let mm = w.__v786.monthlyMsgs(12);
  ck('IB-380: three months listed', mm.months.length === 3 && mm.totalMonths === 3, 'n=' + mm.months.length);
  ck('IB-380: newest month first (Apr 3, sent 2 received 1)',
    mm.months[0].month === 3 && mm.months[0].count === 3
    && mm.months[0].sent === 2 && mm.months[0].received === 1, JSON.stringify(mm.months[0]));
  ck('IB-380: Mar 4 then Jan 5, top is Jan',
    mm.months[1].month === 2 && mm.months[1].count === 4
    && mm.months[2].month === 0 && mm.months[2].count === 5
    && mm.top.month === 0 && mm.top.count === 5, JSON.stringify(mm.months));
  ck('IB-380: limit respected', w.__v786.monthlyMsgs(1).months.length === 1);
  ck('IB-380: settings card built + busiest shown', !!$('monthlyMsgsCard786')
    && $('monthlyMsgsNow786').textContent.indexOf('সবচেয়ে বেশি') >= 0, $('monthlyMsgsNow786').textContent);
  $('monthlyMsgsBtn786').click(); await sleep(100);
  ck('IB-380: modal lists 3 month rows with split', !!$('monthlyMsgsModal786')
    && w.document.querySelectorAll('#monthlyMsgsModal786 .monthlyRow786').length === 3
    && $('monthlyMsgsModal786').textContent.indexOf('পাঠিয়েছেন') >= 0);
  ck('IB-380: modal honest device-only', $('monthlyMsgsModal786').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#monthlyMsgsModal786 [data-close786]').click();
  ck('IB-380: modal closes', !$('monthlyMsgsModal786'));

  /* IB-381: now = 2026-04-19 10:00 */
  let qc = w.__v786.quietChats(10, T(2026, 3, 19, 10, 0));
  ck('IB-381: three chats listed', qc.length === 3, 'n=' + qc.length);
  ck('IB-381: quietest bondhu first, 103 days, 5 messages',
    qc[0].name === 'বন্ধু' && qc[0].daysSince === 103 && qc[0].count === 5, JSON.stringify(qc[0]));
  ck('IB-381: then ma 40 days, group 9 days',
    qc[1].name === 'মা' && qc[1].daysSince === 40
    && qc[2].name === 'পরিবার' && qc[2].daysSince === 9, JSON.stringify(qc));
  ck('IB-381: limit respected', w.__v786.quietChats(1, T(2026, 3, 19, 10, 0)).length === 1);
  ck('IB-381: settings card built + quietest shown', !!$('quietChatsCard786')
    && $('quietChatsNow786').textContent.indexOf('বন্ধু') >= 0, $('quietChatsNow786').textContent);
  $('quietChatsBtn786').click(); await sleep(100);
  ck('IB-381: modal lists 3 chat rows with last message', !!$('quietChatsModal786')
    && w.document.querySelectorAll('#quietChatsModal786 .quietChatRow786').length === 3
    && $('quietChatsModal786').textContent.indexOf('শেষ মেসেজ') >= 0);
  ck('IB-381: modal honest device-only', $('quietChatsModal786').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#quietChatsModal786 [data-close786]').click();
  ck('IB-381: modal closes', !$('quietChatsModal786'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
