import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, set, onValue, onDisconnect, remove, push, update, query, limitToLast, orderByChild, get } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { firebaseConfig } from './firebase-config.js';

const ROOT = 'DatabaseV2';
let app = null, db = null, auth = null, myId = null, myRef = null, unsub = null, cb = null;
let sessionPassword = null;
let lastChatT = 0;
let chatCb = null, tpReqCb = null, reportCb = null;
let lastRemotes = [];
const STALE = 15000;
let chatUnsub = null, tpUnsub = null, reportUnsub = null;
// Правила Firebase в этом проекте запрещают запись в /chat и в корень,
// но разрешают запись в /tpRequests. Поэтому чат и флаг обслуживания живут здесь.
const CHAT_PATH = ROOT + '/chat';
const MAINT_PATH = ROOT + '/maintenance';
const MAX_CHAT = 50;
let maintVal = false, maintUnsub = null, maintCb = null;
// Общий мир и рынок тоже живут под разрешённым путём /tpRequests
const WORLD = ROOT + '/world';
const MARKET = ROOT + '/market';
const PM_PATH = ROOT + '/pm';
let myState = { name: 'Игрок', x: 0.5, y: 0.5, dir: 0, d: 0, w: '', a: '' };
let pmUnsub = null, whisperCb = null;
let lastPlayers = [];
let worldEnemiesCb = null, worldHitCb = null, worldRewardCb = null, worldHurtCb = null;
let wEnemiesUnsub = null, wHitsUnsub = null, wRewardsUnsub = null, wHurtsUnsub = null;
let marketCb = null, marketSoldCb = null, marketStalls = {};
let marketUnsub = null, marketSoldUnsub = null;
// Арена: очередь на бой, активный матч, бойцы и удары
const ARENA = ROOT + '/arena';
let arenaQueueCb = null, arenaMatchCb = null;
let arenaQueueUnsub = null, arenaActiveUnsub = null, arenaMatchUnsub = null, arenaWatchId = null;

export function initDb() {
  if (db) return db;
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  return db;
}

function initAuth() {
  initDb();
  if (!auth) auth = getAuth(app);
  return auth;
}

export function init(name) {
  initDb();
  if (myId) return myId;
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  myId = localStorage.getItem('bb_net_id');
  if (!myId) { myId = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('bb_net_id', myId); }
  myRef = ref(db, ROOT + '/players/' + myId);
  myState = { name: name || 'Игрок', x: 0.5, y: 0.5, dir: 0, d: 0, w: '', a: '' };
  onDisconnect(myRef).remove();
  set(myRef, { name: myState.name, x: 0.5, y: 0.5, dir: 0, d: 0, w: '', a: '', t: Date.now() });
  const allRef = ref(db, ROOT + '/players');
  unsub = onValue(allRef, (snap) => {
    const val = snap.val() || {};
    const now = Date.now();
    const remotes = [];
    const all = [];
    for (const [id, p] of Object.entries(val)) {
      if (!p) continue;
      if (now - (p.t || 0) > STALE) continue;
      const row = { id, name: p.name || 'Игрок', x: +p.x || 0, y: +p.y || 0, dir: p.dir || 0, d: p.d ? 1 : 0, w: p.w || null, a: p.a || null };
      all.push(row);
      if (id === myId) continue;
      if (row.d) continue; // игрок в подземелье — в мире его не видно
      remotes.push(row);
    }
    if (!all.some(p => p.id === myId)) all.push({ id: myId, name: myState.name, x: myState.x, y: myState.y, dir: myState.dir, d: myState.d, w: myState.w, a: myState.a });
    lastPlayers = all;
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
  tpUnsub = onValue(ref(db, ROOT + '/tpRequests/' + myId), snap => {
    const val = snap.val() || {};
    const pending = Object.entries(val).filter(([,v]) => v && v.status === 'pending').map(([k,v]) => ({ reqId: k, ...v }));
    if (tpReqCb) tpReqCb(pending);
  });

  // репорты (для админов слушаем все)
  reportUnsub = onValue(ref(db, ROOT + '/reports'), snap => {
    const val = snap.val() || {};
    const list = Object.values(val).sort((a,b) => (b.t||0)-(a.t||0)).slice(0, 50);
    if (reportCb) reportCb(list);
  });

  // общие враги: снимок от хоста, удары к хосту, награды и урон игрокам
  wEnemiesUnsub = onValue(ref(db, WORLD + '/enemies'), snap => {
    if (worldEnemiesCb) worldEnemiesCb(snap.val());
  }, (err) => { console.warn('world enemies listen failed', err); });
  wHitsUnsub = onValue(ref(db, WORLD + '/hits'), snap => {
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length && worldHitCb) worldHitCb(keys.map(k => ({ key: k, ...val[k] })));
  });
  wRewardsUnsub = onValue(ref(db, WORLD + '/rewards/' + myId), snap => {
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length && worldRewardCb) worldRewardCb(keys.map(k => ({ key: k, ...val[k] })));
  });
  wHurtsUnsub = onValue(ref(db, WORLD + '/hurts/' + myId), snap => {
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length && worldHurtCb) worldHurtCb(keys.map(k => ({ key: k, ...val[k] })));
  });

  // рынок: палатки игроков и sold-события для продавца
  marketUnsub = onValue(ref(db, MARKET + '/stalls'), snap => {
    const val = snap.val() || {};
    const now = Date.now();
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (!v) continue;
      if (now - (v.t || 0) > 12000) continue; // хозяин пропал
      out[k] = v;
    }
    marketStalls = out;
    if (marketCb) marketCb(out);
  }, (err) => { console.warn('market listen failed', err); });
  marketSoldUnsub = onValue(ref(db, MARKET + '/sold/' + myId), snap => {
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length && marketSoldCb) marketSoldCb(keys.map(k => ({ key: k, ...val[k] })));
  });

  // личные сообщения (/say)
  pmUnsub = onValue(ref(db, PM_PATH + '/' + myId), snap => {
    const val = snap.val() || {};
    const keys = Object.keys(val);
    if (keys.length && whisperCb) whisperCb(keys.map(k => ({ key: k, ...val[k] })));
  });

  // арена: очередь и активный матч
  arenaQueueUnsub = onValue(ref(db, ARENA + '/queue'), snap => {
    if (arenaQueueCb) arenaQueueCb(snap.val() || {});
  }, (err) => { console.warn('arena queue listen failed', err); });
  arenaActiveUnsub = onValue(ref(db, ARENA + '/active'), snap => {
    const id = snap.val();
    if (typeof id === 'string' && id) arenaWatchMatch(id);
    else {
      if (arenaMatchUnsub) { arenaMatchUnsub(); arenaMatchUnsub = null; }
      arenaWatchId = null;
      if (arenaMatchCb) arenaMatchCb(null);
    }
  }, (err) => { console.warn('arena active listen failed', err); });

  return myId;
}

export function onRemote(fn) { cb = fn; }
export function onChat(fn) { chatCb = fn; }
export function onTpRequest(fn) { tpReqCb = fn; }
export function onReports(fn) { reportCb = fn; }

export function sendState(x, y, dir, name, d, w, a) {
  myState = { name: name || myState.name || 'Игрок', x: +(+x).toFixed(3), y: +(+y).toFixed(3), dir: dir || 0, d: d ? 1 : 0, w: w || '', a: a || '' };
  if (!myRef) return;
  set(myRef, { name: myState.name, x: myState.x, y: myState.y, dir: myState.dir, d: myState.d, w: myState.w, a: myState.a, t: Date.now() });
}

// ---------- личные сообщения (/say) ----------
export function onWhisper(fn) { whisperCb = fn; }
export function sendWhisper(targetName, text) {
  initDb();
  if (!myId) return { ok: false, msg: 'Нет сети.' };
  const lower = String(targetName || '').trim().toLowerCase();
  if (!lower) return { ok: false, msg: 'Пиши: /say Ник сообщение' };
  const target = lastPlayers.find(p => p.id !== myId && p.name && String(p.name).toLowerCase() === lower);
  if (!target) return { ok: false, msg: 'Игрок ' + targetName + ' не в сети.' };
  const msg = String(text || '').trim().slice(0, 200);
  if (!msg) return { ok: false, msg: 'Пиши: /say Ник сообщение' };
  push(ref(db, PM_PATH + '/' + target.id), { from: myState.name || 'Игрок', text: msg, t: Date.now() }).catch(() => {});
  return { ok: true, msg: '', target: target.name };
}
export function clearWhispers(keys) {
  if (!db || !myId || !keys || !keys.length) return;
  const up = {}; for (const k of keys) up[k] = null;
  update(ref(db, PM_PATH + '/' + myId), up).catch(() => {});
}

export function getMyId() { return myId; }
export function getPlayers() { return lastPlayers; }

export function setSessionPassword(pw) { sessionPassword = pw ? String(pw) : null; }
export function getSessionPassword() {
  if (sessionPassword) return sessionPassword;
  try { return sessionStorage.getItem('bb_pw_v1') || null; } catch (e) { return null; }
}

function toB64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function fromB64(b64) { try { return Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch (e) { return new Uint8Array(0); } }

async function deriveKey(password, saltB64) {
  const enc = new TextEncoder();
  const salt = fromB64(saltB64);
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptProfile(profile, password) {
  password = password || getSessionPassword();
  if (!password || !profile || typeof profile !== 'object') return profile;
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltB64 = toB64(salt);
    const key = await deriveKey(password, saltB64);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(profile));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    return { __enc: true, v: 1, salt: saltB64, iv: toB64(iv), data: toB64(ct) };
  } catch (e) { console.warn('encrypt failed', e); return profile; }
}

export async function decryptProfile(blob, password) {
  password = password || getSessionPassword();
  if (!blob || typeof blob !== 'object' || !blob.__enc) return blob;
  if (!password) return null;
  try {
    const key = await deriveKey(password, blob.salt);
    const iv = fromB64(blob.iv);
    const ct = fromB64(blob.data);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { console.warn('decrypt failed', e); return null; }
}

// ---------- арена (PvP) ----------
function arenaWatchMatch(id) {
  if (arenaWatchId === id && arenaMatchUnsub) return;
  if (arenaMatchUnsub) { arenaMatchUnsub(); arenaMatchUnsub = null; }
  arenaWatchId = id;
  arenaMatchUnsub = onValue(ref(db, ARENA + '/matches/' + id), snap => {
    if (arenaMatchCb) arenaMatchCb(snap.val());
  }, (err) => { console.warn('arena match listen failed', err); });
}
export function onArenaQueue(fn) { arenaQueueCb = fn; }
export function onArenaMatch(fn) { arenaMatchCb = fn; }
export function arenaSetQueue(me) {
  if (!db || !myId) return;
  const r = ref(db, ARENA + '/queue/' + myId);
  onDisconnect(r).remove();
  set(r, { id: myId, name: (me && me.name) || 'Игрок', lvl: (me && me.lvl) || 1, t: Date.now() }).catch(() => {});
}
export function arenaClearQueue() {
  if (!db || !myId) return;
  const r = ref(db, ARENA + '/queue/' + myId);
  try { onDisconnect(r).cancel(); } catch (e) {}
  remove(r).catch(() => {});
}
export function arenaCreateMatch(matchId, a, b) {
  if (!db || !myId) return;
  const rd = ref(db, ARENA + '/matches/' + matchId);
  onDisconnect(rd).remove();
  update(rd, {
    a: { id: a.id, name: a.name || 'Игрок', lvl: a.lvl || 1 },
    b: { id: b.id, name: b.name || 'Игрок', lvl: b.lvl || 1 },
    t: Date.now(),
  }).catch(() => {});
  set(ref(db, ARENA + '/active'), matchId).catch(() => {});
  remove(ref(db, ARENA + '/queue')).catch(() => {});
}
export function arenaPublish(matchId, st) {
  if (!db || !myId || !matchId) return;
  const r = ref(db, ARENA + '/matches/' + matchId + '/p/' + myId);
  onDisconnect(r).remove();
  set(r, {
    name: st.name || 'Игрок', lvl: st.lvl || 1, x: +st.x || 0, y: +st.y || 0, dir: +st.dir || 0,
    hp: Math.max(0, Math.round(+st.hp || 0)), hpMax: Math.max(1, Math.round(+st.hpMax || 1)),
    w: st.w || '', a: st.a || '', atk: Math.max(0, Math.round(+st.atk || 0)), t: Date.now(),
  }).catch(() => {});
}
export function arenaRemoveMe(matchId) {
  if (!db || !myId || !matchId) return;
  const r = ref(db, ARENA + '/matches/' + matchId + '/p/' + myId);
  try { onDisconnect(r).cancel(); } catch (e) {}
  remove(r).catch(() => {});
}
export function arenaSendHit(matchId, hit) {
  if (!db || !myId || !matchId) return;
  push(ref(db, ARENA + '/matches/' + matchId + '/hits'), {
    to: hit.to || '', dmg: Math.max(1, Math.round(+hit.dmg || 1)), crit: hit.crit ? 1 : 0,
    from: hit.from || 'Игрок', t: Date.now(),
  }).catch(() => {});
}
export function arenaPushRound(matchId, round) {
  if (!db || !myId || !matchId) return;
  push(ref(db, ARENA + '/matches/' + matchId + '/rounds'), {
    winner: round.winner || '', loser: round.loser || '', t: Date.now(),
  }).catch(() => {});
}
export function arenaFinish(matchId, info) {
  if (!db || !myId || !matchId) return;
  update(ref(db, ARENA + '/matches/' + matchId), { done: 1, winnerId: (info && info.winnerId) || '', reward: Math.max(0, Math.round((info && info.reward) || 0)) }).catch(() => {});
}
export function arenaClearActive(matchId) {
  initDb();
  if (!db) return;
  get(ref(db, ARENA + '/active')).then(s => {
    if (s.val() === matchId) remove(ref(db, ARENA + '/active')).catch(() => {});
  }).catch(() => {});
}
export function arenaClearMatch(matchId) {
  if (!db || !matchId) return;
  remove(ref(db, ARENA + '/matches/' + matchId)).catch(() => {});
}

// ---------- общие враги мира ----------
export function onWorldEnemies(fn) { worldEnemiesCb = fn; }
export function publishWorldEnemies(list) {
  if (!db || !myId) return;
  set(ref(db, WORLD + '/enemies'), { h: myId, t: Date.now(), e: list }).catch(() => {});
}
export function onWorldHits(fn) { worldHitCb = fn; }
export function sendWorldHit(hit) {
  if (!db || !myId) return;
  push(ref(db, WORLD + '/hits'), { eid: String(hit.eid), dmg: Math.max(1, Math.round(+hit.dmg || 1)), crit: hit.crit ? 1 : 0, fromId: myId, fromName: hit.fromName || 'Игрок', t: Date.now() }).catch(() => {});
}
export function clearWorldHits(keys) {
  if (!db || !keys || !keys.length) return;
  const up = {}; for (const k of keys) up[k] = null;
  update(ref(db, WORLD + '/hits'), up).catch(() => {});
}
export function onWorldRewards(fn) { worldRewardCb = fn; }
export function sendWorldReward(toId, reward) {
  if (!db || !myId || !toId || toId === myId) return;
  push(ref(db, WORLD + '/rewards/' + toId), {
    gold: Math.max(0, Math.round(+reward.gold || 0)), xp: Math.max(0, Math.round(+reward.xp || 0)),
    drops: Array.isArray(reward.drops) ? reward.drops : [], kill: reward.kill ? 1 : 0, t: Date.now(),
  }).catch(() => {});
}
export function clearWorldRewards(keys) {
  if (!db || !myId || !keys || !keys.length) return;
  const up = {}; for (const k of keys) up[k] = null;
  update(ref(db, WORLD + '/rewards/' + myId), up).catch(() => {});
}
export function onWorldHurt(fn) { worldHurtCb = fn; }
export function sendWorldHurt(toId, dmg) {
  if (!db || !myId || !toId || toId === myId) return;
  push(ref(db, WORLD + '/hurts/' + toId), { dmg: Math.max(1, Math.round(+dmg || 1)), t: Date.now() }).catch(() => {});
}
export function clearWorldHurts(keys) {
  if (!db || !myId || !keys || !keys.length) return;
  const up = {}; for (const k of keys) up[k] = null;
  update(ref(db, WORLD + '/hurts/' + myId), up).catch(() => {});
}

// ---------- рынок: палатки игроков ----------
export function onMarket(fn) { marketCb = fn; }
export function getMarket() { return marketStalls; }
export function onMarketSold(fn) { marketSoldCb = fn; }
export function marketSit(stallId, name) {
  if (!db || !myId) return;
  const r = ref(db, MARKET + '/stalls/' + stallId);
  onDisconnect(r).remove();
  set(r, { ownerId: myId, owner: name || 'Игрок', t: Date.now() }).catch(() => {});
}
export function marketHeartbeat(stallId) {
  if (!db || !myId) return;
  update(ref(db, MARKET + '/stalls/' + stallId), { t: Date.now() }).catch(() => {});
}
export function marketStand(stallId) {
  if (!db || !myId) return;
  const r = ref(db, MARKET + '/stalls/' + stallId);
  try { onDisconnect(r).cancel(); } catch (e) {}
  remove(r).catch(() => {});
}
export function marketListItem(stallId, itemId, price) {
  if (!db || !myId) return Promise.resolve(false);
  return set(ref(db, MARKET + '/stalls/' + stallId + '/items/' + itemId), Math.max(1, Math.round(+price || 1))).then(() => true).catch(() => false);
}
export function marketUnlistItem(stallId, itemId) {
  if (!db || !myId) return;
  remove(ref(db, MARKET + '/stalls/' + stallId + '/items/' + itemId)).catch(() => {});
}
export function marketBuy(ownerId, sale) {
  if (!db || !myId || !ownerId) return;
  push(ref(db, MARKET + '/sold/' + ownerId), { stallId: sale.stallId, itemId: sale.itemId, price: Math.max(1, Math.round(+sale.price || 1)), fromName: sale.fromName || 'Игрок', t: Date.now() }).catch(() => {});
}
export function clearMarketSold(keys) {
  if (!db || !myId || !keys || !keys.length) return;
  const up = {}; for (const k of keys) up[k] = null;
  update(ref(db, MARKET + '/sold/' + myId), up).catch(() => {});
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

export async function clearChat() {
  initDb();
  try {
    await remove(ref(db, CHAT_PATH));
    return { ok: true, msg: 'Чат очищен.' };
  } catch (e) {
    console.warn('chat clear failed', e);
    return { ok: false, msg: 'Не удалось очистить чат: нет доступа к Firebase.' };
  }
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
  set(ref(db, ROOT + '/tpRequests/' + rp.id + '/' + reqId), {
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
  update(ref(db, ROOT + '/tpRequests/' + targetId + '/' + reqId), updates);
}

export function listenTpResult(targetId, reqId, cb) {
  if (!db) return;
  const r = ref(db, ROOT + '/tpRequests/' + targetId + '/' + reqId);
  const unsub = onValue(r, snap => {
    const v = snap.val();
    if (!v) return;
    if (v.status === 'accepted') { cb({ ok: true, x: v.x, y: v.y }); remove(r); unsub(); }
    else if (v.status === 'denied') { cb({ ok: false, msg: 'Отклонено' }); remove(r); unsub(); }
  });
}

export function reportCheater(reporter, target) {
  if (!db) return;
  push(ref(db, ROOT + '/reports'), { reporter, target, t: Date.now() });
}

export function clearReports() {
  if (!db) return;
  remove(ref(db, ROOT + '/reports'));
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
  return { level: 1, xp: 0, gold: 25, diamonds: 0, hp: 100, inv: [{ id: 'potion_s', n: 2 }, { id: 'berries', n: 3 }], equip: { weapon: null, armor: null }, equipEnch: { weapon: null, armor: null }, upgrades: {}, pos: { x: 0.5, y: 0.5 }, clan: null, stats: { kills: 0, mined: 0, xpTotal: 0, bosses: 0 }, dungeons: {}, created: Date.now(), updated: Date.now() };
}

export async function registerUser({ name, email, password }) {
  initDb();
  name = (name || '').trim(); email = (email || '').trim();
  const lower = name.toLowerCase();
  const snap = await get(ref(db, ROOT + '/users/' + lower));
  if (snap.exists()) throw new Error('Это имя уже занято.');
  // email uniqueness
  const all = await get(ref(db, ROOT + '/users'));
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
  // создаём аккаунт Firebase Auth и отправляем письмо с подтверждением почты
  const a = initAuth();
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(a, email, password);
  } catch (e) {
    if (e.code === 'auth/email-already-in-use') throw new Error('Эта почта уже зарегистрирована.');
    if (e.code === 'auth/invalid-email') throw new Error('Укажите корректную почту.');
    if (e.code === 'auth/weak-password') throw new Error('Пароль слишком слабый.');
    throw new Error('Не удалось создать аккаунт: ' + (e.message || e.code));
  }
  try { await sendEmailVerification(cred.user); } catch (e) { console.warn('send verification failed', e); }
  const uid = cred.user.uid;
  const profile = newProfile(); profile.name = name;
  const encProfile = await encryptProfile(profile, password);
  const user = { name, email, salt, hash, admin, uid: uid, emailVerified: false, profile: encProfile, created: Date.now() };
  await set(ref(db, ROOT + '/users/' + lower), cleanData(user));
  try { await signOut(a); } catch (e) {}
  return { name, email, admin, profile, pendingVerification: true };
}

export async function getUserRemote(name) {
  initDb();
  const snap = await get(ref(db, ROOT + '/users/' + String(name).toLowerCase()));
  if (!snap.exists()) return null;
  const u = snap.val() || {};
  return { name: u.name || name, email: u.email || '', admin: u.admin === true, banned: u.banned === true };
}

export function watchBanned(name, cb) {
  initDb();
  const r = ref(db, ROOT + '/users/' + String(name).toLowerCase() + '/banned');
  return onValue(r, (snap) => { try { cb(snap.val() === true); } catch (e) {} }, (err) => { console.warn('ban watch failed', err); });
}

export async function loginUser({ name, password }) {

  initDb();
  name = (name || '').trim();
  const lower = name.toLowerCase();
  let snap = await get(ref(db, ROOT + '/users/' + lower));
  if (!snap.exists()) {
    // миграция со старой ветки
    const oldSnap = await get(ref(db, 'users/' + lower));
    if (oldSnap.exists()) {
      const ou = oldSnap.val() || {};
      if (ou.profile) ou.profile = await encryptProfile(ou.profile, password);
      await set(ref(db, ROOT + '/users/' + lower), cleanData(ou));
      snap = await get(ref(db, ROOT + '/users/' + lower));
    }
  }
  if (!snap.exists()) throw new Error('Игрок с таким именем не найден.');
  const u = snap.val();
  if (u.banned === true) throw new Error('Вы забанены.');
  const hash = await sha256Hex(u.salt + ':' + (password || ''));
  if (hash !== u.hash) throw new Error('Неверный пароль.');
  // admin определяется по хэшам (миграция со старых данных)
  let admin = u.admin === true;
  try {
    const nh = await sha256Hex('bb_admin_v1:' + name);
    const eh = await sha256Hex('bb_admin_v1:' + (u.email || '').toLowerCase());
    const ph = await sha256Hex('bb_admin_v1:' + (password || ''));
    if (nh === '79da493608cf6e849fe09c67da11afed6900eef2fe01a41254496f5380774f94' && eh === 'a4b94760b00d250c5d8758e78f10b508676dfac4375f523f651b6fb84ea169a5' && ph === 'dedd947d186b8cf59348fba77c8f2bbf2686d876c1a86e838bb6f04526b19a76') admin = true;
  } catch (e) {}
  // вход через Firebase Auth с проверкой почты
  const email = String(u.email || '').trim();
  if (!email) throw new Error('У аккаунта нет почты для подтверждения.');
  const a = initAuth();
  let cred = null;
  try {
    cred = await signInWithEmailAndPassword(a, email, password || '');
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'auth/user-not-found' && !u.uid) {
      // старый аккаунт: создаём его в Firebase Auth и просим подтвердить почту
      try {
        cred = await createUserWithEmailAndPassword(a, email, password || '');
        u.uid = cred.user.uid;
        await update(ref(db, ROOT + '/users/' + lower), { uid: u.uid, emailVerified: false }).catch(() => {});
        try { await sendEmailVerification(cred.user); } catch (e2) { console.warn('send verification failed', e2); }
      } catch (e2) {
        if (e2.code === 'auth/email-already-in-use') throw new Error('Эта почта уже привязана к другому аккаунту Firebase.');
        throw new Error('Не удалось войти: ' + (e2.message || e2.code));
      }
    } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      throw new Error('Не удалось войти через Firebase Auth. Проверьте почту и пароль.');
    } else {
      throw new Error('Ошибка входа: ' + (e.message || code));
    }
  }
  if (!cred || !cred.user) throw new Error('Не удалось войти.');
  if (!cred.user.emailVerified) {
    try { await sendEmailVerification(cred.user); } catch (e) {}
    try { await signOut(a); } catch (e) {}
    throw new Error('Подтвердите почту. Письмо отправлено на ' + email + '.');
  }
  if (u.emailVerified !== true || !u.uid) {
    await update(ref(db, ROOT + '/users/' + lower), { emailVerified: true, uid: cred.user.uid }).catch(() => {});
  }
  const decProfile = await decryptProfile(u.profile, password);
  return { name: u.name, email: u.email, admin, profile: decProfile, banned: u.banned === true };
}

export async function loadProfileRemote(name) {
  initDb();
  const lower = String(name).toLowerCase();
  let snap = await get(ref(db, ROOT + '/users/' + lower + '/profile'));
  if (!snap.exists()) {
    const oldSnap = await get(ref(db, 'users/' + lower + '/profile'));
    if (oldSnap.exists()) {
      const v = oldSnap.val();
      const enc = await encryptProfile(v, getSessionPassword());
      await set(ref(db, ROOT + '/users/' + lower + '/profile'), cleanData(enc));
      snap = await get(ref(db, ROOT + '/users/' + lower + '/profile'));
    }
  }
  if (!snap.exists()) return null;
  const v = snap.val() || {};
  const dec = await decryptProfile(v, getSessionPassword());
  if (dec && typeof dec === 'object') delete dec.admin;
  return dec;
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
  const p = profile && typeof profile === 'object' ? { ...profile } : profile;
  if (p && typeof p === 'object') delete p.admin;
  const enc = await encryptProfile(p, getSessionPassword());
  await set(ref(db, ROOT + '/users/' + String(name).toLowerCase() + '/profile'), cleanData(enc));
}

export async function setBannedRemote(name, banned) {
  initDb();
  await set(ref(db, ROOT + '/users/' + String(name).toLowerCase() + '/banned'), !!banned);
}

export async function banUserRemote(name, banned) {
  initDb();
  try {
    await set(ref(db, ROOT + '/users/' + String(name).toLowerCase() + '/banned'), !!banned);
    return true;
  } catch (e) { console.warn('ban failed', e); return false; }
}

export async function removePlayersByName(name) {
  initDb();
  try {
    const snap = await get(ref(db, ROOT + '/players'));
    const val = snap.val() || {};
    const lower = String(name || '').toLowerCase();
    const updates = {};
    let removed = false;
    for (const [id, p] of Object.entries(val)) {
      if (p && String(p.name || '').toLowerCase() === lower) { updates[ROOT + '/players/' + id] = null; removed = true; }
    }
    if (removed) await update(ref(db), updates);
    return removed;
  } catch (e) { console.warn('remove players failed', e); return false; }
}

export async function listUsersRemote() {
  initDb();
  const snap = await get(ref(db, ROOT + '/users'));
  const users = snap.val() || {};
  return Object.values(users).map(u => ({ name: u.name, admin: u.admin === true, banned: u.banned === true, profile: u.profile || null, created: u.created || 0 }));
}

// ---------- кланы: общий реестр в Firebase, чтобы данные были доступны с любого устройства ----------
const CLANS_PATH = ROOT + '/clans';
export async function loadClansRemote() {
  initDb();
  try {
    let snap = await get(ref(db, CLANS_PATH));
    if (!snap.exists()) {
      const oldSnap = await get(ref(db, 'tpRequests/_bb/clans'));
      if (oldSnap.exists()) {
        await set(ref(db, CLANS_PATH), cleanData(oldSnap.val()));
        snap = await get(ref(db, CLANS_PATH));
      }
    }
    if (!snap.exists()) return null;
    const val = snap.val() || {};
    return { nextId: Math.max(1, Math.floor(+val.nextId || 1)), clans: Array.isArray(val.clans) ? val.clans : [] };
  } catch (e) { console.warn('clans load failed', e); return null; }
}
export async function saveClansRemote(data) {
  initDb();
  try {
    await set(ref(db, CLANS_PATH), cleanData(data || { nextId: 1, clans: [] }));
    return true;
  } catch (e) { console.warn('clans save failed', e); return false; }
}

// ---------- новости на доску ----------
const NEWS_PATH = ROOT + '/news';
export async function loadNewsRemote() {
  initDb();
  try {
    let snap = await get(ref(db, NEWS_PATH));
    if (!snap.exists()) {
      const oldSnap = await get(ref(db, 'tpRequests/_bb/news'));
      if (oldSnap.exists()) {
        await set(ref(db, NEWS_PATH), cleanData(oldSnap.val()));
        snap = await get(ref(db, NEWS_PATH));
      }
    }
    if (!snap.exists()) return [];
    const val = snap.val();
    if (Array.isArray(val)) return val.filter(Boolean);
    return Object.values(val || {}).filter(Boolean);
  } catch (e) { console.warn('news load failed', e); return []; }
}
export async function saveNewsRemote(list) {
  initDb();
  try {
    await set(ref(db, NEWS_PATH), cleanData(Array.isArray(list) ? list : []));
    return true;
  } catch (e) { console.warn('news save failed', e); return false; }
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
  if (wEnemiesUnsub) { wEnemiesUnsub(); wEnemiesUnsub = null; }
  if (wHitsUnsub) { wHitsUnsub(); wHitsUnsub = null; }
  if (wRewardsUnsub) { wRewardsUnsub(); wRewardsUnsub = null; }
  if (wHurtsUnsub) { wHurtsUnsub(); wHurtsUnsub = null; }
  if (marketUnsub) { marketUnsub(); marketUnsub = null; }
  if (marketSoldUnsub) { marketSoldUnsub(); marketSoldUnsub = null; }
  if (pmUnsub) { pmUnsub(); pmUnsub = null; }
  if (arenaQueueUnsub) { arenaQueueUnsub(); arenaQueueUnsub = null; }
  if (arenaActiveUnsub) { arenaActiveUnsub(); arenaActiveUnsub = null; }
  if (arenaMatchUnsub) { arenaMatchUnsub(); arenaMatchUnsub = null; }
  arenaWatchId = null;
  lastPlayers = []; lastRemotes = []; marketStalls = {};
}
