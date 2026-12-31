// Точка входа: вход/регистрация и запуск игры
import Game from './game.js';
import UI from './ui.js';
import * as Auth from './auth.js';
import { normalizeProfile } from './data.js';
import * as Net from './net.js';
import { setRankUsers } from './ranks.js';
import * as Social from './social.js';

const $ = id => document.getElementById(id);
const authEl = $('auth'), appEl = $('app');

let game = null, ui = null, regMode = false, busy = false, maintOn = false, maintFlag = false, curUserAdmin = false, curUserName = '';

// Экран «Игра на техническом обслуживании» (флаг в Firebase).
// Админы могут играть и во время обслуживания: экран им не показывается, игра не встаёт на паузу.
const maintEl = $('maint');
const maintDvd = $('maintDvd');
let dvdRaf = null, dvdX = 100, dvdY = 100, dvdVx = 1.4, dvdVy = 1.0, dvdColorIdx = 0;
const dvdColors = ['#7cffb2','#ffd54a','#ff7cff','#7cc8ff','#ff7c7c'];
function stepDvd() {
  if (!maintEl || maintEl.hidden) { dvdRaf = null; return; }
  const w = window.innerWidth, h = window.innerHeight;
  const el = maintDvd;
  const bw = el.offsetWidth || 200, bh = el.offsetHeight || 40;
  dvdX += dvdVx; dvdY += dvdVy;
  let bounce = false;
  if (dvdX <= 0) { dvdX = 0; dvdVx = Math.abs(dvdVx); bounce = true; }
  if (dvdX + bw >= w) { dvdX = w - bw; dvdVx = -Math.abs(dvdVx); bounce = true; }
  if (dvdY <= 0) { dvdY = 0; dvdVy = Math.abs(dvdVy); bounce = true; }
  if (dvdY + bh >= h) { dvdY = h - bh; dvdVy = -Math.abs(dvdVy); bounce = true; }
  el.style.transform = `translate(${dvdX}px, ${dvdY}px)`;
  if (bounce) {
    dvdColorIdx = (dvdColorIdx + 1) % dvdColors.length;
    el.style.color = dvdColors[dvdColorIdx];
    el.style.textShadow = `0 0 12px ${dvdColors[dvdColorIdx]}`;
  }
  dvdRaf = requestAnimationFrame(stepDvd);
}
function startDvd() {
  if (dvdRaf) return;
  dvdX = Math.random() * Math.max(10, window.innerWidth - 220);
  dvdY = Math.random() * Math.max(10, window.innerHeight - 60);
  dvdRaf = requestAnimationFrame(stepDvd);
}
function stopDvd() { if (dvdRaf) { cancelAnimationFrame(dvdRaf); dvdRaf = null; } }

function applyMaintenance(on) {
  maintFlag = !!on;
  window.__bb_maint = maintFlag;
  const show = maintFlag && !curUserAdmin;
  maintOn = show;
  if (maintEl) maintEl.hidden = !show;
  document.body.classList.toggle('maint-on', show);
  if (show) startDvd(); else stopDvd();
  if (game) { game.paused = show; if (show) { try { game.save(); } catch (e) {} } }
}
try { Net.watchMaintenance(applyMaintenance); } catch (e) { console.warn('maint watch failed', e); }

const GEMINI_SYSTEM = `Ты — бот Gemini в игре «Бешеные Блоки» (бесконечный мир из блоков, выживание). Отвечай кратко (1-3 предложения), по-русски, дружелюбно. Игра: спавн, подземелья, боссы, кузнец, арена, кланы, крепости, торговцы, крафт, инвентарь, карта, чат. Не выдумывай несуществующие команды.`;

let geminiBusy = false;
const geminiSeen = new Set();
async function callGeminiApi(text) {
  const key = localStorage.getItem('bb_gemini_key') || 'AIzaSyDq4nYRHgGjCVZQBNBP5v-JxAmjLY512Bo';
  if (!key) { console.warn('Gemini: no key'); return null; }
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: GEMINI_SYSTEM + '\n\nИгрок спрашивает: ' + text }] }] })
    });
    const data = await res.json();
    if (data?.error) { console.error('Gemini error:', data.error); try { Net.chatSend('Gemini', '⚠️ Ошибка API: ' + (data.error.message || data.error.status || 'нет доступа')); } catch (e) {} }
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (e) { console.error('gemini fetch fail', e); try { Net.chatSend('Gemini', '⚠️ Сеть: ' + (e.message || e)); } catch (e2) {} return null; }
}

function handleGeminiChat(msgs) {
  if (localStorage.getItem('bb_gemini_on') !== '1') { console.log('Gemini: bot off'); return; }
  if (!curUserAdmin) { console.log('Gemini: not admin'); return; }
  if (!Array.isArray(msgs) || msgs.length === 0) return;
  const last = msgs[msgs.length - 1];
  if (!last || last.name === 'Gemini') return;
  const id = (last.t || 0) + '|' + (last.name || '') + '|' + (last.text || '');
  if (geminiSeen.has(id)) return;
  geminiSeen.add(id);
  if (geminiSeen.size > 200) geminiSeen.clear();
  const txt = String(last.text || '').toLowerCase();
  if (!txt.includes('бот') && !txt.includes('gemini') && !txt.includes('gem') && !txt.startsWith('/') && !txt.startsWith('?') && !txt.includes('помощь')) { console.log('Gemini: trigger not matched:', txt); return; }
  if (geminiBusy) { console.log('Gemini: busy'); return; }
  geminiBusy = true;
  console.log('Gemini: calling API for', last.text);
  callGeminiApi(last.text).then(reply => {
    geminiBusy = false;
    console.log('Gemini: reply', reply);
    if (reply) {
      try { Net.chatSend('Gemini', reply.slice(0, 240)); } catch (e) { console.error('chatSend fail', e); }
    }
  });
}

function toggleGeminiBot() {
  // no-op: state read from localStorage on each chat
}
window.__bb = window.__bb || {};
window.__bb.toggleGeminiBot = toggleGeminiBot;

function setTab(reg) {
  regMode = reg;
  $('tabLogin').classList.toggle('active', !reg);
  $('tabReg').classList.toggle('active', reg);
  $('emailRow').classList.toggle('hidden', !reg);
  $('authSubmit').textContent = reg ? 'Создать аккаунт и играть' : 'Войти в игру';
  $('authErr').textContent = '';
  $('fPass').setAttribute('autocomplete', reg ? 'new-password' : 'current-password');
}

$('tabLogin').addEventListener('click', () => setTab(false));
$('tabReg').addEventListener('click', () => setTab(true));

$('authForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  const name = $('fName').value.trim();
  const email = $('fEmail').value.trim();
  const password = $('fPass').value;
  const errEl = $('authErr');
  const btn = $('authSubmit');
  errEl.textContent = '';
  busy = true;
  btn.disabled = true;
  const prev = btn.textContent;
  btn.textContent = 'Подождите…';
  try {
    const user = regMode
      ? await Auth.register({ name, email, password })
      : await Auth.login({ name, password });
    if (user.pendingVerification) {
      setTab(false);
      errEl.textContent = 'Проверьте почту ' + user.email + ' и перейдите по ссылке из письма, затем войдите.';
      return;
    }
    // во время обслуживания пускаем только админов
    if (maintFlag && !user.admin) {
      Auth.logout();
      throw new Error('Игра на техническом обслуживании. Зайдите позже.');
    }
    await startGame(user);
  } catch (err) {
    errEl.textContent = err.message || 'Что-то пошло не так. Попробуйте ещё раз.';
  } finally {
    busy = false;
    btn.disabled = false;
    btn.textContent = prev;
  }
});

async function startGame(user) {
  stopAuthBg();
  authEl.classList.add('hidden');
  appEl.hidden = false;

  let raw = user.profile;
  if (!raw) { try { raw = await Auth.loadProfile(user.name); } catch (e) { raw = null; } }
  const profile = normalizeProfile(raw);
  profile.name = user.name;
  profile.admin = !!user.admin;
  // загрузить общий реестр кланов (Firebase), чтобы данные были доступны с любого устройства
  try { await Social.ensureClansLoaded(); } catch (e) {}
  await Auth.saveProfile(user.name, profile);
  curUserAdmin = !!profile.admin;
  curUserName = user.name;
  applyMaintenance(maintFlag);

  const canvas = $('game');
  const hooks = {
    store: p => Auth.saveProfile(user.name, p),
    toast: (msg, kind) => ui && ui.toast(msg, kind),
    onDeath: (dead, lost) => ui && ui.showDeath(dead, lost),
    onSpectateLost: () => { if (ui) ui.stopSpectate(); },
    onFrame: () => { if (ui) ui.updateHud(game.getHud()); },
  };
  game = new Game({ profile }, hooks);
  ui = new UI(game);
  window.__bb = { game, ui, toggleGeminiBot };
  try { ui.news = await Net.loadNewsRemote(); } catch (e) { ui.news = []; }
  game.start(canvas);
  if (maintOn) game.paused = true;
  // мобильное управление: два невидимых джойстика (как в Soul Knight): слева — ход, справа — прицел и атака
  setupTouchControls(game);
  const inter = document.getElementById('mInteract');
  if (inter) {
    const doE = (e) => { e.preventDefault(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); };
    inter.addEventListener('touchstart', doE, { passive: false });
    inter.addEventListener('mousedown', doE);
  }
  ui.updateHud(game.getHud());
  ui.toast(`Добро пожаловать, ${user.name}! Спавн — безопасная зона.`, 'good');
  // мультиплеер
  try {
    Net.init(user.name);
    Net.onRemote(list => game.setRemotePlayers(list));
    Net.onChat(msgs => { if (ui) ui.renderChat(msgs); handleGeminiChat(msgs); });
    Net.onTpRequest(reqs => { if (ui) ui.handleTpRequests(reqs); });
    Net.onReports(list => { if (ui) ui.setReports(list); });
    Net.onWorldEnemies(snap => { if (game) game.applyWorldSnapshot(snap); });
    Net.onWorldHits(list => { if (game) game.applyWorldHits(list); });
    Net.onWorldRewards(list => { if (game) game.applyWorldRewards(list); });
    Net.onWorldHurt(list => { if (game) game.applyWorldHurts(list); });
    Net.onMarket(stalls => {
      if (!game) return;
      game.setMarketStalls(stalls);
      if (ui && ui.isModalOpen('market')) {
        const ae = document.activeElement;
        if (!(ae && ae.tagName === 'INPUT')) ui.renderMarket();
      }
    });
    Net.onMarketSold(list => { if (game) game.applyMarketSales(list); });
    Net.onWhisper(list => { if (ui) ui.receiveWhispers(list); });
    Net.onArenaQueue(val => { if (game) game.onArenaQueue(val); });
    Net.onArenaMatch(m => { if (game) game.onArenaMatch(m); });
    try { Net.watchBanned(user.name, (banned) => {
      if (!banned) return;
      try { Auth.logout(); } catch (e) {}
      try { if (game) { game.save(); game.stop(); } } catch (e) {}
      try { Net.stop(); } catch (e) {}
      location.reload();
    }); } catch (e) {}
    refreshRanks();
    setInterval(refreshRanks, 30000);
  } catch (e) { console.warn('net init failed', e); }

  const logout = () => {
    if (game) { game.arenaCleanup && game.arenaCleanup(); game.save(); game.stop(); }
    try { Net.stop(); } catch (e) {}
    Auth.logout();
    location.reload();
  };
  $('btnLogout').addEventListener('click', logout);
  hooks.onLogout = logout;
  window.addEventListener('pagehide', () => { if (game) game.save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game) game.save(); });
}

// Ранги для цветов ников в мире, чате и HUD
async function refreshRanks() {
  try {
    const users = await Auth.listUsers();
    setRankUsers(users);
    if (ui && game) ui.updateHud(game.getHud());
  } catch (e) {}
}

// Два невидимых джойстика для тача: левый — движение, правый — прицел и атака (как в Soul Knight)
function setupTouchControls(game) {
  if (!('ontouchstart' in window)) return;
  const joyL = document.getElementById('joyL'), joyR = document.getElementById('joyR');
  const knobL = joyL ? joyL.querySelector('.joy-knob') : null;
  const knobR = joyR ? joyR.querySelector('.joy-knob') : null;
  const RMAX = 56;
  const state = { move: null, aim: null };
  const isUi = (t) => !!(t && t.closest && t.closest('#hud button, .hud-bl, #mInteract, .modal, .chat, .panel, input, button, textarea, select'));
  const showJoy = (el, x, y) => { if (!el) return; el.style.left = x + 'px'; el.style.top = y + 'px'; el.classList.remove('hidden'); };
  const hideJoy = (el) => { if (el) el.classList.add('hidden'); };
  const setKnob = (knob, dx, dy) => { if (knob) knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  const clearMoveKeys = () => { for (const k of ['w', 'a', 's', 'd']) game.keys.delete(k); };
  const applyMove = (s) => {
    const dx = s.x - s.ox, dy = s.y - s.oy;
    const len = Math.hypot(dx, dy);
    const lim = Math.min(1, len / RMAX);
    const nx = len > 0.001 ? dx / len * lim : 0, ny = len > 0.001 ? dy / len * lim : 0;
    setKnob(knobL, nx * RMAX, ny * RMAX);
    clearMoveKeys();
    const th = 0.28;
    if (ny < -th) game.keys.add('w');
    if (ny > th) game.keys.add('s');
    if (nx < -th) game.keys.add('a');
    if (nx > th) game.keys.add('d');
  };
  const applyAim = (s) => {
    const dx = s.x - s.ox, dy = s.y - s.oy;
    const len = Math.hypot(dx, dy);
    if (len < 10) { game.mouse.down = false; return; }
    const nx = dx / len, ny = dy / len;
    const lim = Math.min(1, len / RMAX);
    setKnob(knobR, nx * lim * RMAX, ny * lim * RMAX);
    // игрок всегда в центре экрана — направление джойстика задаёт сторону удара
    game.mouse.x = window.innerWidth / 2 + nx * 220;
    game.mouse.y = window.innerHeight / 2 + ny * 220;
    game.mouse.down = true;
  };
  const onStart = (e) => {
    if (isUi(e.target)) return;
    let used = false;
    for (const t of e.changedTouches) {
      const left = t.clientX < window.innerWidth * 0.5;
      if (left && !state.move) {
        state.move = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
        showJoy(joyL, t.clientX, t.clientY); setKnob(knobL, 0, 0); applyMove(state.move); used = true;
      } else if (!left && !state.aim) {
        state.aim = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
        showJoy(joyR, t.clientX, t.clientY); setKnob(knobR, 0, 0); used = true;
      }
    }
    if (used) e.preventDefault();
  };
  const onMove = (e) => {
    let used = false;
    for (const t of e.changedTouches) {
      if (state.move && t.identifier === state.move.id) { state.move.x = t.clientX; state.move.y = t.clientY; applyMove(state.move); used = true; }
      else if (state.aim && t.identifier === state.aim.id) { state.aim.x = t.clientX; state.aim.y = t.clientY; applyAim(state.aim); used = true; }
    }
    if (used) e.preventDefault();
  };
  const onEnd = (e) => {
    for (const t of e.changedTouches) {
      if (state.move && t.identifier === state.move.id) { state.move = null; clearMoveKeys(); hideJoy(joyL); setKnob(knobL, 0, 0); }
      else if (state.aim && t.identifier === state.aim.id) { state.aim = null; game.mouse.down = false; hideJoy(joyR); setKnob(knobR, 0, 0); }
    }
  };
  window.addEventListener('touchstart', onStart, { passive: false });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd);
  window.addEventListener('touchcancel', onEnd);
  // при выходе из игры / сворачивании отпускаем всё
  window.addEventListener('blur', () => { state.move = null; state.aim = null; clearMoveKeys(); game.mouse.down = false; hideJoy(joyL); hideJoy(joyR); });
}

// автовход, если сессия уже открыта
(async () => {
  const name = localStorage.getItem('bb_session_v1');
  if (!name) return;
  const pw = sessionStorage.getItem('bb_pw_v1');
  if (!pw) { localStorage.removeItem('bb_session_v1'); return; }
  try {
    const user = await Auth.login({ name, password: pw });
    if (user.banned) { localStorage.removeItem('bb_session_v1'); sessionStorage.removeItem('bb_pw_v1'); return; }
    startGame(user);
  } catch (e) { localStorage.removeItem('bb_session_v1'); sessionStorage.removeItem('bb_pw_v1'); }
})();

// Фон экрана входа: живой мир с бегающими монстрами
let authBgGame = null, authBgRaf = null;
function startAuthBg() {
  const canvas = document.getElementById('authBg');
  if (!canvas) return;
  authBgGame = new Game({ profile: null }, {});
  authBgGame.canvas = canvas;
  authBgGame.ctx = canvas.getContext('2d');
  authBgGame.p = { equip: { weapon: null, armor: null }, name: ' ' };
  authBgGame.resize();
  authBgGame.player.x = 9999; authBgGame.player.y = 9999;
  const types = ['slime', 'wolf', 'skeleton', 'golem', 'shadow_knight'];
  for (let i = 0; i < 10; i++) {
    const t = types[i % types.length];
    const a = Math.random() * Math.PI * 2;
    const r = 6 + Math.random() * 16;
    authBgGame.addEnemy(t, Math.cos(a) * r, Math.sin(a) * r);
  }
  authBgGame.cam.x = 0.5; authBgGame.cam.y = 0.5;
  let last = performance.now();
  const loop = (now) => {
    const authEl = document.getElementById('auth');
    if (!authEl || authEl.classList.contains('hidden')) { authBgRaf = null; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    authBgGame.dt = dt; authBgGame.time += dt;
    authBgGame.updateEnemies(dt);
    authBgGame.updateFx(dt);
    authBgGame.cam.x += (0.5 - authBgGame.cam.x) * 0.05;
    authBgGame.cam.y += (0.5 - authBgGame.cam.y) * 0.05;
    authBgGame.render();
    authBgRaf = requestAnimationFrame(loop);
  };
  authBgRaf = requestAnimationFrame(loop);
}
function stopAuthBg() {
  if (authBgRaf) cancelAnimationFrame(authBgRaf);
  authBgRaf = null; authBgGame = null;
}
// запустить, если экран входа виден
if (!document.getElementById('auth')?.classList.contains('hidden')) startAuthBg();


