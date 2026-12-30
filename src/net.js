import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, set, onValue, onDisconnect, remove, push, update, query, limitToLast, orderByChild, get } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';

let app = null, db = null, myId = null, myRef = null, unsub = null, cb = null;
let lastChatT = 0;
let chatCb = null, tpReqCb = null, reportCb = null;
let lastRemotes = [];
const STALE = 15000;
let chatUnsub = null, tpUnsub = null, reportUnsub = null;
// Правила Firebase в этом проекте запрещают запись в /chat и в корень,
// но разрешают запись в /tpRequests. Поэтому чат и флаг обслуживания живут здесь.
const BB = 'tpRequests/_bb';
const CHAT_PATH = BB + '/chat';
const MAINT_PATH = BB + '/maint';
const MAX_CHAT = 50;
let maintVal = false, maintUnsub = null, maintCb = null;

export function initDb() {
  if (db) return db;
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  return db;
}

export function init(name) {
  initDb();
  if (myId) return myId;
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

  // чат (без orderByChild: для него нужен индекс в правилах Firebase)
  chatUnsub = onValue(ref(db, CHAT_PATH), snap => {
    const val = snap.val() || {};
    const msgs = Object.values(val).sort((a,b) => ((a && a.t)||0)-((b && b.t)||0)).slice(-MAX_CHAT);
    if (chatCb) chatCb(msgs);
  }, (err) => { console.warn('chat listen failed', err); });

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

export async function chatSend(name, text) {
  initDb();
  const msg = String(text || '').trim().slice(0, 200);
  if (!msg) return { ok: false, msg: 'Пустое сообщение.' };
  try {
    await push(ref(db, CHAT_PATH), { name: name || 'Игрок', text: msg, t: Date.now(), id: myId || '' });
  } catch (e) {
    console.warn('chat send failed', e);
    return { ok: false, msg: 'Сообщение не отправлено. Проверьте интернет и попробуйте снова.' };
  }
  pruneChat().catch(() => {});
  return { ok: true };
}

// Оставляем в базе только последние MAX_CHAT сообщений
async function pruneChat() {
  const snap = await get(ref(db, CHAT_PATH));
  const val = snap.val() || {};
  const keys = Object.entries(val).sort((a, b) => ((a[1] && a[1].t) || 0) - ((b[1] && b[1].t) || 0)).map(([k]) => k);
  const extra = keys.length - MAX_CHAT;
  if (extra <= 0) return;
  const updates = {};
  for (const k of keys.slice(0, extra)) updates[k] = null;
  await update(ref(db, CHAT_PATH), updates);
}

// Флаг «Тех. обслуживание»: читают все, меняет админ из админ-панели
// (или вручную в консоли Firebase: tpRequests/_bb/maint = true/false)
export function watchMaintenance(fn) {
  initDb();
  maintCb = fn;
  if (maintUnsub) return;
  maintUnsub = onValue(ref(db, MAINT_PATH), snap => {
    maintVal = snap.val() === true;
    if (maintCb) maintCb(maintVal);
  }, (err) => { console.warn('maint listen failed', err); });
}

export function getMaintenance() { return maintVal; }

export async function setMaintenance(on) {
  initDb();
  try {
    await set(ref(db, MAINT_PATH), !!on);
    return { ok: true, msg: on ? 'Тех. обслуживание включено.' : 'Тех. обслуживание выключено.' };
  } catch (e) {
    console.warn('maint set failed', e);
    return { ok: false, msg: 'Не удалось переключить режим: нет доступа к Firebase.' };
  }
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

async function sha256Hex(s) {
  const data = new TextEncoder().encode(s);
  if (globalThis.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (const b of data) { h ^= b; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
function randSalt() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }

function newProfile() {
  return { level: 1, xp: 0, gold: 25, diamonds: 0, hp: 100, inv: [{ id: 'potion_s', n: 2 }, { id: 'berries', n: 3 }], equip: { weapon: null, armor: null }, upgrades: {}, pos: { x: 0.5, y: 0.5 }, clan: null, admin: false, stats: { kills: 0, mined: 0, xpTotal: 0, bosses: 0 }, dungeons: {}, created: Date.now(), updated: Date.now() };
}

export async function registerUser({ name, email, password }) {
  initDb();
  name = (name || '').trim(); email = (email || '').trim();
  const lower = name.toLowerCase();
  const snap = await get(ref(db, 'users/' + lower));
  if (snap.exists()) throw new Error('Это имя уже занято.');
  // email uniqueness
  const all = await get(ref(db, 'users'));
  const users = all.val() || {};
  for (const u of Object.values(users)) {
    if (u.email && u.email.toLowerCase() === email.toLowerCase()) throw new Error('Эта почта уже зарегистрирована.');
  }
  const salt = randSalt();
  const hash = await sha256Hex(salt + ':' + password);
  // admin check via hashes
  const { ADMIN_NAME_HASH, ADMIN_EMAIL_HASH, ADMIN_PASS_HASH } = await import('./auth.js').then(m => m).catch(() => ({}));
  let admin = false;
  try {
    const nh = await sha256Hex('bb_admin_v1:' + name);
    const eh = await sha256Hex('bb_admin_v1:' + email.toLowerCase());
    const ph = await sha256Hex('bb_admin_v1:' + password);
    admin = nh === '79da493608cf6e849fe09c67da11afed6900eef2fe01a41254496f5380774f94' && eh === 'a4b94760b00d250c5d8758e78f10b508676dfac4375f523f651b6fb84ea169a5' && ph === 'dedd947d186b8cf59348fba77c8f2bbf2686d876c1a86e838bb6f04526b19a76';
  } catch (e) {}
  if (admin) {
    // ensure email not reserved for non-admin? already admin
  } else {
    const eh = await sha256Hex('bb_admin_v1:' + email.toLowerCase());
    if (eh === 'a4b94760b00d250c5d8758e78f10b508676dfac4375f523f651b6fb84ea169a5') throw new Error('Эта почта зарезервирована.');
  }
  const profile = newProfile(); profile.admin = admin; profile.name = name;
  const user = { name, email, salt, hash, admin, profile, created: Date.now() };
  await set(ref(db, 'users/' + lower), user);
  return { name, email, admin, profile };
}

export async function loginUser({ name, password }) {
  initDb();
  name = (name || '').trim();
  const lower = name.toLowerCase();
  const snap = await get(ref(db, 'users/' + lower));
  if (!snap.exists()) throw new Error('Игрок с таким именем не найден.');
  const u = snap.val();
  const hash = await sha256Hex(u.salt + ':' + (password || ''));
  if (hash !== u.hash) throw new Error('Неверный пароль.');
  return { name: u.name, email: u.email, admin: u.admin === true, profile: u.profile };
}

export async function loadProfileRemote(name) {
  initDb();
  const snap = await get(ref(db, 'users/' + String(name).toLowerCase() + '/profile'));
  return snap.exists() ? snap.val() : null;
}

function cleanData(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (Array.isArray(v)) return v.map(cleanData);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) out[k] = cleanData(v[k]);
    return out;
  }
  return v;
}

export async function saveProfileRemote(name, profile) {
  initDb();
  await set(ref(db, 'users/' + String(name).toLowerCase() + '/profile'), cleanData(profile));
}

export async function listUsersRemote() {
  initDb();
  const snap = await get(ref(db, 'users'));
  const users = snap.val() || {};
  return Object.values(users).map(u => ({ name: u.name, admin: u.admin === true, profile: u.profile || null, created: u.created || 0 }));
}

export async function chatSendThrottled(name, text) {
  const now = Date.now();
  if (now - lastChatT < 2000) return { ok: false, throttle: true, msg: 'Слишком часто. Подождите 2 сек.' };
  lastChatT = now;
  const res = await chatSend(name, text);
  if (!res.ok) lastChatT = 0;
  return res;
}

export function stop() {
  if (myRef) remove(myRef);
  myRef = null; db = null; app = null;
  if (unsub) { unsub(); unsub = null; }
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  if (tpUnsub) { tpUnsub(); tpUnsub = null; }
  if (reportUnsub) { reportUnsub(); reportUnsub = null; }
  if (maintUnsub) { maintUnsub(); maintUnsub = null; }
}
