/* v7.87 checks: IB-370 সবচেয়ে বেশি ব্যবহৃত ইমোজি, IB-371 সবচেয়ে বেশি কল করা ব্যক্তি,
 * IB-372 আমার স্ট্যাটাস ইতিহাস.
 * Run: node test-v783feat.js  (from ~/workspace/qa-tools)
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
  ck('v783 hooks exposed', !!w.__v783 && w.__v783.version === '7.83');
  ck('v782 hooks still intact', !!w.__v782 && w.__v782.version === '7.82');
  const now = Date.now();
  const h = 3600000, d = 86400000;
  w.eval(`
    S.contacts.push({key:'u:bondhu',name:'বন্ধু',username:'bondhu',real:true,online:true});
    S.contacts.push({key:'u:ma',name:'মা',username:'ma',real:true,online:true});
    S.chats['u:bondhu']=[
      {from:'me',kind:'text',text:'😀😀 ভালো ❤️',ts:${now - h}},
      {from:'them',kind:'text',text:'😀😀😀',ts:${now - h + 1000}},
      {from:'me',kind:'text',text:'😀😀😀😀',ts:${now - h},deleted:true},
      {from:'me',kind:'text',text:'আবার 😀 🇧🇩',ts:${now - 2 * h}}
    ];
    S.chats['u:ma']=[
      {from:'me',kind:'text',text:'❤️❤️ 👍🏽',ts:${now - 3 * h}},
      {from:'them',kind:'text',text:'খেয়েছো?',ts:${now - 3 * h + 1000}}
    ];
    S.callLog=[
      {name:'বন্ধু',dir:'in',ts:${now - 2 * h},key:'u:bondhu',video:false,gid:null,dur67:600},
      {name:'বন্ধু',dir:'out',ts:${now - 4 * h},key:'u:bondhu',video:true,gid:null,dur67:300},
      {name:'বন্ধু',dir:'missed',ts:${now - 5 * h},key:'u:bondhu',video:false,gid:null},
      {name:'মা',dir:'in',ts:${now - 6 * h},key:'u:ma',video:false,gid:null,dur67:3725},
      {name:'মা',dir:'out',ts:${now - 9 * d},key:'u:ma',video:false,gid:null},
      {name:'ভাই',dir:'in',ts:${now - 7 * h},key:null,video:false,gid:null,dur67:60}
    ];
    S.statuses=[
      {text:'আজকের স্ট্যাটাস',ts:${now - h}},
      {kind:'image',img:'data:image/png;base64,x',text:'📷 ছবি স্ট্যাটাস',ts:${now - 2 * d}},
      {kind:'voice',audio:'data:audio/webm;base64,x',text:'🎤 ভয়েস স্ট্যাটাস',ts:${now - 3 * h}}
    ];
    save();
  `);

  /* IB-370 */
  let em = w.__v783.topEmojis(10);
  ck('IB-370: four distinct emojis (them+deleted excluded)', em.length === 4, JSON.stringify(em));
  ck('IB-370: top emoji count 3', em[0].emoji === '😀' && em[0].count === 3);
  ck('IB-370: heart second with 3', em[1].count === 3 && em[1].emoji.indexOf('❤') === 0);
  ck('IB-370: flag + skin-tone counted as one each',
    em.some(x => x.emoji === '🇧🇩' && x.count === 1) && em.some(x => x.count === 1 && x.emoji.indexOf('👍') === 0));
  ck('IB-370: limit respected', w.__v783.topEmojis(2).length === 2);
  w.eval(`showPage('settings');`); await sleep(250);
  ck('IB-370: settings card built', !!$('topEmojisCard783') && !!$('topEmojisBtn783'));
  ck('IB-370: card shows top emoji', $('topEmojisNow783').textContent.indexOf('😀') >= 0, $('topEmojisNow783').textContent);
  $('topEmojisBtn783').click(); await sleep(100);
  ck('IB-370: modal lists 4 rows', !!$('topEmojisModal783')
    && w.document.querySelectorAll('#topEmojisModal783 .topEmojiRow783').length === 4);
  ck('IB-370: modal honest own-messages-only', $('topEmojisModal783').textContent.indexOf('নিজের পাঠানো') >= 0);
  w.document.querySelector('#topEmojisModal783 [data-close783]').click();
  ck('IB-370: modal closes', !$('topEmojisModal783'));

  /* IB-371 */
  let tc = w.__v783.topCallers(10);
  ck('IB-371: three people ranked', tc.length === 3, 'n=' + tc.length);
  ck('IB-371: top is bondhu 3 calls missed1 video1 sec900',
    tc[0].name === 'বন্ধু' && tc[0].calls === 3 && tc[0].missed === 1 && tc[0].video === 1 && tc[0].seconds === 900);
  ck('IB-371: second is ma 2 calls sec3725', tc[1].name === 'মা' && tc[1].calls === 2 && tc[1].seconds === 3725);
  ck('IB-371: name-only entry grouped', tc[2].name === 'ভাই' && tc[2].calls === 1);
  ck('IB-371: limit respected', w.__v783.topCallers(1).length === 1);
  ck('IB-371: settings card built + top shown', !!$('topCallersCard783')
    && $('topCallersNow783').textContent.indexOf('বন্ধু') >= 0);
  $('topCallersBtn783').click(); await sleep(100);
  ck('IB-371: modal lists 3 rows', !!$('topCallersModal783')
    && w.document.querySelectorAll('#topCallersModal783 .topCallerRow783').length === 3);
  ck('IB-371: modal honest device-only', $('topCallersModal783').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#topCallersModal783 [data-close783]').click();
  ck('IB-371: modal closes', !$('topCallersModal783'));

  /* IB-372 */
  let sh = w.__v783.statusHistory(now);
  ck('IB-372: all 3 statuses in history', sh.length === 3, 'n=' + sh.length);
  ck('IB-372: newest first + active flags',
    sh[0].text === 'আজকের স্ট্যাটাস' && sh[0].active === true
    && sh[1].kind === 'voice' && sh[1].active === true
    && sh[2].kind === 'image' && sh[2].active === false);
  ck('IB-372: settings card built + counts shown', !!$('statusHistoryCard783')
    && $('statusHistoryNow783').textContent.indexOf('৩টি') >= 0, $('statusHistoryNow783').textContent);
  $('statusHistoryBtn783').click(); await sleep(100);
  ck('IB-372: modal lists 3 rows with active+expired labels', !!$('statusHistoryModal783')
    && w.document.querySelectorAll('#statusHistoryModal783 .statusHistRow783').length === 3
    && $('statusHistoryModal783').textContent.indexOf('চলমান') >= 0
    && $('statusHistoryModal783').textContent.indexOf('মেয়াদ শেষ') >= 0);
  ck('IB-372: modal honest device-only', $('statusHistoryModal783').textContent.indexOf('এই ডিভাইসে') >= 0);
  w.document.querySelector('#statusHistoryModal783 [data-delstatus783]').click(); await sleep(100);
  ck('IB-372: delete removes one and re-renders', w.__v783.statusHistory(now).length === 2
    && w.document.querySelectorAll('#statusHistoryModal783 .statusHistRow783').length === 2);
  w.document.querySelector('#statusHistoryModal783 [data-close783]').click();
  ck('IB-372: modal closes', !$('statusHistoryModal783'));

  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(x => x.indexOf('PASS') === 0).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
