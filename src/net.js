import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, set, onValue, onDisconnect, remove, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';

let app = null, db = null, myId = null, myRef = null, unsub = null, cb = null;
const STALE = 15000;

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
    if (cb) cb(remotes);
  });
  return myId;
}

export function onRemote(fn) { cb = fn; }

export function sendState(x, y, dir, name) {
  if (!myRef) return;
  set(myRef, { name: name || 'Игрок', x: +x.toFixed(3), y: +y.toFixed(3), dir: dir || 0, t: Date.now() });
}

export function stop() {
  if (myRef) remove(myRef);
  myRef = null; db = null; app = null;
  if (unsub) { unsub(); unsub = null; }
}
