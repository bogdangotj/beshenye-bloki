import { PX, T, O, NODES, SAFE_RADIUS, MAX_ENEMIES, STACK, SAVE_EVERY, NODE_RESPAWN, ITEMS, FISTS, SHOPS, BOARDS, MARKET, WORKBENCH, UPGRADES, ENEMIES, PETS, FORGE_RECIPES, xpNeed, zoneName, pickEnemy, upgradeCost, baseCapacity } from './data.js';
import { World, tileAt, objectAt, hash2 } from './world.js';
import { DUNGEONS, PORTALS, generateDungeon, generateArena, ARENA_DEF, ARENA_SHOPS, ARENA_SIGN, ARENA_SPAWNS, generateEternity, extendEternity, ETERNITY_DEF, generateClanFortress } from './dungeons.js';
import { ENCHANTMENTS } from './data.js';
import { findPath } from './path.js';
import { clanOf, clanPerks, loadClans, placeClanFortress } from './social.js';
import { rankColor } from './ranks.js';
import * as Net from './net.js';

// Внешний вид брони: база, тень, блик и стиль отрисовки
const ARMOR_LOOKS = {
  leather_armor: { style: 'leather', base: '#7a5230', dark: '#4f331c', trim: '#d2a763', light: '#a97a48' },
  copper_armor: { style: 'copper', base: '#b86a3a', dark: '#7a3f1e', trim: '#ffb27a', light: '#e29a66' },
  chainmail: { style: 'chain', base: '#8b93a1', dark: '#525a68', trim: '#c6cdd8', light: '#c2c9d4' },
  bone_armor: { style: 'bone', base: '#e6dfc8', dark: '#a89f84', trim: '#6b5a3a', light: '#fffbe8' },
  iron_armor: { style: 'iron', base: '#aab3bf', dark: '#6c7684', trim: '#e2e8ef', light: '#cfd6de' },
  golden_armor: { style: 'gold', base: '#f2c53d', dark: '#a87a10', trim: '#fff1a8', light: '#ffe57a' },
  platinum_armor: { style: 'platinum', base: '#dbe4ee', dark: '#8fa0b5', trim: '#9fd6ff', light: '#ffffff' },
  ruby_armor: { style: 'ruby', base: '#e0465a', dark: '#8f1f34', trim: '#ffd0d6', light: '#ff8a9a' },
  emerald_armor: { style: 'emerald', base: '#35c46f', dark: '#1a7a44', trim: '#ccffdd', light: '#9df5bd' },
  diamond_armor: { style: 'diamond', base: '#5fd9ee', dark: '#1f8fa8', trim: '#d6fbff', light: '#aef4ff' },
  forge_armor_slime: { style: 'chain', base: '#4fae5a', dark: '#2c6e36', trim: '#b6f2b0', light: '#9ce39a' },
  forge_armor_wolf: { style: 'iron', base: '#8b98ab', dark: '#4f5a6b', trim: '#e2eaf5', light: '#c2cddd' },
  forge_armor_skeleton: { style: 'bone', base: '#e8dfc4', dark: '#a89a76', trim: '#6b5a3a', light: '#fffbe8' },
  forge_armor_golem: { style: 'gold', base: '#c98a3a', dark: '#8a5a1e', trim: '#ffd27a', light: '#f2b866' },
  forge_armor_shadow: { style: 'diamond', base: '#7a4fc9', dark: '#3d2470', trim: '#d6b8ff', light: '#c9a7ff' },
};

// Меч того же материала, что и топор/кирка (нужен, когда оружие снято)
const SWORD_BY_MAT = {
  wood: 'wooden_sword', copper: 'copper_sword', stone: 'stone_sword', silver: 'silver_sword',
  iron: 'iron_sword', golden: 'golden_sword', ruby: 'ruby_sword', emerald: 'emerald_sword', diamond: 'diamond_sword',
};

function hexA(hex, a) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

// Награда арены: от 500 до 1500 золота. Зависит от счёта (меньше проигранных раундов — больше)
// и от разницы уровней (победа над более сильным соперником даёт больше).
export function arenaReward(wins, losses, myLvl, oppLvl) {
  const base = 350 + Math.max(0, 3 - losses) * 300 + Math.max(-150, Math.min(250, Math.round((oppLvl - myLvl) * 15)));
  return Math.max(500, Math.min(1500, base));
}

export default class Game {
  constructor(save, hooks) {
    this.saveData = save; this.hooks = hooks || {};
    this.time = 0; this.dt = 0; this.last = performance.now();
    this.running = false; this.paused = false; this.dead = false; this.deathT = 0;
    this.player = { x: 0.5, y: 0.5, r: 0.3, vx: 0, vy: 0, dx: 1, dy: 0, moving: false, walk: 0, hitT: 0, attackT: 0, attackCd: 0, swingAngle: 0 };
    this.cam = { x: 0.5, y: 0.5, shake: 0 };
    this.mouse = { x: 0, y: 0, down: false };
    this.keys = new Set();
    this.enemies = [];     this.parts = []; this.texts = []; this.telegraphs = []; this.arrows = []; this.groundItems = [];
    this.remotePlayers = []; this.remoteState = new Map(); this.netT = 0;
    this.spawnT = 0; this.nodeState = new Map(); this.saveT = SAVE_EVERY; this.hurtFlash = 0;
    this.p = save && save.profile ? save.profile : null;
    this.lowGraphics = !!(this.p && this.p.settings && this.p.settings.graphics === 'low');
    this.world = new World();
    this.dungeon = null; this.overworldPos = { x: 0.5, y: 0.5 };
    this.god = false; this.noclip = false; this.near = null; this.clan = null; this._cheatStrikes = 0;
    if (this.p) {
      if (!this.p.pos) this.p.pos = { x: 0.5, y: 0.5 };
      this.player.x = this.p.pos.x; this.player.y = this.p.pos.y;
      this.overworldPos = { x: this.player.x, y: this.player.y };
      this.refreshClan();
      // восстановить HP
      const st = this.stats(); this.p.hp = clamp(this.p.hp ?? st.maxHp, 1, st.maxHp);
      if (this.p.pet && PETS[this.p.pet]) this.pet = { type: this.p.pet, x: this.player.x + 0.7, y: this.player.y + 0.2, dir: 1, atkT: 0, anim: 0, ax: 1, ay: 0, hitT: 0 };
    }
    this.pet = this.pet || null;
    this.fish = null;
    this.scrollCharge = null;
    this.invOpen = false; this.shopOpen = null;
    this.dayTime = 0; this.weather = 'clear'; this.weatherT = 60 + Math.random() * 60; this.raindrops = [];
    // общие враги мира (один хост ведёт, остальные видят и бьют) и рынок
    this.isWorldHost = false; this.worldGhost = false; this.worldPubT = 0; this.worldRoleT = 0; this.worldSnap = null; this.eidSeq = 0;
    this.marketStalls = {}; this.myStall = -1; this.stallT = 0;
    // арена (PvP), слежка админа за игроком
    this.arena = null; this.arenaSeen = {}; this.arenaQueued = false; this.spectate = null;
    this.lastHurtT = -999;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  start(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this._onKeyDown = (e) => {
      const t = e.target || document.activeElement;
      const ae = document.activeElement;
      const typing = !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) || !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
      if (typing) return;
      this.keys.add((e.key || '').toLowerCase());
      const codeMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright', Space: ' ' };
      if (codeMap[e.code]) { this.keys.add(codeMap[e.code]); e.preventDefault(); }
      if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' '].includes((e.key||'').toLowerCase())) e.preventDefault();
    };
    this._onKeyUp = (e) => {
      const ae = document.activeElement;
      const typing = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
      if (typing) return;
      this.keys.delete((e.key || '').toLowerCase());
      const codeMap = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright', Space: ' ' };
      if (codeMap[e.code]) this.keys.delete(codeMap[e.code]);
    };
    this._onMouseMove = (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; };
    this._onMouseDown = (e) => { if (e.button === 0) { this.mouse.down = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } };
    this._onMouseUp = (e) => { if (e.button === 0) this.mouse.down = false; };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    this.resize(); this.running = true; this.last = performance.now();
    const loop = (now) => { if (!this.running) return; this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  stop() { this.running = false; }

  resize() {
    const c = this.canvas; if (!c) return;
    const r = c.getBoundingClientRect();
    this.w = Math.max(320, r.width); this.h = Math.max(240, r.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.floor(this.w * this.dpr); c.height = Math.floor(this.h * this.dpr);
  }

  frame(now) {
    if (this.paused) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now; this.dt = dt; this.time += dt;
    this.update(dt);
    this.render();
    this.hooks.onFrame && this.hooks.onFrame(this.getHud());
  }

  stats() {
    const p = this.p;
    const lvl = p.level || 1;
    const arm = p.equip.armor ? ITEMS[p.equip.armor] : null;
    const maxHp = 100 + (lvl - 1) * 15 + (p.upgrades.elixir_hp || 0) * 20 + ((arm && arm.hpAdd) || 0);
    const wpn = this.activeWeapon();
    const need = (wpn && (wpn.lvl || wpn.useLvl)) || 0;
    const underleveled = !!(need && (p.level || 1) < need);
    const dmg = (FISTS.dmg + (wpn ? (wpn.dmg || 0) : 0) + (p.upgrades.tome_power || 0) * 3) * ((arm && arm.dmgMult) || 1) * (underleveled ? 0.7 : 1);
    let def = (arm && arm.def) || 0;
    if (p.equipEnch && p.equipEnch.armor === 'impenetrable') def = def * 1.15;
    const spd = 4.2 * (1 + Math.min(10, p.upgrades.boots || 0) * 0.08) * ((arm && arm.spdMult) || 1);
    const crit = Math.min(0.25, 0.05 + (lvl - 1) * 0.003 + ((arm && arm.critAdd) || 0));
    const dmgTaken = (arm && arm.dmgTaken) || 1;
    const goldMult = (arm && arm.goldMult) || 1;
    const capacity = baseCapacity(p);
    // античит: ограничение аномальных значений
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    return { level: clamp(lvl, 1, 999), maxHp: clamp(maxHp, 1, 100000), dmg: clamp(dmg, 0, 10000), def: clamp(def, 0, 1000), spd: clamp(spd, 0.1, 12), crit: clamp(crit, 0, 1), dmgTaken: clamp(dmgTaken, 0.01, 10), goldMult: clamp(goldMult, 0.1, 100), capacity: clamp(capacity, 1, 200) };
  }

  capacity() { return this.stats().capacity; }

  refreshClan() { this.clan = clanOf(this.p.name); this.p.clan = this.clan ? this.clan.id : null; }
  sortInventory() {
    const p = this.p; if (!p || !Array.isArray(p.inv)) return;
    const order = { weapon: 0, armor: 1, tool: 2, potion: 3, food: 4, scroll: 5, mat: 6 };
    p.inv.sort((a, b) => {
      const ia = ITEMS[a.id], ib = ITEMS[b.id];
      const oa = (ia && order[ia.type] != null) ? order[ia.type] : 9;
      const ob = (ib && order[ib.type] != null) ? order[ib.type] : 9;
      if (oa !== ob) return oa - ob;
      return ((ib && ib.value) || 0) - ((ia && ia.value) || 0);
    });
  }

  setRemotePlayers(list) {
    const now = Date.now();
    const ids = new Set();
    for (const rp of (Array.isArray(list) ? list : [])) {
      if (!rp || !rp.id) continue;
      ids.add(rp.id);
      const st = this.remoteState.get(rp.id);
      if (st) {
        const dt = (now - st.updated) / 1000;
        if (dt > 0.05 && dt < 1.5) {
          st.vx = (rp.x - st.tx) / dt;
          st.vy = (rp.y - st.ty) / dt;
        } else { st.vx = 0; st.vy = 0; }
        st.tx = rp.x; st.ty = rp.y;
        st.dir = rp.dir; st.d = rp.d; st.w = rp.w; st.a = rp.a; st.name = rp.name;
        st.updated = now;
        st.history = st.history || [];
        st.history.push({ x: rp.x, y: rp.y, t: now });
        if (st.history.length > 8) st.history.shift();
      } else {
        this.remoteState.set(rp.id, {
          id: rp.id, name: rp.name, tx: rp.x, ty: rp.y, dir: rp.dir, d: rp.d, w: rp.w, a: rp.a,
          rx: rp.x, ry: rp.y, vx: 0, vy: 0, updated: now,
          history: [{ x: rp.x, y: rp.y, t: now }],
        });
      }
    }
    for (const id of [...this.remoteState.keys()]) if (!ids.has(id)) this.remoteState.delete(id);
  }

  clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------- update ----------
  update(dt) {
    if (this.dead) { this.deathT -= dt; if (this.deathT <= 0) this.respawn(); return; }
    this.updateWeather(dt);
    this.updatePlayer(dt);
    // мультиплеер: snapshot interpolation с буфером 100 мс + dead reckoning
    const now = Date.now();
    const renderTime = now - 100;
    const remotes = [];
    for (const st of this.remoteState.values()) {
      const h = st.history || [];
      let targetX = st.tx, targetY = st.ty;
      if (h.length >= 2) {
        let prev = null, next = null;
        for (let i = 0; i < h.length; i++) {
          if (h[i].t <= renderTime) prev = h[i];
          if (h[i].t >= renderTime) { next = h[i]; break; }
        }
        if (!prev) prev = h[0];
        if (!next) next = h[h.length - 1];
        if (prev && next && prev !== next) {
          const span = next.t - prev.t;
          const frac = span > 0 ? (renderTime - prev.t) / span : 0;
          const f = Math.max(0, Math.min(1, frac));
          targetX = prev.x + (next.x - prev.x) * f;
          targetY = prev.y + (next.y - prev.y) * f;
        } else if (next) {
          // dead reckoning после последнего снапшота
          const age = Math.min(0.2, Math.max(0, (renderTime - next.t) / 1000));
          targetX = next.x + (st.vx || 0) * age;
          targetY = next.y + (st.vy || 0) * age;
        }
      } else if (h.length === 1) {
        const age = Math.min(0.2, Math.max(0, (renderTime - h[0].t) / 1000));
        targetX = h[0].x + (st.vx || 0) * age;
        targetY = h[0].y + (st.vy || 0) * age;
      }
      const k = Math.min(1, dt * 14);
      st.rx += (targetX - st.rx) * k;
      st.ry += (targetY - st.ry) * k;
      remotes.push({ id: st.id, name: st.name, x: st.tx, y: st.ty, rx: st.rx, ry: st.ry, dir: st.dir, d: st.d, w: st.w, a: st.a });
    }
    this.remotePlayers = remotes;
    this.updateWorldRole(dt);
    // мультиплеер: отправка позиции (в подземелье тоже, чтобы другие игроки знали, что я не в мире)
    if (this.p) {
      this.netT -= dt;
      if (this.netT <= 0) {
        const d = this.dungeon ? 1 : 0;
        const sx = this.dungeon ? this.overworldPos.x : this.player.x, sy = this.dungeon ? this.overworldPos.y : this.player.y;
        const dir = Math.atan2(this.player.dy, this.player.dx);
        const w = this.p.equip.weapon || '', a = this.p.equip.armor || '';
        // отправляем только при изменении или по таймеру (экономия трафика и нагрузки)
        const last = this._lastNetSent;
        const moved = !last || Math.hypot(sx - last.x, sy - last.y) > 0.015 || last.d !== d || last.w !== w || last.a !== a || (Date.now() - (last.t || 0)) > 400;
        if (moved) {
          Net.sendState(sx, sy, dir, this.p.name, d, w, a);
          this._lastNetSent = { x: sx, y: sy, d, w, a, t: Date.now() };
          this.netT = 0.06;
        } else {
          this.netT = 0.2;
        }
      }
    }
    // сердцебиение своей палатки на рынке
    if (this.myStall >= 0) {
      this.stallT -= dt;
      if (this.stallT <= 0) { this.stallT = 3; if (Net.marketHeartbeat) Net.marketHeartbeat(this.myStall); }
    }
    this.updateTelegraphs(dt);
    if (this.dungeon) { this.updateDungeonTrigger(); }
    else {
      if (this.isWorldHost) this.spawnEnemies(dt);
      this.worldPubT -= dt;
      if (this.isWorldHost && this.worldPubT <= 0) { this.worldPubT = 0.15; this.publishWorld(); }
    }
    if (this.worldGhost) this.updateGhostEnemies(dt); else this.updateEnemies(dt);
    this.updatePet(dt);
    this.updateFishing(dt);
    this.updateArrows(dt);
    this.updateGroundItems(dt);
    this.updateArena(dt);
    if (this.dungeon && this.dungeon.isEternity) this.updateEternity(dt);
    this.updateFx(dt);
    this.near = this.findNear();
    // сохранение
    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = SAVE_EVERY; this.save(); }
    this.cam.shake = Math.max(0, this.cam.shake - dt * 22);
    // слежка админа: камера следует за выбранным игроком (только за ним, без борьбы с камерой игрока)
    if (this.spectate) {
      const rp = this.remotePlayers.find(p => p.id === this.spectate.id);
      if (rp) {
        this.cam.x += (rp.x - this.cam.x) * Math.min(1, dt * 8);
        this.cam.y += (rp.y - this.cam.y) * Math.min(1, dt * 8);
      } else if (!this.dungeon) {
        this.spectate = null;
        this.hooks.onSpectateLost && this.hooks.onSpectateLost();
      }
    } else {
      this.cam.x += (this.player.x - this.cam.x) * Math.min(1, dt * 8);
      this.cam.y += (this.player.y - this.cam.y) * Math.min(1, dt * 8);
    }
  }

  updateWeather(dt) {
    this.dayTime += dt;
    this.weatherT -= dt;
    if (this.weatherT <= 0) {
      this.weatherT = 70 + Math.random() * 90;
      const r = Math.random();
      if (r < 0.45) this.weather = 'clear';
      else if (r < 0.75) this.weather = 'rain';
      else this.weather = 'fog';
      this.raindrops = [];
    }
    if (this.weather === 'rain') {
      const spawn = Math.floor(dt * 180);
      for (let i = 0; i < spawn; i++) {
        this.raindrops.push({ x: Math.random() * this.w, y: -5 - Math.random() * 20, v: 320 + Math.random() * 180, len: 8 + Math.random() * 10 });
      }
      for (const d of this.raindrops) { d.y += d.v * dt; d.x += 20 * dt; }
      this.raindrops = this.raindrops.filter(d => d.y < this.h + 10);
      if (this.raindrops.length > 400) this.raindrops = this.raindrops.slice(-400);
    } else {
      this.raindrops = [];
    }
  }

  updatePlayer(dt) {
    const pl = this.player, st = this.stats();
    const lastX = pl.x, lastY = pl.y;
    let mx = 0, my = 0;
    // в палатке на рынке игрок сидит — ходить нельзя; во время слежки тоже стоим
    if (this.myStall < 0 && !this.spectate) {
      if (this.keys.has('w') || this.keys.has('arrowup')) my -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) my += 1;
      if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
    }
    pl.moving = !!(mx || my);
    const spd = st.spd;
    if (pl.moving) {
      const l = Math.hypot(mx, my) || 1;
      mx /= l; my /= l;
      pl.dx = mx; pl.dy = my;
      pl.walk += dt;
      this.moveEnt(pl, mx * spd * dt, my * spd * dt, pl.r);
    } else {
      this.moveEnt(pl, 0, 0, pl.r);
    }
    // удержание в безопасной зоне: нет ограничений, просто ходим
    pl.hitT = Math.max(0, pl.hitT - dt);
    pl.attackT = Math.max(0, pl.attackT - dt);
    pl.attackCd = Math.max(0, pl.attackCd - dt);
    if (pl.attackT > 0) {
      pl.swingAngle += dt * 9;
    } else {
      pl.swingAngle = 0;
    }
    // мышь в мировые координаты
    const s = PX;
    const wx = this.cam.x + (this.mouse.x - this.w / 2) / s;
    const wy = this.cam.y + (this.mouse.y - this.h / 2) / s;
    const md = Math.hypot(wx - pl.x, wy - pl.y);
    if (md > 0.05) { pl.dx = (wx - pl.x) / md; pl.dy = (wy - pl.y) / md; }
    // атака мышкой
    if ((this.mouse.down || this.keys.has(' ')) && pl.attackCd <= 0 && this.myStall < 0 && !this.spectate && !(this.arena && this.arena.frozen)) this.attack();
    // античит: ограничение скорости перемещения
    const moved = Math.hypot(pl.x - lastX, pl.y - lastY);
    const maxMove = st.spd * dt * 1.5 + 0.05;
    if (moved > maxMove && !this.dungeon && !this.god) { pl.x = lastX; pl.y = lastY; }
    // детект читов: телепорт/сквозь стены -> бан
    // античит: детект читов
    if (!this.isAdmin()) {
      if (this.god) { this.god = false; this._cheatStrikes = (this._cheatStrikes || 0) + 2; }
      if (this.noclip) { this.noclip = false; this._cheatStrikes = (this._cheatStrikes || 0) + 2; }
      const st2 = this.stats();
      if (st2.spd > 12.5 || st2.dmg > 10000) this._cheatStrikes = (this._cheatStrikes || 0) + 2;
    }
    if (!this.dungeon && !this.god && !this.isAdmin()) {
      if (moved > maxMove * 2) this._cheatStrikes = (this._cheatStrikes || 0) + 1;
      if (this.blockedTile(Math.floor(pl.x), Math.floor(pl.y))) this._cheatStrikes = (this._cheatStrikes || 0) + 1;
      if (this.p.hp > this.stats().maxHp) { this.p.hp = this.stats().maxHp; this._cheatStrikes = (this._cheatStrikes || 0) + 1; }
      if ((this._cheatStrikes || 0) >= 5) { this._banSelf(); this._cheatStrikes = 0; }
    }
  }

  moveEnt(ent, dx, dy, r) {
    if (this.noclip && ent === this.player) { ent.x += dx; ent.y += dy; return; }
    if (this.collides(ent.x, ent.y, r)) { ent.x += dx; ent.y += dy; return; }
    // по X
    if (!this.collides(ent.x + dx, ent.y, r)) ent.x += dx;
    else { // скольжение
      const sx = Math.sign(dx) * 0.001;
      if (!this.collides(ent.x + sx, ent.y, r)) ent.x += sx;
    }
    if (!this.collides(ent.x, ent.y + dy, r)) ent.y += dy;
    else {
      const sy = Math.sign(dy) * 0.001;
      if (!this.collides(ent.x, ent.y + sy, r)) ent.y += sy;
    }
  }

  collides(x, y, r) {
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), y0 = Math.floor(y - r), y1 = Math.floor(y + r);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (this.blockedTile(tx, ty)) return true;
    }
    if (this.dungeon) {
      // на арене есть столики торговцев и стойка «Выйти на бой»
      if (this.dungeon.isArena) {
        for (const s of ARENA_SHOPS) if (Math.abs(x - s.x) < 0.75 + r && Math.abs(y - s.y) < 0.55 + r) return true;
        if (Math.abs(x - ARENA_SIGN.x) < 0.45 + r && Math.abs(y - ARENA_SIGN.y) < 0.45 + r) return true;
      }
      if (this.dungeon.isClanFortress) {
        for (const s of (this.dungeon.shops || [])) if (Math.abs(x - s.x) < 0.75 + r && Math.abs(y - s.y) < 0.55 + r) return true;
        if (this.dungeon.board && Math.abs(x - this.dungeon.board.x) < 0.55 + r && Math.abs(y - this.dungeon.board.y) < 0.42 + r) return true;
        if (this.dungeon.workbench && Math.abs(x - this.dungeon.workbench.x) < 0.62 + r && Math.abs(y - this.dungeon.workbench.y) < 0.55 + r) return true;
        if (this.dungeon.enchanter && Math.abs(x - this.dungeon.enchanter.x) < 0.62 + r && Math.abs(y - this.dungeon.enchanter.y) < 0.55 + r) return true;
        for (const c of (this.dungeon.chests || [])) if (Math.abs(x - c.x) < 0.45 + r && Math.abs(y - c.y) < 0.45 + r) return true;
        for (const f of (this.dungeon.furniture || [])) {
          if (f.type === 'carpet' || f.type === 'toilet') continue;
          const hw = (f.w || 1) / 2, hh = (f.h || 1) / 2;
          if (Math.abs(x - f.x) < hw + r - 0.05 && Math.abs(y - f.y) < hh + r - 0.05) return true;
        }
      }
      // сундуки с ресурсами в обычных подземельях
      for (const c of (this.dungeon.chests || [])) if (!c.opened && Math.abs(x - c.x) < 0.45 + r && Math.abs(y - c.y) < 0.45 + r) return true;
      return false;
    }
    for (const s of SHOPS) {
      const bx = 0.5 + s.tx, by = 0.5 + s.ty;
      if (Math.abs(x - bx) < 0.62 + r && Math.abs(y - by) < 0.55 + r) return true;
    }
    for (const b of BOARDS) {
      const bx = 0.5 + b.tx, by = 0.5 + b.ty;
      if (Math.abs(x - bx) < 0.55 + r && Math.abs(y - by) < 0.42 + r) return true;
    }
    for (const st of MARKET.stalls) {
      if (Math.abs(x - st.x) < 0.88 + r && Math.abs(y - st.y) < 0.5 + r) return true;
    }
    // верстак на спавне
    if (Math.abs(x - WORKBENCH.x) < 0.62 + r && Math.abs(y - WORKBENCH.y) < 0.55 + r) return true;
    return false;
  }

  blockedTile(tx, ty) {
    if (this.dungeon) {
      const d = this.dungeon;
      if (tx < 0 || ty < 0 || tx >= d.W || ty >= d.H) return true;
      const t = d.tiles[ty * d.W + tx];
      if (t === 3) return true; // ворота арены: бойцы попадают внутрь телепортом
      if (t !== 1) return true;
      if (d.gateClosed && d.gate && tx === d.gate.x && (ty === d.gate.y0 || ty === d.gate.y1)) return true;
      return false;
    }
    return this.world.blockedTile(tx, ty, this.time * 1000);
  }

  lineClear(x0, y0, x1, y1, r) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(d / 0.2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.collides(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r)) return false;
    }
    return true;
  }

  dropItem(id, n, ench) {
    const p = this.p; if (!p) return false;
    n = Math.floor(+n || 0); if (!Number.isFinite(n) || n < 1) n = 1;
    const idx = p.inv.findIndex(s => s && s.id === id && ((s.ench || null) === (ench || null)));
    if (idx < 0) return false;
    const sl = p.inv[idx];
    const take = Math.min(n, sl.n);
    sl.n -= take;
    if (sl.n <= 0) p.inv.splice(idx, 1);
    const ang = Math.atan2(this.player.dy || 0, this.player.dx || 1);
    const gx = this.player.x + Math.cos(ang) * 0.9;
    const gy = this.player.y + Math.sin(ang) * 0.9;
    const exist = this.groundItems.find(gi => gi.dungeon === this.dungeon && gi.id === id && ((gi.ench || null) === (ench || null)) && Math.hypot(gi.x - gx, gi.y - gy) < 0.6);
    if (exist) { exist.n += take; exist.t = Math.max(exist.t || 0, 0.6); }
    else this.groundItems.push({ id, n: take, ench: ench && ENCHANTMENTS[ench] ? ench : null, x: gx, y: gy, dungeon: this.dungeon, t: 0.6 });
    return true;
  }

  updateGroundItems(dt) {
    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const gi = this.groundItems[i];
      if (gi.dungeon !== this.dungeon) continue;
      if ((gi.t || 0) > 0) { gi.t -= dt; continue; }
      if (Math.hypot(gi.x - this.player.x, gi.y - this.player.y) < 1.5) {
        if (this.addItem(gi.id, gi.n, gi.ench)) this.groundItems.splice(i, 1);
      }
    }
  }

  pickupGroundItems(radius) {
    radius = radius || 1.2;
    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const gi = this.groundItems[i];
      if (gi.dungeon !== this.dungeon) continue;
      if (Math.hypot(gi.x - this.player.x, gi.y - this.player.y) <= radius) {
        if (this.addItem(gi.id, gi.n, gi.ench)) this.groundItems.splice(i, 1);
      }
    }
  }

  findNear() {
    const pl = this.player;
    if (this.dungeon) {
      const d = this.dungeon;
      if (Math.hypot(pl.x - d.exit.x, pl.y - d.exit.y) < 1.1) return { type: 'exit', id: 'exit', name: 'Выход из подземелья', x: d.exit.x, y: d.exit.y };
      if (d.bossDead && Math.hypot(pl.x - d.exit2.x, pl.y - d.exit2.y) < 1.1) return { type: 'exit', id: 'exit2', name: 'Выход из подземелья', x: d.exit2.x, y: d.exit2.y };
      if (d.isArena) {
        let best = null, bd = 1e9;
        const check = (o, range) => { const dd = Math.hypot(pl.x - o.x, pl.y - o.y); if (dd < range && dd < bd) { bd = dd; best = o; } };
        for (const s of ARENA_SHOPS) { const sh = SHOPS.find(x => x.id === s.shop) || (s.shop === 'forge' ? { id: 'forge', name: 'Кузнец' } : null); if (sh) check({ type: 'shop', id: sh.id, name: sh.name, x: s.x, y: s.y }, 2.0); }
        const fighting = this.arena && this.arena.fight;
        const signName = fighting ? 'Арена: идёт бой' : (this.arenaQueued ? 'Арена: поиск боя (E — отменить)' : 'Арена: выйти на бой');
        check({ type: 'arenaFight', id: 'fight', name: signName, x: ARENA_SIGN.x, y: ARENA_SIGN.y }, 2.1);
        return best;
      }
      if (d.isClanFortress) {
        let best = null, bd = 1e9;
        const check = (o, range) => { const dd = Math.hypot(pl.x - o.x, pl.y - o.y); if (dd < range && dd < bd) { bd = dd; best = o; } };
        for (const s of (d.shops || [])) { const sh = SHOPS.find(x => x.id === s.shop) || (s.shop === 'forge' ? { id: 'forge', name: 'Кузнец' } : null); if (sh) check({ type: 'shop', id: sh.id, name: sh.name, x: s.x, y: s.y }, 2.0); }
        check({ type: 'board', id: 'clanleaders', name: 'Лидеры клана', x: d.board.x, y: d.board.y }, 1.9);
        if (d.workbench) check({ type: 'workbench', id: 'wb', name: 'Верстак', x: d.workbench.x, y: d.workbench.y }, 2.0);
        if (d.enchanter) check({ type: 'enchant', id: 'enc', name: 'Чаровальня', x: d.enchanter.x, y: d.enchanter.y }, 2.0);
        for (const c of (d.chests || [])) {
          if (c.opened) continue;
          // личный сундук: доступен только его владельцу
          if (String(c.owner || '').toLowerCase() !== String(this.p.name || '').toLowerCase()) continue;
          check({ type: 'chest', id: c.owner, name: `Сундук: ${c.owner}`, x: c.x, y: c.y }, 1.6);
        }
        return best;
      }
      // обычные подземелья: сундуки с ресурсами
      {
        let best = null, bd = 1e9;
        const check = (o, range) => { const dd = Math.hypot(pl.x - o.x, pl.y - o.y); if (dd < range && dd < bd) { bd = dd; best = o; } };
        for (const c of (d.chests || [])) if (!c.opened) check({ type: 'dchest', id: c.id, name: 'Сундук', x: c.x, y: c.y }, 1.6);
        if (best) return best;
      }
      return null;
    }
    let best = null, bd = 1e9;
    const check = (o, range) => { const d = Math.hypot(pl.x - o.x, pl.y - o.y); if (d < range && d < bd) { bd = d; best = o; } };
    for (const s of SHOPS) { if (s.tx == null || s.ty == null) continue; check({ type: 'shop', id: s.id, name: s.name, x: 0.5 + s.tx, y: 0.5 + s.ty }, 2.0); }
    for (const b of BOARDS) check({ type: 'board', id: b.id, name: b.name, x: 0.5 + b.tx, y: 0.5 + b.ty }, 1.9);
    check({ type: 'workbench', id: 'wb', name: 'Верстак', x: WORKBENCH.x, y: WORKBENCH.y }, 2.0);
    for (const p of PORTALS) check({ type: 'dungeon', id: p.id, name: `Подземелье «${p.name}»`, x: p.x, y: p.y }, 2.2);
    for (const cl of (loadClans() || [])) {
      if (cl.fortress) check({ type: 'clanfortress', id: cl.id, name: `Крепость клана «${cl.name}»`, x: cl.fortress.x, y: cl.fortress.y }, 2.2);
    }
    MARKET.stalls.forEach((st, i) => {
      const info = this.marketStalls[i];
      const myId = Net.getMyId ? Net.getMyId() : null;
      let name = 'Палатка · свободно';
      if (info) name = info.ownerId === myId ? 'Твоя палатка' : `Палатка · ${info.owner || 'Игрок'}`;
      check({ type: 'market', id: 'stall' + i, name, x: st.x, y: st.y }, 2.3);
    });
    return best;
  }

  // ---------- враги ----------
  spawnEnemies(dt) {
    if (this.enemies.filter(e => !e.dead).length >= MAX_ENEMIES) return;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 2.2 + Math.random() * 2.0;
    const pl = this.player;
    for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 14;
      const x = pl.x + Math.cos(a) * r, y = pl.y + Math.sin(a) * r;
      if (Math.hypot(x, y) < SAFE_RADIUS) continue;
      if (this.collides(x, y, 0.3)) continue;
      const t = pickEnemy(Math.hypot(x, y));
      this.addEnemy(t, x, y);
    }
  }

  addEnemy(type, x, y) {
    const b = ENEMIES[type]; if (!b) return null;
    const eid = ((Net.getMyId && Net.getMyId()) || 'solo') + '-' + (this.eidSeq = (this.eidSeq || 0) + 1);
    const lvl = this.p.level || 1;
    const hpM = b.boss ? Math.min(1.6, 1 + 0.05 * (lvl - 1)) : (1 + Math.min(1.5, 0.085 * (lvl - 1)));
    const dmgM = b.boss ? Math.min(1.6, 1 + 0.05 * (lvl - 1)) : (1 + Math.min(1.0, 0.06 * (lvl - 1)));
    const goldM = 1 + 0.03 * (lvl - 1);
    const xpM = 1 + 0.05 * (lvl - 1);
    const hp = Math.round(b.hp * hpM);
    const dmg = Math.round(b.dmg * dmgM);
    const gold = Array.isArray(b.gold) ? [Math.round(b.gold[0] * goldM), Math.round(b.gold[1] * goldM)] : b.gold;
    const xp = Math.round(b.xp * xpM);
    const e = {
      eid, ghost: false,
      type, base: b.boss ? type.slice(5) : type, name: b.name, boss: !!b.boss, isBoss: !!b.boss,
      x, y, r: b.r, color: b.color, hp, hpMax: hp, dmg, speed: b.speed, xp, gold, drops: b.drops,
      aggro: false, aggroR: b.aggro, atkCd: 0.4, atkCdMax: b.atkCd, hitT: 0,
      wanderT: 1 + Math.random() * 2, wx: 0, wy: 0, dead: false, seed: Math.random() * 1000, anim: 0,
      path: null, pathT: Math.random() * 0.4, lastX: x, lastY: y, stuckT: 0, unstickT: 0, ux: 0, uy: 0,
      abilityCd: 2 + Math.random() * 2, abilities: b.abilities || null, minions: b.minions || null,
      minionCount: b.minionCount || 0, dashT: 0, dashWind: 0, dashHit: false, enrage: 1, enraged: false, elite: false,
      hop: 0, hopT: 0.15 + Math.random() * 0.5, hopVx: 0, hopVy: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1, strafeT: 1 + Math.random() * 2,
      lungeT: 0, lungeWind: 0, lungeVx: 0, lungeVy: 0, lungeCd: 1 + Math.random() * 2,
      zigPhase: Math.random() * 10, stompOn: false, moveT: Math.random() * 0.6,
      lastAttacker: 'player',
    };
    this.enemies.push(e);
    return e;
  }

  // Кто цель врага: ближайший игрок (я или другой онлайн-игрок), который не на спавне
  pickEnemyTarget(e) {
    let best = null, bd = Infinity;
    const consider = (x, y, r, kind, id) => {
      if (Math.hypot(x, y) < SAFE_RADIUS - 0.5) return; // на спавне и рынке не трогают
      const d = Math.hypot(x - e.x, y - e.y);
      if (d < bd) { bd = d; best = { x, y, r, kind, id }; }
    };
    if (e.lastAttacker === 'pet' && this.pet) {
      consider(this.pet.x, this.pet.y, this.pet.r, 'pet', null);
    } else if (!this.dead) {
      consider(this.player.x, this.player.y, this.player.r, 'local', null);
    }
    for (const rp of (this.remotePlayers || [])) consider(rp.x, rp.y, 0.3, 'remote', rp.id);
    return best;
  }

  damageTarget(tg, dmg, src) {
    if (tg.kind === 'pet') {
      this.damagePet(dmg, src);
      return;
    }
    if (tg.kind === 'local') {
      if (src && src.curseT > 0) return; // порча: враг не наносит урона игроку
      this.damagePlayer(dmg, src);
    } else if (tg.kind === 'enemy' && tg.ref && !tg.ref.dead) {
      // одержимость: враг бьёт своих
      const t = tg.ref;
      t.hp -= dmg; t.hitT = 0.18;
      this.addText(t.x, t.y - t.r, String(Math.round(dmg)), '#ffb3b3', 15);
      this.spawnParticles(t.x, t.y, '#ffb3b3', 5);
      if (t.hp <= 0) this.killEnemy(t);
    } else if (tg.kind === 'remote') {
      if (src && src.curseT > 0) return;
      if (Net.sendWorldHurt) Net.sendWorldHurt(tg.id, dmg);
    }
  }

  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.hitT = Math.max(0, e.hitT - dt);
      e.atkCd = Math.max(0, e.atkCd - dt);
      e.anim += dt;
      // эффекты свитков
      e.obsT = Math.max(0, (e.obsT || 0) - dt);
      e.blindT = Math.max(0, (e.blindT || 0) - dt);
      e.curseT = Math.max(0, (e.curseT || 0) - dt);
      e.vampT = Math.max(0, (e.vampT || 0) - dt);
      // горение от зачарования
      if (!e.ghost) {
        e.burnT = Math.max(0, (e.burnT || 0) - dt);
        if (e.burnT > 0) {
          e.burnAcc = (e.burnAcc || 0) + dt;
          while (e.burnAcc >= 0.5) {
            e.burnAcc -= 0.5;
            const td = Math.max(1, Math.round((e.burnDps || 1) * 0.5));
            e.hp -= td;
            this.addText(e.x, e.y - e.r, td + '🔥', '#ff7a2a', 14);
            this.spawnParticles(e.x, e.y, '#ff7a2a', 3);
            if (e.hp <= 0) { this.killEnemy(e); break; }
          }
          if (e.dead) continue;
        } else {
          e.burnAcc = 0;
        }
      }
      // в подземелье враги локальные и гоняются только за мной
      let tg = this.dungeon ? (this.dead ? null : (e.lastAttacker === 'pet' && this.pet ? { x: this.pet.x, y: this.pet.y, r: this.pet.r, kind: 'pet', id: null } : { x: this.player.x, y: this.player.y, r: this.player.r, kind: 'local', id: null })) : this.pickEnemyTarget(e);
      // слепота: враг не видит игрока
      if (e.blindT > 0) tg = null;
      // одержимость: враг идёт и бьёт своих
      if (e.obsT > 0) {
        let ally = null, ad = Infinity;
        for (const o of this.enemies) {
          if (o === e || o.dead) continue;
          const dd2 = Math.hypot(o.x - e.x, o.y - e.y);
          if (dd2 < ad) { ad = dd2; ally = o; }
        }
        tg = ally ? { x: ally.x, y: ally.y, r: ally.r, kind: 'enemy', id: null, ref: ally } : null;
      }
      if (!tg) {
        // не за кем гнаться (все на спавне) — враг просто гуляет
        e.aggro = false; e.path = null; e.hop = 0; e.lungeT = 0; e.lungeWind = 0;
        e.wanderT -= dt;
        if (e.wanderT <= 0) { e.wanderT = 1.6 + Math.random() * 2.4; const a = Math.random() * Math.PI * 2; const rr = Math.random() < 0.4 ? 0 : 0.45; e.wx = Math.cos(a) * rr; e.wy = Math.sin(a) * rr; }
        if (e.wx || e.wy) this.moveEnt(e, e.wx * dt, e.wy * dt, e.r);
        continue;
      }
      const pl = tg;
      e.tx = pl.x; e.ty = pl.y;
      const dx = pl.x - e.x, dy = pl.y - e.y, d = Math.hypot(dx, dy) || 0.001;
      if (d > 52) { e.dead = true; continue; }
      const playerSafe = false;

      if (e.isBoss && !playerSafe) {
        if (this.updateBoss(e, dt, dx, dy, d)) { /* занят рывком */ }
      }

      if (!playerSafe && (e.aggro || d < e.aggroR)) {
        e.aggro = true;
        if (e.isBoss && !e.enraged && e.hp < e.hpMax * 0.5) {
          e.enraged = true; e.enrage = 1.35; e.speed *= 1.15;
          this.addText(e.x, e.y - e.r - 0.6, 'ЯРОСТЬ!', '#ff5a3c', 24);
          this.spawnParticles(e.x, e.y, '#ff5a3c', 24);
        }
        // боссы бьют с дистанции и не подходят впритык
        const contact = e.r + pl.r + (e.isBoss ? 0.85 : 0.05);
        if (d > contact) {
          e.pathT -= dt;
          if (e.pathT <= 0 || !e.path) { e.pathT = 0.35 + Math.random() * 0.3; this.updateEnemyPath(e, pl); }
          let tx = pl.x, ty = pl.y;
          if (e.path && e.path.length) {
            while (e.path.length > 1 && Math.hypot(e.path[0].x - e.x, e.path[0].y - e.y) < 0.3) e.path.shift();
            tx = e.path[0].x; ty = e.path[0].y;
            if (e.path.length === 1) { tx = pl.x; ty = pl.y; }
          } else if (!this.lineClear(e.x, e.y, pl.x, pl.y, e.r * 0.8)) {
            // путь не найден и линии нет — стоим (не пытаемся протиснуться)
            tx = e.x; ty = e.y;
          }
          if (tx !== e.x || ty !== e.y) {
            let mx = tx - e.x, my = ty - e.y;
            const ml = Math.hypot(mx, my) || 1;
            mx /= ml; my /= ml;
            if (e.unstickT > 0) { e.unstickT -= dt; mx = e.ux; my = e.uy; }
            this.moveEnemySmart(e, dt, mx, my, d);
          }
          // детектор застревания
          e.stuckT += dt;
          if (e.stuckT >= 0.6) {
            const moved = Math.hypot(e.x - e.lastX, e.y - e.lastY);
            if (moved < 0.05 && e.base !== 'slime' && e.lungeWind <= 0) {
              e.pathT = 0; e.path = null;
              const a = Math.random() * Math.PI * 2;
              e.ux = Math.cos(a); e.uy = Math.sin(a); e.unstickT = 0.35;
            }
            e.lastX = e.x; e.lastY = e.y; e.stuckT = 0;
          }
        } else if (e.atkCd <= 0) {
          e.atkCd = e.atkCdMax;
          this.damageTarget(pl, e.dmg, e);
        }
      } else {
        e.path = null;
        e.wanderT -= dt;
        if (e.wanderT <= 0) { e.wanderT = 1.6 + Math.random() * 2.4; const a = Math.random() * Math.PI * 2; const r = Math.random() < 0.4 ? 0 : 0.45; e.wx = Math.cos(a) * r; e.wy = Math.sin(a) * r; }
        if (e.wx || e.wy) this.moveEnt(e, e.wx * dt, e.wy * dt, e.r);
      }
    }
    // расталкивание
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i], b = this.enemies[j];
        if (a.dead || b.dead || a.isBoss || b.isBoss) continue;
        const dd = Math.hypot(a.x - b.x, a.y - b.y);
        const minD = a.r + b.r;
        if (dd < minD && dd > 0.001) {
          const push = (minD - dd) * 0.5;
          const nx = (a.x - b.x) / dd, ny = (a.y - b.y) / dd;
          a.x += nx * push; a.y += ny * push;
          b.x -= nx * push; b.y -= ny * push;
        }
      }
    }
    // удалить мёртвых
    this.enemies = this.enemies.filter(e => !e.dead);
  }

  // Разное поведение врагов: слизень прыгает, волк кружит и делает рывки, и т.д.
  moveEnemySmart(e, dt, mx, my, d) {
    const base = e.base;
    const px = -my, py = mx; // перпендикуляр к направлению на игрока
    let vx = 0, vy = 0;

    if (e.isBoss) {
      const sp = e.dashT > 0 ? 0 : e.speed;
      vx = mx * sp; vy = my * sp;
    } else if (e.lungeT > 0) {
      // рывок волка или теневого рыцаря
      e.lungeT -= dt;
      vx = e.lungeVx; vy = e.lungeVy;
      if (e.lungeT <= 0) { e.pathT = 0; }
    } else if (e.lungeWind > 0) {
      // замах перед рывком: стоит на месте
      e.lungeWind -= dt;
      if (e.lungeWind <= 0) {
        const lx = (e.tx ?? this.player.x) - e.x, ly = (e.ty ?? this.player.y) - e.y;
        const ll = Math.hypot(lx, ly) || 1;
        const sp = e.speed * (base === 'shadow' ? 3.4 : 2.8);
        e.lungeVx = lx / ll * sp; e.lungeVy = ly / ll * sp;
        e.lungeT = base === 'shadow' ? 0.2 : 0.28;
      }
    } else if (base === 'slime') {
      // прыжками: присел — прыгнул — приземлился
      if (e.hop > 0) {
        e.hop += dt / 0.34;
        vx = e.hopVx; vy = e.hopVy;
        if (e.hop >= 1) { e.hop = 0; e.hopT = 0.42 + Math.random() * 0.35; vx = 0; vy = 0; }
      } else {
        e.hopT -= dt;
        if (e.hopT <= 0) {
          e.hop = 0.001;
          const sp = e.speed * 2.7;
          e.hopVx = mx * sp; e.hopVy = my * sp;
          vx = e.hopVx; vy = e.hopVy;
        }
      }
    } else if (base === 'wolf' || base === 'shadow') {
      // охотник: кружит вокруг игрока, потом делает рывок
      const radius = base === 'shadow' ? 3.0 : 3.5;
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.strafeDir = -e.strafeDir; e.strafeT = 1.2 + Math.random() * 2; }
      e.lungeCd -= dt;
      if (d > 6.2) {
        const w = Math.sin(e.anim * 5 + e.zigPhase) * 0.5;
        vx = (mx + px * w) * e.speed * 1.1;
        vy = (my + py * w) * e.speed * 1.1;
      } else if (e.lungeCd <= 0 && d < 5.2 && d > 1.4) {
        e.lungeCd = (base === 'shadow' ? 1.6 : 2.0) + Math.random() * 1.6;
        e.lungeWind = 0.22;
      } else {
        const radial = Math.max(-0.7, Math.min(1, (d - radius) * 0.6));
        vx = (mx * radial + px * e.strafeDir) * e.speed * 0.85;
        vy = (my * radial + py * e.strafeDir) * e.speed * 0.85;
      }
    } else if (base === 'skeleton') {
      // воин: идёт зигзагом, после удара игрока отступает
      const w = Math.sin(e.anim * 2.6 + e.zigPhase) * 0.4;
      if (e.hitT > 0.02 && d < 3) {
        vx = (-mx * 0.8 + px * e.strafeDir) * e.speed * 0.9;
        vy = (-my * 0.8 + py * e.strafeDir) * e.speed * 0.9;
      } else {
        vx = (mx + px * w) * e.speed * 0.85;
        vy = (my + py * w) * e.speed * 0.85;
      }
    } else if (base === 'golem') {
      // тяжёлые шаги: топает рывками с паузами
      e.moveT -= dt;
      if (e.moveT <= 0) {
        e.stompOn = !e.stompOn;
        e.moveT = e.stompOn ? 0.8 : 0.38;
        if (e.stompOn) {
          this.spawnParticles(e.x, e.y + e.r * 0.6, '#9a8a70', 5);
        }
      }
      if (e.stompOn) {
        vx = mx * e.speed * 1.5; vy = my * e.speed * 1.5;
      }
    } else {
      vx = mx * e.speed; vy = my * e.speed;
    }

    const sp = Math.hypot(vx, vy);
    if (sp < 0.001) return;
    const step = sp * dt;
    const ux = vx / sp, uy = vy / sp;
    const nx = e.x + ux * step, ny = e.y + uy * step;
    if (!this.dungeon && Math.hypot(nx, ny) < SAFE_RADIUS) { e.aggro = false; e.path = null; e.hop = 0; return; }
    this.moveEnt(e, ux * step, uy * step, e.r);
  }

  updateEnemyPath(e, pl) {
    const r = e.r * 0.85;
    if (this.lineClear(e.x, e.y, pl.x, pl.y, r)) { e.path = [{ x: pl.x, y: pl.y }]; return; }
    const sx = Math.floor(e.x), sy = Math.floor(e.y), gx = Math.floor(pl.x), gy = Math.floor(pl.y);
    const p = findPath((tx, ty) => this.blockedTile(tx, ty), sx, sy, gx, gy, 700);
    e.path = p && p.length ? p : null;
  }

  updateBoss(e, dt, dx, dy, d) {
    const pl = this.player;
    if (e.dashT > 0) {
      e.dashT -= dt;
      const ox = e.x, oy = e.y;
      this.moveEnt(e, e.dashX * e.dashSpeed * dt, e.dashY * e.dashSpeed * dt, e.r);
      if (Math.hypot(e.x - ox, e.y - oy) < e.dashSpeed * dt * 0.35) e.dashT = 0;
      if (!e.dashHit && Math.hypot(pl.x - e.x, pl.y - e.y) < e.r + pl.r + 0.25) { e.dashHit = true; this.damageTarget(pl, e.dmg * 1.5, e); }
      if (e.dashT <= 0) e.pathT = 0;
      return true;
    }
    if (e.dashWind > 0) {
      e.dashWind -= dt;
      if (e.dashWind <= 0) { e.dashT = 0.34; e.dashHit = false; }
      return true;
    }
    e.abilityCd = (e.abilityCd ?? 2.2) - dt * (e.enrage || 1);
    if (e.abilityCd <= 0 && d < 18) {
      e.abIdx = ((e.abIdx ?? -1) + 1) % e.abilities.length;
      const ab = e.abilities[e.abIdx];
      const base = { slam: 4.2, volley: 5.2, summon: 9, blink: 7, dash: 5.5 }[ab] || 5;
      e.abilityCd = base / (e.enrage || 1) * (0.85 + Math.random() * 0.35);
      this.bossAbility(e, ab, dx, dy, d);
    }
    return false;
  }

  bossAbility(e, ab, dx, dy, d) {
    const pl = this.player;
    if (ab === 'slam') {
      this.addTelegraph(e.x, e.y, 2.2 + e.r, 0.95, e.dmg * 1.5, '#ff5a3c');
      this.addText(e.x, e.y - e.r - 0.6, 'Удар!', '#ff9a6b', 18);
    } else if (ab === 'volley') {
      for (let i = 0; i < 3; i++) {
        let tx = pl.x, ty = pl.y;
        if (i > 0) { const a = Math.random() * Math.PI * 2, r = 1.4 + Math.random() * 1.6; tx += Math.cos(a) * r; ty += Math.sin(a) * r; }
        if (this.collides(tx, ty, 0.1)) { tx = pl.x; ty = pl.y; }
        this.addTelegraph(tx, ty, 1.35, 1.15, e.dmg * 1.25, '#ff8a3c');
      }
      this.addText(e.x, e.y - e.r - 0.6, 'Залп!', '#ffb36b', 18);
    } else if (ab === 'summon') {
      const list = e.minions || [];
      if (!list.length) return;
      const cnt = Math.min(e.minionCount || 2, Math.max(0, 24 - this.enemies.length));
      this.addText(e.x, e.y - e.r - 0.6, 'Призыв!', '#c58bff', 18);
      for (let i = 0; i < cnt; i++) {
        for (let t = 0; t < 8; t++) {
          const a = Math.random() * Math.PI * 2, r = 1.4 + Math.random() * 1.6;
          const x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r;
          if (this.collides(x, y, 0.35)) continue;
          const m = this.addEnemy(list[Math.floor(Math.random() * list.length)], x, y);
          if (m) { m.aggro = true; this.spawnParticles(x, y, '#c58bff', 8); }
          break;
        }
      }
    } else if (ab === 'blink') {
      for (let t = 0; t < 20; t++) {
        const a = Math.random() * Math.PI * 2, r = 1.6 + Math.random() * 1.4;
        const x = pl.x + Math.cos(a) * r, y = pl.y + Math.sin(a) * r;
        if (this.collides(x, y, e.r + 0.05)) continue;
        this.spawnParticles(e.x, e.y, '#c58bff', 14);
        e.x = x; e.y = y; e.path = null; e.pathT = 0;
        this.spawnParticles(x, y, '#ff5cf0', 14);
        break;
      }
    } else if (ab === 'dash') {
      e.dashX = dx / d; e.dashY = dy / d; e.dashSpeed = 8; e.dashWind = 0.6;
      this.addTelegraph(e.x, e.y, 1.1 + e.r, 0.5, 0, '#ffb03c');
      this.addText(e.x, e.y - e.r - 0.6, 'Рывок!', '#ffd27a', 18);
    }
  }

  addTelegraph(x, y, r, delay, dmg, color) {
    this.telegraphs.push({ x, y, r, t: 0, delay, dmg, color });
  }

  updateTelegraphs(dt) {
    let changed = false;
    for (const t of this.telegraphs) {
      t.t += dt;
      if (t.t >= t.delay) {
        t.done = true; changed = true;
        this.spawnParticles(t.x, t.y, t.color, 22);
        this.cam.shake = Math.max(this.cam.shake, 5);
        if (t.dmg > 0 && !this.dead) {
          const pl = this.player;
          if (Math.hypot(pl.x - t.x, pl.y - t.y) <= t.r + pl.r * 0.4) this.damagePlayer(t.dmg);
        }
      }
    }
    if (changed) this.telegraphs = this.telegraphs.filter(t => !t.done);
  }

  // ---------- бой ----------
  attack() {
    if (this.fish) return;
    const pl = this.player;
    const st = this.stats();
    // оружие из ячейки, а если она пуста — топор или кирка как оружие
    const w = this.activeWeapon();
    // наведён на дерево рядом и надет топор: вместо оружия берём топор
    if (this.axeItem()) {
      const hov = this.hoverTree();
      if (hov) {
        pl.attackCd = 0.32;
        pl.attackT = 0.22;
        pl.swingAngle = -1.05;
        this.pickupGroundItems(1.5);
        this.tryHarvest(hov[0], hov[1]);
        return;
      }
    }
    // лук: выстрел стрелой в сторону курсора
    if (w && w.bow) { this.shootArrow(w); return; }
    const _under = !!(w && (w.lvl || w.useLvl) && (this.p.level || 1) < (w.lvl || w.useLvl));
    pl.attackCd = 0.32 * (_under ? 1.25 : 1);
    pl.attackT = 0.22;
    pl.swingAngle = -1.05;
    this.pickupGroundItems(1.5);
    // урон
    const arc = 1.15, range = 1.35;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - pl.x, dy = e.y - pl.y;
      const dd = Math.hypot(dx, dy);
      if (dd > range + e.r) continue;
      const ang = Math.atan2(dy, dx);
      let diff = ang - Math.atan2(pl.dy, pl.dx);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > arc / 2) continue;
      const isCrit = Math.random() < st.crit;
      const isSuper = isCrit && Math.random() < 0.12;
      let dmg = Math.round(st.dmg * (isSuper ? 4 : (isCrit ? 2 : 1)));
      if (dmg > st.dmg * 4) this._cheatStrikes = (this._cheatStrikes || 0) + 1;
      // Меч пустоты: убивает с одного удара любого, кроме боссов
      if (w && w.oneshot && !e.isBoss) dmg = e.ghost ? Math.max(dmg, e.hp + e.hpMax) : Math.max(dmg, e.hp);
      if (e.ghost) {
        // враг чужой (ведёт хост) — отправляем удар хосту
        if (Net.sendWorldHit) Net.sendWorldHit({ eid: e.eid, dmg, crit: isCrit, fromName: this.p.name });
        e.hitT = 0.18; e.aggro = true;
        this.addText(e.x, e.y - e.r, (isSuper ? 'СУПЕР-КРИТ ' : (isCrit ? 'КРИТ ' : '')) + dmg, isSuper ? '#ff8a3c' : (isCrit ? '#ffd54a' : '#ffffff'), isSuper ? 24 : (isCrit ? 22 : 17));
        this.spawnParticles(e.x, e.y, '#ffd54a', 8);
        continue;
      }
      e.hp -= dmg;
      e.hitT = 0.18;
      this.addText(e.x, e.y - e.r, (isCrit ? 'КРИТ ' : '') + dmg, isCrit ? '#ffd54a' : '#ffffff', isCrit ? 22 : 17);
      this.spawnParticles(e.x, e.y, '#ffd54a', 8);
      // свиток: применяем к врагу, по которому пришёл удар; вампиризм лечит на урон
      if (this.scrollCharge) this.applyScroll(e, this.scrollCharge);
      if (e.vampT > 0) this.vampHeal(dmg);
      // зачарование огнём: поджигаем противника
      if (this.p.equipEnch && this.p.equipEnch.weapon === 'fire' && !e.ghost) {
        e.burnT = 3;
        e.burnDps = Math.max(1, Math.round(st.dmg * 0.25));
        e.burnAcc = 0;
        this.spawnParticles(e.x, e.y, '#ff7a2a', 6);
      }
      // отбрасывание
      if (dd > 0.001) {
        const k = e.isBoss ? 0.04 : 0.18;
        e.x += (dx / dd) * k; e.y += (dy / dd) * k;
      }
      if (e.hp <= 0) this.killEnemy(e);
    }
    // PvP на арене: проверяем соперника
    if (this.arena && this.arena.fight && !this.arena.frozen) {
      const opp = this.arenaOppView();
      if (opp) {
        const dx = opp.x - pl.x, dy = opp.y - pl.y, dd = Math.hypot(dx, dy);
        if (dd <= range + 0.35) {
          const ang = Math.atan2(dy, dx);
          let diff = ang - Math.atan2(pl.dy, pl.dx);
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= arc / 2) {
            const isCrit2 = Math.random() < st.crit;
            this.arenaStrike(opp, Math.round(st.dmg * (isCrit2 ? 2 : 1)), isCrit2);
          }
        }
      }
    }
    const tx = Math.floor(pl.x + pl.dx * 0.9), ty = Math.floor(pl.y + pl.dy * 0.9);
    this.tryHarvest(tx, ty);
    this.tryHarvest(Math.floor(pl.x), Math.floor(pl.y));
  }

  shootArrow(w) {
    const pl = this.player, st = this.stats();
    const _under2 = !!(w && (w.lvl || w.useLvl) && (this.p.level || 1) < (w.lvl || w.useLvl));
    pl.attackCd = (w.speed || 0.55) * (_under2 ? 1.25 : 1);
    pl.attackT = 0.22;
    pl.swingAngle = -1.05;
    this.pickupGroundItems(1.5);
    const ang = Math.atan2(pl.dy, pl.dx);
    const sp = 15;
    const isCrit = Math.random() < st.crit;
    const isSuper = isCrit && Math.random() < 0.12;
    const dmg = Math.round(st.dmg * (isSuper ? 4 : (isCrit ? 2 : 1)));
    const sx = pl.x + Math.cos(ang) * 0.45, sy = pl.y + Math.sin(ang) * 0.45;
    this.arrows.push({ x: sx, y: sy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ang, dmg, crit: isCrit, superCrit: isSuper, oneShot: !!w.oneshot, dist: 0, maxDist: w.range || 7, color: w.color || '#d8c08a', dead: false });
    this.spawnParticles(sx, sy, '#ffe9b0', 3);
  }

  updateArrows(dt) {
    if (!this.arrows.length) return;
    for (const a of this.arrows) {
      if (a.dead) continue;
      a.x += a.vx * dt; a.y += a.vy * dt; a.dist += Math.hypot(a.vx, a.vy) * dt;
      if (a.dist >= a.maxDist) { a.dead = true; this.spawnParticles(a.x, a.y, a.color, 4); continue; }
      if (this.collides(a.x, a.y, 0.08)) { a.dead = true; this.spawnParticles(a.x, a.y, a.color, 5); continue; }
      let hit = null;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - a.x, e.y - a.y) <= e.r + 0.22) { hit = e; break; }
      }
      if (!hit) {
        // PvP на арене: стрела попала в соперника
        const opp = (this.arena && this.arena.fight && !this.arena.frozen) ? this.arenaOppView() : null;
        if (opp && Math.hypot(opp.x - a.x, opp.y - a.y) <= 0.5) {
          a.dead = true;
          this.arenaStrike(opp, a.dmg, a.crit);
        }
        continue;
      }
      a.dead = true;
      let admg = a.dmg;
      if (a.oneShot && !hit.isBoss) admg = hit.ghost ? Math.max(admg, hit.hp + hit.hpMax) : Math.max(admg, hit.hp);
      if (hit.ghost) {
        if (Net.sendWorldHit) Net.sendWorldHit({ eid: hit.eid, dmg: admg, crit: a.crit, fromName: this.p.name });
        hit.hitT = 0.18; hit.aggro = true;
        this.addText(hit.x, hit.y - hit.r, (a.superCrit ? 'СУПЕР-КРИТ ' : (a.crit ? 'КРИТ ' : '')) + admg, a.superCrit ? '#ff8a3c' : (a.crit ? '#ffd54a' : '#ffffff'), a.superCrit ? 24 : (a.crit ? 22 : 17));
        this.spawnParticles(hit.x, hit.y, '#ffd54a', 8);
        continue;
      }
      hit.aggro = true;
      hit.hp -= admg;
      hit.hitT = 0.18;
      this.addText(hit.x, hit.y - hit.r, (a.crit ? 'КРИТ ' : '') + admg, a.crit ? '#ffd54a' : '#ffffff', a.crit ? 22 : 17);
      this.spawnParticles(hit.x, hit.y, '#ffd54a', 8);
      if (this.scrollCharge) this.applyScroll(hit, this.scrollCharge);
      if (hit.vampT > 0) this.vampHeal(admg);
      if (this.p.equipEnch && this.p.equipEnch.weapon === 'fire' && !hit.ghost) {
        hit.burnT = 3;
        hit.burnDps = Math.max(1, Math.round(admg * 0.25));
        hit.burnAcc = 0;
        this.spawnParticles(hit.x, hit.y, '#ff7a2a', 6);
      }
      const k = hit.isBoss ? 0.03 : 0.12;
      hit.x += Math.cos(a.ang) * k; hit.y += Math.sin(a.ang) * k;
      if (hit.hp <= 0) this.killEnemy(hit);
    }
    this.arrows = this.arrows.filter(a => !a.dead);
  }

  // Топор из ячейки топора: больше добычи и шире радиус рубки.
  axeItem() {
    const id = this.p && this.p.equip ? this.p.equip.axe : null;
    const it = id ? ITEMS[id] : null;
    return it && it.axe ? it : null;
  }
  // Кирка из ячейки кирки: больше камня, руды и самоцветов.
  pickItem() {
    const id = this.p && this.p.equip ? this.p.equip.pick : null;
    const it = id ? ITEMS[id] : null;
    return it && it.pick ? it : null;
  }
  // Топор или кирка как оружие: топор в 2 раза слабее меча своего материала, кирка в 3 раза
  toolAsWeapon(id, k) {
    if (!id) return null;
    const tool = ITEMS[id];
    if (!tool) return null;
    const sw = ITEMS[SWORD_BY_MAT[String(id).split('_')[1]] || ''];
    if (!sw) return null;
    return Object.assign({}, sw, {
      toolId: id, name: tool.name, icon: tool.icon, color: tool.color || sw.color,
      dmg: Math.max(1, Math.round((sw.dmg || 1) * k)), fallback: true,
    });
  }
  toolWeapon() {
    const eq = (this.p && this.p.equip) || {};
    if (eq.weapon) return null;
    return this.toolAsWeapon(eq.axe, 0.5) || this.toolAsWeapon(eq.pick, 1 / 3);
  }
  activeWeapon() {
    const eq = (this.p && this.p.equip) || {};
    if (eq.weapon) return ITEMS[eq.weapon] || null;
    return this.toolWeapon();
  }
  isOreObj(obj) {
    return obj === O.ROCK || obj === O.GOLDVEIN || obj === O.CRYSTAL || obj === O.RUBYVEIN || obj === O.EMERALDVEIN || obj === O.COPPERVEIN || obj === O.SILVERVEIN || obj === O.SULFURVEIN;
  }
  isTreeObj(obj) {
    return obj === O.TREE || obj === O.APPLE_TREE || obj === O.PEAR_TREE || obj === O.PLUM_TREE;
  }
  // Дерево под прицелом рядом с игроком (для рубки топором вместо оружия).
  hoverTree() {
    if (!this.axeItem()) return null;
    const pl = this.player, s = PX;
    const wx = this.cam.x + (this.mouse.x - this.w / 2) / s;
    const wy = this.cam.y + (this.mouse.y - this.h / 2) / s;
    const tx = Math.floor(wx), ty = Math.floor(wy);
    if (!this.isTreeObj(objectAt(tx, ty))) return null;
    if (Math.hypot(tx + 0.5 - pl.x, ty + 0.5 - pl.y) > 2.2) return null;
    return [tx, ty];
  }
  findPetPath(sx, sy, tx, ty, r) {
    const start = { x: Math.floor(sx), y: Math.floor(sy) };
    const goal = { x: Math.floor(tx), y: Math.floor(ty) };
    if (start.x === goal.x && start.y === goal.y) return [{ x: tx, y: ty }];
    const inBounds = (x, y) => {
      if (this.dungeon) return x >= 0 && y >= 0 && x < this.dungeon.W && y < this.dungeon.H;
      return Math.abs(x - start.x) <= 40 && Math.abs(y - start.y) <= 40;
    };
    const passable = (x, y) => {
      if (!inBounds(x, y)) return false;
      const cx = x + 0.5, cy = y + 0.5;
      return !this.collides(cx, cy, r);
    };
    // если цель непроходима, попробуем соседнюю проходимую клетку
    if (!passable(goal.x, goal.y)) {
      const nbrs = [[1,0],[-1,0],[0,1],[0,-1]];
      let found = null;
      for (const [dx, dy] of nbrs) {
        if (passable(goal.x + dx, goal.y + dy)) { found = { x: goal.x + dx, y: goal.y + dy }; break; }
      }
      if (found) { goal.x = found.x; goal.y = found.y; }
      else return null;
    }
    if (!passable(start.x, start.y)) return null;
    const key = (x, y) => x + ',' + y;
    const visited = new Set([key(start.x, start.y)]);
    const parent = new Map();
    const q = [start];
    let foundGoal = false;
    while (q.length) {
      const cur = q.shift();
      if (cur.x === goal.x && cur.y === goal.y) { foundGoal = true; break; }
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = cur.x + dx, ny = cur.y + dy;
        const k = key(nx, ny);
        if (visited.has(k)) continue;
        if (!passable(nx, ny)) continue;
        visited.add(k);
        parent.set(k, cur);
        q.push({ x: nx, y: ny });
        if (visited.size > 5000) return null;
      }
    }
    if (!foundGoal && !parent.has(key(goal.x, goal.y))) {
      // goal may be start? handle
      if (!(start.x === goal.x && start.y === goal.y)) return null;
    }
    // reconstruct
    const tiles = [];
    let cur = goal;
    while (!(cur.x === start.x && cur.y === start.y)) {
      tiles.unshift(cur);
      const p = parent.get(key(cur.x, cur.y));
      if (!p) return null;
      cur = p;
    }
    tiles.unshift(start);
    // convert to centers, skip first (current tile)
    const centers = tiles.slice(1).map(t => ({ x: t.x + 0.5, y: t.y + 0.5 }));
    if (centers.length === 0) centers.push({ x: tx, y: ty });
    // append final target if not last
    const last = centers[centers.length - 1];
    if (Math.hypot(last.x - tx, last.y - ty) > 0.05) centers.push({ x: tx, y: ty });
    return centers;
  }

  hoverOre() {
    if (!this.pickItem()) return null;
    const pl = this.player, s = PX;
    const wx = this.cam.x + (this.mouse.x - this.w / 2) / s;
    const wy = this.cam.y + (this.mouse.y - this.h / 2) / s;
    const tx = Math.floor(wx), ty = Math.floor(wy);
    if (!this.isOreObj(objectAt(tx, ty))) return null;
    if (Math.hypot(tx + 0.5 - pl.x, ty + 0.5 - pl.y) > 2.2) return null;
    return [tx, ty];
  }
  giveLoot(id, amt, tx, ty) {
    if (amt <= 0) return;
    if (id === 'gold') { this.p.gold += amt; this.addText(tx + 0.5, ty + 0.5, '+' + amt + ' 🪙', '#ffd54a', 18); }
    else if (id === 'diamond' || id === 'diamonds') { this.p.diamonds += amt; this.addText(tx + 0.5, ty + 0.5, '+' + amt + ' 💎', '#8af0ff', 18); }
    else if (this.addItem(id, amt)) { this.addText(tx + 0.5, ty + 0.5, '+' + amt + ' ' + (ITEMS[id]?.icon || ''), '#e8f0ff', 18); }
    else { this.hooks.toast && this.hooks.toast('Инвентарь полон', 'warn'); }
  }
  giveNodeDrops(tx, ty, nodeDef, mult, kind) {
    for (const [id, mn, mx] of (nodeDef.drops || [])) {
      let amt = mn + Math.floor(Math.random() * (mx - mn + 1));
      const isTreeDrop = id === 'wood' || id === 'apple' || id === 'pear' || id === 'plum';
      const isOreDrop = id === 'stone' || id === 'copper' || id === 'silver' || id === 'sulfur' || id === 'ruby' || id === 'emerald' || id === 'diamond' || id === 'gold';
      const boosted = (kind === 'tree' && isTreeDrop) || (kind === 'ore' && isOreDrop);
      if (boosted && mult > 1) amt = Math.max(1, Math.round(amt * mult));
      this.giveLoot(id, amt, tx, ty);
    }
  }
  tryHarvest(tx, ty) {
    const obj = objectAt(tx, ty);
    const nodeDef = NODES[obj];
    if (!nodeDef) return;
    const isTree = this.isTreeObj(obj);
    const axe = isTree ? this.axeItem() : null;
    // дерево можно сломать только надетым топором, оружием — нельзя
    if (isTree && !axe) return;
    // камень и руду ломает только надетый кирка: оружием и руками — нельзя
    const isOre = !isTree && this.isOreObj(obj);
    const pick = isOre ? this.pickItem() : null;
    if (isOre && !pick) return;
    const now = this.time * 1000;
    const dmg = isTree ? Math.max(this.stats().dmg, Math.round((axe.mult || 1) * 14))
      : pick ? Math.max(this.stats().dmg, Math.round((pick.mult || 1) * 14)) : this.stats().dmg;
    const res = this.world.hitNode(tx, ty, dmg, now);
    if (!res || !res.depleted) return;
    const mult = isTree ? (axe.mult || 1) : (pick ? (pick.mult || 1) : 1);
    // лут при полном уничтожении
    this.giveNodeDrops(tx, ty, nodeDef, mult, isTree ? 'tree' : (pick ? 'ore' : null));
    // с дерева с шансом 40% падает палка
    if (isTree && Math.random() < 0.4) this.giveLoot('stick', 1, tx, ty);
    this.p.stats.mined = (this.p.stats.mined || 0) + 1;
    this.gainXp(nodeDef.xp, tx + 0.5, ty + 0.5);
    this.spawnParticles(tx + 0.5, ty + 0.5, '#cfe8ff', 12);
    // топор ломает деревья рядом
    if (axe && axe.radius > 0 && !this.dungeon) {
      const r = Math.ceil(axe.radius);
      const near = [];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (!dx && !dy) continue;
        if (Math.hypot(dx, dy) > axe.radius + 0.001) continue;
        const nx = tx + dx, ny = ty + dy;
        const nobj = objectAt(nx, ny);
        if (!this.isTreeObj(nobj)) continue;
        if (!this.world.isAlive(nx, ny, now)) continue;
        near.push([nx, ny, nobj]);
      }
      for (const [nx, ny, nobj] of near) {
        const nd = NODES[nobj]; if (!nd) continue;
        const r2 = this.world.hitNode(nx, ny, 1e9, now);
        if (!r2 || !r2.depleted) continue;
        this.giveNodeDrops(nx, ny, nd, mult, 'tree');
        if (Math.random() < 0.4) this.giveLoot('stick', 1, nx, ny);
        this.p.stats.mined = (this.p.stats.mined || 0) + 1;
        this.gainXp(nd.xp, nx + 0.5, ny + 0.5);
        this.spawnParticles(nx + 0.5, ny + 0.5, '#cfe8ff', 10);
      }
    }
  }

  killEnemy(e, killer) {
    e.dead = true;
    // сочные частицы при смерти
    this.spawnParticles(e.x, e.y, e.color || '#ff5a5a', e.isBoss ? 36 : 24);
    this.spawnParticles(e.x, e.y, '#ffffff', e.isBoss ? 16 : 10);
    if (e.isBoss) this.spawnParticles(e.x, e.y, '#ffd54a', 18);
    const p = this.p;
    const myId = Net.getMyId ? Net.getMyId() : null;
    const goldBase = Array.isArray(e.gold) ? (e.gold[0] + Math.floor(Math.random() * (e.gold[1] - e.gold[0] + 1))) : (e.gold || 0);
    const drops = [];
    for (const d of (e.drops || [])) {
      const id = d[0];
      let n = 0;
      if (d.length >= 3 && d[1] > 1) n = d[1] + Math.floor(Math.random() * (d[2] - d[1] + 1)); // [id, min, max] без шанса
      else if (Math.random() < (d[1] || 0)) n = d.length >= 3 ? Math.max(1, Math.round(d[2] || 1)) : 1;
      if (id && n > 0) drops.push({ i: id, n: Math.round(n) });
    }
    // добил другой игрок — награда уходит ему
    if (killer && myId && killer.id && killer.id !== myId && Net.sendWorldReward) {
      Net.sendWorldReward(killer.id, { gold: goldBase, xp: e.xp || 0, drops, kill: 1 });
      if (e.isBoss) this.onBossKilled(e);
      return;
    }
    const clan = this.clan;
    const goldM = (clan ? clanPerks(clan).gold : 1) * this.stats().goldMult;
    const g = Math.round(goldBase * goldM);
    p.gold += g;
    p.stats.kills = (p.stats.kills || 0) + 1;
    const _dist = Math.hypot((e.x || 0) - 0.5, (e.y || 0) - 0.5);
    if (_dist >= 120) {
      p.stats.killsDark = (p.stats.killsDark || 0) + 1;
      if (p.stats.killsDark % 50 === 0) {
        p.diamonds = Math.min(p.level * 100 + 500, (p.diamonds || 0) + 1);
        this.addText(e.x, e.y - e.r - 0.6, '+1 💎 (гарант)', '#7ff0ff', 16);
      }
    }
    this.gainXp(e.xp, e.x, e.y);
    this.addText(e.x, e.y - e.r, '+' + g + ' 🪙', '#ffd54a', 18);
    for (const d of drops) this.addItem(d.i, d.n);
    if (e.isBoss) this.onBossKilled(e);
  }

  onBossKilled(e) {
    const d = this.dungeon;
    if (d && d.isEternity) {
      // боссы в подземелье вечности: золото и трофей
      const bossType = e.bossType || 'boss_slime';
      const bd = ENEMIES[bossType] || {};
      const clan = this.clan;
      const goldM = (clan ? clanPerks(clan).gold : 1) * this.stats().goldMult;
      const gbase = Array.isArray(bd.gold) ? (bd.gold[0] + Math.floor(Math.random() * (bd.gold[1] - bd.gold[0] + 1))) : 120;
      const gold = Math.round(gbase * 2 * goldM);
      this.p.gold += gold;
      const trophyMap = { boss_slime: 'trophy_slime', boss_wolf: 'trophy_wolf', boss_skeleton: 'trophy_skeleton', boss_golem: 'trophy_golem', boss_shadow: 'trophy_shadow', boss_zombie: 'trophy_zombie' };
      const tr = trophyMap[bossType];
      if (tr && this.addItem(tr, 1)) {} else if (tr) this.hooks.toast && this.hooks.toast('Инвентарь полон: трофей не поместился!', 'warn');
      this.p.stats.bosses = (this.p.stats.bosses || 0) + 1;
      this.addText(e.x, e.y - 1.4, 'БОСС ПОВЕРЖЕН!', '#ffe066', 28);
      this.addText(e.x, e.y - 0.9, `+${gold} 🪙`, '#ffd54a', 18);
      this.hooks.toast && this.hooks.toast(`Босс вечности повержен: ${bd.name || e.name}! +${gold} 🪙${tr ? ' и ' + ITEMS[tr].icon + ' ' + ITEMS[tr].name : ''}`, 'good');
      this.spawnParticles(e.x, e.y, '#ffe066', 40);
      this.cam.shake = 12;
      this.save();
      return;
    }
    if (d && d.bossEnemy === e) {
      d.bossDead = true; d.gateClosed = false;
      const def = d.def, rw = def.reward;
      const clan = this.clan;
      const goldM = (clan ? clanPerks(clan).gold : 1) * this.stats().goldMult;
      const gold = Math.round((rw.gold[0] + Math.random() * (rw.gold[1] - rw.gold[0])) * goldM);
      this.p.gold += gold; this.p.diamonds += rw.diamonds;
      this.p.stats.bosses = (this.p.stats.bosses || 0) + 1;
      this.p.dungeons[def.id] = (this.p.dungeons[def.id] || 0) + 1;
      if (this.addItem(rw.trophy, 1)) {} else this.hooks.toast && this.hooks.toast('Инвентарь полон: трофей не поместился!', 'warn');
      for (const id of rw.extra) this.addItem(id, 1);
      this.addText(e.x, e.y - 1.4, 'ПОБЕДА!', '#ffe066', 30);
      this.addText(e.x, e.y - 0.8, `+${gold} 🪙 · +${rw.diamonds} 💎`, '#ffd54a', 18);
      this.hooks.toast && this.hooks.toast(`Босс повержен! Награда: ${gold} 🪙, ${rw.diamonds} 💎, ${ITEMS[rw.trophy].icon} ${ITEMS[rw.trophy].name} и зелья`, 'good');
      this.spawnParticles(e.x, e.y, '#ffe066', 40);
      this.cam.shake = 12;
      this.save();
    } else {
      this.hooks.toast && this.hooks.toast(`Босс повержен: ${e.name}!`, 'good');
    }
  }

  gainXp(amount, x, y) {
    const p = this.p;
    const mult = this.clan ? clanPerks(this.clan).xp : 1;
    const gain = Math.max(1, Math.round(amount * mult));
    p.xp += gain; p.stats.xpTotal = (p.stats.xpTotal || 0) + gain;
    const need = xpNeed(p.level);
    if (p.level < 100 && p.xp >= need) {
      p.xp -= need; p.level += 1;
      this.addText(x, y - 0.6, 'УРОВЕНЬ ' + p.level + '!', '#ffe066', 24);
      this.spawnParticles(x, y, '#ffe066', 24);
      this.hooks.toast && this.hooks.toast('Новый уровень: ' + p.level, 'good');
    }
    this.addText(x, y, '+' + gain + ' XP', '#bfe9ff', 15);
  }

  damagePet(dmg, src) {
    const pet = this.pet; if (!pet) return;
    pet.hitT = (pet.hitT || 0) + 0.18;
    this.spawnParticles(pet.x, pet.y, '#ff6b6b', 6);
    // питомец бессмертный: не умирает
  }

  damagePlayer(dmg, src) {
    if (this.god || this.dead) return;
    this.lastHurtT = this.time;
    const st = this.stats();
    let dmg2 = dmg;
    if (this.pet && this.pet.type === 'slime_baby') dmg2 = Math.round(dmg2 * 0.95);
    const effDef = (src && src.isBoss) ? st.def * 0.8 : st.def;
    const raw = Math.max(1, Math.round((dmg2 - effDef) * st.dmgTaken));
    this.p.hp -= raw;
    // зачарование «Шипы»: отражаем часть урона врагу
    if (this.p.equipEnch && this.p.equipEnch.armor === 'thorns' && src && src.hp !== undefined && !src.dead) {
      const th = Math.max(1, Math.round(raw * 0.15));
      src.hp -= th; src.hitT = 0.15;
      this.addText(src.x, src.y - (src.r || 0.4), '-' + th + ' 🌵', '#9cff9c', 14);
      if (src.hp <= 0) this.killEnemy(src);
    }
    this.player.hitT = 0.22;
    this.hurtFlash = 0.35;
    this.cam.shake = 6;
    this.addText(this.player.x, this.player.y - 0.5, '-' + raw, '#ff5a5a', 20);
    this.spawnParticles(this.player.x, this.player.y, '#ff5a5a', 10);
    if (this.p.hp <= 0) this.die();
  }

  die() {
    this.standStall(true);
    this.dead = true; this.deathT = 2.6;
    const p = this.p;
    const loss = Math.round(p.gold * 0.10);
    p.gold = Math.max(0, p.gold - loss);
    if (this.dungeon) { this.overworldPos = { x: 0.5, y: 0.5 }; }
    this.hooks.onDeath && this.hooks.onDeath(loss);
  }

  respawn() {
    this.dead = false; this.deathT = 0;
    const p = this.p;
    const st = this.stats();
    p.hp = st.maxHp;
    if (this.dungeon) { if (this.dungeon.isArena) this.arenaCleanup(); this.dungeon = null; this.enemies = []; this.telegraphs = []; }
    this.player.x = 0.5; this.player.y = 0.5;
    this.overworldPos = { x: 0.5, y: 0.5 };
    this.cam.x = 0.5; this.cam.y = 0.5;
    if (this.pet) { this.pet.x = 1.1; this.pet.y = 0.6; }
    this.spawnParticles(0.5, 0.5, '#6fe8ff', 24);
  }

  // ---------- инвентарь ----------
  addItem(id, n, ench) {
    const p = this.p, cap = this.capacity();
    if (!ITEMS[id]) return false;
    n = Math.floor(+n || 0);
    if (!Number.isFinite(n) || n < 1) return false;
    const item = ITEMS[id];
    const stackable = !(item.type === 'weapon' || item.type === 'armor' || item.type === 'tool');
    let left = n;
    if (stackable) {
      for (const sl of p.inv) {
        if (sl && sl.id === id && sl.n < STACK) {
          const add = Math.min(left, STACK - sl.n);
          sl.n += add; left -= add;
          if (left <= 0) return true;
        }
      }
    }
    while (left > 0) {
      if (p.inv.length >= cap) return false;
      const stack = stackable ? Math.min(left, STACK) : 1;
      p.inv.push({ id, n: stack, ench: ench && ENCHANTMENTS[ench] ? ench : null });
      left -= stack;
      if (!stackable) break;
    }
    return left <= 0;
  }

  removeItem(id, n) {
    const p = this.p;
    n = Math.floor(+n || 0);
    if (!Number.isFinite(n) || n < 1) return true;
    let left = n;
    for (let i = p.inv.length - 1; i >= 0 && left > 0; i--) {
      const sl = p.inv[i];
      if (!sl || sl.id !== id) continue;
      const take = Math.min(left, sl.n);
      sl.n -= take; left -= take;
      if (sl.n <= 0) p.inv.splice(i, 1);
    }
    return left <= 0;
  }

  countItem(id) {
    return this.p.inv.filter(s => s && s.id === id).reduce((a, s) => a + (s.n || 0), 0);
  }

  canAdd(id, n) { const p = this.p; const cap = this.capacity(); if (p.inv.length < cap) return true; return p.inv.some(s => s && s.id === id && s.n < STACK); }

  equipFromInv(i) {
    const p = this.p;
    const sl = p.inv[i];
    if (!sl) return false;
    const it = ITEMS[sl.id];
    // уровень нужен не только для покупки, но и для ношения
    const need = it.useLvl || it.lvl || 0;
    if (need && (p.level || 1) < need - 2) {
      this.hooks.toast && this.hooks.toast(`Нужен уровень ${need} (у тебя ${p.level || 1}).`, 'warn');
      return false;
    }
    // на арене кузнечное оружие надевать нельзя
    if (it.type === 'weapon' && it.forge && this.dungeon && this.dungeon.isArena) {
      this.hooks.toast && this.hooks.toast('С кузнечным оружием на арену нельзя.', 'warn');
      return false;
    }
    if (it.type === 'weapon') { if (p.equip.weapon) this.addItem(p.equip.weapon, 1, p.equipEnch ? p.equipEnch.weapon : null); p.equip.weapon = sl.id; p.equipEnch = p.equipEnch || { weapon: null, armor: null }; p.equipEnch.weapon = sl.ench || null; p.inv.splice(i, 1); return true; }
    if (it.type === 'armor') { if (p.equip.armor) this.addItem(p.equip.armor, 1, p.equipEnch ? p.equipEnch.armor : null); p.equip.armor = sl.id; p.equipEnch = p.equipEnch || { weapon: null, armor: null }; p.equipEnch.armor = sl.ench || null; p.inv.splice(i, 1); return true; }
    if (it.type === 'tool' && it.axe) {
      const cur = p.equip.axe; p.equip.axe = sl.id; p.inv.splice(i, 1);
      if (cur) this.addItem(cur, 1);
      return true;
    }
    if (it.type === 'tool' && it.pick) {
      const cur = p.equip.pick; p.equip.pick = sl.id; p.inv.splice(i, 1);
      if (cur) this.addItem(cur, 1);
      return true;
    }
    return false;
  }

  unequip(slot) {
    const p = this.p;
    if (slot === 'weapon' && p.equip.weapon) { this.addItem(p.equip.weapon, 1, p.equipEnch ? p.equipEnch.weapon : null); p.equip.weapon = null; if (p.equipEnch) p.equipEnch.weapon = null; }
    if (slot === 'armor' && p.equip.armor) { this.addItem(p.equip.armor, 1, p.equipEnch ? p.equipEnch.armor : null); p.equip.armor = null; if (p.equipEnch) p.equipEnch.armor = null; }
    if (slot === 'axe' && p.equip.axe) { this.addItem(p.equip.axe, 1); p.equip.axe = null; }
    if (slot === 'pick' && p.equip.pick) { this.addItem(p.equip.pick, 1); p.equip.pick = null; }
  }

  consumeItem(id) {
    if (this.countItem(id) <= 0) return false;
    const it = ITEMS[id];
    if (it && (it.type === 'food' || it.type === 'potion') && it.heal) {
      const maxHp = this.stats().maxHp;
      if (this.p.hp >= maxHp - 0.001) {
        this.hooks.toast && this.hooks.toast('HP уже полное.', 'warn');
        return false;
      }
    }
    const lvl = this.p.level || 1;
    const heal = Math.round((it.heal || 0) * (1 + lvl * 0.03));
    if (it.type === 'food') {
      const st = this.stats();
      this.p.hp = Math.min(st.maxHp, this.p.hp + heal);
      this.addText(this.player.x, this.player.y - 0.5, '+' + heal + ' HP', '#6fe8ff', 18);
      this.removeItem(id, 1); return true;
    }
    if (it.type === 'potion') {
      this.p.hp = Math.min(this.stats().maxHp, this.p.hp + heal);
      this.addText(this.player.x, this.player.y - 0.5, '+' + heal + ' HP', '#c58bff', 18);
      this.removeItem(id, 1); return true;
    }
    return false;
  }

  usePotion(size) {
    const id = size === 's' ? 'potion_s' : 'potion_l';
    if (this.countItem(id) > 0) this.consumeItem(id);
    else this.hooks.toast && this.hooks.toast('Нет зелий ' + (size === 's' ? 'малых' : 'больших'), 'warn');
  }

  // ---------- свитки ----------
  useScroll(id) {
    const it = ITEMS[id];
    if (!it || it.type !== 'scroll') return false;
    const need = it.useLvl || 20;
    if ((this.p.level || 1) < need) {
      this.hooks.toast && this.hooks.toast(`Нужен ${need} уровень для свитка.`, 'warn');
      return false;
    }
    if (this.countItem(id) <= 0) { this.hooks.toast && this.hooks.toast('Нет свитка', 'warn'); return false; }
    this.removeItem(id, 1);
    this.scrollCharge = id;
    this.hooks.toast && this.hooks.toast(it.name + ': следующий удар по врагу применит заклинание.', 'good');
    return true;
  }
  // Применить свиток к врагу, по которому пришёл удар. Возвращает true, если эффект сработал.
  applyScroll(e, id) {
    const it = ITEMS[id];
    if (!it || it.type !== 'scroll' || !e || e.ghost || e.dead) return false;
    if (id === 'scroll_refine') {
      if (!this.bossify(e)) { this.addText(e.x, e.y - e.r - 0.5, 'Уже босс', '#c58bff', 15); return false; }
    } else if (id === 'scroll_obsession') { e.obsT = 15; }
    else if (id === 'scroll_blind') { e.blindT = 12; e.aggro = false; e.path = null; e.hop = 0; }
    else if (id === 'scroll_curse') { e.curseT = 15; }
    else if (id === 'scroll_vampire') { e.vampT = 15; }
    else return false;
    this.scrollCharge = null;
    this.addText(e.x, e.y - e.r - 0.6, it.icon + ' ' + it.name.replace('Свиток ', ''), '#c58bff', 17);
    this.spawnParticles(e.x, e.y, '#c58bff', 14);
    this.hooks.toast && this.hooks.toast(it.name + ': ' + e.name, 'info');
    return true;
  }
  vampHeal(amount) {
    const m = Math.max(1, Math.round(amount));
    const st = this.stats();
    const before = this.p.hp;
    this.p.hp = Math.min(st.maxHp, this.p.hp + m);
    const got = Math.round(this.p.hp - before);
    if (got > 0) this.addText(this.player.x, this.player.y - 0.5, '+' + got + ' HP', '#6fea9a', 16);
  }
  // Превратить обычного врага в версию босса (свиток изысканности).
  bossify(e) {
    if (!e || e.isBoss) return false;
    const map = { slime: 'boss_slime', wolf: 'boss_wolf', skeleton: 'boss_skeleton', golem: 'boss_golem', shadow: 'boss_shadow', zombie: 'boss_zombie' };
    const b = ENEMIES[map[e.base] || 'boss_slime'];
    if (!b) return false;
    const lvl = this.p.level || 1;
    const hpM = 1 + 0.05 * (lvl - 1), dmgM = 1 + 0.05 * (lvl - 1), goldM = 1 + 0.03 * (lvl - 1), xpM = 1 + 0.05 * (lvl - 1);
    const hp = Math.round(b.hp * hpM);
    e.type = map[e.base] || 'boss_slime'; e.base = e.type.slice(5);
    e.name = b.name; e.boss = true; e.isBoss = true;
    e.r = b.r; e.color = b.color;
    e.hpMax = hp; e.hp = hp;
    e.dmg = Math.round(b.dmg * dmgM); e.speed = b.speed;
    e.xp = Math.round(b.xp * xpM);
    e.gold = Array.isArray(b.gold) ? [Math.round(b.gold[0] * goldM), Math.round(b.gold[1] * goldM)] : b.gold;
    e.drops = b.drops; e.aggroR = b.aggro; e.atkCdMax = b.atkCd; e.aggro = true;
    e.abilities = b.abilities || null; e.minions = b.minions || null; e.minionCount = b.minionCount || 0;
    e.abilityCd = 2 + Math.random() * 2; e.enraged = false; e.enrage = 1; e.elite = false;
    e.dashT = 0; e.dashWind = 0; e.dashHit = false; e.hop = 0;
    return true;
  }

  // ---------- быстрые слоты Q/R: еда, зелья или смена оружия ----------
  getQuick(slot) {
    const q = this.p.quick || (this.p.quick = { q: 'potion_s', r: 'potion_l', f: null });
    return q[slot] || null;
  }
  setQuick(slot, value) {
    const q = this.p.quick || (this.p.quick = { q: 'potion_s', r: 'potion_l', f: null });
    if (value !== 'switch' && !(value && ITEMS[value])) return { ok: false, msg: 'Нельзя назначить.' };
    q[slot] = value || null;
    const key = slot === 'q' ? 'Q' : (slot === 'r' ? 'R' : 'F');
    const name = value === 'switch' ? 'Смена оружия' : (value ? ITEMS[value].name : 'пусто');
    return { ok: true, msg: `Слот ${key}: ${name}` };
  }
  useQuick(slot) {
    const v = this.getQuick(slot);
    const key = slot === 'q' ? 'Q' : (slot === 'r' ? 'R' : 'F');
    if (!v) { this.hooks.toast && this.hooks.toast(`Слот ${key} пуст — назначь его в инвентаре.`, 'warn'); return; }
    if (v === 'switch') { this.weaponSwitch(); return; }
    const it = ITEMS[v];
    if (!it || (it.type !== 'food' && it.type !== 'potion' && it.type !== 'scroll')) { this.hooks.toast && this.hooks.toast(`В слоте ${key}: ${it ? it.name : 'пусто'}. Открой инвентарь и назначь заново.`, 'warn'); return; }
    if (it.type === 'scroll') { this.useScroll(v); return; }
    if (this.countItem(v) > 0) this.consumeItem(v);
    else this.hooks.toast && this.hooks.toast('Нет: ' + it.name, 'warn');
  }
  weaponSwitch() {
    const p = this.p;
    const idx = p.inv.findIndex(sl => sl && ITEMS[sl.id] && ITEMS[sl.id].type === 'weapon');
    if (idx < 0) { this.hooks.toast && this.hooks.toast('Нет второго оружия в инвентаре.', 'warn'); return; }
    const nextId = p.inv[idx].id;
    const nextDef = ITEMS[nextId];
    if (nextDef.lvl && (p.level || 1) < nextDef.lvl) { this.hooks.toast && this.hooks.toast(`Нужен уровень ${nextDef.lvl} (у тебя ${p.level || 1}).`, 'warn'); return; }
    if (nextDef.forge && this.dungeon && this.dungeon.isArena) { this.hooks.toast && this.hooks.toast('С кузнечным оружием на арену нельзя.', 'warn'); return; }
    const cur = p.equip.weapon;
    p.equip.weapon = nextId;
    this.removeItem(nextId, 1);
    if (cur) this.addItem(cur, 1);
    this.hooks.toast && this.hooks.toast('Оружие: ' + ITEMS[nextId].name, 'info');
  }
  // Кузнец на арене: создать предмет из рецепта
  forgeCraft(recipeId) {
    const rec = FORGE_RECIPES.find(r => r.id === recipeId);
    if (!rec) return { ok: false, msg: 'Нет такого рецепта.' };
    const out = ITEMS[rec.out]; if (!out) return { ok: false, msg: 'Нет такого предмета.' };
    for (const need of rec.need) {
      if (this.countItem(need) <= 0) return { ok: false, msg: 'Не хватает: ' + ITEMS[need].icon + ' ' + ITEMS[need].name };
    }
    if (!this.dungeon || !this.dungeon.isArena) return { ok: false, msg: 'Кузнец только на арене.' };
    for (const need of rec.need) this.removeItem(need, 1);
    if (!this.addItem(rec.out, 1)) { for (const need of rec.need) this.addItem(need, 1); return { ok: false, msg: 'Инвентарь полон.' }; }
    this.save();
    return { ok: true, msg: `Кузнец выковал: ${out.icon} ${out.name}` };
  }

  buyItem(id) {
    const it = ITEMS[id]; if (!it) return false;
    const p = this.p;
    if (it.type === 'weapon' || it.type === 'armor' || it.type === 'scroll' || (it.type === 'tool' && it.gold)) {
      if (it.lvl && (p.level || 1) < it.lvl - 2) { this.hooks.toast && this.hooks.toast(`Нужен уровень ${it.lvl - 2} (у тебя ${p.level || 1}).`, 'warn'); return false; }
      const diaCost = it.diamonds || 0;
      if (p.gold < it.gold || p.diamonds < diaCost) { this.hooks.toast && this.hooks.toast('Не хватает ресурсов', 'warn'); return false; }
      p.gold -= it.gold; p.diamonds -= diaCost;
      if (!this.addItem(id, 1)) { p.gold += it.gold; p.diamonds += diaCost; this.hooks.toast && this.hooks.toast('Инвентарь полон', 'warn'); return false; }
      // автоподбор
      if (it.type === 'weapon' && !p.equip.weapon) this.equipFromInv(p.inv.length - 1);
      if (it.type === 'armor' && !p.equip.armor) this.equipFromInv(p.inv.length - 1);
      if (it.type === 'tool' && it.axe && !p.equip.axe) this.equipFromInv(p.inv.length - 1);
      if (it.type === 'tool' && it.pick && !p.equip.pick) this.equipFromInv(p.inv.length - 1);
      this.hooks.toast && this.hooks.toast('Куплено: ' + it.name, 'good'); return true;
    }
    // материалы/еда/зелья
    const price = it.price || it.value;
    if (p.gold < price) { this.hooks.toast && this.hooks.toast('Не хватает золота', 'warn'); return false; }
    if (!this.addItem(id, 1)) { this.hooks.toast && this.hooks.toast('Инвентарь полон', 'warn'); return false; }
    p.gold -= price;
    this.hooks.toast && this.hooks.toast('Куплено: ' + it.name, 'good'); return true;
  }

  // ---------- рыбалка ----------
  // Номер слота с удочкой. Зачарованная Удачей удочка в приоритете.
  fishRodSlot() {
    const inv = (this.p && this.p.inv) || [];
    let any = -1;
    for (let i = 0; i < inv.length; i++) {
      const sl = inv[i]; if (!sl) continue;
      const it = ITEMS[sl.id]; if (!it || !it.fishing) continue;
      if (sl.ench === 'luck') return i;
      if (any < 0) any = i;
    }
    return any;
  }
  nearWater() {
    if (this.dungeon) return false;
    const pl = this.player;
    const cx = Math.floor(pl.x), cy = Math.floor(pl.y);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const tx = cx + dx, ty = cy + dy;
      if (tileAt(tx, ty) !== T.WATER) continue;
      const nx = Math.max(tx, Math.min(tx + 1, pl.x)), ny = Math.max(ty, Math.min(ty + 1, pl.y));
      if (Math.hypot(pl.x - nx, pl.y - ny) <= 2.0) return true;
    }
    return false;
  }
  canFish() { return !this.dungeon && !this.dead && this.fishRodSlot() >= 0 && this.nearWater(); }
  startFishing() {
    if (this.fish) return false;
    if (this.dead) return false;
    if (this.dungeon) { this.hooks.toast && this.hooks.toast('Здесь нельзя рыбачить.', 'warn'); return false; }
    if (this.fishRodSlot() < 0) { this.hooks.toast && this.hooks.toast('Нужна удочка. Купи у торговца или скрафти на верстаке.', 'warn'); return false; }
    if (!this.nearWater()) { this.hooks.toast && this.hooks.toast('Подойди ближе к воде.', 'warn'); return false; }
    this.fish = { t: 0, dur: 2.4, x: this.player.x, y: this.player.y };
    this.hooks.toast && this.hooks.toast('🎣 Рыбачим…', 'info');
    return true;
  }
  updateFishing(dt) {
    const f = this.fish; if (!f) return;
    if (this.dead) { this.fish = null; return; }
    if (f.t === 0) f.t = 0.0001;
    if (Math.hypot(this.player.x - f.x, this.player.y - f.y) > 0.2) {
      this.fish = null;
      this.hooks.toast && this.hooks.toast('Рыбалка прервана.', 'warn');
      return;
    }
    f.t += dt;
    if (f.t >= f.dur) { this.fish = null; this.finishFishing(); }
  }
  finishFishing() {
    const idx = this.fishRodSlot();
    if (idx < 0) return;
    const rodSlot = this.p.inv[idx];
    const lucky = !!rodSlot && rodSlot.ench === 'luck';
    const roll = Math.random();
    let id, n = 1;
    if (roll < 0.03) id = 'golden_sword';
    else if (roll < 0.58) id = 'fish';
    else if (roll < 0.78) id = 'stick';
    else id = 'fiber';
    const it = ITEMS[id]; if (!it) return;
    if (id === 'golden_sword') {
      if (!this.addItem(id, 1)) { this.hooks.toast && this.hooks.toast('Инвентарь полон!', 'warn'); return; }
      this.addText(this.player.x, this.player.y - 0.7, it.icon + ' ' + it.name + '!', '#ffd54a', 22);
      this.spawnParticles(this.player.x, this.player.y, '#ffd54a', 28);
      this.hooks.toast && this.hooks.toast('Удачный улов: ' + it.icon + ' ' + it.name + '!', 'good');
    } else {
      if (lucky) n = 2 + Math.floor(Math.random() * 2); // 2 или 3
      if (!this.addItem(id, n)) { this.hooks.toast && this.hooks.toast('Инвентарь полон!', 'warn'); return; }
      this.addText(this.player.x, this.player.y - 0.7, '+' + n + ' ' + it.icon, '#8af0ff', 18);
      this.spawnParticles(this.player.x, this.player.y, '#8af0ff', 12);
      this.hooks.toast && this.hooks.toast(`Улов: ${it.icon} ${it.name} ×${n}${lucky ? ' 🍀' : ''}`, 'good');
    }
    this.save();
  }

  // ---------- питомцы ----------
  buyPet(id) {
    const def = PETS[id]; if (!def) return false;
    const p = this.p;
    if (!Array.isArray(p.pets)) p.pets = p.pet && PETS[p.pet] ? [p.pet] : [];
    if (p.pet === id && this.pet) { this.hooks.toast && this.hooks.toast(def.name + ' уже с тобой.', 'info'); return false; }
    // питомец покупается один раз: купленного можно выбрать бесплатно
    if (p.pets.includes(id)) {
      p.pet = id;
      this.pet = { type: id, x: this.player.x + 0.7, y: this.player.y + 0.2, dir: 1, atkT: 0, anim: 0, ax: 1, ay: 0, hitT: 0 };
      this.spawnParticles(this.player.x, this.player.y, def.color, 14);
      this.hooks.toast && this.hooks.toast(`Питомец выбран: ${def.icon} ${def.name}`, 'good');
      return true;
    }
    if (p.gold < def.price) { this.hooks.toast && this.hooks.toast('Не хватает золота', 'warn'); return false; }
    p.gold -= def.price;
    p.pets.push(id);
    p.pet = id;
    this.pet = { type: id, x: this.player.x + 0.7, y: this.player.y + 0.2, dir: 1, atkT: 0, anim: 0, ax: 1, ay: 0, hitT: 0 };
    this.spawnParticles(this.player.x, this.player.y, def.color, 14);
    this.hooks.toast && this.hooks.toast(`Куплен питомец: ${def.icon} ${def.name}`, 'good');
    return true;
  }

  updatePet(dt) {
    const pet = this.pet; if (!pet || this.dead) return;
    const def = PETS[pet.type]; if (!def) return;
    pet.anim += dt; pet.atkT = Math.max(0, pet.atkT - dt);
    const pl = this.player;
    if (this.dungeon && this.dungeon.isArena) { pet.x = pl.x; pet.y = pl.y; return; }
    // цель: ближайший враг к игроку
    let tgt = null, bd = 8.5;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - pl.x, e.y - pl.y);
      if (d < bd) { bd = d; tgt = e; }
    }
    let tx, ty;
    if (tgt) { tx = tgt.x; ty = tgt.y; }
    else { tx = pl.x - 0.7; ty = pl.y + 0.3; }
    const dTarget = Math.hypot(tx - pet.x, ty - pet.y);
    if (!tgt && Math.hypot(pet.x - pl.x, pet.y - pl.y) > 16) { pet.x = pl.x + 0.6; pet.y = pl.y; }
    const near = tgt ? dTarget <= Math.min(def.range * 0.55, 0.9) + tgt.r * 0.4 : dTarget < 0.8;
    // поиск пути вокруг препятствий
    if (!pet._path || !pet._path.length || (pet._pathT || 0) <= 0 || Math.hypot((pet._pathGoal && pet._pathGoal.x || 0) - tx, (pet._pathGoal && pet._pathGoal.y || 0) - ty) > 0.5) {
      pet._path = this.findPetPath(pet.x, pet.y, tx, ty, def.r);
      pet._pathGoal = { x: tx, y: ty };
      pet._pathT = 0.25;
    } else {
      pet._pathT -= dt;
    }
    let wx = tx, wy = ty;
    if (pet._path && pet._path.length) {
      while (pet._path.length > 1 && Math.hypot(pet._path[0].x - pet.x, pet._path[0].y - pet.y) < 0.25) pet._path.shift();
      wx = pet._path[0].x; wy = pet._path[0].y;
      if (pet._path.length === 1) { wx = tx; wy = ty; }
    }
    const dx = wx - pet.x, dy = wy - pet.y, d = Math.hypot(dx, dy);
    if (!near && d > 0.01) {
      const sp = def.speed * Math.min(1, d / 0.8);
      const ux = dx / d, uy = dy / d;
      pet.ax = ux; pet.ay = uy;
      this.moveEnt(pet, ux * sp * dt, uy * sp * dt, def.r);
    }
    if (tgt && near && pet.atkT <= 0) {
      pet.atkT = def.atkCd;
      let dmg = Math.max(1, Math.round(this.stats().dmg * def.dmgMult));
      if (pet.type === 'tiger_cub' && Math.random() < 0.2) dmg *= 2;
      if (pet.type === 'wolf_pup' && (this.p.hp / this.stats().maxHp) < 0.3) dmg = Math.round(dmg * 1.5);
      if (tgt.ghost) {
        if (Net.sendWorldHit) Net.sendWorldHit({ eid: tgt.eid, dmg, crit: false, fromName: this.p.name, fromPet: true });
        tgt.hitT = 0.15;
        this.addText(tgt.x, tgt.y - tgt.r, dmg + ' 🐾', '#ffd27a', 15);
      } else {
        tgt.aggro = true; tgt.hitT = 0.15; tgt.hp -= dmg; tgt.lastAttacker = 'pet';
        this.addText(tgt.x, tgt.y - tgt.r, dmg + ' 🐾', '#ffd27a', 15);
        this.spawnParticles(tgt.x, tgt.y, def.color, 5);
        if (tgt.hp <= 0) this.killEnemy(tgt);
      }
    }
    // кролик подбирает добычу рядом с собой
    if (pet.type === 'rabbit') {
      for (let i = this.groundItems.length - 1; i >= 0; i--) {
        const gi = this.groundItems[i];
        if (gi.dungeon !== this.dungeon) continue;
        if (Math.hypot(gi.x - pet.x, gi.y - pet.y) <= 2.0) {
          if (this.addItem(gi.id, gi.n, gi.ench)) this.groundItems.splice(i, 1);
        }
      }
    }
  }

  sellItem(i, count, shopId) {
    const p = this.p;
    const sl = p.inv[i]; if (!sl) return false;
    const it = ITEMS[sl.id];
    const type = it.type;
    const allowed = (shopId === 'weapons' && type === 'weapon')
      || (shopId === 'armor' && type === 'armor')
      || (shopId === 'alchemy' && (type === 'food' || type === 'potion'))
      || (shopId === 'general' && type !== 'weapon' && type !== 'armor' && type !== 'food' && type !== 'potion');
    if (!allowed) { this.hooks.toast && this.hooks.toast('Этот торговец не покупает такой товар', 'warn'); return false; }
    const n = Math.max(1, Math.min(sl.n, Math.floor(+count || 1)));
    const price = Math.floor((it.value || 1) * 0.8);
    this.removeItem(sl.id, n);
    p.gold += price * n;
    this.hooks.toast && this.hooks.toast('Продано: ' + it.name + ' ×' + n + ' за ' + (price * n) + ' 🪙', 'good');
    return true;
  }

  openDungeonChest(id) {
    const d = this.dungeon; if (!d) return;
    const c = (d.chests || []).find(x => x.id === id); if (!c || c.opened) return false;
    c.opened = true;
    for (const l of (c.loot || [])) {
      if (l.id === 'gold') { this.p.gold += l.n; this.addText(c.x, c.y, '+' + l.n + ' 🪙', '#ffd54a', 18); }
      else if (l.id === 'diamonds' || l.id === 'diamond') { this.p.diamonds += l.n; this.addText(c.x, c.y, '+' + l.n + ' 💎', '#8af0ff', 18); }
      else if (this.addItem(l.id, l.n)) { this.addText(c.x, c.y, '+' + l.n + ' ' + (ITEMS[l.id]?.icon || ''), '#e8f0ff', 18); }
      else { this.hooks.toast && this.hooks.toast('Инвентарь полон', 'warn'); }
    }
    if (c.gold) { this.p.gold += c.gold; this.addText(c.x, c.y, '+' + c.gold + ' 🪙', '#ffd54a', 18); }
    if (c.diamonds) { this.p.diamonds += c.diamonds; this.addText(c.x, c.y, '+' + c.diamonds + ' 💎', '#8af0ff', 18); }
    this.spawnParticles(c.x, c.y, '#ffd54a', 16);
    this.save();
    this.hooks.toast && this.hooks.toast('Сундук открыт!', 'good');
    return true;
  }

  chestTake(id) {
    const p = this.p;
    const chest = p.clanChest || [];
    const idx = chest.findIndex(s => s.id === id);
    if (idx < 0) return false;
    const sl = chest[idx];
    if (!this.addItem(sl.id, 1)) { this.hooks.toast && this.hooks.toast('Нет места в инвентаре', 'warn'); return false; }
    sl.n -= 1;
    if (sl.n <= 0) chest.splice(idx, 1);
    p.clanChest = chest;
    this.save();
    return true;
  }
  chestPut(id) {
    const p = this.p;
    const sl = p.inv.find(s => s.id === id);
    if (!sl) return false;
    const it = ITEMS[id];
    if (it.type === 'weapon' || it.type === 'armor') { this.hooks.toast && this.hooks.toast('Снаряжение нельзя хранить', 'warn'); return false; }
    const chest = p.clanChest || [];
    const existing = chest.find(s => s.id === id);
    if (existing) existing.n += 1; else chest.push({ id, n: 1 });
    this.removeItem(id, 1);
    p.clanChest = chest;
    this.save();
    return true;
  }

  buyUpgrade(id) {
    const u = UPGRADES[id]; if (!u) return false;
    const p = this.p;
    const n = p.upgrades[id] || 0;
    if (u.max && n >= u.max) { this.hooks.toast && this.hooks.toast(u.name + ': достигнут максимум (' + u.max + ').', 'warn'); return false; }
    const gold = Math.round(u.gold * (1 + 0.9 * n));
    const dia = Math.ceil(u.diamonds * (1 + 0.5 * n));
    if (p.gold < gold || p.diamonds < dia) { this.hooks.toast && this.hooks.toast('Не хватает ресурсов', 'warn'); return false; }
    p.gold -= gold; p.diamonds -= dia;
    p.upgrades[id] = n + 1;
    this.hooks.toast && this.hooks.toast(u.name + ' улучшен', 'good');
    return true;
  }

  teleportSpawn() {
    // если недавно получил урон (PvP/бой) — на спавн нельзя
    const hurtAgo = this.time - (this.lastHurtT ?? -999);
    if (hurtAgo < 10) {
      this.hooks.toast && this.hooks.toast(`Нельзя телепортироваться на спавн: ты получил урон ${Math.max(1, Math.ceil(10 - hurtAgo))} с назад. Подожди 10 секунд.`, 'warn');
      return;
    }
    if (this.dungeon) { this.leaveDungeon(); this.player.x = 0.5; this.player.y = 0.5; this.overworldPos = { x: 0.5, y: 0.5 }; this.cam.x = 0.5; this.cam.y = 0.5; this.spawnParticles(0.5, 0.5, '#ffe066', 18); return; }
    this.standStall(true);
    this.player.x = 0.5; this.player.y = 0.5;
    this.overworldPos = { x: 0.5, y: 0.5 };
    this.cam.x = 0.5; this.cam.y = 0.5;
    this.spawnParticles(0.5, 0.5, '#ffe066', 18);
  }

  // ---------- общий мир: враги одни на всех ----------
  updateWorldRole(dt) {
    this.worldRoleT -= dt;
    if (this.worldRoleT > 0) return;
    this.worldRoleT = 0.25;
    if (this.dungeon) { this.isWorldHost = false; this.worldGhost = false; return; }
    const myId = Net.getMyId ? Net.getMyId() : null;
    if (!myId) { this.isWorldHost = true; this.worldGhost = false; return; }
    const pls = (Net.getPlayers ? Net.getPlayers() : []).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const host = pls.find(p => !p.d);
    const hostId = host ? host.id : myId;
    const isHost = hostId === myId;
    if (isHost !== this.isWorldHost) {
      this.isWorldHost = isHost;
      this.enemies = [];
      this.worldPubT = 0;
    }
    this.worldGhost = !isHost;
  }

  publishWorld() {
    const list = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      list.push([String(e.eid), e.type, +e.x.toFixed(2), +e.y.toFixed(2), Math.max(1, Math.round(e.hp)), Math.round(e.hpMax)]);
      if (list.length >= 40) break;
    }
    if (Net.publishWorldEnemies) Net.publishWorldEnemies(list);
  }

  applyWorldSnapshot(snap) { this.worldSnap = snap || null; }

  // Не-хост: врагов не симулирует, только показывает снимок хоста
  updateGhostEnemies(dt) {
    const myId = Net.getMyId ? Net.getMyId() : null;
    const snap = this.worldSnap;
    const fresh = snap && snap.h && snap.h !== myId && Date.now() - (snap.t || 0) < 2500;
    const raw = fresh && snap.e ? snap.e : [];
    const rows = Array.isArray(raw) ? raw : Object.values(raw || {});
    const seen = new Set();
    for (const r of rows) {
      const row = Array.isArray(r) ? r : [r && r[0], r && r[1], r && r[2], r && r[3], r && r[4], r && r[5]];
      const eid = row[0], type = row[1], x = +row[2], y = +row[3], hp = +row[4], hpMax = +row[5];
      if (typeof eid !== 'string' || !ENEMIES[type] || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      seen.add(eid);
      let e = this.enemies.find(k => k.eid === eid);
      if (!e) {
        e = this.addEnemy(type, x, y);
        if (!e) continue;
        e.eid = eid; e.ghost = true; e.aggro = true;
      }
      if (Number.isFinite(hp) && hp > 0) e.hp = hp;
      if (Number.isFinite(hpMax) && hpMax > 0) e.hpMax = hpMax;
      e.x += (x - e.x) * Math.min(1, dt * 14);
      e.y += (y - e.y) * Math.min(1, dt * 14);
      e.anim += dt;
      e.hitT = Math.max(0, e.hitT - dt);
    }
    this.enemies = this.enemies.filter(e => !e.ghost || seen.has(e.eid));
  }

  // Хост: принимает удары других игроков по своим врагам
  applyWorldHits(entries) {
    if (!entries || !entries.length) return;
    if (!(this.isWorldHost && !this.dungeon)) return;
    const keys = entries.map(h => h.key);
    for (const h of entries) {
      if (!h || Date.now() - (h.t || 0) > 4000) continue;
      const e = this.enemies.find(k => k.eid === h.eid && !k.dead && !k.ghost);
      if (!e) continue;
      const dmg = Math.max(1, Math.min(100000, Math.round(+h.dmg || 0)));
      e.hp -= dmg;
      e.hitT = 0.18; e.aggro = true; e.lastAttacker = h.fromPet ? 'pet' : 'player';
      this.addText(e.x, e.y - e.r, (h.crit ? 'КРИТ ' : '') + dmg, h.crit ? '#ffd54a' : '#ffffff', h.crit ? 20 : 16);
      this.spawnParticles(e.x, e.y, '#ffd54a', 8);
      if (e.hp <= 0) this.killEnemy(e, { id: h.fromId, name: h.fromName || 'Игрок' });
    }
    if (Net.clearWorldHits) Net.clearWorldHits(keys);
  }

  applyWorldRewards(entries) {
    if (!entries || !entries.length) return;
    const keys = entries.map(r => r.key);
    for (const r of entries) {
      if (!r || Date.now() - (r.t || 0) > 20000) continue;
      const goldM = this.stats().goldMult * (this.clan ? clanPerks(this.clan).gold : 1);
      const gold = Math.round((+r.gold || 0) * goldM);
      if (gold > 0) { this.p.gold += gold; this.addText(this.player.x, this.player.y - 0.9, '+' + gold + ' 🪙', '#ffd54a', 18); }
      if (r.kill) this.p.stats.kills = (this.p.stats.kills || 0) + 1;
      if (+r.xp > 0) this.gainXp(+r.xp, this.player.x, this.player.y - 0.5);
      const rawDrops = Array.isArray(r.drops) ? r.drops : Object.values(r.drops || {});
      for (const d of rawDrops) {
        const id = Array.isArray(d) ? d[0] : (d && d.i), n = +((Array.isArray(d) ? d[1] : (d && d.n)) || 0);
        if (!id || !ITEMS[id] || n <= 0) continue;
        if (!this.addItem(id, n)) this.hooks.toast && this.hooks.toast('Инвентарь полон', 'warn');
      }
    }
    if (Net.clearWorldRewards) Net.clearWorldRewards(keys);
  }

  // Хост бьёт другого игрока — тот получает урон у себя
  applyWorldHurts(entries) {
    if (!entries || !entries.length) return;
    const keys = entries.map(r => r.key);
    for (const r of entries) {
      if (!r || Date.now() - (r.t || 0) > 4000) continue;
      const dmg = Math.min(300, Math.max(0, Math.round(+r.dmg || 0)));
      if (dmg > 0 && !this.dead) this.damagePlayer(dmg);
    }
    if (Net.clearWorldHurts) Net.clearWorldHurts(keys);
  }

  // ---------- рынок: палатки игроков ----------
  setMarketStalls(stalls) {
    this.marketStalls = stalls || {};
    if (this.myStall >= 0) {
      const info = this.marketStalls[this.myStall];
      const myId = Net.getMyId ? Net.getMyId() : null;
      if (info && myId && info.ownerId !== myId) this.myStall = -1;
    }
  }

  sitStall(idx) {
    const st = MARKET.stalls[idx];
    if (!st) return { ok: false, msg: 'Палатка не найдена.' };
    if (this.myStall >= 0) return { ok: false, msg: 'Вы уже в палатке.' };
    const info = this.marketStalls[idx];
    const myId = Net.getMyId ? Net.getMyId() : null;
    if (info && info.ownerId !== myId) return { ok: false, msg: 'Палатка уже занята игроком ' + (info.owner || '') + '.' };
    this.stallEntryPos = { x: this.player.x, y: this.player.y };
    this.myStall = idx; this.stallT = 2;
    this.player.x = st.x; this.player.y = st.y;
    this.overworldPos = { x: st.x, y: st.y };
    this.cam.x = st.x; this.cam.y = st.y;
    if (Net.marketSit) Net.marketSit(idx, this.p.name);
    this.spawnParticles(st.x, st.y, st.color, 10);
    return { ok: true, msg: 'Вы в палатке. Выставляйте товары на прилавок.' };
  }

  standStall(silent) {
    if (this.myStall < 0) return;
    const idx = this.myStall;
    const st = MARKET.stalls[idx];
    this.myStall = -1;
    if (Net.marketStand) Net.marketStand(idx);
    if (st && !this.dungeon) {
      const entry = this.stallEntryPos || { x: st.x, y: st.y + 1.0 };
      this.player.x = entry.x; this.player.y = entry.y;
      if (this.collides(this.player.x, this.player.y, this.player.r)) {
        // fallback: try beside stall, then spawn
        this.player.x = st.x; this.player.y = st.y + 1.0;
        if (this.collides(this.player.x, this.player.y, this.player.r)) { this.player.x = 0.5; this.player.y = 0.5; }
      }
      this.overworldPos = { x: this.player.x, y: this.player.y };
      this.stallEntryPos = null;
    }
    if (!silent) this.hooks.toast && this.hooks.toast('Вы вышли из палатки.', 'info');
  }

  listStallItem(itemId, price) {
    if (this.myStall < 0) return { ok: false, msg: 'Сначала займите палатку.' };
    const it = ITEMS[itemId];
    if (!it || it.type === 'weapon' || it.type === 'armor') return { ok: false, msg: 'Этот предмет нельзя продавать.' };
    if (this.countItem(itemId) <= 0) return { ok: false, msg: 'Такого товара нет в инвентаре.' };
    price = Math.round(+price || 0);
    if (!Number.isFinite(price) || price < 1 || price > 999999) return { ok: false, msg: 'Цена должна быть от 1 до 999999 золота.' };
    if (Net.marketListItem) Net.marketListItem(this.myStall, itemId, price);
    const info = this.marketStalls[this.myStall];
    if (info) { info.items = info.items || {}; info.items[itemId] = price; }
    return { ok: true, msg: `${it.name} выставлен за ${price} 🪙` };
  }

  unlistStallItem(itemId) {
    if (this.myStall < 0) return;
    if (Net.marketUnlistItem) Net.marketUnlistItem(this.myStall, itemId);
    const info = this.marketStalls[this.myStall];
    if (info && info.items) delete info.items[itemId];
  }

  buyFromStall(idx, itemId) {
    const info = this.marketStalls[idx];
    const myId = Net.getMyId ? Net.getMyId() : null;
    if (!info) return { ok: false, msg: 'Палатка пуста.' };
    if (info.ownerId === myId) return { ok: false, msg: 'Это ваша палатка.' };
    const it = ITEMS[itemId];
    const price = Math.round(+(info.items && info.items[itemId]) || 0);
    if (!it || !(price > 0)) return { ok: false, msg: 'Товар уже снят с продажи.' };
    if (it.type === 'weapon' || it.type === 'armor') return { ok: false, msg: 'Этот предмет нельзя купить.' };
    if (this.p.gold < price) return { ok: false, msg: 'Не хватает золота: нужно ' + price + ' 🪙.' };
    if (!this.addItem(itemId, 1)) return { ok: false, msg: 'Инвентарь полон.' };
    this.p.gold -= price;
    if (Net.marketBuy) Net.marketBuy(info.ownerId, { stallId: idx, itemId, price, fromName: this.p.name });
    this.addText(this.player.x, this.player.y - 0.9, '-' + price + ' 🪙', '#ffd54a', 18);
    return { ok: true, msg: `Куплено: ${it.name} за ${price} 🪙` };
  }

  // Продавец: пришла покупка — отдаём товар и получаем золото
  applyMarketSales(entries) {
    if (!entries || !entries.length) return;
    const keys = entries.map(e => e.key);
    for (const s of entries) {
      if (!s || Date.now() - (s.t || 0) > 60000) continue;
      const it = ITEMS[s.itemId]; if (!it) continue;
      const price = Math.max(1, Math.min(999999, Math.round(+s.price || 0)));
      if (this.countItem(s.itemId) <= 0) continue;
      this.removeItem(s.itemId, 1);
      const earned = Math.max(1, Math.round(price * 0.95));
      this.p.gold += earned;
      this.addText(this.player.x, this.player.y - 0.8, '+' + earned + ' 🪙 (налог 5%)', '#ffd54a', 18);
      this.hooks.toast && this.hooks.toast(`${s.fromName || 'Игрок'} купил ${it.name} за ${price} 🪙`, 'good');
      const myId = Net.getMyId ? Net.getMyId() : null;
      const info = this.myStall >= 0 ? this.marketStalls[this.myStall] : null;
      if (this.myStall >= 0 && info && info.ownerId === myId && this.countItem(s.itemId) <= 0) {
        if (Net.marketUnlistItem) Net.marketUnlistItem(this.myStall, s.itemId);
        if (info.items) delete info.items[s.itemId];
      }
    }
    if (Net.clearMarketSold) Net.clearMarketSold(keys);
  }

  // ---------- подземелья ----------
  enterDungeon(id) { return this.enterDungeonImpl(id); }
  enterDungeonImpl(id) {
    if (this.dead) return false;
    if (id === 'arena') return this.enterArena();
    if (id === 'eternity') return this.enterEternity();
    this.standStall(true);
    const def = DUNGEONS.find(x => x.id === id);
    if (!def) return false;
    if (!this.dungeon) this.overworldPos = { x: this.player.x, y: this.player.y };
    this.dungeon = generateDungeon(def);
    this.dungeon.startTime = this.time;
    this.enemies = []; this.parts = []; this.texts = []; this.telegraphs = [];
    this.near = null;
    const pl = this.player;
    pl.x = this.dungeon.spawn.x; pl.y = this.dungeon.spawn.y;
    this.cam.x = pl.x; this.cam.y = pl.y; this.cam.shake = 0;
    for (const m of this.dungeon.mobSpawns) {
      const e = this.addEnemy(m.type, m.x, m.y);
      if (e && m.elite) { e.elite = true; e.hpMax = Math.round(e.hpMax * 2.2); e.hp = e.hpMax; e.dmg = Math.round(e.dmg * 1.4); e.xp = Math.round(e.xp * 2); e.gold = [e.gold[1], e.gold[1] * 2]; e.r *= 1.15; e.color = '#ffd27a'; }
    }
    this.spawnParticles(pl.x, pl.y, '#c58bff', 26);
    this.hooks.toast && this.hooks.toast(`Вы вошли: ${def.name} (${def.lvl}) · Босс: ${ENEMIES[def.boss].name}`, 'info');
    this.save();
    return true;
  }

  leaveDungeon(silent) {
    if (!this.dungeon) return false;
    const def = this.dungeon.def;
    if (this.dungeon.isArena) this.arenaCleanup();
    this.dungeon = null; this.enemies = []; this.parts = []; this.texts = []; this.telegraphs = [];
    const pl = this.player;
    pl.x = this.overworldPos.x; pl.y = this.overworldPos.y;
    if (this.collides(pl.x, pl.y, pl.r)) { pl.x = 0.5; pl.y = 0.5; }
    this.cam.x = pl.x; this.cam.y = pl.y; this.cam.shake = 0;
    this.spawnT = 2.5; this.near = null;
    if (!silent) this.hooks.toast && this.hooks.toast(`Вы вышли из подземелья «${def.name}»`, 'info');
    this.save();
    return true;
  }

  updateDungeonTrigger() {
    const d = this.dungeon;
    if (!d || d.bossSpawned || d.bossDead || this.dead) return;
    if (this.player.x > d.bossTriggerX) {
      d.bossSpawned = true; d.gateClosed = true;
      const b = this.addEnemy(d.def.boss, d.bossSpawn.x, d.bossSpawn.y);
      if (b) { b.aggro = true; b.isBoss = true; b.elite = false; d.bossEnemy = b; }
      this.cam.shake = 10;
      this.addText(d.bossSpawn.x, d.bossSpawn.y - 1.2, ENEMIES[d.def.boss].name, '#ff8a5c', 26);
      this.hooks.toast && this.hooks.toast(`Босс: ${ENEMIES[d.def.boss].name}!`, 'warn');
      this.spawnParticles(d.bossSpawn.x, d.bossSpawn.y, '#ff7a4a', 30);
    }
  }

  // ---------- подземелье вечности: бесконечные коридоры ----------
  enterEternity() {
    if (this.dead) return false;
    this.standStall(true);
    if (!this.dungeon) this.overworldPos = { x: this.player.x, y: this.player.y };
    this.dungeon = generateEternity();
    this.dungeon.startTime = this.time;
    this.enemies = []; this.parts = []; this.texts = []; this.telegraphs = []; this.arrows = [];
    this.near = null;
    const pl = this.player;
    pl.x = this.dungeon.spawn.x; pl.y = this.dungeon.spawn.y;
    this.cam.x = pl.x; this.cam.y = pl.y; this.cam.shake = 0;
    this.spawnParticles(pl.x, pl.y, '#c58bff', 26);
    this.hooks.toast && this.hooks.toast('Подземелье вечности: иди вправо — коридоры бесконечны, босс каждые 4 комнаты.', 'info');
    this.save();
    return true;
  }
  enterClanFortress(clanId) {
    if (this.dead) return false;
    this.standStall(true);
    if (!this.dungeon) this.overworldPos = { x: this.player.x, y: this.player.y };
    const clan = (loadClans() || []).find(c => c.id === clanId);
    if (!clan || !clan.fortress) { this.hooks.toast && this.hooks.toast('Крепость не найдена.', 'warn'); return false; }
    this.dungeon = generateClanFortress(clan);
    this.dungeon.startTime = this.time;
    this.enemies = []; this.parts = []; this.texts = []; this.telegraphs = [];
    this.near = null;
    const pl = this.player;
    pl.x = this.dungeon.spawn.x; pl.y = this.dungeon.spawn.y;
    this.cam.x = pl.x; this.cam.y = pl.y; this.cam.shake = 0;
    this.spawnParticles(pl.x, pl.y, '#c58bff', 26);
    this.hooks.toast && this.hooks.toast(`Крепость клана «${clan.name}»`, 'info');
    this.save();
    return true;
  }
  clanFortresses() {
    try { return (loadClans() || []).filter(c => c && c.fortress); } catch (e) { return []; }
  }
  // Продление и спавн врагов/боссов в подземелье вечности
  updateEternity(dt) {
    const d = this.dungeon; if (!d || !d.isEternity || this.dead) return;
    const pl = this.player;
    if (pl.x > d.W - 26) extendEternity(d);
    for (const r of d.eternityRooms) {
      if (!r.spawned && r.x - 14 < pl.x) {
        r.spawned = true;
        if (r.isBoss) {
          const bossType = ['boss_slime', 'boss_wolf', 'boss_zombie', 'boss_skeleton', 'boss_golem', 'boss_shadow'][Math.floor(r.idx / 4 - 1) % 6];
          const e = this.addEnemy(bossType, r.cx + 0.5, r.cy + 0.5);
          if (e) {
            e.aggro = true; e.isBoss = true; e.bossType = bossType; e.eternity = true;
            e.hpMax = Math.round(e.hpMax * (1 + r.idx * 0.05)); e.hp = e.hpMax;
            e.dmg = Math.round(e.dmg * (1 + r.idx * 0.04)); e.xp = Math.round(e.xp * (1 + r.idx * 0.05));
            e.name = (e.name || 'Босс') + ' · глубина ' + (r.idx + 1);
          }
          this.cam.shake = 10;
          this.hooks.toast && this.hooks.toast(`Босс вечности: ${(ENEMIES[bossType] && ENEMIES[bossType].name) || 'Босс'}!`, 'warn');
        } else if (r.idx > 0) {
          const count = 3 + Math.min(6, Math.floor(r.idx / 3));
          const types = ['slime', 'wolf', 'zombie', 'skeleton', 'golem', 'shadow'];
          const maxT = Math.min(5, 1 + Math.floor(r.idx / 3));
          for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, rad = 1 + Math.random() * (Math.min(r.w, r.h) / 2 - 1.5);
            const x = r.cx + 0.5 + Math.cos(a) * rad, y = r.cy + 0.5 + Math.sin(a) * rad;
            if (d.tiles[Math.floor(y) * d.W + Math.floor(x)] !== 1) continue;
            const t = types[Math.floor(Math.random() * maxT)];
            const e = this.addEnemy(t, x, y);
            if (e) { e.aggro = true; e.hpMax = Math.round(e.hpMax * (1 + r.idx * 0.05)); e.hp = e.hpMax; }
          }
        }
      }
    }
    let dep = 1;
    for (const r of d.eternityRooms) if (pl.x > r.x) dep = r.idx + 1;
    d.depth = dep;
  }

  // ---------- арена: PvP 1 на 1 и зрители ----------
  enterArena() {
    if (this.dead) return false;
    // с кузнечным оружием на арену нельзя
    if (this.p.equip.weapon && ITEMS[this.p.equip.weapon] && ITEMS[this.p.equip.weapon].forge) {
      this.hooks.toast && this.hooks.toast('С кузнечным оружием на арену нельзя. Сними его и положи в инвентарь.', 'warn');
      return false;
    }
    this.standStall(true);
    if (!this.dungeon) this.overworldPos = { x: this.player.x, y: this.player.y };
    this.arenaCleanup();
    this.dungeon = generateArena();
    this.dungeon.startTime = this.time;
    this.enemies = []; this.parts = []; this.texts = []; this.telegraphs = []; this.arrows = [];
    this.near = null;
    const pl = this.player;
    pl.x = ARENA_SPAWNS.spectator.x; pl.y = ARENA_SPAWNS.spectator.y;
    this.cam.x = pl.x; this.cam.y = pl.y; this.cam.shake = 0;
    this.arenaSeen = {};
    this.spawnParticles(pl.x, pl.y, '#ffd54a', 26);
    this.hooks.toast && this.hooks.toast('Арена: нажми E у стойки «БОЙ», чтобы искать соперника. Побеждает тот, кто первый наберёт 3 победы.', 'info');
    this.save();
    return true;
  }
  arenaOppView() { return this.arena && this.arena.opp ? (this.arenaSeen[this.arena.opp.id] || null) : null; }
  arenaToggleQueue() {
    if (!this.dungeon || !this.dungeon.isArena) return;
    if (this.arena && this.arena.fight) { this.hooks.toast && this.hooks.toast('Ты уже в бою.', 'warn'); return; }
    if (this.p.equip.weapon && ITEMS[this.p.equip.weapon] && ITEMS[this.p.equip.weapon].forge) {
      this.hooks.toast && this.hooks.toast('С кузнечным оружием на арену нельзя. Надень другое оружие.', 'warn');
      return;
    }
    if (this.arenaQueued) { this.arenaLeaveQueue(); this.hooks.toast && this.hooks.toast('Поиск боя отменён.', 'info'); return; }
    this.arenaQueued = true;
    if (Net.arenaSetQueue) Net.arenaSetQueue({ name: this.p.name, lvl: this.p.level || 1 });
    this.hooks.toast && this.hooks.toast('Ищем соперника на арене...', 'info');
  }
  arenaLeaveQueue() { this.arenaQueued = false; if (Net.arenaClearQueue) Net.arenaClearQueue(); }
  onArenaQueue(val) {
    if (!this.dungeon || !this.dungeon.isArena || !this.arenaQueued || (this.arena && this.arena.fight)) return;
    const myId = Net.getMyId ? Net.getMyId() : null; if (!myId) return;
    const now = Date.now();
    const others = Object.values(val || {}).filter(o => o && o.id && o.id !== myId && now - (o.t || 0) < 20000 && now - (o.t || 0) > -5000);
    if (!others.length) return;
    others.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const opp = others[0];
    // матч создаёт только тот, кто меньше по id — чтобы не создалось два матча
    if (String(myId) < String(opp.id)) {
      const matchId = [String(myId), String(opp.id)].sort().join('~');
      const me = { id: myId, name: this.p.name, lvl: this.p.level || 1 };
      const other = { id: opp.id, name: opp.name || 'Игрок', lvl: opp.lvl || 1 };
      this.arenaQueued = false;
      if (Net.arenaCreateMatch) Net.arenaCreateMatch(matchId, me, other);
    }
  }
  onArenaMatch(m) {
    if (!this.dungeon || !this.dungeon.isArena) return;
    const myId = Net.getMyId ? Net.getMyId() : null;
    if (!m) { if (this.arena) this.arenaEnded(); return; }
    const a = m.a || {}, b = m.b || {};
    const side = a.id === myId ? 'a' : (b.id === myId ? 'b' : '');
    // видимые бойцы (и для бойцов, и для зрителей)
    const seen = {};
    for (const [id, s] of Object.entries(m.p || {})) {
      if (!s || !s.name) continue;
      if (Date.now() - (s.t || 0) > 12000) continue;
      const prev = (this.arenaSeen && this.arenaSeen[id]) || null;
      seen[id] = { id, name: s.name, x: +s.x || 0, y: +s.y || 0, dir: +s.dir || 0, hp: Math.max(0, +s.hp || 0), hpMax: Math.max(1, +s.hpMax || 1), w: s.w || null, a: s.a || null, lvl: s.lvl || 1, rx: prev ? (prev.rx ?? (+s.x || 0)) : (+s.x || 0), ry: prev ? (prev.ry ?? (+s.y || 0)) : (+s.y || 0) };
    }
    this.arenaSeen = seen;
    if (!side) return; // зритель
    const opp = side === 'a' ? { id: b.id, name: b.name || 'Соперник', lvl: b.lvl || 1 } : { id: a.id, name: a.name || 'Соперник', lvl: a.lvl || 1 };
    if (!this.arena) {
      const st = this.stats();
      this.arena = {
        fight: true, matchId: [String(a.id), String(b.id)].sort().join('~'), side, opp,
        hp: st.maxHp, hpMax: st.maxHp, frozen: true, roundEndT: 0, doneAt: 0, rewarded: false,
        scoreA: 0, scoreB: 0, roundsSeen: 0, applied: {}, lastOppT: Date.now(), pubT: 0, atkSeq: 0,
        closer: String(myId) < String(opp.id),
      };
      this.arenaStartRound();
      this.hooks.toast && this.hooks.toast(`Бой на арене! Соперник: ${opp.name}. Победитель — кто первый наберёт 3 победы.`, 'warn');
    }
    const ar = this.arena;
    if (seen[opp.id]) ar.lastOppT = Date.now();
    // удары соперника по мне (считаю сам)
    for (const [k, h] of Object.entries(m.hits || {})) {
      if (!h || h.to !== myId || ar.applied[k]) continue;
      ar.applied[k] = 1;
      if (!ar.fight || ar.frozen || ar.doneAt || Date.now() - (h.t || 0) > 8000) continue;
      const st = this.stats();
      const raw = Math.max(1, Math.round((+h.dmg || 1) * st.dmgTaken));
      ar.hp = Math.max(0, ar.hp - raw);
      this.lastHurtT = this.time;
      this.player.hitT = 0.22; this.hurtFlash = 0.3; this.cam.shake = 6;
      this.addText(this.player.x, this.player.y - 0.5, '-' + raw, '#ff5a5a', 20);
      this.spawnParticles(this.player.x, this.player.y, '#ff5a5a', 10);
      if (ar.hp <= 0) this.arenaLoseRound();
    }
    // счёт по раундам
    const roundList = Object.entries(m.rounds || {}).map(([k, r]) => ({ k, ...(r || {}) })).sort((x, y) => (x.t || 0) - (y.t || 0));
    ar.scoreA = roundList.filter(r => r.winner === a.id).length;
    ar.scoreB = roundList.filter(r => r.winner === b.id).length;
    if (roundList.length > ar.roundsSeen) {
      ar.roundsSeen = roundList.length;
      const myWins = side === 'a' ? ar.scoreA : ar.scoreB, oppWins = side === 'a' ? ar.scoreB : ar.scoreA;
      ar.frozen = true; ar.roundEndT = 2.8;
      if (myWins >= 3 || oppWins >= 3) {
        ar.doneAt = 6.5;
        if (myWins >= 3) {
          if (!ar.rewarded) {
            ar.rewarded = true;
            const reward = arenaReward(myWins, oppWins, this.p.level || 1, opp.lvl || 1);
            ar.reward = reward;
            this.p.gold += reward;
            this.addText(this.player.x, this.player.y - 1, `ПОБЕДА! +${reward} 🪙`, '#ffe066', 26);
            this.spawnParticles(this.player.x, this.player.y, '#ffe066', 40);
            this.hooks.toast && this.hooks.toast(`Ты победил на арене: ${opp.name}! Награда: ${reward} 🪙`, 'good');
            this.save();
          }
        } else {
          this.hooks.toast && this.hooks.toast(`Ты проиграл: ${opp.name} победил со счётом ${oppWins}:${myWins}.`, 'warn');
        }
        if (Net.arenaFinish) Net.arenaFinish(ar.matchId, { winnerId: myWins >= 3 ? myId : opp.id, reward: myWins >= 3 ? (ar.reward || 0) : 0 });
      }
    }
  }
  arenaStartRound() {
    const ar = this.arena; if (!ar) return;
    // перед боем убираем кузнечное оружие — на арене оно запрещено
    if (this.p.equip.weapon && ITEMS[this.p.equip.weapon] && ITEMS[this.p.equip.weapon].forge) {
      this.unequip('weapon');
      this.hooks.toast && this.hooks.toast('Кузнечное оружие убрано в инвентарь: на арене оно запрещено.', 'warn');
    }
    const st = this.stats();
    ar.hpMax = st.maxHp; ar.hp = st.maxHp; ar.frozen = false; ar.roundEndT = 0;
    const sp = ar.side === 'a' ? ARENA_SPAWNS.a : ARENA_SPAWNS.b;
    this.player.x = sp.x; this.player.y = sp.y; this.cam.x = sp.x; this.cam.y = sp.y;
    this.player.dx = ar.side === 'a' ? 1 : -1; this.player.dy = 0;
    this.arrows = [];
    this.arenaPublishNow();
  }
  arenaLoseRound() {
    const ar = this.arena; if (!ar || ar.frozen || ar.doneAt) return;
    ar.frozen = true; ar.roundEndT = 2.8;
    this.addText(this.player.x, this.player.y - 0.9, 'Раунд проигран', '#ff8a8a', 22);
    if (Net.arenaPushRound) Net.arenaPushRound(ar.matchId, { winner: ar.opp.id, loser: Net.getMyId ? Net.getMyId() : '' });
  }
  arenaStrike(opp, dmg, crit) {
    const ar = this.arena; if (!ar || !ar.fight || ar.frozen) return;
    const d = Math.max(1, Math.round(+dmg || 1));
    ar.atkSeq = (ar.atkSeq || 0) + 1;
    if (Net.arenaSendHit) Net.arenaSendHit(ar.matchId, { to: opp.id, dmg: d, crit: crit ? 1 : 0, from: this.p.name });
    const v = this.arenaSeen[opp.id] || { x: this.player.x, y: this.player.y };
    this.addText(v.x, v.y - 0.6, (crit ? 'КРИТ ' : '') + d, crit ? '#ffd54a' : '#ffffff', crit ? 22 : 17);
    this.spawnParticles(v.x, v.y, crit ? '#ffd54a' : '#ff9a9a', 10);
  }
  arenaPublishNow() {
    const ar = this.arena; if (!ar || !ar.fight) return;
    if (Net.arenaPublish) Net.arenaPublish(ar.matchId, {
      name: this.p.name, lvl: this.p.level || 1,
      x: +this.player.x.toFixed(2), y: +this.player.y.toFixed(2), dir: Math.atan2(this.player.dy, this.player.dx),
      hp: Math.round(ar.hp), hpMax: Math.round(ar.hpMax), w: this.p.equip.weapon || '', a: this.p.equip.armor || '', atk: ar.atkSeq || 0,
    });
  }
  updateArena(dt) {
    // сглаживание позиций бойцов на арене
    for (const v of Object.values(this.arenaSeen || {})) {
      if (v.rx == null) { v.rx = v.x; v.ry = v.y; }
      const k = Math.min(1, dt * 16);
      v.rx += (v.x - v.rx) * k;
      v.ry += (v.y - v.ry) * k;
    }
    const ar = this.arena; if (!ar || !this.dungeon || !this.dungeon.isArena) return;
    ar.pubT -= dt;
    if (ar.pubT <= 0 && ar.fight && !ar.doneAt) { ar.pubT = 0.1; this.arenaPublishNow(); }
    if (ar.doneAt > 0) {
      ar.doneAt -= dt;
      if (ar.doneAt <= 0) {
        const mid = ar.matchId, closer = ar.closer;
        this.arenaEnded();
        if (closer) {
          if (Net.arenaClearActive) Net.arenaClearActive(mid);
          setTimeout(() => { try { if (Net.arenaClearMatch) Net.arenaClearMatch(mid); } catch (e) {} }, 300);
        }
      }
      return;
    }
    if (ar.frozen && ar.roundEndT > 0) {
      ar.roundEndT -= dt;
      if (ar.roundEndT <= 0 && ar.scoreA < 3 && ar.scoreB < 3) this.arenaStartRound();
    }
    if (!ar.frozen && Date.now() - ar.lastOppT > 12000) {
      this.hooks.toast && this.hooks.toast('Соперник вышел с арены. Бой окончен.', 'warn');
      const mid = ar.matchId, closer = ar.closer;
      this.arenaEnded();
      if (closer) { if (Net.arenaClearActive) Net.arenaClearActive(mid); if (Net.arenaClearMatch) Net.arenaClearMatch(mid); }
    }
  }
  arenaEnded() {
    const wasFight = !!(this.arena && this.arena.fight);
    this.arena = null; this.arenaSeen = {};
    if (this.dungeon && this.dungeon.isArena) {
      const sp = ARENA_SPAWNS.spectator;
      this.player.x = sp.x; this.player.y = sp.y; this.cam.x = sp.x; this.cam.y = sp.y;
    }
  }
  arenaCleanup() {
    if (this.arenaQueued) this.arenaLeaveQueue();
    if (this.arena && this.arena.matchId && Net.arenaRemoveMe) Net.arenaRemoveMe(this.arena.matchId);
    this.arena = null; this.arenaSeen = {};
  }

  // ---------- админ ----------
  isAdmin() { return !!this.p && this.p.admin === true; }

  _banSelf() {
    if (!this.p) return;
    try { Net.setBannedRemote(this.p.name, true); } catch (e) {}
    this.p.banned = true;
    if (this.hooks && typeof this.hooks.toast === 'function') this.hooks.toast('Вы забанены за читы.', 'err');
    this.dead = true;
  }
  adminTeleportToPlayer(id) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    const pl = (Net.getPlayers ? Net.getPlayers() : []).find(p => p.id === id && p.id !== (Net.getMyId ? Net.getMyId() : ''));
    if (!pl) return { ok: false, msg: 'Игрок не в сети.' };
    if (pl.d) return { ok: false, msg: `Игрок ${pl.name} в подземелье — телепорт туда невозможен.` };
    if (this.dungeon) { if (this.dungeon.isArena) this.arenaCleanup(); this.leaveDungeon(true); }
    const r = this.adminTeleport(pl.x, pl.y);
    return r.ok ? { ok: true, msg: `Телепорт к игроку ${pl.name}: ${(+pl.x).toFixed(1)}, ${(+pl.y).toFixed(1)}` } : r;
  }
  adminGive(id, n) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    n = Math.max(1, Math.min(999, +n || 1));
    if (!ITEMS[id]) return { ok: false, msg: 'Нет такого предмета.' };
    const ok = this.addItem(id, n);
    return { ok: true, msg: ok ? `Выдано: ${ITEMS[id].icon} ${ITEMS[id].name} ×${n}` : `Выдано частично: не хватило места` };
  }
  adminSetLevel(lvl) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    lvl = Math.max(1, Math.min(100, +lvl || 1));
    this.p.level = lvl; this.p.xp = 0;
    const st = this.stats(); this.p.hp = st.maxHp;
    return { ok: true, msg: `Уровень установлен: ${lvl}` };
  }
  adminAdd(kind, n) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    n = Math.max(1, +n || 1);
    if (kind === 'gold') { this.p.gold += n; return { ok: true, msg: `+${n} 🪙` }; }
    if (kind === 'diamonds') { this.p.diamonds += n; return { ok: true, msg: `+${n} 💎` }; }
    return { ok: false, msg: 'Неизвестный ресурс.' };
  }
  adminHeal() {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    this.p.hp = this.stats().maxHp;
    return { ok: true, msg: 'Здоровье восстановлено.' };
  }
  adminKillNear(rad = 14) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    const pl = this.player; let n = 0;
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      if (Math.hypot(e.x - pl.x, e.y - pl.y) <= rad) { this.killEnemy(e); n++; }
    }
    return { ok: true, msg: `Убито мобов вокруг: ${n}` };
  }
  adminKillType(type, rad = 14) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    if (!ENEMIES[type]) return { ok: false, msg: 'Нет такого моба.' };
    const pl = this.player; let n = 0;
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      if (e.type !== type) continue;
      if (Math.hypot(e.x - pl.x, e.y - pl.y) <= rad) { this.killEnemy(e); n++; }
    }
    return { ok: true, msg: `Убито ${ENEMIES[type].name}: ${n}` };
  }
  adminSpawn(type, count) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    if (!ENEMIES[type]) return { ok: false, msg: 'Нет такого моба.' };
    count = Math.max(1, Math.min(20, +count || 1));
    let n = 0;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = 2.2 + Math.random() * 1.6;
      const x = this.player.x + Math.cos(a) * r, y = this.player.y + Math.sin(a) * r;
      if (this.collides(x, y, 0.4)) continue;
      const e = this.addEnemy(type, x, y);
      if (e) { e.aggro = true; n++; }
    }
    return { ok: true, msg: `Призвано: ${n} × ${ENEMIES[type].name}` };
  }
  adminTeleport(x, y) {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    x = +x; y = +y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, msg: 'Введите координаты.' };
    // поиск свободной клетки рядом, если попали в стену
    if (this.collides(x, y, this.player.r)) {
      let found = false;
      for (let r = 1; r <= 3 && !found; r++) {
        for (let a = 0; a < 8; a++) {
          const ang = a * Math.PI / 4;
          const nx = x + Math.cos(ang) * r, ny = y + Math.sin(ang) * r;
          if (!this.collides(nx, ny, this.player.r)) { x = nx; y = ny; found = true; break; }
        }
      }
      if (!found) return { ok: false, msg: 'Нет свободного места рядом.' };
    }
    this.player.x = x; this.player.y = y;
    if (!this.dungeon) { this.overworldPos = { x, y }; }
    this.cam.x = x; this.cam.y = y;
    return { ok: true, msg: `Телепорт: ${x.toFixed(1)}, ${y.toFixed(1)}` };
  }
  adminToggleGod() {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    this.god = !this.god;
    return { ok: true, msg: this.god ? 'Бессмертие включено.' : 'Бессмертие выключено.' };
  }
  adminToggleNoclip() {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    this.noclip = !this.noclip;
    return { ok: true, msg: this.noclip ? 'Ноклип включён.' : 'Ноклип выключён.' };
  }
  adminEquipAll() {
    if (!this.isAdmin()) return { ok: false, msg: 'Нет доступа.' };
    const p = this.p;
    p.equip.weapon = 'diamond_sword'; p.equip.armor = 'diamond_armor';
    p.upgrades = { elixir_hp: 5, tome_power: 5, backpack: 3, boots: 5 };
    p.hp = this.stats().maxHp;
    return { ok: true, msg: 'Выдано лучшее снаряжение.' };
  }

  // ---------- эффекты ----------
  spawnParticles(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.4, max: 0.9, color, size: 1.5 + Math.random() * 2.5 });
    }
  }
  addText(x, y, text, color, size) {
    this.texts.push({ x, y, text, color, size, life: 1.1, max: 1.1, vy: -0.9 });
  }
  updateFx(dt) {
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const t of this.texts) { t.y += t.vy * dt; t.life -= dt; }
    this.texts = this.texts.filter(t => t.life > 0);
  }

  // ---------- save ----------
  save() {
    if (this.dead) return;
    const st = this.stats();
    const pos = this.dungeon ? this.overworldPos : { x: this.player.x, y: this.player.y };
    this.p.pos = { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2) };
    this.p.hp = clamp(Math.round(this.p.hp), 1, st.maxHp);
    this.p.clan = this.clan ? this.clan.id : null;
    // защита от NaN в числах профиля
    this.p.gold = Math.min(1e9, Math.max(0, Math.floor(+this.p.gold || 0)));
    this.p.diamonds = Math.min(1e6, Math.max(0, Math.floor(+this.p.diamonds || 0)));
    // инвентарь: только целые количества (иначе в стеках появляются дроби вроде 0.20000000004547)
    this.p.inv = (this.p.inv || []).map(sl => (sl && ITEMS[sl.id] ? { id: sl.id, n: Math.max(1, Math.floor(+(sl.n ?? sl.count) || 1)), ench: sl.ench && ENCHANTMENTS[sl.ench] ? sl.ench : null } : null)).filter(Boolean);
    // инвентарь не может быть больше числа ячеек
    if (this.p.inv.length > st.capacity) this.p.inv.length = st.capacity;
    this.p.level = Math.max(1, Math.min(100, Math.floor(+this.p.level || 1)));
    this.p.xp = Math.max(0, Math.floor(+this.p.xp || 0));
    this.p.updated = Date.now();
    if (typeof this.hooks.store === 'function') this.hooks.store(this.p);
  }

  getHud() {
    const st = this.stats();
    const p = this.p;
    const zone = this.dungeon
      ? (this.dungeon.isEternity ? `Подземелье вечности · глубина ${this.dungeon.depth || 1}` : `${this.dungeon.def.name} · ${this.dungeon.def.lvl}`)
      : zoneName(Math.hypot(this.player.x, this.player.y));
    let nearName = null;
    if (this.fish) nearName = `🎣 Рыбачим… осталось ${Math.max(0, Math.ceil(this.fish.dur - this.fish.t))} с`;
    else if (this.near) nearName = (this.near.type === 'shop' || this.near.type === 'board' || this.near.type === 'market') ? `E — открыть «${this.near.name}»` : `E — войти: ${this.near.name}`;
    else if (this.canFish()) nearName = 'E — рыбачить';
    return {
      lvl: st.level, name: p.name, hp: p.hp, maxHp: st.maxHp, xp: p.xp, need: xpNeed(st.level),
      gold: p.gold, diamonds: p.diamonds, zone, coords: { x: this.player.x, y: this.player.y },
      hint: this.scrollCharge && ITEMS[this.scrollCharge] ? ((nearName ? nearName + ' · ' : '') + ITEMS[this.scrollCharge].icon + ' Свиток готов: ударь врага') : nearName, dead: this.dead, deathT: this.deathT,
      admin: !!p.admin, god: this.god, nameColor: rankColor(p.name) || '',
      dungeon: !!this.dungeon, dungeonDef: this.dungeon ? this.dungeon.def : null,
      boss: this.enemies.find(e => e.isBoss && !e.dead && e.aggro) || null,
    };
  }

  // ---------- рендер ----------
  render() {
    const ctx = this.ctx, w = this.w, h = this.h, s = PX;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = this.dungeon ? '#07080f' : '#213a52';
    ctx.fillRect(0, 0, w, h);
    let shx = 0, shy = 0;
    if (this.cam.shake > 0.15) { shx = (Math.random() - 0.5) * this.cam.shake * 1.6; shy = (Math.random() - 0.5) * this.cam.shake * 1.6; }
    const left = this.cam.x * s - w / 2 + shx, top = this.cam.y * s - h / 2 + shy;
    const tx0 = Math.floor(left / s), ty0 = Math.floor(top / s), tx1 = Math.ceil((left + w) / s), ty1 = Math.ceil((top + h) / s);
    ctx.save(); ctx.translate(-left, -top);
    if (this.dungeon) { this.renderDungeonTiles(ctx, tx0, tx1, ty0, ty1, s); }
    else {
      const nowMs = this.time * 1000;
      const t0 = tx0 - 1, t1 = tx1 + 1, u0 = ty0 - 1, u1 = ty1 + 1;
      // тайлы
      for (let ty = u0; ty <= u1; ty++) for (let tx = t0; tx <= t1; tx++) {
        this.drawTile(ctx, tx, ty, s);
      }
      // объекты
      const trees = [];
      const birchTrees = [];
      for (let ty = u0; ty <= u1; ty++) for (let tx = t0; tx <= t1; tx++) {
        const o = objectAt(tx, ty);
        if (o === O.NONE) continue;
        if (o === O.FLOWER) { this.drawFlower(ctx, tx, ty, s); continue; }
        if (o === O.BUSH) {
          if (this.world.isAlive(tx, ty, nowMs)) this.drawBush(ctx, tx, ty, s);
          else this.drawBushStub(ctx, tx, ty, s);
          continue;
        }
        if (o === O.WHEAT) {
          if (this.world.isAlive(tx, ty, nowMs)) this.drawWheat(ctx, tx, ty, s);
          else this.drawWheatStub(ctx, tx, ty, s);
          continue;
        }
        if (o === O.APPLE_TREE || o === O.PEAR_TREE || o === O.PLUM_TREE) {
          if (!this.world.isAlive(tx, ty, nowMs)) {
            const st = this.world.nodeState(tx, ty);
            const rem = st ? Math.max(0, st.deadUntil - nowMs) : 0;
            const stage = (rem > NODE_RESPAWN * 0.66) ? 0 : (rem > 0 ? 1 : 2);
            this.drawTreeStub(ctx, tx, ty, s, stage);
            continue;
          }
          const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
          if (o === O.APPLE_TREE) this.drawFruitTree(ctx, cx, cy, s, tx, ty, '#e8455a');
          else if (o === O.PEAR_TREE) this.drawFruitTree(ctx, cx, cy, s, tx, ty, '#c9d94a');
          else this.drawFruitTree(ctx, cx, cy, s, tx, ty, '#8b3a8b');
          continue;
        }
        if (!this.world.isAlive(tx, ty, nowMs)) {
          if (o === O.TREE) {
            const st = this.world.nodeState(tx, ty);
            const rem = st ? Math.max(0, st.deadUntil - nowMs) : 0;
            const stage = (rem > NODE_RESPAWN * 0.66) ? 0 : (rem > 0 ? 1 : 2);
            this.drawTreeStub(ctx, tx, ty, s, stage);
          } else {
            this.drawNodeStub(ctx, tx, ty, s, o);
          }
          continue;
        }
        const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
        if (o === O.TREE) {
          if (tileAt(tx, ty) === T.BIRCH) birchTrees.push([cx, cy, tx, ty]);
          else trees.push([cx, cy, tx, ty]);
        }
        else if (o === O.ROCK) this.drawRock(ctx, cx, cy, s, tx, ty);
        else if (o === O.GOLDVEIN) this.drawGoldVein(ctx, cx, cy, s, tx, ty);
        else if (o === O.CRYSTAL) this.drawCrystal(ctx, cx, cy, s, tx, ty, true);
        else if (o === O.RUBYVEIN) this.drawRubyVein(ctx, cx, cy, s, tx, ty);
        else if (o === O.EMERALDVEIN) this.drawEmeraldVein(ctx, cx, cy, s, tx, ty);
        else if (o === O.COPPERVEIN) this.drawCopperVein(ctx, cx, cy, s, tx, ty);
        else if (o === O.SILVERVEIN) this.drawSilverVein(ctx, cx, cy, s, tx, ty);
        else if (o === O.SULFURVEIN) this.drawSulfurVein(ctx, cx, cy, s, tx, ty);
      }
      // магазины
      for (const sh of SHOPS) if (sh.tx != null && sh.ty != null) this.drawShop(ctx, sh, s);
      // верстак
      this.drawWorkbench(ctx, WORKBENCH, s);
      // рынок: палатки игроков
      for (let i = 0; i < MARKET.stalls.length; i++) this.drawStall(ctx, MARKET.stalls[i], i, s);
      // доски
      for (const b of BOARDS) this.drawBoard(ctx, b, s);
      // порталы
      for (const p of PORTALS) this.drawPortal(ctx, p, s);
      // крепости кланов
      for (const cl of (loadClans() || [])) {
        if (cl.fortress) this.drawPortal(ctx, { id: cl.id, name: `Крепость «${cl.name}»`, icon: '🏰', lvl: 'Клан', x: cl.fortress.x, y: cl.fortress.y }, s);
      }
      // деревья
      for (const [cx, cy, tx, ty] of trees) this.drawTree(ctx, cx, cy, s, tx, ty);
      for (const [cx, cy, tx, ty] of birchTrees) this.drawBirchTree(ctx, cx, cy, s, tx, ty);
    }
    // декорации арены: торговцы и стойка «БОЙ»
    if (this.dungeon && this.dungeon.isArena) this.drawArenaProps(ctx, s);
    if (this.dungeon && this.dungeon.isClanFortress) this.drawClanFortressProps(ctx, s);
    if (this.dungeon && !this.dungeon.isClanFortress && !this.dungeon.isArena) this.drawDungeonChests(ctx, s);
    // телеграфы (в низкой графике отключаем)
    if (!this.lowGraphics) this.drawTelegraphs(ctx, s);
    // предметы на земле
    this.drawGroundItems(ctx, s);
    // акторы
    this.drawActors(ctx, s);
    // эффекты (в низкой графике отключаем)
    if (!this.lowGraphics) this.drawEffects(ctx, s);
    ctx.restore();
    this.drawSky(ctx, w, h);
    // при слежке показываем, где находится сам игрок, если он ушёл за край экрана
    if (this.spectate) {
      const sx = (this.player.x - this.cam.x) * s + w / 2;
      const sy = (this.player.y - this.cam.y) * s + h / 2;
      if (sx < 20 || sy < 20 || sx > w - 20 || sy > h - 20) {
        const cx = w / 2, cy = h / 2;
        const ang = Math.atan2(sy - cy, sx - cx);
        const mx = cx + Math.cos(ang) * (Math.min(w, h) / 2 - 28);
        const my = cy + Math.sin(ang) * (Math.min(w, h) / 2 - 28);
        ctx.fillStyle = '#6fe8ff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('Вы', mx, my + 1);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
    }
    this.drawBossBar(ctx, w, h);
    if (this.dungeon && this.dungeon.isArena) this.drawArenaHud(ctx, w, h);
    if (this.hurtFlash > 0) { ctx.fillStyle = `rgba(255,80,80,${this.hurtFlash})`; ctx.fillRect(0, 0, w, h); this.hurtFlash = Math.max(0, this.hurtFlash - 0.05); }
  }

  renderDungeonTiles(ctx, tx0, tx1, ty0, ty1, s) {
    const d = this.dungeon, th = d.theme;
    const t0 = Math.max(0, tx0), t1 = Math.min(d.W - 1, tx1), r0 = Math.max(0, ty0), r1 = Math.min(d.H - 1, ty1);
    for (let ty = r0; ty <= r1; ty++) for (let tx = t0; tx <= t1; tx++) {
      const t = d.tiles[ty * d.W + tx];
      if (t === 0) continue;
      const x = tx * s, y = ty * s, hsh = hash2(tx, ty, 301);
      if (t === 1 || t === 3) {
        const isBoss = d.bossRoom && tx >= d.bossRoom.x && tx < d.bossRoom.x + d.bossRoom.w && ty >= d.bossRoom.y && ty < d.bossRoom.y + d.bossRoom.h;
        let col = th.floor[Math.floor(hsh * th.floor.length) % th.floor.length];
        ctx.fillStyle = col; ctx.fillRect(x, y, s + 1, s + 1);
        if (isBoss) { ctx.fillStyle = 'rgba(150,30,30,0.2)'; ctx.fillRect(x, y, s + 1, s + 1); }
        if (t === 3) {
          // ворота арены: золотые прутья
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y, s + 1, s + 1);
          ctx.fillStyle = '#c9a227';
          for (let i = 0; i < 3; i++) ctx.fillRect(x + s * (0.16 + i * 0.3), y + s * 0.1, s * 0.12, s * 0.8);
          ctx.fillStyle = '#ffd54a'; ctx.fillRect(x, y + s * 0.44, s + 1, s * 0.12);
        } else {
          if (hsh > 0.62) { ctx.strokeStyle = th.crack; ctx.lineWidth = 1.5; ctx.strokeRect(x + s * 0.16 + 0.5, y + s * 0.16 + 0.5, s * 0.68, s * 0.68); }
          if (hsh < 0.1) { ctx.fillStyle = th.crack; ctx.fillRect(x + s * 0.3, y + s * 0.5, s * 0.3, 2); }
        }
      } else {
        // стена смотрит в сторону комнаты: где пол, там и лицевая грань
        const tileD = (dx, dy) => (tx + dx < 0 || ty + dy < 0 || tx + dx >= d.W || ty + dy >= d.H) ? 0 : d.tiles[(ty + dy) * d.W + tx + dx];
        const floorBelow = tileD(0, 1) === 1;
        const floorAbove = tileD(0, -1) === 1;
        if (floorBelow) {
          // стена перед игроком (пол ниже): видно верх стены, а внизу — её переднюю грань
          ctx.fillStyle = th.wallTop; ctx.fillRect(x, y, s + 1, s + 1);
          ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x, y, s + 1, s * 0.14);
          ctx.fillStyle = th.wall; ctx.fillRect(x, y + s * 0.62, s + 1, s * 0.38 + 1);
          ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x, y + s * 0.62); ctx.lineTo(x + s, y + s * 0.62); ctx.moveTo(x + s * 0.5, y + s * 0.62); ctx.lineTo(x + s * 0.5, y + s); ctx.stroke();
        } else if (floorAbove) {
          // стена за комнатой (пол выше): кирпичная грань и светлая кромка сверху
          ctx.fillStyle = th.wall; ctx.fillRect(x, y, s + 1, s + 1);
          ctx.fillStyle = th.wallTop; ctx.fillRect(x, y, s + 1, s * 0.22);
          ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x, y + s * 0.55); ctx.lineTo(x + s, y + s * 0.55); ctx.moveTo(x + s * 0.5, y + s * 0.22); ctx.lineTo(x + s * 0.5, y + s * 0.55); ctx.moveTo(x + s * 0.3, y + s * 0.55); ctx.lineTo(x + s * 0.3, y + s); ctx.moveTo(x + s * 0.72, y + s * 0.55); ctx.lineTo(x + s * 0.72, y + s); ctx.stroke();
        } else {
          // сплошная толща стены
          ctx.fillStyle = th.wall; ctx.fillRect(x, y, s + 1, s + 1);
          ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x, y, s + 1, s * 0.18);
        }
      }
    }
    // факелы
    for (const t of d.torches) {
      if (t.tx < t0 || t.tx > t1 || t.ty < r0 || t.ty > r1) continue;
      const cx = (t.tx + 0.5) * s, cy = (t.ty + 0.5) * s;
      const fl = 0.8 + 0.2 * Math.sin(this.time * 9 + t.tx * 1.7 + t.ty);
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 1.9 * fl);
      g.addColorStop(0, hexA(th.torch, 0.34)); g.addColorStop(1, hexA(th.torch, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, s * 1.9 * fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5a3a1c'; ctx.fillRect(cx - 2.5, cy - 2, 5, s * 0.26);
      ctx.fillStyle = th.torch; ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.08, s * 0.08, s * 0.14 * fl, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff2c0'; ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.06, s * 0.035, s * 0.07 * fl, 0, 0, Math.PI * 2); ctx.fill();
    }
    // ворота
    if (d.gate) {
      const gx = d.gate.x * s;
      for (const gy of [d.gate.y0, d.gate.y1]) {
        if (gx < t0 * s - s || gx > (t1 + 1) * s || gy < r0 || gy > r1) continue;
        const y = gy * s;
        if (d.gateClosed) {
          ctx.fillStyle = '#2a2f3a'; ctx.fillRect(gx, y, s + 1, s + 1);
          ctx.fillStyle = '#7b8596';
          for (let i = 0; i < 3; i++) ctx.fillRect(gx + s * (0.14 + i * 0.3), y, s * 0.14, s);
          ctx.fillStyle = '#3b4250'; ctx.fillRect(gx, y + s * 0.2, s + 1, s * 0.12); ctx.fillRect(gx, y + s * 0.68, s + 1, s * 0.12);
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(gx, y + 2, s * 0.14, s - 4); ctx.fillRect(gx + s - s * 0.14, y + 2, s * 0.14, s - 4);
        }
      }
    }
    // порталы выхода
    this.drawDungeonPortal(ctx, d.exit.x, d.exit.y, s, d.bossDead ? '#ffe066' : '#c58bff', 'Выход');
    if (d.bossDead) this.drawDungeonPortal(ctx, d.exit2.x, d.exit2.y, s, '#ffe066', 'Выход');
  }

  drawDungeonPortal(ctx, x, y, s, color, label) {
    const cx = x * s, cy = y * s;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 1.5);
    g.addColorStop(0, hexA(color, 0.45)); g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, s * 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a1f3a'; ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.55, s * 0.65, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.3, s * 0.4, this.time * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy - s * 0.85); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  drawTelegraphs(ctx, s) {
    for (const t of this.telegraphs) {
      const p = Math.min(1, t.t / t.delay);
      const cx = t.x * s, cy = t.y * s, R = t.r * s;
      ctx.fillStyle = hexA(t.color, 0.14 + 0.12 * p);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = hexA(t.color, 0.85); ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = hexA(t.color, 0.3);
      ctx.beginPath(); ctx.arc(cx, cy, R * p, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Декорации арены: столики торговцев со спавна и стойка «Выйти на бой»
  drawArenaProps(ctx, s) {
    for (const sp of ARENA_SHOPS) {
      const sh = SHOPS.find(x => x.id === sp.shop) || (sp.shop === 'forge' ? { id: 'forge', name: 'Кузнец', icon: '🔨', color: '#6a4a2a' } : null); if (!sh) continue;
      // единый стиль с NPC-продавцами на спавне
      const shop = Object.assign({}, sh, { tx: sp.x - 0.5, ty: sp.y - 0.5 });
      this.drawShop(ctx, shop, s);
    }
    const x = ARENA_SIGN.x * s, y = ARENA_SIGN.y * s;
    ctx.fillStyle = '#5a3a1c'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x - s * 0.1, y - s * 0.5, s * 0.2, s * 0.95, s * 0.08); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = 'rgba(15,20,32,0.8)';
    ctx.beginPath(); ctx.roundRect(x - s * 0.55, y - s * 1.05, s * 1.1, s * 0.6, s * 0.12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2a1c05'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚔ БОЙ', x, y - s * 0.75);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Единый вид сундука: одинаковый в крепости клана и в подземельях
  drawChest(ctx, x, y, s, opened) {
    ctx.save();
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + s * 0.4, s * 0.46, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    // корпус
    ctx.fillStyle = '#8a6a3a'; ctx.strokeStyle = 'rgba(15,20,32,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x - s * 0.42, y - s * 0.12, s * 0.84, s * 0.48, s * 0.07); ctx.fill(); ctx.stroke();
    // металлические полосы
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(x - s * 0.42, y + s * 0.12, s * 0.84, s * 0.08);
    ctx.fillRect(x - s * 0.31, y - s * 0.12, s * 0.08, s * 0.48);
    ctx.fillRect(x + s * 0.23, y - s * 0.12, s * 0.08, s * 0.48);
    if (opened) {
      // открытая крышка и тёмное нутро
      ctx.fillStyle = '#141018';
      ctx.beginPath(); ctx.roundRect(x - s * 0.38, y - s * 0.16, s * 0.76, s * 0.16, s * 0.04); ctx.fill();
      ctx.fillStyle = '#6a4f2a';
      ctx.beginPath(); ctx.roundRect(x - s * 0.44, y - s * 0.64, s * 0.88, s * 0.24, s * 0.08); ctx.fill(); ctx.stroke();
    } else {
      // крышка
      ctx.fillStyle = '#a07a44'; ctx.strokeStyle = 'rgba(15,20,32,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.44, y - s * 0.12); ctx.lineTo(x - s * 0.4, y - s * 0.44);
      ctx.quadraticCurveTo(x, y - s * 0.6, x + s * 0.4, y - s * 0.44);
      ctx.lineTo(x + s * 0.44, y - s * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
      // замок
      ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = 'rgba(15,20,32,0.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x - s * 0.09, y - s * 0.16, s * 0.18, s * 0.24, s * 0.05); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a2a08';
      ctx.beginPath(); ctx.arc(x, y - s * 0.05, s * 0.035, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawDungeonChests(ctx, s) {
    const d = this.dungeon;
    for (const c of (d.chests || [])) {
      if (c.opened) continue;
      this.drawChest(ctx, c.x * s, c.y * s, s, false);
    }
  }

  drawClanFortressProps(ctx, s) {
    const d = this.dungeon;
    // торговцы (единый стиль NPC)
    for (const sp of (d.shops || [])) {
      const sh = SHOPS.find(x => x.id === sp.shop) || (sp.shop === 'forge' ? { id: 'forge', name: 'Кузнец', icon: '🔨', color: '#6a4a2a' } : null); if (!sh) continue;
      const shop = Object.assign({}, sh, { tx: sp.x - 0.5, ty: sp.y - 0.5 });
      this.drawShop(ctx, shop, s);
    }
    // доска лидеров клана
    if (d.board) {
      const x = d.board.x * s, y = d.board.y * s;
      ctx.fillStyle = '#5a3a1c'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - s * 0.1, y - s * 0.5, s * 0.2, s * 0.95, s * 0.08); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = 'rgba(15,20,32,0.8)';
      ctx.beginPath(); ctx.roundRect(x - s * 0.55, y - s * 1.05, s * 1.1, s * 0.6, s * 0.12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a1c05'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🏆 КЛАН', x, y - s * 0.75);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    // сундуки — тот же вид, что и в подземельях
    for (const c of (d.chests || [])) this.drawChest(ctx, c.x * s, c.y * s, s, !!c.opened);
    // верстак в том же виде, что и на спавне
    if (d.workbench) this.drawWorkbench(ctx, d.workbench, s);
    // мебель в спальнях
    for (const f of (d.furniture || [])) {
      const fx = f.x * s, fy = f.y * s;
      if (f.type === 'carpet') {
        ctx.fillStyle = f.color || 'rgba(120,60,40,0.35)';
        ctx.globalAlpha = 0.55;
        ctx.fillRect((f.x - f.w / 2) * s, (f.y - f.h / 2) * s, f.w * s, f.h * s);
        ctx.globalAlpha = 1;
        continue;
      }
      if (f.type === 'toilet') {
        const tx = f.x * s, ty = f.y * s;
        // каменный ободок
        ctx.fillStyle = '#5a5a5a'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(tx, ty, s * 0.32, s * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // тёмная дыра
        ctx.fillStyle = '#0a0a0a';
        ctx.beginPath(); ctx.ellipse(tx, ty, s * 0.22, s * 0.14, 0, 0, Math.PI * 2); ctx.fill();
        // небольшая тень
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath(); ctx.ellipse(tx + s * 0.04, ty + s * 0.04, s * 0.12, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      if (f.type === 'bed') {
        ctx.fillStyle = '#6a4a2a'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect((f.x - f.w / 2) * s, (f.y - f.h / 2) * s, f.w * s, f.h * s, s * 0.08); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#d8c8a8'; ctx.fillRect((f.x - f.w / 2 + 0.1) * s, (f.y - f.h / 2 + 0.1) * s, (f.w - 0.2) * s, (f.h - 0.2) * s);
        ctx.fillStyle = '#fff'; ctx.fillRect((f.x - f.w / 2 + 0.15) * s, (f.y - f.h / 2 + 0.12) * s, 0.35 * s, 0.3 * s);
        continue;
      }
      if (f.type === 'nightstand') {
        ctx.fillStyle = '#5a3a1c'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect((f.x - 0.4) * s, (f.y - 0.4) * s, 0.8 * s, 0.8 * s, s * 0.08); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c9a227'; ctx.fillRect((f.x - 0.12) * s, (f.y - 0.12) * s, 0.24 * s, 0.12 * s);
        continue;
      }
      if (f.type === 'workbench') continue;
      if (f.type === 'enchanter') {
        ctx.fillStyle = '#3a2a5a'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect((f.x - f.w/2)*s, (f.y - f.h/2)*s, f.w*s, f.h*s, s*0.08); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c58bff'; ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✨', f.x*s, f.y*s - s*0.05);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        continue;
      }
      if (f.type === 'wardrobe') {
        ctx.fillStyle = '#4a3020'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect((f.x - 0.45) * s, (f.y - f.h / 2) * s, 0.9 * s, f.h * s, s * 0.08); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(fx, (f.y - f.h / 2) * s); ctx.lineTo(fx, (f.y + f.h / 2) * s); ctx.stroke();
        ctx.fillStyle = '#c9a227';
        ctx.fillRect((f.x - 0.15) * s, (f.y - 0.1) * s, 0.08 * s, 0.15 * s);
        ctx.fillRect((f.x + 0.07) * s, (f.y - 0.1) * s, 0.08 * s, 0.15 * s);
        continue;
      }
    }
    // туалет: маленькое здание (уже стены), добавим табличку
    ctx.fillStyle = '#e8eef8'; ctx.font = '700 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('WC', 33 * s, 22.5 * s);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Табло арены: счёт, полосы HP, статус
  drawArenaHud(ctx, w, h) {
    const ar = this.arena;
    let title = 'АРЕНА · зона зрителей';
    if (ar) {
      const myW = ar.side === 'a' ? (ar.scoreA || 0) : (ar.scoreB || 0), opW = ar.side === 'a' ? (ar.scoreB || 0) : (ar.scoreA || 0);
      title = `${this.p.name} ${myW} : ${opW} ${ar.opp.name}` + (ar.frozen && !ar.doneAt ? ' · раунд окончен' : '');
    } else if (this.arenaQueued) title = 'АРЕНА · поиск соперника...';
    ctx.font = '800 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(title).width + 36;
    ctx.fillStyle = 'rgba(8,12,22,0.78)'; ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, 54, tw, 34, 12); ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.fillText(title, w / 2, 72);
    if (ar && ar.fight) {
      const bw = Math.min(260, w * 0.28), bh = 16, y = 100;
      const myW = ar.side === 'a' ? (ar.scoreA || 0) : (ar.scoreB || 0), opW = ar.side === 'a' ? (ar.scoreB || 0) : (ar.scoreA || 0);
      const oppView = this.arenaSeen[ar.opp.id];
      const bars = [
        { x: w / 2 - bw - 12, hp: ar.hp, max: ar.hpMax, col: '#4ad07a', label: `Ты · побед ${myW}` },
        { x: w / 2 + 12, hp: oppView ? oppView.hp : 0, max: oppView ? oppView.hpMax : 1, col: '#e5484d', label: `${ar.opp.name} · побед ${opW}` },
      ];
      for (const b of bars) {
        ctx.fillStyle = 'rgba(10,14,22,0.75)'; ctx.fillRect(b.x - 2, y - 2, bw + 4, bh + 4);
        ctx.fillStyle = b.col; ctx.fillRect(b.x, y, Math.max(0, bw * Math.max(0, Math.min(1, b.hp / (b.max || 1)))), bh);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(b.x, y, bw, bh);
        ctx.fillStyle = '#e8eef8'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textBaseline = 'bottom';
        ctx.fillText(b.label, b.x + bw / 2, y - 5);
      }
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // Цикл дня и ночи и погода: рисовая поверх мира
  drawSky(ctx, w, h) {
    if (this.dungeon) return;
    const CYCLE = 180;
    const ph = (this.dayTime % CYCLE) / CYCLE;
    const sun = Math.sin(ph * Math.PI * 2 - Math.PI / 2);
    const night = Math.max(0, Math.min(0.62, 0.32 - sun * 0.32));
    if (night > 0.02) {
      ctx.fillStyle = `rgba(8,14,40,${night * 0.62})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (this.weather === 'fog') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(205,214,222,0.5)');
      g.addColorStop(0.5, 'rgba(205,214,222,0.32)');
      g.addColorStop(1, 'rgba(205,214,222,0.48)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (this.weather === 'rain') {
      ctx.fillStyle = 'rgba(70,90,115,0.22)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(190,220,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const d of this.raindrops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2, d.y + d.len);
      }
      ctx.stroke();
    }
  }

  drawBossBar(ctx, w, h) {
    const boss = this.enemies.find(e => e.isBoss && !e.dead && e.aggro);
    if (!boss) return;
    const bw = Math.min(520, w * 0.6), bh = 20;
    const x = (w - bw) / 2, y = h - 96;
    ctx.fillStyle = 'rgba(10,10,16,0.7)'; ctx.fillRect(x - 4, y - 24, bw + 8, bh + 32);
    ctx.fillStyle = '#f1e8d2'; ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(boss.name + (boss.enraged ? ' · ЯРОСТЬ' : ''), w / 2, y - 10);
    ctx.fillStyle = 'rgba(60,20,20,0.8)'; ctx.fillRect(x, y, bw, bh);
    const fill = (boss.hp / boss.hpMax) * bw;
    const grd = ctx.createLinearGradient(x, y, x + bw, y);
    grd.addColorStop(0, '#ff5a3c'); grd.addColorStop(1, '#ff9a5c');
    ctx.fillStyle = grd; ctx.fillRect(x, y, fill, bh);
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 2; ctx.strokeRect(x, y, bw, bh);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`${Math.ceil(boss.hp)} / ${boss.hpMax}`, w / 2, y + bh / 2);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  drawActors(ctx, s) {
    const drawList = [];
    for (const e of this.enemies) if (!e.dead) drawList.push({ y: e.y, kind: 'enemy', e });
    if (this.pet && !(this.dungeon && this.dungeon.isArena)) drawList.push({ y: this.pet.y, kind: 'pet' });
    if (!this.dead) drawList.push({ y: this.player.y, kind: 'player' });
    if (!this.dungeon) for (const rp of this.remotePlayers) drawList.push({ y: (rp.ry ?? rp.y), kind: 'remote', rp });
    // на арене показываем бойцов (соперника в бою и зрителям)
    if (this.dungeon && this.dungeon.isArena) {
      const myId = Net.getMyId ? Net.getMyId() : null;
      for (const v of Object.values(this.arenaSeen || {})) if (v.id !== myId) drawList.push({ y: (v.ry ?? v.y), kind: 'remote', rp: v });
    }
    drawList.sort((a, b) => a.y - b.y);
    for (const d of drawList) {
      if (d.kind === 'player') this.drawPlayer(ctx, s);
      else if (d.kind === 'pet') this.drawPet(ctx, this.pet, s);
      else if (d.kind === 'remote') {
        const rp = d.rp;
        const rx = (rp.rx ?? rp.x), ry = (rp.ry ?? rp.y);
        const savedPlayer = this.player;
        const savedP = this.p;
        this.player = { x: rx, y: ry, r: 0.3, dx: Math.cos(rp.dir || 0), dy: Math.sin(rp.dir || 0), moving: false, walk: 0, hitT: 0, attackT: 0, swingAngle: 0 };
        this.p = { equip: { weapon: rp.w || null, armor: rp.a || null }, name: rp.name };
        this.drawPlayer(ctx, s);
        this.player = savedPlayer;
        this.p = savedP;
        // имя цвета ранга в топе
        const cx = rx * s;
        const rc = rankColor(rp.name) || 'rgba(255,255,255,0.9)';
        ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,12,22,0.75)';
        ctx.strokeText(rp.name, cx, ry * s - 0.3 * s * 1.7);
        ctx.fillStyle = rc;
        ctx.fillText(rp.name, cx, ry * s - 0.3 * s * 1.7);
        // полоса HP бойца на арене
        if (this.dungeon && this.dungeon.isArena) {
          const bw = s * 1.15, bh = 6, bx = cx - bw / 2, by = ry * s - 0.3 * s * 1.7 - 12;
          ctx.fillStyle = 'rgba(10,14,22,0.75)'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
          ctx.fillStyle = '#e5484d'; ctx.fillRect(bx, by, Math.max(1, bw * Math.max(0, Math.min(1, (rp.hp || 0) / (rp.hpMax || 1)))), bh);
        }
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
      else this.drawEnemy(ctx, d.e, s);
    }
    // значки эффектов свитков над врагами
    for (const e of this.enemies) {
      if (e.dead) continue;
      const icons = [];
      if (e.obsT > 0) icons.push('🌀');
      if (e.blindT > 0) icons.push('🌫️');
      if (e.curseT > 0) icons.push('☠️');
      if (e.vampT > 0) icons.push('🩸');
      if (!icons.length) continue;
      const cx = e.x * s, cy = e.y * s - e.r * s - (e.isBoss ? 2.4 : 1.2) * s;
      ctx.font = `${Math.max(12, s * 0.34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(icons.join(' '), cx, cy);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }

  drawEffects(ctx, s) {
    // стрелы
    for (const a of this.arrows) {
      ctx.save(); ctx.translate(a.x * s, a.y * s); ctx.rotate(a.ang);
      ctx.strokeStyle = '#5a3a18'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.22, 0); ctx.lineTo(s * 0.12, 0); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = a.color; ctx.beginPath(); ctx.moveTo(s * 0.2, 0); ctx.lineTo(s * 0.05, -s * 0.075); ctx.lineTo(s * 0.05, s * 0.075); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2f2f2'; ctx.beginPath(); ctx.moveTo(-s * 0.22, 0); ctx.lineTo(-s * 0.12, -s * 0.085); ctx.lineTo(-s * 0.1, 0); ctx.lineTo(-s * 0.12, s * 0.085); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (const p of this.parts) {
      const a = p.life / p.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x * s, p.y * s, p.size * a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      const a = Math.min(1, t.life / t.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = t.color; ctx.font = `800 ${t.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.text, t.x * s, t.y * s);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  drawNode(ctx, node, tx, ty, s) {
    const x = tx * s + s / 2, y = ty * s + s / 2;
    const st = this.nodeState.get(tx + ',' + ty);
    const ready = !st || st.until <= this.time * 1000;
    if (node.id === 'tree') {
      ctx.fillStyle = ready ? '#2f7a3a' : '#5a5a5a';
      ctx.beginPath(); ctx.arc(x, y - s * 0.15, s * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - 3, y + s * 0.1, 6, s * 0.25);
    } else if (node.id === 'stone') {
      ctx.fillStyle = ready ? '#8a8f98' : '#5a5a5a';
      ctx.beginPath(); ctx.ellipse(x, y, s * 0.34, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b6f78'; ctx.beginPath(); ctx.ellipse(x - s * 0.08, y - s * 0.06, s * 0.12, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    } else if (node.id === 'fiber') {
      ctx.fillStyle = ready ? '#6fcf6f' : '#5a5a5a';
      ctx.fillRect(x - s * 0.25, y - s * 0.1, s * 0.5, s * 0.3);
      ctx.fillRect(x - s * 0.1, y - s * 0.25, s * 0.2, s * 0.5);
    } else if (node.id === 'berries') {
      ctx.fillStyle = ready ? '#d84a7a' : '#5a5a5a';
      ctx.beginPath(); ctx.arc(x - 4, y - 2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 4, y + 2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3f7a3a'; ctx.fillRect(x - 1, y - s * 0.3, 2, s * 0.2);
    } else if (node.id === 'goldvein') {
      ctx.fillStyle = ready ? '#c9a227' : '#5a5a5a';
      ctx.beginPath(); ctx.ellipse(x, y, s * 0.3, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(x, y, s * 0.1, 0, Math.PI * 2); ctx.fill();
    } else if (node.id === 'crystal') {
      ctx.fillStyle = ready ? '#6fe8ff' : '#5a5a5a';
      ctx.beginPath(); ctx.moveTo(x, y - s * 0.32); ctx.lineTo(x + s * 0.22, y); ctx.lineTo(x, y + s * 0.32); ctx.lineTo(x - s * 0.22, y); ctx.closePath(); ctx.fill();
    }
  }

  drawTree(ctx, x, y, s) {
    ctx.fillStyle = '#2f7a3a'; ctx.beginPath(); ctx.arc(x, y - s * 0.18, s * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#256430'; ctx.beginPath(); ctx.arc(x - s * 0.12, y - s * 0.22, s * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - 3, y + s * 0.1, 6, s * 0.22);
  }
  drawRock(ctx, x, y, s) {
    ctx.fillStyle = '#7a7f88'; ctx.beginPath(); ctx.ellipse(x, y, s * 0.3, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.ellipse(x - s * 0.08, y - s * 0.06, s * 0.12, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  }

  drawTile(ctx, tx, ty, s) {
    const x = tx * s, y = ty * s;
    const tile = tileAt(tx, ty);
    const r = hash2(tx, ty, 11);
    switch (tile) {
      case T.GRASS:
        ctx.fillStyle = r < 0.33 ? '#4c9647' : r < 0.66 ? '#529d4c' : '#478f43';
        break;
      case T.FOREST:
        ctx.fillStyle = r < 0.5 ? '#3b7c40' : '#35733b';
        break;
      case T.BIRCH:
        ctx.fillStyle = r < 0.33 ? '#6ea65a' : r < 0.66 ? '#7ab066' : '#629a50';
        break;
      case T.FIELD:
        ctx.fillStyle = r < 0.33 ? '#d9c24a' : r < 0.66 ? '#e6cd55' : '#c9b03f';
        break;
      case T.SAND:
        ctx.fillStyle = r < 0.5 ? '#dcc67f' : '#d4bc74';
        break;
      case T.STONE:
        ctx.fillStyle = r < 0.5 ? '#7d8188' : '#757980';
        break;
      case T.PATH:
        ctx.fillStyle = '#b9a67c';
        break;
      case T.WATER: {
        ctx.fillStyle = '#3574b5';
        ctx.fillRect(x, y, s + 1, s + 1);
        const wv = Math.sin(this.time * 1.5 + tx * 0.9 + ty * 0.6) * 0.5 + 0.5;
        if (wv > 0.5) {
          ctx.fillStyle = 'rgba(170,220,255,0.22)';
          const wy = y + s * (0.25 + 0.4 * hash2(tx, ty, 3));
          const wx = x + s * (0.1 + 0.25 * hash2(tx, ty, 4));
          ctx.fillRect(wx, wy, s * 0.45, Math.max(2, s * 0.05));
        } else {
          ctx.fillStyle = 'rgba(15,50,100,0.22)';
          ctx.fillRect(x + s * 0.2, y + s * 0.6, s * 0.4, Math.max(2, s * 0.05));
        }
        return;
      }
      default:
        ctx.fillStyle = '#4c9647';
    }
    ctx.fillRect(x, y, s + 1, s + 1);

    // мелкие детали
    if (tile === T.GRASS || tile === T.FOREST) {
      if (hash2(tx, ty, 23) > 0.4) {
        ctx.fillStyle = tile === T.GRASS ? 'rgba(24,72,26,0.38)' : 'rgba(14,48,20,0.45)';
        const gx = x + s * hash2(tx, ty, 5) * 0.8;
        const gy = y + s * hash2(tx, ty, 7) * 0.8;
        ctx.fillRect(gx, gy, Math.max(2, s * 0.05), s * 0.16);
        ctx.fillRect(gx + s * 0.11, gy + s * 0.07, Math.max(2, s * 0.05), s * 0.12);
      }
    } else if (tile === T.STONE) {
      if (hash2(tx, ty, 52) > 0.55) {
        ctx.fillStyle = 'rgba(40,42,48,0.35)';
        ctx.fillRect(x + s * 0.2, y + s * 0.3, s * 0.28, 3);
        ctx.fillRect(x + s * 0.5, y + s * 0.62, s * 0.22, 3);
      }
    } else if (tile === T.PATH) {
      if (hash2(tx, ty, 61) > 0.35) {
        ctx.strokeStyle = 'rgba(105,88,58,0.35)';
        ctx.lineWidth = 1.5;
        const inset = s * 0.14;
        ctx.strokeRect(x + inset + 0.5, y + inset + 0.5, s - inset * 2 - 1, s - inset * 2 - 1);
      }
      if (hash2(tx, ty, 62) > 0.7) {
        ctx.fillStyle = 'rgba(255,245,210,0.18)';
        ctx.fillRect(x + s * 0.3, y + s * 0.3, s * 0.18, s * 0.18);
      }
    } else if (tile === T.SAND) {
      if (hash2(tx, ty, 71) > 0.6) {
        ctx.fillStyle = 'rgba(150,125,70,0.35)';
        ctx.fillRect(x + s * 0.25, y + s * 0.4, s * 0.3, 2);
      }
    }
  }


  drawFlower(ctx, tx, ty, s) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    const h = hash2(tx, ty, 91);
    const colors = ['#ffd84a', '#ff7eb6', '#ffffff', '#9ecbff'];
    const col = colors[Math.floor(h * colors.length) % colors.length];
    const ox = (hash2(tx, ty, 92) - 0.5) * s * 0.4;
    const oy = (hash2(tx, ty, 93) - 0.5) * s * 0.4;
    ctx.fillStyle = '#2e6b33';
    ctx.fillRect(cx + ox - 1, cy + oy, 2, s * 0.2);
    ctx.fillStyle = col;
    const rad = Math.max(2.5, s * 0.075);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + h * 6;
      ctx.beginPath();
      ctx.arc(cx + ox + Math.cos(a) * rad, cy + oy + Math.sin(a) * rad, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f5a623';
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, rad * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }


  drawTree(ctx, cx, cy, s, tx, ty) {
    const h = hash2(tx, ty, 101);
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.08, cy + s * 0.3, s * 0.42, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    if (h < 0.5) {
      // лиственное дерево
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(cx - s * 0.08, cy - s * 0.05, s * 0.16, s * 0.38);
      ctx.fillStyle = '#2f6b35';
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.28, s * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3e8a45';
      ctx.beginPath(); ctx.arc(cx - s * 0.13, cy - s * 0.36, s * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + s * 0.17, cy - s * 0.22, s * 0.27, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#58ab5a';
      ctx.beginPath(); ctx.arc(cx - s * 0.12, cy - s * 0.45, s * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + s * 0.05, cy - s * 0.32, s * 0.12, 0, Math.PI * 2); ctx.fill();
    } else {
      // ель
      ctx.fillStyle = '#5d3f25';
      ctx.fillRect(cx - s * 0.07, cy, s * 0.14, s * 0.3);
      const tiers = [[0.05, 0.5, '#265c33'], [-0.18, 0.42, '#2d6c3b'], [-0.4, 0.3, '#357a44']];
      for (const [oy, half, col] of tiers) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(cx, cy + oy * s - s * 0.3);
        ctx.lineTo(cx + half * s, cy + oy * s + s * 0.1);
        ctx.lineTo(cx - half * s, cy + oy * s + s * 0.1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.68);
      ctx.lineTo(cx + s * 0.14, cy - s * 0.42);
      ctx.lineTo(cx, cy - s * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }


  drawRock(ctx, cx, cy, s, tx, ty) {
    const h = hash2(tx, ty, 131);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(cx + 3, cy + s * 0.3, s * 0.42, s * 0.17, 0, 0, Math.PI * 2); ctx.fill();
    const R = s * (0.3 + h * 0.07);
    ctx.fillStyle = '#868b93';
    ctx.strokeStyle = '#565b63';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + h * 3;
      const rr = R * (0.82 + 0.22 * hash2(tx * 7 + i, ty * 13, 17));
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.82;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.ellipse(cx - R * 0.3, cy - R * 0.3, R * 0.32, R * 0.18, -0.5, 0, Math.PI * 2); ctx.fill();
  }


  drawGoldVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 1.5;
    const spots = [[-0.12, -0.05, 0.08], [0.1, 0.08, 0.07], [0.08, -0.14, 0.06], [-0.05, 0.14, 0.055]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(cx - 0.14 * s, cy - 0.07 * s, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  drawCopperVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#d97a3a';
    ctx.strokeStyle = '#8a4a1f';
    ctx.lineWidth = 1.5;
    const spots = [[-0.1, -0.04, 0.09], [0.12, 0.06, 0.07], [0.06, -0.13, 0.06], [-0.04, 0.13, 0.05]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  drawRubyVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#ff4a5a';
    ctx.strokeStyle = '#8f1a2a';
    ctx.lineWidth = 1.5;
    const spots = [[-0.1, -0.04, 0.09], [0.12, 0.06, 0.07], [0.06, -0.13, 0.06], [-0.04, 0.13, 0.05]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(cx - 0.14 * s, cy - 0.07 * s, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  drawEmeraldVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#3fdc7a';
    ctx.strokeStyle = '#1a7a40';
    ctx.lineWidth = 1.5;
    const spots = [[-0.1, -0.04, 0.09], [0.12, 0.06, 0.07], [0.06, -0.13, 0.06], [-0.04, 0.13, 0.05]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(cx - 0.14 * s, cy - 0.07 * s, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  drawSilverVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#c0c6d0';
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1.5;
    const spots = [[-0.1, -0.04, 0.09], [0.12, 0.06, 0.07], [0.06, -0.13, 0.06], [-0.04, 0.13, 0.05]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  drawSulfurVein(ctx, cx, cy, s, tx, ty) {
    this.drawRock(ctx, cx, cy, s, tx, ty);
    ctx.fillStyle = '#e6d35a';
    ctx.strokeStyle = '#9a8a2a';
    ctx.lineWidth = 1.5;
    const spots = [[-0.1, -0.04, 0.09], [0.12, 0.06, 0.07], [0.06, -0.13, 0.06], [-0.04, 0.13, 0.05]];
    for (const [ox, oy, rr] of spots) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, rr * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  drawBirchTree(ctx, cx, cy, s, tx, ty) {
    const h = hash2(tx, ty, 101);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(cx + 2, cy + s * 0.3, s * 0.38, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    // белый ствол
    ctx.fillStyle = '#e8e2d4';
    ctx.fillRect(cx - s * 0.06, cy - s * 0.1, s * 0.12, s * 0.42);
    ctx.fillStyle = '#b8b0a0';
    for (let i = 0; i < 3; i++) ctx.fillRect(cx - s * 0.06, cy + s * (-0.05 + i * 0.12), s * 0.12, 2);
    // листва светло-зелёная
    ctx.fillStyle = '#7fbf6a';
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.3, s * 0.38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9ad486';
    ctx.beginPath(); ctx.arc(cx - s * 0.12, cy - s * 0.38, s * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 0.15, cy - s * 0.24, s * 0.24, 0, Math.PI * 2); ctx.fill();
  }


  drawCrystal(ctx, cx, cy, s, tx, ty, glow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(cx + 3, cy + s * 0.3, s * 0.42, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    // каменное основание
    ctx.fillStyle = '#5f6470';
    ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.2, s * 0.36, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    if (glow) {
      const g = ctx.createRadialGradient(cx, cy - s * 0.1, 2, cx, cy - s * 0.1, s * 0.9);
      g.addColorStop(0, 'rgba(110,230,255,0.35)');
      g.addColorStop(1, 'rgba(110,230,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.1, s * 0.9, 0, Math.PI * 2); ctx.fill();
    }
    const shard = (ox, base, hgt, w, c1, c2) => {
      const bx = cx + ox * s, by = cy + base * s;
      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.moveTo(bx, by - hgt * s);
      ctx.lineTo(bx + w * s, by - hgt * s * 0.45);
      ctx.lineTo(bx + w * s * 0.7, by);
      ctx.lineTo(bx - w * s * 0.7, by);
      ctx.lineTo(bx - w * s, by - hgt * s * 0.45);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.moveTo(bx, by - hgt * s);
      ctx.lineTo(bx + w * s, by - hgt * s * 0.45);
      ctx.lineTo(bx + w * s * 0.7, by);
      ctx.lineTo(bx, by);
      ctx.closePath(); ctx.fill();
    };
    shard(0.14, 0.2, 0.36, 0.1, '#3fb6d9', '#5fe6ff');
    shard(-0.16, 0.22, 0.32, 0.1, '#2f9fc4', '#4ad4f5');
    shard(0, 0.22, 0.72, 0.15, '#57d8f5', '#b8f6ff');
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(cx - 1, cy - s * 0.26, 2.4, 0, Math.PI * 2); ctx.fill();
  }


  drawBush(ctx, tx, ty, s) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(cx + 2, cy + s * 0.22, s * 0.36, s * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2f7a3a';
    ctx.beginPath(); ctx.arc(cx - s * 0.16, cy + s * 0.02, s * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 0.17, cy + s * 0.04, s * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3c8f46';
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.1, s * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8455a';
    const pts = [[-0.14, 0.02], [0.12, -0.08], [0.02, 0.12], [0.2, 0.1], [-0.04, -0.16]];
    for (let i = 0; i < pts.length; i++) {
      ctx.beginPath();
      ctx.arc(cx + pts[i][0] * s, cy + pts[i][1] * s, Math.max(2, s * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }


  drawFruitTree(ctx, cx, cy, s, tx, ty, fruitColor) {
    const h = hash2(tx, ty, 101);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(cx + 2, cy + s * 0.3, s * 0.38, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4a2b';
    ctx.fillRect(cx - s * 0.07, cy - s * 0.05, s * 0.14, s * 0.38);
    // крона
    ctx.fillStyle = '#3a7a3a';
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.3, s * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4f9a4f';
    ctx.beginPath(); ctx.arc(cx - s * 0.12, cy - s * 0.38, s * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 0.14, cy - s * 0.24, s * 0.2, 0, Math.PI * 2); ctx.fill();
    // плоды
    ctx.fillStyle = fruitColor;
    const pts = [[-0.12, -0.28], [0.1, -0.34], [0.18, -0.18], [-0.05, -0.16], [0.0, -0.42]];
    for (const [ox, oy] of pts) {
      ctx.beginPath(); ctx.arc(cx + ox * s, cy + oy * s, Math.max(2, s * 0.06), 0, Math.PI * 2); ctx.fill();
    }
  }

  drawWheat(ctx, tx, ty, s) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    const h = hash2(tx, ty, 211);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + s * 0.22, s * 0.22, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    // стебли
    ctx.strokeStyle = '#8a9a3a'; ctx.lineWidth = 1.5;
    const cnt = 3 + Math.floor(h * 3);
    for (let i = 0; i < cnt; i++) {
      const ox = (i - (cnt - 1) / 2) * s * 0.12;
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + s * 0.22);
      ctx.quadraticCurveTo(cx + ox + (i % 2 ? 2 : -2), cy - s * 0.05, cx + ox, cy - s * 0.28);
      ctx.stroke();
    }
    // колоски
    ctx.fillStyle = '#d6c24a';
    for (let i = 0; i < cnt; i++) {
      const ox = (i - (cnt - 1) / 2) * s * 0.12;
      ctx.beginPath(); ctx.ellipse(cx + ox, cy - s * 0.3, s * 0.07, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawWheatStub(ctx, tx, ty, s) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    ctx.fillStyle = 'rgba(120,110,50,0.45)';
    ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.12, s * 0.2, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  }

  drawBushStub(ctx, tx, ty, s) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    ctx.fillStyle = 'rgba(50,80,40,0.55)';
    ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.12, s * 0.24, s * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(90,110,60,0.6)';
    ctx.fillRect(cx - 2, cy, 4, s * 0.14);
  }


  drawNodeStub(ctx, tx, ty, s, obj) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    if (obj === O.TREE) {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath(); ctx.ellipse(cx + 2, cy + s * 0.2, s * 0.3, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.08, s * 0.17, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c79a62';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.05, s * 0.11, s * 0.075, 0, 0, Math.PI * 2); ctx.fill();
    } else if (obj === O.CRYSTAL) {
      ctx.fillStyle = 'rgba(100,120,140,0.5)';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.1, s * 0.26, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(90,92,98,0.55)';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.12, s * 0.26, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(140,143,150,0.6)';
      ctx.beginPath(); ctx.arc(cx - s * 0.1, cy + s * 0.06, s * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + s * 0.1, cy + s * 0.1, s * 0.06, 0, Math.PI * 2); ctx.fill();
    }
  }



  // Стадии срубленного дерева: пень, саженец, молодое дерево
  drawTreeStub(ctx, tx, ty, s, stage) {
    const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(cx + 2, cy + s * 0.2, s * 0.3, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    if (stage === 0) {
      // пень
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.08, s * 0.17, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c79a62';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.05, s * 0.11, s * 0.075, 0, 0, Math.PI * 2); ctx.fill();
    } else if (stage === 1) {
      // саженец
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.08, s * 0.1, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a8a3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy + s * 0.06); ctx.lineTo(cx, cy - s * 0.18); ctx.stroke();
      ctx.fillStyle = '#6fbf5a';
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.2, s * 0.12, 0, Math.PI * 2); ctx.fill();
    } else {
      // молодое дерево
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(cx - s * 0.05, cy - s * 0.1, s * 0.1, s * 0.22);
      ctx.fillStyle = '#5a9a52';
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.22, s * 0.22, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawShop(ctx, shop, s) {
    const cx = (0.5 + shop.tx) * s, cy = (0.5 + shop.ty) * s;
    const active = this.near && this.near.id === shop.id;
    const t = this.time;
    // тень киоска
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.45, s * 0.7, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    // киоск
    ctx.fillStyle = shop.color; ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(cx - s * 0.55, cy - s * 0.45, s * 1.1, s * 0.9, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(cx - s * 0.5, cy - s * 0.4, s * 1.0, s * 0.18);
    ctx.font = `${s * 0.5}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(shop.icon, cx, cy + 2);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const label = active ? `[E] ${shop.name}` : shop.name;
    this.drawPill(ctx, cx, cy - s * 0.75, label, active);
    // NPC-продавец с idle-анимацией
    const npcX = cx + s * 0.05, npcY = cy + s * 0.95;
    const bob = Math.sin(t * 2.2) * s * 0.04;
    const breathe = 1 + Math.sin(t * 1.6) * 0.03;
    // тень NPC
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(npcX, npcY + s * 0.02, s * 0.32, s * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    // ноги
    ctx.fillStyle = '#3d4d68'; ctx.strokeStyle = 'rgba(15,20,32,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(npcX - s * 0.12, npcY - s * 0.38, s * 0.1, s * 0.3, 3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(npcX + s * 0.02, npcY - s * 0.38, s * 0.1, s * 0.3, 3); ctx.fill(); ctx.stroke();
    // тело
    ctx.fillStyle = shop.color; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(npcX - s * 0.22, npcY - s * 0.78 - bob, s * 0.44, s * 0.42, 6); ctx.fill(); ctx.stroke();
    // голова
    ctx.fillStyle = '#f4cfa2'; ctx.beginPath(); ctx.arc(npcX, npcY - s * 0.92 - bob, s * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // волосы/шляпа торговца
    ctx.fillStyle = '#6b4526'; ctx.beginPath(); ctx.arc(npcX, npcY - s * 0.96 - bob, s * 0.17, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
    // глаза
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(npcX - s * 0.05, npcY - s * 0.92 - bob, s * 0.025, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(npcX + s * 0.05, npcY - s * 0.92 - bob, s * 0.025, 0, Math.PI * 2); ctx.fill();
    // товар в руке (покачивается)
    const itemX = npcX + s * 0.32, itemY = npcY - s * 0.62 - bob + Math.sin(t * 2.8) * s * 0.05;
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(itemX - s * 0.12, itemY - s * 0.12, s * 0.24, s * 0.24, 5); ctx.fill(); ctx.stroke();
    ctx.font = `${s * 0.22}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1a1410'; ctx.fillText(shop.icon, itemX, itemY);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // руки как у игрока: левая свободная, правая к товару
    ctx.strokeStyle = '#f4cfa2'; ctx.lineWidth = s * 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(npcX - s * 0.18, npcY - s * 0.7 - bob); ctx.lineTo(npcX - s * 0.28, npcY - s * 0.45 - bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(npcX + s * 0.18, npcY - s * 0.7 - bob); ctx.lineTo(itemX - s * 0.12, itemY); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  drawWorkbench(ctx, wb, s) {
    const cx = wb.x * s, cy = wb.y * s;
    const active = this.near && this.near.type === 'workbench';
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.4, s * 0.6, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = wb.color; ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(cx - s * 0.5, cy - s * 0.35, s * 1.0, s * 0.7, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(cx - s * 0.45, cy - s * 0.3, s * 0.9, s * 0.12);
    ctx.font = `${s * 0.45}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔨', cx, cy + 2);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const label = active ? '[E] Верстак' : 'Верстак';
    this.drawPill(ctx, cx, cy - s * 0.6, label, active);
  }

  drawStall(ctx, st, idx, s) {
    const cx = st.x * s, cy = st.y * s;
    const info = this.marketStalls[idx];
    const myId = Net.getMyId ? Net.getMyId() : null;
    const occupied = !!info;
    const mine = occupied && info.ownerId === myId;
    const active = this.near && this.near.id === 'stall' + idx;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.52, s * 0.98, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    // столбы
    ctx.fillStyle = '#4a3420';
    ctx.fillRect(cx - s * 0.84, cy - s * 0.9, s * 0.1, s * 1.0);
    ctx.fillRect(cx + s * 0.74, cy - s * 0.9, s * 0.1, s * 1.0);
    // прилавок
    ctx.fillStyle = '#6b4a2f'; ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(cx - s * 0.82, cy + s * 0.08, s * 1.64, s * 0.44, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(cx - s * 0.8, cy + s * 0.1, s * 1.6, s * 0.1);
    // товар на прилавке
    ctx.font = `${s * 0.34}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(occupied ? '🧺' : '⛺', cx, cy + s * 0.31);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // полосатый навес
    const c1 = occupied ? st.color : '#78828f';
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#f3ead2' : c1;
      const x0 = cx - s * 0.95 + i * s * 0.475;
      ctx.beginPath();
      ctx.moveTo(x0, cy - s * 0.98); ctx.lineTo(x0 + s * 0.475, cy - s * 0.98);
      ctx.lineTo(x0 + s * 0.475 + s * 0.1, cy - s * 0.5); ctx.lineTo(x0 + s * 0.1, cy - s * 0.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(cx - s * 0.96, cy - s * 1.0, s * 1.92, s * 0.56, 6); ctx.stroke();
    // табличка
    const label = occupied ? (mine ? `Твоя палатка` : `${info.owner || 'Игрок'} · торгует`) : (active ? '[E]' : null);
    if (label) this.drawPill(ctx, cx, cy - s * 1.28, occupied && active ? `[E] ${label}` : label, active);
  }

  drawBoard(ctx, board, s) {
    const cx = (0.5 + board.tx) * s, cy = (0.5 + board.ty) * s;
    const active = this.near && this.near.id === board.id;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.45, s * 0.6, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    // столбы
    ctx.fillStyle = '#5a3d22'; ctx.fillRect(cx - s * 0.4, cy - s * 0.1, 6, s * 0.55); ctx.fillRect(cx + s * 0.4 - 6, cy - s * 0.1, 6, s * 0.55);
    // доска
    ctx.fillStyle = board.color; ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(cx - s * 0.55, cy - s * 0.62, s * 1.1, s * 0.85, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3e8cc'; ctx.beginPath(); ctx.roundRect(cx - s * 0.42, cy - s * 0.5, s * 0.84, s * 0.45, 4); ctx.fill();
    ctx.fillStyle = '#3a2a18';
    for (let i = 0; i < 3; i++) ctx.fillRect(cx - s * 0.3, cy - s * 0.42 + i * 7, s * 0.6, 2);
    ctx.font = `${s * 0.45}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(board.icon, cx, cy - s * 0.1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const label = active ? `[E] ${board.name}` : board.name;
    this.drawPill(ctx, cx, cy - s * 0.85, label, active);
  }

  drawPortal(ctx, p, s) {
    const cx = p.x * s, cy = p.y * s;
    const active = this.near && this.near.id === p.id;
    const t = this.time;
    // внешнее свечение
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 2.2);
    glow.addColorStop(0, hexA(p.arena ? '#ffd54a' : '#c58bff', 0.55));
    glow.addColorStop(1, hexA(p.arena ? '#ffd54a' : '#c58bff', 0));
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 2.2, 0, Math.PI * 2); ctx.fill();
    // тень на земле
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.5, s * 1.0, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    // постамент
    ctx.fillStyle = '#3a3f4a'; ctx.strokeStyle = '#1a1e26'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.05, s * 1.05, s * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.1, s * 0.95, s * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    // воронка портала
    const g = ctx.createRadialGradient(cx, cy - s * 0.15, 2, cx, cy - s * 0.15, s * 0.8);
    g.addColorStop(0, hexA(p.arena ? '#fff2a8' : '#e8dfff', 0.95));
    g.addColorStop(0.4, hexA(p.arena ? '#ffd54a' : '#c58bff', 0.85));
    g.addColorStop(1, hexA(p.arena ? '#8a6a1a' : '#3d2470', 0.35));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.15, s * 0.72, s * 0.58, 0, 0, Math.PI * 2); ctx.fill();
    // крутящиеся кольца
    for (let i = 0; i < 3; i++) {
      const rr = s * (0.32 + i * 0.16);
      ctx.strokeStyle = hexA(p.arena ? '#ffd54a' : '#c58bff', 0.9 - i * 0.25);
      ctx.lineWidth = 2.2 - i * 0.4;
      ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.15, rr, rr * 0.72, t * (1.2 + i * 0.4) + i, 0, Math.PI * 2); ctx.stroke();
    }
    // иконка
    ctx.fillStyle = '#1a1030'; ctx.font = `700 ${s * 0.6}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.icon, cx, cy - s * 0.15);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const label = active ? `[E] Войти · ${p.name}` : `${p.name} · ур. ${p.lvl}`;
    this.drawPill(ctx, cx, cy - s * 1.35, label, active);
  }

  drawPill(ctx, cx, cy, text, active) {
    ctx.font = `700 ${active ? 13 : 11}px system-ui, sans-serif`;
    const tw = ctx.measureText(text).width + 16;
    ctx.fillStyle = active ? 'rgba(20,16,10,0.92)' : 'rgba(20,16,10,0.62)';
    ctx.beginPath(); ctx.roundRect(cx - tw / 2, cy - 11, tw, 22, 8); ctx.fill();
    if (active) { ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.fillStyle = active ? '#ffe066' : '#f1e8d2';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  drawEnemy(ctx, e, s) {
    const cx = e.x * s, cy = e.y * s, r = e.r * s;
    const base = e.base || e.type;
    const pl = this.player;
    const dirX = pl.x - e.x, dirY = pl.y - e.y;
    const dl = Math.hypot(dirX, dirY) || 1;
    const ax = dirX / dl, ay = dirY / dl;
    // тень (у слизня своя, которая сжимается в прыжке)
    if ((e.base || e.type) !== 'slime') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.85, r * 1.1, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    }

    const flash = e.hitT > 0;
    if (base === 'slime') {
      // прыжок: тело вытягивается в воздухе и сплющивается при приземлении
      const h = e.hop || 0;
      const air = h > 0 ? Math.sin(h * Math.PI) : 0;
      const lift = air * r * 0.7;
      const sc = h > 0 ? 1 - 0.18 * Math.cos(h * Math.PI * 2) : 1 - 0.05 * (0.5 + 0.5 * Math.sin(e.anim * 3));
      const bwh = r * 1.12 / Math.sqrt(sc);
      const hgt = r * 1.63 * sc;
      const bottom = cy + r * 0.55 - lift;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.85, r * 1.1 * (1 - air * 0.35), r * 0.45 * (1 - air * 0.35), 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#5fd35f';
      ctx.beginPath();
      ctx.ellipse(cx, bottom - hgt / 2, bwh, hgt / 2, 0, Math.PI, 0);
      ctx.lineTo(cx + bwh, bottom);
      ctx.lineTo(cx - bwh, bottom);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2f8f3a'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(cx - bwh * 0.36, bottom - hgt * 0.62, bwh * 0.25, hgt * 0.1, -0.5, 0, Math.PI * 2); ctx.fill();
      // глаза
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.3 + (-ay) * side * r * 0.36;
        const ey = bottom - hgt * 0.42 + ay * r * 0.3 + ax * side * r * 0.36;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#132a13';
        ctx.beginPath(); ctx.arc(ex + ax * r * 0.06, ey + ay * r * 0.06, r * 0.09, 0, Math.PI * 2); ctx.fill();
      }
    } else if (base === 'wolf') {
      const ang = Math.atan2(ay, ax);
      const bx = cx - ax * r * 0.15, by = cy - ay * r * 0.15;
      // хвост
      ctx.strokeStyle = flash ? '#ffffff' : '#7d838a';
      ctx.lineWidth = r * 0.32; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx - ax * r * 0.9, by - ay * r * 0.9);
      ctx.lineTo(bx - ax * r * 1.45 - ay * r * 0.3, by - ay * r * 1.45 + ax * r * 0.3);
      ctx.stroke(); ctx.lineCap = 'butt';
      // тело
      ctx.fillStyle = flash ? '#ffffff' : '#9aa0a6';
      ctx.strokeStyle = '#4b5158'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(bx, by, r * 1.1, r * 0.74, ang, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // голова
      const hx = cx + ax * r * 0.75, hy = cy + ay * r * 0.75;
      ctx.fillStyle = flash ? '#ffffff' : '#aab0b6';
      ctx.beginPath(); ctx.arc(hx, hy, r * 0.52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // уши
      ctx.fillStyle = flash ? '#ffffff' : '#7d838a';
      const px = -ay, py = ax;
      for (const side of [-1, 1]) {
        const ex = hx + px * side * r * 0.36 - ax * r * 0.22;
        const ey = hy + py * side * r * 0.36 - ay * r * 0.22;
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.16, ey - r * 0.16);
        ctx.lineTo(ex + px * side * r * 0.26, ey + py * side * r * 0.26);
        ctx.lineTo(ex + r * 0.18, ey + r * 0.18);
        ctx.closePath(); ctx.fill();
      }
      // глаза
      for (const side of [-1, 1]) {
        const ex = hx + ax * r * 0.28 + px * side * r * 0.2;
        const ey = hy + ay * r * 0.28 + py * side * r * 0.2;
        ctx.fillStyle = '#ff4b3e';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.1, 0, Math.PI * 2); ctx.fill();
      }
      // нос
      ctx.fillStyle = '#22262b';
      ctx.beginPath(); ctx.arc(hx + ax * r * 0.48, hy + ay * r * 0.48, r * 0.1, 0, Math.PI * 2); ctx.fill();
    } else if (base === 'skeleton') {
      const bob = Math.sin(e.anim * 6) * r * 0.05;
      // кости-ноги
      ctx.strokeStyle = flash ? '#ffffff' : '#d9d3c0';
      ctx.lineWidth = r * 0.22; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.25, cy + r * 0.35 + bob); ctx.lineTo(cx - r * 0.28, cy + r * 0.8);
      ctx.moveTo(cx + r * 0.25, cy + r * 0.35 + bob); ctx.lineTo(cx + r * 0.28, cy + r * 0.8);
      ctx.stroke();
      // рёбра
      ctx.lineWidth = r * 0.2;
      for (let i = 0; i < 3; i++) {
        const yy = cy + (0.05 + i * 0.16) * r + bob;
        ctx.beginPath(); ctx.moveTo(cx - r * 0.34, yy); ctx.lineTo(cx + r * 0.34, yy); ctx.stroke();
      }
      // позвоночник
      ctx.lineWidth = r * 0.18;
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.15 + bob); ctx.lineTo(cx, cy + r * 0.4 + bob); ctx.stroke();
      // руки + меч
      const armX = cx + ax * r * 0.5, armY = cy + ay * r * 0.5 + bob;
      ctx.lineWidth = r * 0.18;
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.05 + bob); ctx.lineTo(armX, armY); ctx.stroke();
      ctx.lineCap = 'butt';
      this.drawSword(ctx, armX, armY, Math.atan2(ay, ax) + 0.5, r * 0.15, r * 1.1, '#cfd4da');
      // череп
      ctx.fillStyle = flash ? '#ffffff' : '#ece7d5';
      ctx.strokeStyle = '#8b8574'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.42 + bob, r * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.18 + (-ay) * side * r * 0.2;
        const ey = cy - r * 0.42 + bob + ay * r * 0.18 + ax * side * r * 0.2;
        ctx.fillStyle = '#1c1a16';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.12, 0, Math.PI * 2); ctx.fill();
      }
    } else if (base === 'golem') {
      const bob = Math.sin(e.anim * 3.5) * r * 0.04;
      ctx.fillStyle = flash ? '#ffffff' : '#8d7f6a';
      ctx.strokeStyle = '#4f4638'; ctx.lineWidth = 3;
      ctx.beginPath();
      const pts = 8;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2 + 0.39;
        const rr = r * (1.05 + 0.12 * hash2(Math.floor(e.seed) + i, 7, 3));
        const x = cx + Math.cos(a) * rr, y = cy + bob + Math.sin(a) * rr * 0.92;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // светлое «лицо»
      ctx.fillStyle = flash ? '#ffffff' : '#a4977f';
      ctx.beginPath(); ctx.ellipse(cx + ax * r * 0.2, cy - r * 0.15 + bob, r * 0.55, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      // мох
      ctx.fillStyle = 'rgba(80,150,70,0.8)';
      ctx.beginPath(); ctx.ellipse(cx - r * 0.55, cy - r * 0.5 + bob, r * 0.22, r * 0.12, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + r * 0.5, cy + r * 0.55 + bob, r * 0.2, r * 0.1, -0.3, 0, Math.PI * 2); ctx.fill();
      // глаза
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.5 + (-ay) * side * r * 0.22;
        const ey = cy - r * 0.15 + bob + ay * r * 0.5 + ax * side * r * 0.22;
        ctx.fillStyle = '#ffb02e';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.1, 0, Math.PI * 2); ctx.fill();
      }
    } else if (base === 'zombie') {
      const bob = Math.sin(e.anim * 5) * r * 0.05;
      // ноги
      ctx.strokeStyle = flash ? '#ffffff' : '#3f5a3c';
      ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.28, cy + r * 0.36 + bob); ctx.lineTo(cx - r * 0.3, cy + r * 0.82);
      ctx.moveTo(cx + r * 0.28, cy + r * 0.36 + bob); ctx.lineTo(cx + r * 0.3, cy + r * 0.82);
      ctx.stroke();
      // тело
      ctx.fillStyle = flash ? '#ffffff' : '#5f8f5a';
      ctx.strokeStyle = '#2e4a2c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(cx - r * 0.52, cy - r * 0.32 + bob, r * 1.04, r * 0.86, r * 0.26); ctx.fill(); ctx.stroke();
      // рваная одежда
      ctx.fillStyle = flash ? '#ffffff' : '#3a4a5e';
      ctx.beginPath(); ctx.roundRect(cx - r * 0.52, cy + r * 0.12 + bob, r * 1.04, r * 0.34, r * 0.12); ctx.fill();
      // вытянутые вперёд руки
      ctx.strokeStyle = flash ? '#ffffff' : '#6fa367';
      ctx.lineWidth = r * 0.26; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const sx = cx + (-ay) * side * r * 0.42, sy = cy - r * 0.08 + bob + ax * side * r * 0.42 * 0;
        ctx.beginPath(); ctx.moveTo(cx + (-ay) * side * r * 0.42, cy - r * 0.08 + bob);
        ctx.lineTo(cx + ax * r * 0.95 + (-ay) * side * r * 0.3, cy + ay * r * 0.95 + bob);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      // голова
      ctx.fillStyle = flash ? '#ffffff' : '#7fb374';
      ctx.strokeStyle = '#2e4a2c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx + ax * r * 0.08, cy - r * 0.58 + bob, r * 0.46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // глаза
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.22 + (-ay) * side * r * 0.2;
        const ey = cy - r * 0.58 + bob + ay * r * 0.22 + ax * side * r * 0.2;
        ctx.fillStyle = '#ff4b3e';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.09, 0, Math.PI * 2); ctx.fill();
      }
      // рот следует за глазами/головой
      const faceX = cx + ax * r * 0.08;
      const faceY = cy - r * 0.58 + bob;
      ctx.save(); ctx.translate(faceX, faceY); ctx.rotate(Math.atan2(ay, ax));
      ctx.strokeStyle = '#1c2a1a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-r * 0.16, r * 0.22); ctx.lineTo(r * 0.16, r * 0.22); ctx.stroke();
      ctx.restore();
    } else {
      // теневой рыцарь
      const bob = Math.sin(e.anim * 4) * r * 0.06;
      const g = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.6);
      g.addColorStop(0, 'rgba(150,90,255,0.32)');
      g.addColorStop(1, 'rgba(150,90,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.6, 0, Math.PI * 2); ctx.fill();
      // плащ
      ctx.fillStyle = flash ? '#ffffff' : '#3a2a5e';
      ctx.strokeStyle = '#1d1433'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.95, cy + r * 0.65);
      ctx.quadraticCurveTo(cx - r * 0.85, cy - r * 0.95 + bob, cx, cy - r * 0.85 + bob);
      ctx.quadraticCurveTo(cx + r * 0.85, cy - r * 0.95 + bob, cx + r * 0.95, cy + r * 0.65);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // капюшон
      ctx.fillStyle = flash ? '#ffffff' : '#5b3f8f';
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.3 + bob, r * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // лицо-тьма
      ctx.fillStyle = '#120b20';
      ctx.beginPath(); ctx.arc(cx + ax * r * 0.12, cy - r * 0.28 + bob, r * 0.38, 0, Math.PI * 2); ctx.fill();
      // глаза
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.25 + (-ay) * side * r * 0.16;
        const ey = cy - r * 0.28 + bob + ay * r * 0.25 + ax * side * r * 0.16;
        ctx.fillStyle = '#ff5cf0';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.09, 0, Math.PI * 2); ctx.fill();
      }
      // клинок
      this.drawSword(ctx, cx + ax * r * 0.45, cy + ay * r * 0.45 + bob, Math.atan2(ay, ax) + 0.55, r * 0.2, r * 1.35, '#b78bff');
    }

    // полоска HP, если враг ранен
    if (e.hp < e.hpMax) {
      const bw = s * 0.95, bh = 6;
      const bx = cx - bw / 2, by = cy - r * 1.75 - 6;
      ctx.fillStyle = 'rgba(10,14,22,0.75)';
      ctx.beginPath(); ctx.roundRect(bx - 1, by - 1, bw + 2, bh + 2, 3); ctx.fill();
      ctx.fillStyle = '#e5484d';
      ctx.beginPath(); ctx.roundRect(bx, by, Math.max(1, bw * Math.max(0, e.hp) / e.hpMax), bh, 2); ctx.fill();
    }
  }

  drawGroundItems(ctx, s) {
    for (const gi of this.groundItems) {
      if (gi.dungeon !== this.dungeon) continue;
      const it = ITEMS[gi.id]; if (!it) continue;
      const cx = gi.x * s, cy = gi.y * s;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 213, 74, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `${Math.round(s * 0.55)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(it.icon, cx, cy);
      if (gi.n > 1) {
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillStyle = '#ffd54a';
        ctx.fillText('×' + gi.n, cx + s * 0.3, cy + s * 0.3);
      }
    }
  }
  drawPlayer(ctx, s) {
    const pl = this.player;
    const cx = pl.x * s, cy = pl.y * s, r = pl.r * s;
    const armorId = this.p.equip.armor;
    const look = armorId ? (ARMOR_LOOKS[armorId] || null) : null;
    const armorCol = look ? look.base : null;
    const hit = pl.hitT > 0;
    const ax = pl.dx, ay = pl.dy;
    const t = pl.walk * 13;
    const idle = !pl.moving;
    const idleSway = idle ? Math.sin(this.time * 1.8) : 0;
    const walk = pl.moving ? Math.sin(t) : idleSway * 0.35;
    const bob = pl.moving ? Math.abs(Math.sin(t)) * r * 0.07 : (Math.sin(this.time * 2.2) * r * 0.03);
    const skin = hit ? '#ffd0d0' : '#f4cfa2';
    const pants = hit ? '#ffbdbd' : '#3d4d68';
    const tunic = hit ? '#ffbdbd' : '#3f6fb5';
    const bootCol = hit ? '#ffbdbd' : (look ? look.dark : '#4a3420');
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.98, r * 1.05, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    // ноги
    for (const side of [-1, 1]) {
      const lift = Math.max(0, walk * side) * r * 0.3;
      const lx = cx + side * r * 0.36;
      const ly = cy + r * 0.45 - lift;
      const lh = r * 0.72;
      ctx.fillStyle = pants; ctx.strokeStyle = 'rgba(15,20,32,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(lx - r * 0.21, ly, r * 0.42, lh, r * 0.18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = bootCol;
      ctx.beginPath(); ctx.roundRect(lx - r * 0.25, ly + lh - r * 0.3, r * 0.5, r * 0.36, r * 0.14); ctx.fill(); ctx.stroke();
    }
    // тело
    const bx = cx, by = cy - r * 0.02 - bob;
    ctx.fillStyle = armorCol ? (hit ? '#ffd0d0' : armorCol) : tunic;
    ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(bx - r * 0.78, by - r * 0.62, r * 1.56, r * 1.42, r * 0.42); ctx.fill(); ctx.stroke();
    if (armorCol) {
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(bx - r * 0.22, by - r * 0.3, r * 0.3, r * 0.18, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(bx - r * 0.74, by + r * 0.34, r * 1.48, r * 0.16);
    } else {
      ctx.fillStyle = '#5a3418'; ctx.fillRect(bx - r * 0.76, by + r * 0.34, r * 1.52, r * 0.16);
      ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.arc(bx, by + r * 0.42, r * 0.1, 0, Math.PI * 2); ctx.fill();
    }
    // наплечники
    if (armorCol) {
      ctx.fillStyle = hit ? '#ffd0d0' : armorCol; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(bx + side * r * 0.82, by - r * 0.34, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
    // анимация рук и оружия: руки тянутся к оружию, машут мечом, натягивают лук
    const ang = Math.atan2(ay, ax);
    const curW = this.activeWeapon();
    let drawW = this.p.equip.weapon || curW;
    if (pl.attackT > 0) {
      if (this.axeItem() && this.hoverTree()) drawW = this.axeItem();
      else if (this.pickItem() && this.hoverOre()) drawW = this.pickItem();
    }
    const isBow = !!(curW && curW.bow);
    const atkDur = 0.22;
    const atkP = pl.attackT > 0 ? Math.min(1, 1 - pl.attackT / atkDur) : 0;
    const swingP = (!isBow && pl.attackT > 0) ? atkP : 0;
    const bowDraw = (isBow && pl.attackT > 0) ? Math.sin(atkP * Math.PI) : 0;
    const walkSway = pl.moving ? Math.sin(t) : Math.sin(this.time * 1.8) * 0.6;
    const lsx = bx - r * 0.68, lsy = by - r * 0.24;
    const rsx = bx + r * 0.68, rsy = by - r * 0.24;
    let lhx = bx - r * 0.95, lhy = by + r * 0.18 + walkSway * r * 0.15;
    let rhx = bx + r * 0.95, rhy = by + r * 0.18 - walkSway * r * 0.15;
    let weaponAng = ang + 0.55;
    if (isBow) {
      const fx = Math.cos(ang), fy = Math.sin(ang);
      const px = -fy, py = fx;
      // левая рука держит лук, правая натягивает тетиву
      lhx = bx + fx * r * 0.95 + px * r * 0.22;
      lhy = by + fy * r * 0.95 + py * r * 0.22;
      rhx = bx + fx * (r * 0.18 - bowDraw * r * 0.72) - px * r * 0.42;
      rhy = by + fy * (r * 0.18 - bowDraw * r * 0.72) - py * r * 0.42;
      weaponAng = ang;
    } else if (curW) {
      if (pl.attackT > 0) {
        weaponAng = ang - 1.05 + 2.1 * swingP;
        rhx = bx + Math.cos(weaponAng - 0.55) * r * 1.0;
        rhy = by + Math.sin(weaponAng - 0.55) * r * 0.9;
      } else {
        rhx = bx + ax * r * 0.55 + (-ay) * r * 0.7;
        rhy = by + ay * r * 0.55 + ax * r * 0.7;
      }
    } else {
      // кулаки: при ударе рука вылетает вперёд
      const punch = pl.attackT > 0 ? Math.sin(atkP * Math.PI) : 0;
      rhx += ax * punch * r * 0.8;
      rhy += ay * punch * r * 0.8;
      lhx += ax * punch * r * 0.35;
      lhy += ay * punch * r * 0.35;
    }
    // руки: плечо -> кисть
    const armCol = armorCol ? (hit ? '#ffd0d0' : armorCol) : tunic;
    const drawArm = (sx, sy, hx, hy) => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = r * 0.46;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = armCol; ctx.lineWidth = r * 0.34;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.fillStyle = skin; ctx.strokeStyle = 'rgba(15,20,32,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx, hy, r * 0.19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineCap = 'butt';
    };
    drawArm(lsx, lsy, lhx, lhy);
    drawArm(rsx, rsy, rhx, rhy);
    // голова
    const hx = cx + ax * r * 0.08, hy = by - r * 0.95 - bob;
    ctx.fillStyle = skin; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(hx, hy, r * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // волосы или шлем
    if (armorId) {
      ctx.fillStyle = hit ? '#ffd0d0' : armorCol;
      ctx.beginPath(); ctx.arc(hx, hy - r * 0.08, r * 0.66, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(hx - r * 0.1, hy - r * 0.05, r * 0.2, r * 0.55);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(hx - r * 0.18, hy - r * 0.2, r * 0.18, r * 0.1, -0.6, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#6b4526';
      ctx.beginPath(); ctx.arc(hx, hy - r * 0.12, r * 0.64, Math.PI * 1.0, Math.PI * 1.95); ctx.fill();
      ctx.fillStyle = '#8a5a30';
      ctx.beginPath(); ctx.arc(hx - r * 0.2, hy - r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(hx + r * 0.2, hy - r * 0.32, r * 0.18, 0, Math.PI * 2); ctx.fill();
    }
    // глаза
    ctx.fillStyle = '#1a1a1a';
    const ex = ax * r * 0.12, ey = ay * r * 0.12;
    const px2 = -ay * r * 0.18, py2 = ax * r * 0.18;
    ctx.beginPath(); ctx.arc(hx + ex - px2, hy + ey - py2, r * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + ex + px2, hy + ey + py2, r * 0.08, 0, Math.PI * 2); ctx.fill();
    // блик
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(hx + ex - px2 + r * 0.03, hy + ey - py2 - r * 0.03, r * 0.03, 0, Math.PI * 2); ctx.fill();
    // детали брони: свой рисунок у каждого вида
    if (look) this.drawArmorDetails(ctx, look, { bx, by, hx, hy, r, hit });
    // оружие в правой руке
    this.drawWeapon(ctx, drawW, r, rhx, rhy, weaponAng, bowDraw);
    // зачарование «Блеск»: белое сияние
    if ((this.p.equipEnch && this.p.equipEnch.weapon === 'shine') || (this.p.equipEnch && this.p.equipEnch.armor === 'shine')) {
      ctx.save(); ctx.globalAlpha = 0.45; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 14;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.7, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // след от взмаха меча (у лука взмаха нет)
    if (pl.attackT > 0 && !isBow && curW) {
      const start = ang - 1.05, end = ang - 1.05 + 2.1 * swingP;
      ctx.strokeStyle = `rgba(255,220,120,${Math.max(0, 1 - swingP) * 0.85})`;
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.85, start, end); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }

  // Детали брони поверх базовой фигуры: наплечники, нагрудник, шлем
  drawArmorDetails(ctx, look, P) {
    const { bx, by, hx, hy, r } = P;
    const hit = P.hit;
    const c = (col) => hit ? '#ffd0d0' : col;
    const line = 'rgba(15,20,32,0.78)';
    const st = look.style;
    ctx.save();
    // наплечники
    for (const side of [-1, 1]) {
      const sx = bx + side * r * 0.84, sy = by - r * 0.36;
      if (st === 'leather') {
        ctx.fillStyle = c(look.dark); ctx.strokeStyle = line; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(sx, sy + r * 0.05, r * 0.26, r * 0.2, side * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c(look.trim); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(sx - side * r * 0.16, sy + r * 0.06); ctx.lineTo(sx + side * r * 0.14, sy + r * 0.04); ctx.stroke();
      } else if (st === 'chain') {
        ctx.fillStyle = c(look.dark); ctx.strokeStyle = line; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(sx, sy + r * 0.06, r * 0.28, r * 0.22, side * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c(look.light);
        for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(sx + i * r * 0.11, sy + r * 0.05 + (i % 2 ? r * 0.07 : 0), r * 0.035, 0, Math.PI * 2); ctx.fill(); }
      } else {
        ctx.fillStyle = c(look.base); ctx.strokeStyle = line; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c(look.trim); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, r * 0.17, 0, Math.PI * 2); ctx.stroke();
        if (st === 'gold') { ctx.fillStyle = '#e5484d'; ctx.beginPath(); ctx.arc(sx, sy, r * 0.07, 0, Math.PI * 2); ctx.fill(); }
        if (st === 'bone') {
          // костяные шипы
          ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
          for (const k of [-0.4, 0, 0.4]) {
            const a = -Math.PI / 2 + side * 0.5 + k;
            const tx = sx + Math.cos(a) * r * 0.62, ty = sy + Math.sin(a) * r * 0.62;
            ctx.beginPath(); ctx.moveTo(sx + Math.cos(a - 0.28) * r * 0.22, sy + Math.sin(a - 0.28) * r * 0.22);
            ctx.lineTo(tx, ty);
            ctx.lineTo(sx + Math.cos(a + 0.28) * r * 0.22, sy + Math.sin(a + 0.28) * r * 0.22);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
        if (st === 'diamond' || st === 'ruby' || st === 'emerald') {
          // кристальные шипы
          ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
          for (const k of [-0.34, 0, 0.34]) {
            const a = -Math.PI / 2 + side * 0.55 + k;
            const tx = sx + Math.cos(a) * r * 0.76, ty = sy + Math.sin(a) * r * 0.76;
            ctx.beginPath(); ctx.moveTo(sx + Math.cos(a - 0.26) * r * 0.22, sy + Math.sin(a - 0.26) * r * 0.22);
            ctx.lineTo(tx, ty);
            ctx.lineTo(sx + Math.cos(a + 0.26) * r * 0.22, sy + Math.sin(a + 0.26) * r * 0.22);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        } else if (st === 'platinum') {
          // серебряные крылья
          ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx + side * r * 0.05, sy - r * 0.18);
          ctx.lineTo(sx + side * r * 0.5, sy - r * 0.75);
          ctx.lineTo(sx + side * r * 0.42, sy - r * 0.3);
          ctx.lineTo(sx + side * r * 0.28, sy - r * 0.02);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    }
    // нагрудник
    if (st === 'leather') {
      // жилет с вырезом и шнуровкой
      ctx.strokeStyle = c(look.trim); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx - r * 0.4, by - r * 0.6); ctx.lineTo(bx, by - r * 0.12); ctx.lineTo(bx + r * 0.4, by - r * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx, by - r * 0.12); ctx.lineTo(bx, by + r * 0.3); ctx.stroke();
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const yy = by - r * 0.05 + i * r * 0.14;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.08, yy); ctx.lineTo(bx + r * 0.08, yy + r * 0.07); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx + r * 0.08, yy); ctx.lineTo(bx - r * 0.08, yy + r * 0.07); ctx.stroke();
      }
    } else if (st === 'chain') {
      // кольца кольчуги
      ctx.strokeStyle = c(look.dark); ctx.lineWidth = 1.4;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = bx + (col - 1.5) * r * 0.34 + (row % 2 ? r * 0.17 : 0);
          const y = by - r * 0.42 + row * r * 0.26;
          if (Math.abs(x - bx) > r * 0.66) continue;
          ctx.beginPath(); ctx.arc(x, y, r * 0.1, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.fillStyle = c(look.light);
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(bx - r * 0.5 + i * r * 0.25, by - r * 0.34 + (i % 2) * r * 0.5, r * 0.04, 0, Math.PI * 2); ctx.fill(); }
    } else if (st === 'bone') {
      // рёбра и позвоночник
      ctx.strokeStyle = line; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const yy = by - r * 0.34 + i * r * 0.28;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.52, yy + r * 0.04); ctx.quadraticCurveTo(bx, yy - r * 0.12, bx + r * 0.52, yy + r * 0.04); ctx.stroke();
      }
      ctx.strokeStyle = c(look.light); ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const yy = by - r * 0.34 + i * r * 0.28;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.5, yy + r * 0.04); ctx.quadraticCurveTo(bx, yy - r * 0.12, bx + r * 0.5, yy + r * 0.04); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.strokeStyle = line; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bx, by - r * 0.5); ctx.lineTo(bx, by + r * 0.32); ctx.stroke();
      ctx.strokeStyle = c(look.dark); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(bx, by - r * 0.5); ctx.lineTo(bx, by + r * 0.32); ctx.stroke();
    } else {
      // металл: центральное ребро, заклёпки, ободок
      ctx.strokeStyle = c(look.dark); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx, by - r * 0.58); ctx.lineTo(bx, by + r * 0.32); ctx.stroke();
      ctx.fillStyle = c(look.trim);
      for (const side of [-1, 1]) for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(bx + side * r * 0.45, by - r * 0.28 + i * r * 0.34, r * 0.055, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = c(look.trim); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx - r * 0.7, by - r * 0.5); ctx.quadraticCurveTo(bx, by - r * 0.68, bx + r * 0.7, by - r * 0.5); ctx.stroke();
      if (st === 'gold') {
        // корона на груди
        ctx.fillStyle = c(look.trim); ctx.strokeStyle = line; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx - r * 0.26, by + r * 0.12); ctx.lineTo(bx - r * 0.3, by - r * 0.14);
        ctx.lineTo(bx - r * 0.13, by - r * 0.02); ctx.lineTo(bx, by - r * 0.22);
        ctx.lineTo(bx + r * 0.13, by - r * 0.02); ctx.lineTo(bx + r * 0.3, by - r * 0.14);
        ctx.lineTo(bx + r * 0.26, by + r * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (st === 'diamond' || st === 'ruby' || st === 'emerald') {
        // самоцвет на груди
        ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(bx, by - r * 0.22); ctx.lineTo(bx + r * 0.2, by - r * 0.02); ctx.lineTo(bx, by + r * 0.22); ctx.lineTo(bx - r * 0.2, by - r * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c(look.base); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.2, by - r * 0.02); ctx.lineTo(bx + r * 0.2, by - r * 0.02); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx, by - r * 0.22); ctx.lineTo(bx, by + r * 0.22); ctx.stroke();
      } else if (st === 'platinum') {
        // голубой самоцвет
        ctx.fillStyle = c(look.trim); ctx.beginPath(); ctx.arc(bx, by - r * 0.12, r * 0.11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c(look.light); ctx.beginPath(); ctx.arc(bx - r * 0.03, by - r * 0.15, r * 0.04, 0, Math.PI * 2); ctx.fill();
      } else if (st === 'copper') {
        // медная пластина ромбом
        ctx.fillStyle = c(look.dark);
        ctx.beginPath(); ctx.moveTo(bx, by - r * 0.6); ctx.lineTo(bx + r * 0.14, by); ctx.lineTo(bx, by + r * 0.32); ctx.lineTo(bx - r * 0.14, by); ctx.closePath(); ctx.fill();
      }
    }
    // шлем или капюшон
    if (st === 'leather') {
      ctx.fillStyle = c(look.dark); ctx.strokeStyle = line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx, hy - r * 0.1, r * 0.68, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); ctx.stroke();
      ctx.fillStyle = c(look.trim);
      ctx.beginPath(); ctx.roundRect(hx - r * 0.62, hy - r * 0.34, r * 1.24, r * 0.14, r * 0.07); ctx.fill();
      ctx.fillStyle = c(look.base);
      ctx.beginPath(); ctx.arc(hx - r * 0.62, hy - r * 0.05, r * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(hx + r * 0.62, hy - r * 0.05, r * 0.16, 0, Math.PI * 2); ctx.fill();
    } else if (st === 'chain') {
      // кольчужный капюшон
      ctx.fillStyle = c(look.base); ctx.strokeStyle = line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx, hy - r * 0.06, r * 0.7, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(hx - r * 0.74, hy - r * 0.1, r * 0.24, r * 0.66, r * 0.1); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(hx + r * 0.5, hy - r * 0.1, r * 0.24, r * 0.66, r * 0.1); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = c(look.dark); ctx.lineWidth = 1.3;
      for (let i = 0; i < 5; i++) { const a = Math.PI + i * Math.PI / 4; ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r * 0.46, hy - r * 0.06 + Math.sin(a) * r * 0.46, r * 0.09, 0, Math.PI * 2); ctx.stroke(); }
    } else if (st === 'bone') {
      // шлем-череп
      ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hx, hy - r * 0.14, r * 0.64, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); ctx.stroke();
      ctx.fillStyle = c(look.dark);
      ctx.beginPath(); ctx.roundRect(hx - r * 0.5, hy - r * 0.26, r * 1.0, r * 0.14, r * 0.06); ctx.fill();
      ctx.fillStyle = c(look.light);
      for (let i = -2; i <= 2; i++) ctx.fillRect(hx + i * r * 0.18 - r * 0.05, hy - r * 0.14, r * 0.1, r * 0.16);
      ctx.strokeStyle = c(look.trim); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(hx + r * 0.2, hy - r * 0.7); ctx.lineTo(hx + r * 0.34, hy - r * 0.48); ctx.lineTo(hx + r * 0.24, hy - r * 0.3); ctx.stroke();
    } else {
      // металлические шлемы: ободок и смотровая щель
      ctx.strokeStyle = c(look.trim); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(hx - r * 0.66, hy - r * 0.06); ctx.quadraticCurveTo(hx, hy - r * 0.24, hx + r * 0.66, hy - r * 0.06); ctx.stroke();
      ctx.fillStyle = 'rgba(10,14,24,0.55)';
      ctx.beginPath(); ctx.roundRect(hx - r * 0.42, hy - r * 0.42, r * 0.84, r * 0.12, r * 0.06); ctx.fill();
      if (st === 'iron') {
        ctx.fillStyle = c(look.dark); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(hx - r * 0.07, hy - r * 0.78, r * 0.14, r * 0.5, r * 0.06); ctx.fill(); ctx.stroke();
      } else if (st === 'gold') {
        // корона на шлеме
        ctx.fillStyle = c(look.trim); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(hx - r * 0.44, hy - r * 0.5); ctx.lineTo(hx - r * 0.5, hy - r * 0.98);
        ctx.lineTo(hx - r * 0.22, hy - r * 0.72); ctx.lineTo(hx, hy - r * 1.08);
        ctx.lineTo(hx + r * 0.22, hy - r * 0.72); ctx.lineTo(hx + r * 0.5, hy - r * 0.98);
        ctx.lineTo(hx + r * 0.44, hy - r * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e5484d';
        for (const dx of [-0.27, 0, 0.27]) { ctx.beginPath(); ctx.arc(hx + dx * r, hy - r * 0.58, r * 0.055, 0, Math.PI * 2); ctx.fill(); }
      } else if (st === 'platinum') {
        // крылатый шлем с гребнем
        ctx.fillStyle = c(look.trim); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(hx + side * r * 0.5, hy - r * 0.3);
          ctx.lineTo(hx + side * r * 0.98, hy - r * 0.86);
          ctx.lineTo(hx + side * r * 0.86, hy - r * 0.2);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = c(look.light);
        ctx.beginPath(); ctx.moveTo(hx - r * 0.1, hy - r * 0.74); ctx.quadraticCurveTo(hx, hy - r * 1.16, hx + r * 0.18, hy - r * 0.72); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (st === 'diamond' || st === 'ruby' || st === 'emerald') {
        // гребень с самоцветом
        ctx.fillStyle = c(look.light); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
        for (const k of [-0.26, 0, 0.26]) {
          ctx.beginPath(); ctx.moveTo(hx + k * r - r * 0.11, hy - r * 0.6); ctx.lineTo(hx + k * r, hy - r * (k === 0 ? 1.22 : 0.98)); ctx.lineTo(hx + k * r + r * 0.11, hy - r * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.strokeStyle = c(look.base); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(hx, hy - r * 1.22); ctx.lineTo(hx, hy - r * 0.6); ctx.stroke();
      } else if (st === 'copper') {
        ctx.fillStyle = c(look.dark); ctx.strokeStyle = line; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(hx, hy - r * 0.74, r * 0.12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawPet(ctx, pet, s) {
    const def = PETS[pet.type]; if (!def) return;
    const cx = pet.x * s, cy = pet.y * s, r = 0.26 * s;
    const dx = pet.ax || 1, dy = pet.ay || 0, dl = Math.hypot(dx, dy) || 1;
    const ax = dx / dl, ay = dy / dl, ang = Math.atan2(ay, ax);
    const bob = Math.sin(pet.anim * (pet.type === 'cat' ? 7 : 5)) * r * 0.06;
    const col = def.color;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.85, r * 1.1, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    // хвост
    ctx.strokeStyle = col; ctx.lineWidth = r * 0.28; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - ax * r * 0.9, cy - ay * r * 0.9 + bob);
    ctx.quadraticCurveTo(cx - ax * r * 1.5 - ay * r * 0.4, cy - ay * r * 1.5 + bob - r * 0.5, cx - ax * r * 1.2 - ay * r * 0.7, cy - ay * r * 1.2 + bob - r * 0.8);
    ctx.stroke(); ctx.lineCap = 'butt';
    // тело
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(20,14,8,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, cy + bob, r * 1.0, r * 0.68, ang, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // голова
    const hx = cx + ax * r * 0.85, hy = cy + ay * r * 0.85 + bob;
    ctx.beginPath(); ctx.arc(hx, hy, r * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // уши
    const px = -ay, py = ax;
    ctx.fillStyle = pet.type === 'cat' ? col : '#7a5230';
    for (const side of [-1, 1]) {
      const ex = hx + px * side * r * 0.34 - ax * r * 0.16;
      const ey = hy + py * side * r * 0.34 - ay * r * 0.16;
      if (pet.type === 'cat') {
        ctx.beginPath();
        ctx.moveTo(ex, ey); ctx.lineTo(ex + px * side * r * 0.24 - ax * r * 0.2, ey + py * side * r * 0.24 - ay * r * 0.2); ctx.lineTo(ex + r * 0.16, ey + r * 0.16);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.2, r * 0.26, ang, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // глаза
    for (const side of [-1, 1]) {
      const ex = hx + ax * r * 0.26 + px * side * r * 0.18;
      const ey = hy + ay * r * 0.26 + py * side * r * 0.18;
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(ex, ey, r * 0.08, 0, Math.PI * 2); ctx.fill();
    }
    // нос
    ctx.fillStyle = pet.type === 'cat' ? '#e58aa0' : '#22262b';
    ctx.beginPath(); ctx.arc(hx + ax * r * 0.42, hy + ay * r * 0.42, r * 0.09, 0, Math.PI * 2); ctx.fill();
  }

  drawRemotePlayer(ctx, rp, s) {
    const cx = rp.x * s, cy = rp.y * s, r = 0.3 * s;
    const ax = Math.cos(rp.dir || 0), ay = Math.sin(rp.dir || 0);
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.98, r * 1.05, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    // тело (синий)
    ctx.fillStyle = '#4a7fd4'; ctx.strokeStyle = 'rgba(15,20,32,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(cx - r * 0.78, cy - r * 0.64, r * 1.56, r * 1.42, r * 0.42); ctx.fill(); ctx.stroke();
    // голова
    const hx = cx + ax * r * 0.08, hy = cy - r * 0.95;
    ctx.fillStyle = '#f4cfa2'; ctx.beginPath(); ctx.arc(hx, hy, r * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // волосы
    ctx.fillStyle = '#4a3020'; ctx.beginPath(); ctx.arc(hx, hy - r * 0.12, r * 0.64, Math.PI * 1.0, Math.PI * 1.95); ctx.fill();
    // глаза
    ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(hx - r * 0.18, hy, r * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + r * 0.18, hy, r * 0.08, 0, Math.PI * 2); ctx.fill();
    // имя
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(rp.name, cx, cy - r * 1.7);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  drawWeapon(ctx, wId, r, handX, handY, ang, bowDraw) {
    const w = !wId ? FISTS : (typeof wId === 'object' ? wId : ITEMS[wId]);
    const wid = typeof wId === 'string' ? wId : (wId && wId.toolId) || '';
    const col = (w && w.color) || '#a8a8a8';
    bowDraw = bowDraw || 0;
    ctx.save(); ctx.translate(handX, handY); ctx.rotate(ang);
    if (!wId || w === FISTS) {
      // просто кулак уже нарисован рукой; ничего
    } else if (w && (w.toolId || w.axe || w.pick)) {
      // топор или кирка вместо снятого оружия
      ctx.fillStyle = '#5a3a18'; ctx.fillRect(-2, -r * 0.12, r * 0.95, r * 0.24);
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.5;
      const isAxe = !!(w.axe || (w.toolId && String(w.toolId).startsWith('axe_')));
      if (isAxe) {
        ctx.beginPath();
        ctx.moveTo(r * 0.55, -r * 0.12); ctx.lineTo(r * 1.15, -r * 0.44); ctx.lineTo(r * 1.28, 0);
        ctx.lineTo(r * 1.15, r * 0.44); ctx.lineTo(r * 0.55, r * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(r * 0.5, -r * 0.1); ctx.quadraticCurveTo(r * 1.2, -r * 0.55, r * 1.52, 0);
        ctx.quadraticCurveTo(r * 1.2, r * 0.55, r * 0.5, r * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (w.bow) {
      // лук: рукоять, изогнутые плечи, тетива и стрела на тетиве
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // рукоять (обмотка)
      ctx.fillStyle = '#5a3a18';
      ctx.fillRect(-r * 0.05, -r * 0.18, r * 0.35, r * 0.36);
      ctx.fillStyle = '#3a2410';
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(r * 0.0, i * r * 0.09 - r * 0.02, r * 0.2, r * 0.04);
      }
      // нижнее и верхнее плечо (две дуги, зеркальные)
      ctx.strokeStyle = '#3a2410'; ctx.lineWidth = Math.max(3, r * 0.2);
      ctx.beginPath();
      ctx.moveTo(r * 0.12, -r * 0.16);
      ctx.bezierCurveTo(r * 0.2, -r * 0.75, r * 0.95, -r * 0.95, r * 1.05, -r * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.12, r * 0.16);
      ctx.bezierCurveTo(r * 0.2, r * 0.75, r * 0.95, r * 0.95, r * 1.05, r * 0.35);
      ctx.stroke();
      // цветное покрытие плеч
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.beginPath();
      ctx.moveTo(r * 0.14, -r * 0.16);
      ctx.bezierCurveTo(r * 0.22, -r * 0.7, r * 0.9, -r * 0.88, r * 1.0, -r * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.14, r * 0.16);
      ctx.bezierCurveTo(r * 0.22, r * 0.7, r * 0.9, r * 0.88, r * 1.0, r * 0.35);
      ctx.stroke();
      // рога на концах
      ctx.fillStyle = '#e8e2cf';
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(r * 1.0, sy * r * 0.35);
        ctx.lineTo(r * 1.12, sy * r * 0.28);
        ctx.lineTo(r * 1.08, sy * r * 0.42);
        ctx.closePath(); ctx.fill();
      }
      // тетива (натягивается назад при выстреле)
      const apexX = r * 0.12 - bowDraw * r * 0.62;
      ctx.strokeStyle = 'rgba(245,245,245,0.95)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(r * 1.0, -r * 0.35); ctx.lineTo(apexX, 0); ctx.lineTo(r * 1.0, r * 0.35); ctx.stroke();
      // стрела на тетиве
      ctx.strokeStyle = '#5a3a18'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(apexX, 0); ctx.lineTo(r * 1.02, 0); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(r * 1.1, 0); ctx.lineTo(r * 0.98, -r * 0.09); ctx.lineTo(r * 0.98, r * 0.09); ctx.closePath(); ctx.fill();
      // оперение
      ctx.fillStyle = 'rgba(220,220,220,0.9)';
      ctx.beginPath(); ctx.moveTo(apexX, 0); ctx.lineTo(apexX + r * 0.1, -r * 0.07); ctx.lineTo(apexX + r * 0.1, r * 0.07); ctx.closePath(); ctx.fill();
      ctx.lineCap = 'butt';
    } else {
      // рукоять
      ctx.fillStyle = '#5a3a18'; ctx.fillRect(-2, -r * 0.15, r * 0.7, r * 0.3);
      // клинок
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(r * 0.5, -r * 0.12); ctx.lineTo(r * 1.6, 0); ctx.lineTo(r * 0.5, r * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (wid.includes('diamond')) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(r * 0.6, -r * 0.04, r * 0.9, r * 0.08);
      }
    }
    ctx.restore();
  }

  drawSword(ctx, x, y, ang, halfW, len, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    // рукоять
    ctx.fillStyle = '#5a3a18';
    ctx.fillRect(-len * 0.3, -halfW * 0.5, len * 0.3, halfW);
    // гарда
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(-halfW * 0.3, -halfW * 1.8, halfW * 0.7, halfW * 3.6);
    // клинок
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = Math.max(1, halfW * 0.25);
    ctx.beginPath();
    ctx.moveTo(0, -halfW);
    ctx.lineTo(len * 0.85, -halfW * 0.7);
    ctx.lineTo(len, 0);
    ctx.lineTo(len * 0.85, halfW * 0.7);
    ctx.lineTo(0, halfW);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

