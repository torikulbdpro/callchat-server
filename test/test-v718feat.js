/* v7.18 checks (NEXT_VERSION_SCOPE IB-58 + IB-59 + IB-60):
 *  IB-58: কল শেষে ১–৫ তারা রেটিং + খারাপ হলে কারণ — v7.10-এর শিটে তারা-সারি
 *         যোগ হয়েছে (৪–৫★ ভালো, ৩★ মাঝারি, ১–২★ হলে কারণের চিপ + সেভ বোতাম);
 *         পুরনো ৩-বোতাম (ভালো/মাঝারি/খারাপ) আগের মতোই চলে, badStreak অপরিবর্তিত।
 *  IB-59: নির্ধারিত মেসেজ — 📋 শিডিউল তালিকা বোতাম + তালিকা দেখা/বাতিল; বন্ধু
 *         অফলাইনে (কানেকশন নেই) থাকলে মেসেজ পেন্ডিং থাকে, হারায় না; ডেমো
 *         বন্ধুর ক্ষেত্রে ডেমো উত্তর দেয়।
 *  IB-60: আসল পড়ার রসিদ — P2P read-ack; চ্যাট খুললে/মেসেজ পড়লে ack যায়,
 *         নিজের মেসেজে ✓✓ নীল হয় + "পড়া হয়েছে সময়" দেখায় (১–১ চ্যাট)।
 * Run: node test-v718feat.js  (from ~/workspace/qa-tools)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(process.env.HOME, 'workspace/qa-tools/node_modules/jsdom'));
const html = fs.readFileSync(process.env.CC_INDEX || path.join(process.env.HOME, 'workspace/callchat-mvp/index.html'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const ck = (n, ok, extra) => { results.push((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' - ' + extra : '')); if (!ok) process.exitCode = 1; };

function makeDom(opts) {
  opts = opts || {};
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
        if (u.indexOf('/api/config') >= 0) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ version: '7.19', transcribe: true, aiChat: true, emailService: true, numbersEnabled: true, apkLatest: '1.9' }) });
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null), text: () => Promise.resolve(''), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
      };
      w.AudioContext = class FakeAC {
        constructor() { this.state = 'running'; }
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 512, getByteTimeDomainData(arr) { for (let i = 0; i < arr.length; i++) arr[i] = 128; } }; }
        close() { this.state = 'closed'; }
      };
      try {
        Object.defineProperty(w.navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }, configurable: true });
      } catch (e) { w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [], getAudioTracks: () => [{ enabled: true, stop() {} }], getVideoTracks: () => [{ enabled: true, stop() {} }] }) }; }
    }
  });
  return { dom, w: dom.window, errors };
}

(async () => {
  const A = makeDom({});
  const w = A.w, $ = id => w.document.getElementById(id);
  await sleep(400);
  $('nameInput').value = 'টেস্ট'; $('userInput').value = '@Test_User1'; $('phoneInput').value = '01712345678'; $('startBtn').click(); await sleep(400);
  ck('onboard done', $('onboard').style.display === 'none');
  ck('v718 hooks exposed', !!w.__v718 && w.__v718.version === '7.18');
  ck('fallback web version bumped to 7.19', w.__v76 && w.__v76.WEB_VER === '7.19', String(w.__v76 && w.__v76.WEB_VER));
  ck('v77feat WEB_VER bumped to 7.19', w.__v77feat && w.__v77feat.WEB_VER === '7.19', String(w.__v77feat && w.__v77feat.WEB_VER));
  ck('v78reels version bumped to 7.19', !!(w.__v78reels && w.__v78reels.version === '7.19'));
  ck('v717 hooks still intact', !!w.__v717 && w.__v717.version === '7.17');
  ck('WHATS_NEW77 mentions v7.18 features (source)', /WHATS_NEW77='[^']*তারা রেটিং[^']*নির্ধারিত মেসেজ[^']*পড়ার রসিদ/.test(html));

  /* ================= IB-58: ১–৫ তারা রেটিং + কারণ ================= */
  w.eval(`localStorage.removeItem('callQuality710');`);
  w.__v710.showQuality(); await sleep(150);
  ck('IB-58: quality sheet shows 5 stars + 3 old choices + honest label',
    !!$('qSheet710') && w.document.querySelectorAll('#qSheet710 [data-star718]').length === 5
    && w.document.querySelectorAll('#qSheet710 [data-q710]').length === 3
    && $('qSheet710').textContent.indexOf('কাউকে পাঠানো হয় না') >= 0
    && $('qSheet710').textContent.indexOf('উত্তর না দিলেও চলবে') >= 0,
    $('qSheet710') ? ('stars=' + w.document.querySelectorAll('#qSheet710 [data-star718]').length) : 'no sheet');
  ck('IB-58: reason chips hidden until a low star is picked',
    !!$('qReason718') && $('qReason718').style.display === 'none' && w.document.querySelectorAll('#qSheet710 [data-reason718]').length === 4);
  const n58a = w.__v710.loadQuality().length;
  w.document.querySelector('#qSheet710 [data-star718="5"]').click(); await sleep(150);
  ck('IB-58: tapping 5 stars saves good + stars and closes the sheet',
    !w.document.getElementById('qSheet710') && w.__v710.loadQuality().length === n58a + 1
    && w.__v710.loadQuality()[0].rating === 'good' && w.__v710.loadQuality()[0].stars === 5,
    JSON.stringify(w.__v710.loadQuality()[0]));
  w.__v710.showQuality(); await sleep(150);
  w.document.querySelector('#qSheet710 [data-star718="2"]').click(); await sleep(150);
  ck('IB-58: tapping 2 stars shows the reason chips + save button, sheet stays open',
    !!$('qSheet710') && $('qReason718').style.display !== 'none' && $('qSave718').style.display !== 'none');
  const reasonBtn = [...w.document.querySelectorAll('#qSheet710 [data-reason718]')].find(b => b.textContent.indexOf('শব্দ ভাঙছিল') >= 0);
  if (reasonBtn) reasonBtn.click(); await sleep(100);
  const n58b = w.__v710.loadQuality().length;
  $('qSave718').click(); await sleep(150);
  ck('IB-58: low stars + reason saves bad + stars + reason',
    !w.document.getElementById('qSheet710') && w.__v710.loadQuality().length === n58b + 1
    && w.__v710.loadQuality()[0].rating === 'bad' && w.__v710.loadQuality()[0].stars === 2
    && w.__v710.loadQuality()[0].reason === 'শব্দ ভাঙছিল',
    JSON.stringify(w.__v710.loadQuality()[0]));
  w.__v710.showQuality(); await sleep(150);
  const n58c = w.__v710.loadQuality().length;
  w.document.querySelector('#qSheet710 [data-q710="bad"]').click(); await sleep(150);
  ck('IB-58: old 3-choice button still saves without stars',
    !w.document.getElementById('qSheet710') && w.__v710.loadQuality().length === n58c + 1
    && w.__v710.loadQuality()[0].rating === 'bad' && !w.__v710.loadQuality()[0].stars,
    JSON.stringify(w.__v710.loadQuality()[0]));
  w.__v710.showQuality(); await sleep(150);
  const n58d = w.__v710.loadQuality().length;
  $('qSkip710').click(); await sleep(150);
  ck('IB-58: skip closes without saving', !w.document.getElementById('qSheet710') && w.__v710.loadQuality().length === n58d);
  w.eval(`localStorage.removeItem('callQuality710');`);
  w.__v710.saveQuality('bad'); w.__v710.saveQuality('bad');
  ck('IB-58: bad streak still works on the mapped rating', w.__v710.badStreak() === true);
  w.__v710.saveQuality('good'); w.__v710.saveQuality('good'); w.__v710.saveQuality('good');
  ck('IB-58: three good clears the streak', w.__v710.badStreak() === false);
  w.eval(`localStorage.removeItem('callQuality710'); callCtx={kind:'single',title:'রাফি',video:false,peers:{}}; callSecs=15; document.getElementById('callScr').classList.add('open'); endCallUI();`);
  await sleep(700);
  ck('IB-58: ending a 15s call still opens the rating sheet', !!$('qSheet710'));
  if ($('qSkip710')) $('qSkip710').click(); await sleep(100);

  /* ================= IB-59: নির্ধারিত মেসেজ — তালিকা/বাতিল + রিট্রাই ================= */
  w.eval(`upsertContact({key:'u:karim',name:'করিম',username:'karim',real:true},false);`);
  await sleep(150);
  ck('IB-59: schedule list button exists in the chat tools bar', !!$('schedListBtn718'));
  // demo contact: scheduled message is delivered and the demo replies
  const demoBefore = (w.eval(`S.chats['demo:rafi']`) || []).length;
  w.eval(`S.sched.push({id:'s718demo',key:'demo:rafi',gid:null,text:'শিডিউল থেকে হ্যালো',at:Date.now()-1000,done:false}); save();`);
  w.eval(`__v718.deliverSched(S.sched[S.sched.length-1]);`);
  await sleep(100);
  const demoChat1 = w.eval(`S.chats['demo:rafi']`) || [];
  ck('IB-59: scheduled message to a demo contact is delivered',
    demoChat1.length === demoBefore + 1 && demoChat1[demoChat1.length - 1].text === 'শিডিউল থেকে হ্যালো'
    && w.eval(`S.sched`).find(x => x.id === 's718demo').done === true, JSON.stringify(demoChat1.map(m => m.text)));
  await sleep(3000);
  const demoChat2 = w.eval(`S.chats['demo:rafi']`) || [];
  ck('IB-59: demo contact replies to the scheduled message', demoChat2.length >= demoBefore + 2 && demoChat2[demoChat2.length - 1].from === 'them', JSON.stringify(demoChat2.map(m => m.from + ':' + m.text)));
  // real contact with NO connection: stays pending, nothing in the chat.
  // (PeerJS peer exists in jsdom, so getConn would dial out — force the
  // no-peer state the way a truly offline client sees it.)
  w.eval(`peerReady=false;`);
  ck('IB-59: no connection to the real contact yet', w.eval(`getConn('u:karim')`) === null);
  w.eval(`S.sched.push({id:'s718off',key:'u:karim',gid:null,text:'অফলাইন বন্ধুর মেসেজ',at:Date.now()-1000,done:false}); save();`);
  w.eval(`__v718.deliverSched(S.sched.find(x=>x.id==='s718off'));`);
  await sleep(100);
  ck('IB-59: offline scheduled message stays pending and is not shown as sent',
    w.eval(`S.sched`).find(x => x.id === 's718off').done === false
    && !(w.eval(`S.chats['u:karim']`) || []).some(m => m.text === 'অফলাইন বন্ধুর মেসেজ'));
  // now give it a fake open connection: delivery succeeds and the payload goes out
  w.eval(`peerReady=true; conns['u:karim']={open:true,send:function(p){ (window.__sent718=window.__sent718||[]).push(p); }};`);
  w.eval(`__v718.deliverSched(S.sched.find(x=>x.id==='s718off'));`);
  await sleep(100);
  ck('IB-59: pending message goes out once the connection exists',
    w.eval(`S.sched`).find(x => x.id === 's718off').done === true
    && (w.eval(`S.chats['u:karim']`) || []).some(m => m.text === 'অফলাইন বন্ধুর মেসেজ')
    && (w.eval(`window.__sent718`) || []).some(p => p.type === 'msg' && p.text === 'অফলাইন বন্ধুর মেসেজ'),
    JSON.stringify(w.eval(`window.__sent718`)));
  // list UI: pending item for this chat, cancel removes it
  w.eval(`S.sched.push({id:'s718list',key:'u:karim',gid:null,text:'পরে পাঠাবো — বাতিল টেস্ট',at:Date.now()+3600000,done:false}); save();`);
  w.eval(`openChat('u:karim');`); await sleep(200);
  ck('IB-59: pending list for this chat has 1 item', w.eval(`__v718.pendSched('u:karim').length`) === 1);
  $('schedListBtn718').click(); await sleep(200);
  ck('IB-59: schedule list sheet opens with the pending text + honest note',
    !!$('schedSheet718') && $('schedSheet718').textContent.indexOf('পরে পাঠাবো — বাতিল টেস্ট') >= 0
    && $('schedSheet718').textContent.indexOf('অ্যাপ বন্ধ থাকলে') >= 0);
  const cancelBtn = w.document.querySelector('#schedSheet718 [data-cancel718="s718list"]');
  if (cancelBtn) cancelBtn.click(); await sleep(200);
  ck('IB-59: cancelling from the list removes the item and closes the sheet',
    !w.document.getElementById('schedSheet718') && !w.eval(`S.sched`).some(x => x.id === 's718list'));
  ck('IB-59: cancelling an unknown id returns false', w.eval(`__v718.cancelSched('no-such-id')`) === false);

  /* ================= IB-60: আসল পড়ার রসিদ ================= */
  // spy on sendTo to observe outgoing read-acks
  w.eval(`window.__sent718=[]; var __st718=sendTo; sendTo=function(k,p){ window.__sent718.push({k:k,p:p}); return __st718(k,p); };`);
  // seed an unread incoming message, then open the chat: an ack must go out
  const karimTs = Date.now();
  w.eval(`S.chats['u:karim']=(S.chats['u:karim']||[]).concat([{from:'them',kind:'text',text:'করিমের মেসেজ',ts:${karimTs}}]); save();`);
  w.eval(`openChat('u:karim');`); await sleep(200);
  const ackOpen = (w.eval(`window.__sent718`) || []).find(x => x.p && x.p.type === 'read-ack');
  ck('IB-60: opening a chat sends a read-ack for the unread message',
    !!ackOpen && ackOpen.k === 'u:karim' && ackOpen.p.ids.indexOf(karimTs) >= 0, JSON.stringify(ackOpen));
  ck('IB-60: group chats never get a read-ack', w.eval(`__v718.sendReadAck('grp:x')`) === undefined
    && !(w.eval(`window.__sent718`) || []).some(x => x.k === 'grp:x'));
  // my message + peer ack -> blue ticks + read time
  w.eval(`sendMsg('text','আমার মেসেজ — পড়ার রসিদ টেস্ট');`); await sleep(200);
  const myTs = (w.eval(`S.chats['u:karim']`) || []).filter(m => m.from === 'me').slice(-1)[0].ts;
  ck('IB-60: my message starts unread (grey ticks)', (w.eval(`S.chats['u:karim']`) || []).filter(m => m.from === 'me').slice(-1)[0].read718 !== true);
  w.eval(`handleData('u:karim',{type:'read-ack',ids:[${myTs}],from:{key:'u:karim',name:'করিম',username:'karim'}});`); await sleep(200);
  const myMsg = (w.eval(`S.chats['u:karim']`) || []).filter(m => m.from === 'me').slice(-1)[0];
  ck('IB-60: incoming read-ack marks my message read', !!myMsg && myMsg.read718 === true && !!myMsg.readTs718);
  const meNodes60 = w.document.querySelectorAll('#msgs .msg.me');
  const mtHtml = meNodes60.length ? meNodes60[meNodes60.length - 1].querySelector('.mt') : null;
  ck('IB-60: read message renders blue ticks + read time',
    !!mtHtml && mtHtml.innerHTML.indexOf('#1e88e5') >= 0 && mtHtml.textContent.indexOf('পড়া হয়েছে') >= 0,
    mtHtml ? mtHtml.innerHTML : 'no .mt');
  // receiving a message while the chat is open sends an ack for it
  w.eval(`window.__sent718=[];`);
  const inTs = Date.now() + 5;
  w.eval(`handleData('u:karim',{type:'msg',kind:'text',text:'আরেকটা মেসেজ',ts:${inTs},from:{key:'u:karim',name:'করিম',username:'karim'}});`); await sleep(200);
  const ackIn = (w.eval(`window.__sent718`) || []).find(x => x.p && x.p.type === 'read-ack');
  ck('IB-60: receiving a message in the open chat sends its ack',
    !!ackIn && ackIn.p.ids.indexOf(inTs) >= 0, JSON.stringify(ackIn));
  ck('IB-60: malformed read-ack is ignored safely', w.eval(`(function(){ try{ __v718.onReadAck('u:karim',null); __v718.onReadAck('u:karim',{ids:'no'}); return true; }catch(e){ return false; } })()`) === true);
  // demo simulation: my message to the demo contact turns blue after the demo replies
  w.eval(`openChat('demo:rafi');`); await sleep(200);
  w.eval(`sendMsg('text','ডেমো পড়ার রসিদ টেস্ট');`); await sleep(200);
  await sleep(5000);
  const demoMine = (w.eval(`S.chats['demo:rafi']`) || []).filter(m => m.from === 'me' && m.text === 'ডেমো পড়ার রসিদ টেস্ট');
  const demoMeNodes = w.document.querySelectorAll('#msgs .msg.me');
  const demoMt = demoMeNodes.length ? demoMeNodes[demoMeNodes.length - 1].querySelector('.mt') : null;
  ck('IB-60: demo reply marks my earlier message read (blue ticks)',
    demoMine.length === 1 && demoMine[0].read718 === true
    && !!demoMt && demoMt.innerHTML.indexOf('#1e88e5') >= 0,
    JSON.stringify(demoMine.map(m => ({ t: m.text, r: !!m.read718 }))) + ' | ' + (demoMt ? demoMt.innerHTML : 'no .mt'));

  /* ================= no jsdom errors ================= */
  ck('no jsdom errors', A.errors.length === 0, A.errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(results.filter(r => r.startsWith('PASS')).length + '/' + results.length + ' checks passed');
  process.exit(process.exitCode || 0);
})().catch(e => { console.error('SUITE ERROR', e); process.exit(1); });
