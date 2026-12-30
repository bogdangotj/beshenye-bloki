// Точка входа: вход/регистрация и запуск игры
import Game from './game.js';
import UI from './ui.js';
import * as Auth from './auth.js';
import { normalizeProfile } from './data.js';
import * as Net from './net.js';

const $ = id => document.getElementById(id);
const authEl = $('auth'), appEl = $('app');

let game = null, ui = null, regMode = false, busy = false, maintOn = false;

// Экран «Игра на техническом обслуживании» (флаг в Firebase)
const maintEl = $('maint');
function applyMaintenance(on) {
  maintOn = !!on;
  window.__bb_maint = maintOn;
  if (maintEl) maintEl.hidden = !maintOn;
  document.body.classList.toggle('maint-on', maintOn);
  if (game) { game.paused = maintOn; if (maintOn) { try { game.save(); } catch (e) {} } }
}
try { Net.watchMaintenance(applyMaintenance); } catch (e) { console.warn('maint watch failed', e); }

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
  if (busy || maintOn) return;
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
  profile.admin = !!user.admin || !!(raw && raw.admin);
  await Auth.saveProfile(user.name, profile);

  const canvas = $('game');
  const hooks = {
    store: p => Auth.saveProfile(user.name, p),
    toast: (msg, kind) => ui && ui.toast(msg, kind),
    onDeath: (dead, lost) => ui && ui.showDeath(dead, lost),
    onFrame: () => { if (ui) ui.updateHud(game.getHud()); },
  };
  game = new Game({ profile }, hooks);
  ui = new UI(game);
  window.__bb = { game, ui };
  game.start(canvas);
  if (maintOn) game.paused = true;
  // мобильное управление
  const bindHold = (id, key) => {
    const el = document.getElementById(id); if (!el) return;
    const down = (e) => { e.preventDefault(); game.keys.add(key); };
    const up = (e) => { e.preventDefault(); game.keys.delete(key); };
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el.addEventListener('mousedown', down);
    el.addEventListener('mouseup', up);
    el.addEventListener('mouseleave', up);
  };
  bindHold('mUp', 'w'); bindHold('mDown', 's'); bindHold('mLeft', 'a'); bindHold('mRight', 'd');
  const atk = document.getElementById('mAttack');
  if (atk) {
    const doAtk = (e) => { e.preventDefault(); game.mouse.down = true; setTimeout(() => { game.mouse.down = false; }, 120); };
    atk.addEventListener('touchstart', doAtk, { passive: false });
    atk.addEventListener('mousedown', doAtk);
  }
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
    Net.onChat(msgs => { if (ui) ui.renderChat(msgs); });
    Net.onTpRequest(reqs => { if (ui) ui.handleTpRequests(reqs); });
    Net.onReports(list => { if (ui) ui.setReports(list); });
  } catch (e) { console.warn('net init failed', e); }

  const logout = () => {
    if (game) { game.save(); game.stop(); }
    try { Net.stop(); } catch (e) {}
    Auth.logout();
    location.reload();
  };
  $('btnLogout').addEventListener('click', logout);
  hooks.onLogout = logout;
  window.addEventListener('pagehide', () => { if (game) game.save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game) game.save(); });
}

// автовход, если сессия уже открыта
(async () => {
  const name = localStorage.getItem('bb_session_v1');
  if (!name) return;
  try {
    const profile = await Auth.loadProfile(name);
    startGame({ name, admin: !!(profile && profile.admin), profile });
  } catch (e) { localStorage.removeItem('bb_session_v1'); }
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


