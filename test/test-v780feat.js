/* v7.87 checks: IB-361 বুকমার্ক নোট, IB-362 নির্ধারিত স্ট্যাটাস দ্রুত,
 * IB-363 কল লগে নোট.
 * Run: node test-v780feat.js  (from ~/workspace/qa-tools)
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.123', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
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
  ck('v780 hooks exposed', !!w.__v780 && w.__v780.version === '7.80');
  ck('v779 hooks still intact', !!w.__v779 && w.__v779.version === '7.79');
  ck('v771 sched status still intact', !!w.__v771 && typeof w.__v771.scheduleStatus === 'function');
  const now = Date.now();
  const mts1 = now - 9000, mts2 = now - 8000, callTs = now - 3600000;
  w.eval(`
    S.contacts.push({key:'u:onlinebondhu',name:'অনলাইন বন্ধু',username:'onlinebondhu',real:true,online:true});
    S.groups.push({id:'g1',name:'পরিবার গ্রুপ',members:['u:onlinebondhu']});
    S.chats['u:onlinebondhu']=[
      {from:'them',kind:'text',text:'ঠিকানা: বাড়ি ৫, রোড ২',ts:${mts1}},
      {from:'me',kind:'text',text:'সাধারণ মেসেজ',ts:${mts2}}
    ];
    S.starred65=[
      {cid:'u:onlinebondhu',mts:${mts1},kind:'text',text:'ঠিকানা: বাড়ি ৫, রোড ২',from:'them',ts:${mts1}},
      {cid:'grp:g1',mts:${mts2},kind:'text',text:'গ্রুপের ঘোষণা',from:'them',ts:${mts2}}
    ];
    S.schedStatus771=[{id:'ssOldDone',kind:'text',data:'হয়ে গেছে',at:${now - 1000},done:true}];
    S.callLog=[{name:'অনলাইন বন্ধু',dir:'in',ts:${callTs},key:'u:onlinebondhu',video:false,gid:null}];
    save();
  `);

  /* IB-361 */
  let bms = w.__v780.bookmarks();
  ck('IB-361: bookmarks from starred list', bms.length === 2, 'n=' + bms.length);
  ck('IB-361: names resolved incl group', bms[0].name === 'অনলাইন বন্ধু' && bms[1].name.indexOf('পরিবার গ্রুপ') >= 0);
  ck('IB-361: note empty at first', bms.every(b => b.note === ''));
  ck('IB-361: note on unknown bookmark refused', w.__v780.setBookmarkNote('u:nope', 123, 'x') === false);
  ck('IB-361: set note works', w.__v780.setBookmarkNote('u:onlinebondhu', mts1, 'বাসায় যাওয়ার ঠিকানা') === true
    && w.__v780.bookmarks()[0].note === 'বাসায় যাওয়ার ঠিকানা');
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-361: settings card built', !!$('bookmarkCard780') && !!$('bookmarkBtn780'));
  ck('IB-361: card shows count', $('bookmarkNow780').textContent.indexOf('২টি') >= 0, $('bookmarkNow780').textContent);
  $('bookmarkBtn780').click(); await sleep(100);
  ck('IB-361: bookmarks modal opens', !!$('bookmarksModal780'));
  ck('IB-361: modal lists 2 rows', w.document.querySelectorAll('#bookmarksModal780 .bookmarkRow780').length === 2);
  ck('IB-361: modal shows note + honest device-only', $('bookmarksModal780').textContent.indexOf('বাসায় যাওয়ার ঠিকানা') >= 0
    && $('bookmarksModal780').textContent.indexOf('এই ডিভাইসে') >= 0);
  const search = $('bookmarkSearch780');
  search.value = 'ঘোষণা'; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  ck('IB-361: search filters to 1', w.document.querySelectorAll('#bookmarksModal780 .bookmarkRow780').length === 1);
  search.value = 'কিছুইমিলবেনা'; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  ck('IB-361: search no-match state', $('bookmarksModal780').textContent.indexOf('মেলেনি') >= 0);
  search.value = ''; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  const noteInp = w.document.querySelector('[data-bmnote780="grp:g1|' + mts2 + '"]');
  ck('IB-361: note input present', !!noteInp);
  if (noteInp) noteInp.value = 'ঈদের ছুটির ঘোষণা';
  const saveBtn = w.document.querySelector('[data-bmsave780="grp:g1|' + mts2 + '"]');
  if (saveBtn) saveBtn.click(); await sleep(80);
  ck('IB-361: note saved via UI', w.__v780.bookmarks().some(b => b.note === 'ঈদের ছুটির ঘোষণা'));
  const delBtn = w.document.querySelector('[data-bmdel780="grp:g1|' + mts2 + '"]');
  if (delBtn) delBtn.click(); await sleep(80);
  ck('IB-361: remove bookmark works', w.__v780.bookmarks().length === 1
    && w.eval(`S.starred65.length`) === 1);
  ck('IB-361: open unknown chat refused', w.__v780.openBookmarkChat('u:nope') === false);
  const openBtn = w.document.querySelector('[data-bmopen780="u:onlinebondhu"]');
  ck('IB-361: open button present', !!openBtn);
  if (openBtn) openBtn.click(); await sleep(300);
  ck('IB-361: tapping bookmark opens chat + closes modal', !$('bookmarksModal780')
    && w.eval(`currentChatId()`) === 'u:onlinebondhu');

  /* IB-362 */
  ck('IB-362: done items not pending', w.__v780.pendingSchedStatuses().length === 0);
  ck('IB-362: 1h preset time sane', Math.abs(w.__v780.quickStatusTime('1h') - (Date.now() + 3600000)) < 5000);
  const t9 = new Date(w.__v780.quickStatusTime('tomorrow9'));
  ck('IB-362: tomorrow9 is next day 09:00', t9.getHours() === 9 && t9.getMinutes() === 0 && t9.getTime() > Date.now());
  ck('IB-362: blank text refused', w.__v780.scheduleQuickStatus('   ', '1h') === false);
  ck('IB-362: bad preset refused', w.__v780.scheduleQuickStatus('হ্যালো', 'nextweek') === false);
  ck('IB-362: schedule 1h works', w.__v780.scheduleQuickStatus('এক ঘণ্টা পরের স্ট্যাটাস', '1h') === true
    && w.__v780.pendingSchedStatuses().length === 1);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-362: settings card built', !!$('schedStatusCard780') && !!$('schedStatusText780'));
  ck('IB-362: card shows waiting count', $('schedStatusNow780').textContent.indexOf('১টি') >= 0, $('schedStatusNow780').textContent);
  $('schedStatusText780').value = 'আগামীকালের স্ট্যাটাস';
  $('schedStatusTomorrow780').click(); await sleep(100);
  ck('IB-362: schedule tomorrow via UI', w.__v780.pendingSchedStatuses().length === 2
    && $('schedStatusText780').value === '');
  $('schedStatusListBtn780').click(); await sleep(100);
  ck('IB-362: waiting list modal opens', !!$('schedStatusModal780')
    && w.document.querySelectorAll('#schedStatusModal780 .schedRow780').length === 2);
  ck('IB-362: modal honest app-open limit', $('schedStatusModal780').textContent.indexOf('অ্যাপ খোলা থাকলেই') >= 0);
  const cancelBtn = w.document.querySelector('#schedStatusModal780 [data-schedcancel780]');
  if (cancelBtn) cancelBtn.click(); await sleep(80);
  ck('IB-362: cancel works', w.__v780.pendingSchedStatuses().length === 1
    && w.document.querySelectorAll('#schedStatusModal780 .schedRow780').length === 1);
  ck('IB-362: cancel unknown refused', w.__v780.cancelSchedStatus('nope') === false);
  ck('IB-362: cancel done refused', w.__v780.cancelSchedStatus('ssOldDone') === false);
  w.document.querySelector('#schedStatusModal780 [data-close780]').click();
  ck('IB-362: modal closes', !$('schedStatusModal780'));

  /* IB-363 */
  ck('IB-363: note empty at first', w.__v780.callNote(callTs, 'অনলাইন বন্ধু') === '');
  ck('IB-363: note on unknown call refused', w.__v780.setCallNote(12345, 'কেউ না', 'x') === false);
  w.eval(`showPage('calls'); renderCallLog();`); await sleep(250);
  const noteBtn = w.document.querySelector('[data-callnote780="0"]');
  ck('IB-363: note button on call row', !!noteBtn);
  if (noteBtn) noteBtn.click(); await sleep(100);
  ck('IB-363: note modal opens', !!$('callNoteModal780') && !!$('callNoteText780'));
  ck('IB-363: modal honest device-only', $('callNoteModal780').textContent.indexOf('এই ডিভাইসে') >= 0);
  $('callNoteText780').value = 'টাকার কথা হয়েছে, কাল আবার কল';
  $('callNoteSave780').click(); await sleep(150);
  ck('IB-363: note saved via UI', w.__v780.callNote(callTs, 'অনলাইন বন্ধু') === 'টাকার কথা হয়েছে, কাল আবার কল');
  ck('IB-363: modal closes after save', !$('callNoteModal780'));
  ck('IB-363: note line shown on row', w.document.querySelector('#callLogList .callNoteLine780')
    && w.document.querySelector('#callLogList .callNoteLine780').textContent.indexOf('টাকার কথা হয়েছে') >= 0);
  ck('IB-363: no duplicate note buttons after re-render', (() => {
    w.eval(`renderCallLog();`);
    return w.document.querySelectorAll('[data-callnote780]').length === 1;
  })());
  ck('IB-363: show unknown call refused', w.__v780.showCallNote(99) === false);
  const noteBtn2 = w.document.querySelector('[data-callnote780="0"]');
  if (noteBtn2) noteBtn2.click(); await sleep(100);
  ck('IB-363: saved note prefilled', $('callNoteText780').value === 'টাকার কথা হয়েছে, কাল আবার কল');
  $('callNoteDel780').click(); await sleep(150);
  ck('IB-363: delete note works', w.__v780.callNote(callTs, 'অনলাইন বন্ধু') === ''
    && !w.document.querySelector('#callLogList .callNoteLine780'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
