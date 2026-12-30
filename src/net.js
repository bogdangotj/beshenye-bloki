import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, set, onValue, onDisconnect, remove, push, update, query, limitToLast, orderByChild } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';

let app = null, db = null, myId = null, myRef = null, unsub = null, cb = null;
let chatCb = null, tpReqCb = null, reportCb = null;
let lastRemotes = [];
const STALE = 15000;
let chatUnsub = null, tpUnsub = null, reportUnsub = null;

export function init(name) {
  if (db) return myId;
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  myId = localStorage.getItem('bb_net_id');
  if (!myId) { myId = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('bb_net_id', myId); }
  myRef = ref(db, 'players/' + myId);
  onDisconnect(myRef).remove();
  set(myRef, { name: name || 'Игрок', x: 0.5, y: 0.5, dir: 0, t: Date.now() });
  const allRef = ref(db, 'players');
  unsub = onValue(allRef, (snap) => {
    const val = snap.val() || {};
    const now = Date.now();
    const remotes = [];
    for (const [id, p] of Object.entries(val)) {
      if (id === myId || !p) continue;
      if (now - (p.t || 0) > STALE) continue;
      remotes.push({ id, name: p.name || 'Игрок', x: +p.x, y: +p.y, dir: p.dir || 0 });
    }
    lastRemotes = remotes;
    if (cb) cb(remotes);
  });

  // чат
  const chatRef = query(ref(db, 'chat'), orderByChild('t'), limitToLast(50));
  chatUnsub = onValue(chatRef, snap => {
    const val = snap.val() || {};
    const msgs = Object.values(val).sort((a,b) => (a.t||0)-(b.t||0));
    if (chatCb) chatCb(msgs);
  });

  // входящие запросы на телепорт
  tpUnsub = onValue(ref(db, 'tpRequests/' + myId), snap => {
    const val = snap.val() || {};
    const pending = Object.entries(val).filter(([,v]) => v && v.status === 'pending').map(([k,v]) => ({ reqId: k, ...v }));
    if (tpReqCb) tpReqCb(pending);
  });

  // репорты (для админов слушаем все)
  reportUnsub = onValue(ref(db, 'reports'), snap => {
    const val = snap.val() || {};
    const list = Object.values(val).sort((a,b) => (b.t||0)-(a.t||0)).slice(0, 50);
    if (reportCb) reportCb(list);
  });

  return myId;
}

export function onRemote(fn) { cb = fn; }
export function onChat(fn) { chatCb = fn; }
export function onTpRequest(fn) { tpReqCb = fn; }
export function onReports(fn) { reportCb = fn; }

export function sendState(x, y, dir, name) {
  if (!myRef) return;
  set(myRef, { name: name || 'Игрок', x: +x.toFixed(3), y: +y.toFixed(3), dir: dir || 0, t: Date.now() });
}

export function chatSend(name, text) {
  if (!db) return;
  push(ref(db, 'chat'), { name: name || 'Игрок', text: String(text).slice(0, 200), t: Date.now(), id: myId });
}

export function getRemotes() { return lastRemotes; }

export function requestTp(targetName) {
  if (!db) return Promise.resolve({ ok: false, msg: 'Нет сети' });
  const rp = lastRemotes.find(p => p.name.toLowerCase() === String(targetName).toLowerCase());
  if (!rp) return Promise.resolve({ ok: false, msg: 'Игрок не в сети' });
  const reqId = Math.random().toString(36).slice(2);
  set(ref(db, 'tpRequests/' + rp.id + '/' + reqId), {
    fromId: myId,
    fromName: (window.__bb && window.__bb.game && window.__bb.game.p) ? window.__bb.game.p.name : 'Игрок',
    t: Date.now(),
    status: 'pending',
  });
  return Promise.resolve({ ok: true, msg: 'Запрос отправлен ' + rp.name, reqId, targetId: rp.id });
}

export function respondTp(targetId, reqId, accept, x, y) {
  if (!db) return;
  const updates = { status: accept ? 'accepted' : 'denied' };
  if (accept) { updates.x = +x; updates.y = +y; }
  update(ref(db, 'tpRequests/' + targetId + '/' + reqId), updates);
}

export function listenTpResult(targetId, reqId, cb) {
  if (!db) return;
  const r = ref(db, 'tpRequests/' + targetId + '/' + reqId);
  const unsub = onValue(r, snap => {
    const v = snap.val();
    if (!v) return;
    if (v.status === 'accepted') { cb({ ok: true, x: v.x, y: v.y }); remove(r); unsub(); }
    else if (v.status === 'denied') { cb({ ok: false, msg: 'Отклонено' }); remove(r); unsub(); }
  });
}

export function reportCheater(reporter, target) {
  if (!db) return;
  push(ref(db, 'reports'), { reporter, target, t: Date.now() });
}

export function clearReports() {
  if (!db) return;
  remove(ref(db, 'reports'));
}

export function stop() {
  if (myRef) remove(myRef);
  myRef = null; db = null; app = null;
  if (unsub) { unsub(); unsub = null; }
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  if (tpUnsub) { tpUnsub(); tpUnsub = null; }
  if (reportUnsub) { reportUnsub(); reportUnsub = null; }
}
