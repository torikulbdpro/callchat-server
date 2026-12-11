/* v7.87 checks: IB-364 চ্যাটের ভয়েস তালিকা, IB-365 সব নোট একসাথে,
 * IB-366 কল রিমাইন্ডার.
 * Run: node test-v781feat.js  (from ~/workspace/qa-tools)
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
  ck('v781 hooks exposed', !!w.__v781 && w.__v781.version === '7.81');
  ck('v780 hooks still intact', !!w.__v780 && w.__v780.version === '7.80');
  const now = Date.now();
  const vts1 = now - 9000, vts2 = now - 8000, callTs = now - 3600000;
  const audio1 = 'data:audio/webm;base64,QUJD';
  const audio2 = 'data:audio/webm;base64,REVG';
  w.eval(`
    S.contacts.push({key:'u:onlinebondhu',name:'অনলাইন বন্ধু',username:'onlinebondhu',real:true,online:true});
    S.chats['u:onlinebondhu']=[
      {from:'them',kind:'audio',text:'${audio1}',ts:${vts1},transcript:'কাল বাসায় এসো'},
      {from:'me',kind:'text',text:'সাধারণ মেসেজ',ts:${vts1 + 100}},
      {from:'me',kind:'audio',text:'${audio2}',ts:${vts2}},
      {from:'them',kind:'audio',text:'',ts:${vts2 + 100}},
      {from:'them',kind:'audio',text:'${audio1}',ts:${vts2 + 200},deleted:true}
    ];
    S.chats['u:empty']=[{from:'me',kind:'text',text:'শুধু লেখা',ts:${vts1}}];
    S.starred65=[{cid:'u:onlinebondhu',mts:${vts1},kind:'text',text:'ঠিকানা: বাড়ি ৫',from:'them',ts:${vts1}}];
    S.contactNotes747={'u:onlinebondhu':'জন্মদিন ৫ মে, চা পছন্দ করে'};
    S.bookmarkNotes780={'u:onlinebondhu|${vts1}':'বাসায় যাওয়ার ঠিকানা'};
    S.callLog=[{name:'অনলাইন বন্ধু',dir:'in',ts:${callTs},key:'u:onlinebondhu',video:false,gid:null}];
    S.callNotes780={'${callTs}|অনলাইন বন্ধু':'টাকার কথা হয়েছে'};
    save();
  `);

  /* IB-364 */
  let vms = w.__v781.voiceMessages('u:onlinebondhu');
  ck('IB-364: only playable voice messages listed', vms.length === 2, 'n=' + vms.length);
  ck('IB-364: newest first', vms[0].ts === vts2 && vms[1].ts === vts1);
  ck('IB-364: who resolved (me + contact)', vms[0].who === 'আপনি' && vms[1].who === 'অনলাইন বন্ধু');
  ck('IB-364: transcript carried', vms[1].transcript === 'কাল বাসায় এসো');
  ck('IB-364: empty chat gives empty list', w.__v781.voiceMessages('u:empty').length === 0);
  ck('IB-364: unknown chat gives empty list', w.__v781.voiceMessages('u:nope').length === 0);
  w.eval(`openChat('u:onlinebondhu');`); await sleep(300);
  ck('IB-364: header button built', !!$('voiceListBtn781'));
  $('voiceListBtn781').click(); await sleep(100);
  ck('IB-364: voice list modal opens', !!$('voiceListModal781'));
  ck('IB-364: modal lists 2 rows with audio', w.document.querySelectorAll('#voiceListModal781 .voiceRow781').length === 2
    && w.document.querySelectorAll('#voiceListModal781 audio').length === 2);
  ck('IB-364: modal shows transcript + honest device-only',
    $('voiceListModal781').textContent.indexOf('কাল বাসায় এসো') >= 0
    && $('voiceListModal781').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#voiceListModal781 [data-close781]').click();
  ck('IB-364: modal closes', !$('voiceListModal781'));
  ck('IB-364: empty-state modal works', w.__v781.showVoiceList('u:empty') === true
    && $('voiceListModal781').textContent.indexOf('কোনো ভয়েস মেসেজ নেই') >= 0);
  w.document.querySelector('#voiceListModal781 [data-close781]').click();

  /* IB-365 */
  let notes = w.__v781.allNotes();
  ck('IB-365: all three note types gathered', notes.length === 3, 'n=' + notes.length);
  ck('IB-365: types present', ['contact', 'bookmark', 'call'].every(t => notes.some(n => n.type === t)));
  ck('IB-365: contact title resolved', notes.some(n => n.type === 'contact' && n.title.indexOf('অনলাইন বন্ধু') >= 0));
  ck('IB-365: bookmark sub carries starred text', notes.some(n => n.type === 'bookmark' && n.sub.indexOf('ঠিকানা') >= 0));
  ck('IB-365: delete unknown refused', w.__v781.deleteNote('contact', 'u:nope') === false
    && w.__v781.deleteNote('bogus', 'x') === false);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-365: settings card built', !!$('allNotesCard781') && !!$('allNotesBtn781'));
  ck('IB-365: card shows count', $('allNotesNow781').textContent.indexOf('৩টি') >= 0, $('allNotesNow781').textContent);
  $('allNotesBtn781').click(); await sleep(100);
  ck('IB-365: all-notes modal opens with 3 rows', !!$('allNotesModal781')
    && w.document.querySelectorAll('#allNotesModal781 .noteRow781').length === 3);
  ck('IB-365: modal honest device-only', $('allNotesModal781').textContent.indexOf('এই ডিভাইসে') >= 0);
  const search = $('allNotesSearch781');
  search.value = 'জন্মদিন'; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  ck('IB-365: search filters to 1', w.document.querySelectorAll('#allNotesModal781 .noteRow781').length === 1);
  search.value = 'কিছুইমিলবেনা'; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  ck('IB-365: search no-match state', $('allNotesModal781').textContent.indexOf('মেলেনি') >= 0);
  search.value = ''; search.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60);
  const delBtn = w.document.querySelector('[data-notedel781="call|' + callTs + '|অনলাইন বন্ধু"]');
  ck('IB-365: call-note delete button present', !!delBtn);
  if (delBtn) delBtn.click(); await sleep(80);
  ck('IB-365: delete via UI removes from store', w.__v781.allNotes().length === 2
    && w.eval(`Object.keys(S.callNotes780||{}).length`) === 0);
  w.document.querySelector('#allNotesModal781 [data-close781]').click();
  ck('IB-365: modal closes', !$('allNotesModal781'));

  /* IB-366 */
  ck('IB-366: no reminders at first', w.__v781.callReminders().length === 0);
  ck('IB-366: 10m preset time sane', Math.abs(w.__v781.callReminderTime('10m') - (Date.now() + 600000)) < 5000);
  const t9 = new Date(w.__v781.callReminderTime('tomorrow9'));
  ck('IB-366: tomorrow9 is next day 09:00', t9.getHours() === 9 && t9.getMinutes() === 0 && t9.getTime() > Date.now());
  ck('IB-366: blank name refused', w.__v781.addCallReminder('   ', '1h') === false);
  ck('IB-366: bad preset refused', w.__v781.addCallReminder('মা', 'nextweek') === false);
  ck('IB-366: past time refused', w.__v781.addCallReminder('মা', Date.now() - 1000) === false);
  ck('IB-366: add 1h works', w.__v781.addCallReminder('মা', '1h') === true
    && w.__v781.callReminders().length === 1);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-366: settings card built', !!$('callReminderCard781') && !!$('callReminderName781'));
  ck('IB-366: card shows waiting count', $('callReminderNow781').textContent.indexOf('১টি') >= 0, $('callReminderNow781').textContent);
  ck('IB-366: card honest app-open limit', $('callReminderCard781').textContent.indexOf('অ্যাপ খোলা থাকলেই') >= 0);
  $('callReminderName781').value = 'বাবা';
  $('callReminderTomorrow781').click(); await sleep(100);
  ck('IB-366: add tomorrow via UI', w.__v781.callReminders().length === 2
    && $('callReminderName781').value === '');
  $('callReminderListBtn781').click(); await sleep(100);
  ck('IB-366: waiting list modal opens', !!$('callReminderModal781')
    && w.document.querySelectorAll('#callReminderModal781 .callRemRow781').length === 2);
  const cancelBtn = w.document.querySelector('#callReminderModal781 [data-callremcancel781]');
  if (cancelBtn) cancelBtn.click(); await sleep(80);
  ck('IB-366: cancel works', w.__v781.callReminders().length === 1
    && w.document.querySelectorAll('#callReminderModal781 .callRemRow781').length === 1);
  ck('IB-366: cancel unknown refused', w.__v781.cancelCallReminder('nope') === false);
  w.document.querySelector('#callReminderModal781 [data-close781]').click();
  ck('IB-366: modal closes', !$('callReminderModal781'));
  const dueAt = Date.now() + 60000;
  ck('IB-366: add explicit time works', w.__v781.addCallReminder('ভাই', dueAt) === true);
  ck('IB-366: not fired before time', w.__v781.checkCallReminders(dueAt - 1000) === 0);
  ck('IB-366: fires at time + marked done', w.__v781.checkCallReminders(dueAt + 1000) === 1
    && w.__v781.callReminders().every(r => r.name !== 'ভাই'));
  ck('IB-366: does not fire twice', w.__v781.checkCallReminders(dueAt + 2000) === 0);

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
