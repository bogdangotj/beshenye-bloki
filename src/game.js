// Ядро игры: игрок, бой, враги, добыча, магазины, отрисовка
import {
  PX, T, O, NODES, SAFE_RADIUS, MAX_ENEMIES, STACK, SAVE_EVERY,
  ITEMS, FISTS, SHOPS, UPGRADES, ENEMIES,
  xpNeed, zoneName, pickEnemy, upgradeCost, baseCapacity,
} from './data.js';
import { World, tileAt, objectAt, hash2 } from './world.js';

const ATTACK_ARC = 1.15;        // половина угла удара, радианы
const PLAYER_R = 0.3;           // радиус игрока (0.6 блока в диаметре)
const SHOP_HALF_W = 0.62;
const SHOP_HALF_H = 0.55;
const WEAPON_COLORS = {
  wooden_sword: '#b98a4a', stone_sword: '#a0a4aa', iron_sword: '#e4e8ee',
  golden_sword: '#ffd23f', diamond_sword: '#6fe9ff',
};
const ARMOR_COLORS = {
  leather_armor: '#8b5a2b', iron_armor: '#aeb6c2', golden_armor: '#ffd23f', diamond_armor: '#6fe9ff',
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Game {
  constructor(canvas, profile, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.p = profile;
    this.hooks = hooks || {};
    this.world = new World();

    this.time = 0;          // игровое время, секунд
    this.paused = false;
    this.raf = 0;
    this.last = 0;
    this.w = 0; this.h = 0; this.dpr = 1;

    this.enemies = [];
    this.parts = [];
    this.texts = [];
    this.spawnT = 1.5;
    this.saveT = SAVE_EVERY;

    this.cam = { x: 0.5, y: 0.5, shake: 0 };
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false };

    this.attackCd = 0;
    this.swing = 0;
    this.swingAngle = 0;
    this.hurtFlash = 0;
    this.dead = false;
    this.deadT = 0;
    this.nearShop = null;

    const pos = this.p.pos || { x: 0.5, y: 0.5 };
    this.player = {
      x: +pos.x || 0.5, y: +pos.y || 0.5, dx: 1, dy: 0, r: PLAYER_R,
      hitT: 0, walk: 0, moving: false,
    };
    // если позиция из сохранения оказалась внутри стены — на спавн
    if (this.collides(this.player.x, this.player.y, PLAYER_R)) {
      this.player.x = 0.5; this.player.y = 0.5;
    }
    this.cam.x = this.player.x; this.cam.y = this.player.y;
    const st = this.stats();
    if (!(this.p.hp > 0)) this.p.hp = st.maxHp;
    this.p.hp = Math.min(this.p.hp, st.maxHp);
    this.ensureCapacity();

    // привязки обработчиков
    this._onKeyDown = e => this.onKeyDown(e);
    this._onKeyUp = e => this.onKeyUp(e);
    this._onMouseMove = e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; };
    this._onMouseDown = e => { if (e.button === 0) { this.mouse.down = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } };
    this._onMouseUp = e => { if (e.button === 0) this.mouse.down = false; };
    this._onResize = () => this.resize();
    this._onBlur = () => { this.keys.clear(); this.mouse.down = false; };
    this._onCtx = e => e.preventDefault();
  }

  // ---------- жизненный цикл ----------

  start() {
    this.resize();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('resize', this._onResize);
    window.addEventListener('blur', this._onBlur);
    this.canvas.addEventListener('contextmenu', this._onCtx);
    this.last = performance.now();
    this.raf = requestAnimationFrame(ts => this.loop(ts));
  }

  stop() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('contextmenu', this._onCtx);
    this.mouse.down = false;
    this.keys.clear();
  }

  pause(v) {
    this.paused = !!v;
    this.mouse.down = false;
    this.last = performance.now();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
  }

  onKeyDown(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    this.keys.add(e.code);
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    if (!this.paused) this.update(dt);
    this.render();
    if (typeof this.hooks.onFrame === 'function') this.hooks.onFrame();
    this.raf = requestAnimationFrame(t => this.loop(t));
  }

  // ---------- характеристики ----------

  stats() {
    const p = this.p, lvl = p.level, u = p.upgrades || {};
    const w = p.equip.weapon ? ITEMS[p.equip.weapon] : FISTS;
    const a = p.equip.armor ? ITEMS[p.equip.armor] : null;
    return {
      maxHp: 100 + 15 * (lvl - 1) + 20 * (u.elixir_hp || 0),
      dmg: w.dmg + 2 * (lvl - 1) + 3 * (u.tome_power || 0),
      def: (a ? a.def : 0) + Math.floor((lvl - 1) * 0.25),
      speed: 4.2 * (1 + 0.08 * (u.boots || 0)),
      crit: Math.min(0.35, 0.08 + 0.004 * (lvl - 1)),
      atkSpeed: w.speed,
      range: w.range,
      capacity: baseCapacity(p),
    };
  }

  ensureCapacity() {
    const cap = this.stats().capacity;
    if (!Array.isArray(this.p.inv)) this.p.inv = [];
    while (this.p.inv.length < cap) this.p.inv.push(null);
  }

  isStackable(id) {
    const t = ITEMS[id]?.type;
    return t === 'mat' || t === 'food' || t === 'potion';
  }

  countItem(id) {
    let n = 0;
    for (const s of this.p.inv) if (s && s.id === id) n += s.n;
    return n;
  }

  canAdd(id, n = 1) {
    const it = ITEMS[id];
    if (!it) return false;
    this.ensureCapacity();
    const stack = this.isStackable(id) ? STACK : 1;
    let space = 0;
    for (const s of this.p.inv) {
      if (!s) space += stack;
      else if (s.id === id && stack > 1) space += stack - s.n;
    }
    return space >= n;
  }

  addItem(id, n = 1) {
    const it = ITEMS[id];
    if (!it) return false;
    this.ensureCapacity();
    const inv = this.p.inv;
    const stack = this.isStackable(id) ? STACK : 1;
    let left = n;
    if (stack > 1) {
      for (let i = 0; i < inv.length && left > 0; i++) {
        const s = inv[i];
        if (s && s.id === id && s.n < STACK) {
          const add = Math.min(STACK - s.n, left);
          s.n += add; left -= add;
        }
      }
    }
    for (let i = 0; i < inv.length && left > 0; i++) {
      if (!inv[i]) {
        const add = Math.min(stack, left);
        inv[i] = { id, n: add }; left -= add;
      }
    }
    return left === 0;
  }

  removeItem(id, n = 1) {
    const inv = this.p.inv;
    let left = n;
    for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
      const s = inv[i];
      if (!s || s.id !== id) continue;
      const take = Math.min(s.n, left);
      s.n -= take; left -= take;
      if (s.n <= 0) inv[i] = null;
    }
    return n - left;
  }

  // ---------- сохранение ----------

  save() {
    if (this.dead) return;
    const st = this.stats();
    this.p.pos = { x: +this.player.x.toFixed(2), y: +this.player.y.toFixed(2) };
    this.p.hp = clamp(Math.round(this.p.hp), 1, st.maxHp);
    this.p.updated = Date.now();
    if (typeof this.hooks.store === 'function') this.hooks.store(this.p);
  }

  // ---------- геометрия и коллизии ----------

  collides(x, y, r) {
    const nowMs = this.time * 1000;
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r);
    const y0 = Math.floor(y - r), y1 = Math.floor(y + r);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.world.blockedTile(tx, ty, nowMs)) return true;
      }
    }
    for (const s of SHOPS) {
      const sx = 0.5 + s.tx, sy = 0.5 + s.ty;
      if (Math.abs(x - sx) < SHOP_HALF_W + r && Math.abs(y - sy) < SHOP_HALF_H + r) return true;
    }
    return false;
  }

  moveEnt(ent, dx, dy, r) {
    if (dx) {
      const nx = ent.x + dx;
      if (!this.collides(nx, ent.y, r)) ent.x = nx;
    }
    if (dy) {
      const ny = ent.y + dy;
      if (!this.collides(ent.x, ny, r)) ent.y = ny;
    }
  }

  screenToWorld(sx, sy) {
    const left = this.cam.x * PX - this.w / 2;
    const top = this.cam.y * PX - this.h / 2;
    return { x: (sx + left) / PX, y: (sy + top) / PX };
  }

  findShop() {
    const pl = this.player;
    let best = null, bd = 2.0;
    for (const s of SHOPS) {
      const d = Math.hypot(pl.x - (0.5 + s.tx), pl.y - (0.5 + s.ty));
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // ---------- обновление ----------

  update(dt) {
    this.time += dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt);
    this.player.hitT = Math.max(0, this.player.hitT - dt);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 26);

    if (this.dead) {
      this.deadT -= dt;
      if (this.deadT <= 0) this.respawn();
    } else {
      this.updatePlayer(dt);
    }
    this.updateEnemies(dt);
    this.spawnEnemies(dt);
    this.updateFx(dt);
    this.nearShop = this.dead ? null : this.findShop();

    // плавная камера
    const k = Math.min(1, dt * 9);
    this.cam.x += (this.player.x - this.cam.x) * k;
    this.cam.y += (this.player.y - this.cam.y) * k;

    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = SAVE_EVERY; this.save(); }
  }

  updatePlayer(dt) {
    const pl = this.player, k = this.keys, st = this.stats();
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let my = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    pl.moving = !!(mx || my);
    if (pl.moving) {
      const l = Math.hypot(mx, my);
      mx /= l; my /= l;
      pl.walk += dt;
      this.moveEnt(pl, mx * st.speed * dt, my * st.speed * dt, pl.r);
    }
    // прицел по мыши
    const w = this.screenToWorld(this.mouse.x, this.mouse.y);
    const adx = w.x - pl.x, ady = w.y - pl.y, al = Math.hypot(adx, ady);
    if (al > 0.05) { pl.dx = adx / al; pl.dy = ady / al; }
    // атака
    if (!this.paused && (this.mouse.down || k.has('Space')) && this.attackCd <= 0) this.attack();
  }

  attack() {
    const st = this.stats(), pl = this.player;
    this.attackCd = st.atkSpeed;
    this.swing = 0.2;
    this.swingAngle = Math.atan2(pl.dy, pl.dx);
    const crit = Math.random() < st.crit;
    const dmg = Math.max(1, Math.round(st.dmg * (crit ? 1.7 : 1) * (0.9 + Math.random() * 0.2)));
    const cosArc = Math.cos(ATTACK_ARC);
    let hits = 0;

    // враги
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - pl.x, dy = e.y - pl.y, d = Math.hypot(dx, dy);
      if (d > st.range + e.r) continue;
      const dot = d < 0.001 ? 1 : (dx * pl.dx + dy * pl.dy) / d;
      if (d > 0.7 && dot < cosArc) continue;
      this.hitEnemy(e, dmg, crit, dx / (d || 1), dy / (d || 1));
      hits++;
    }

    // объекты мира (деревья, камни, кусты, жилы, кристаллы)
    const nowMs = this.time * 1000;
    const cx = Math.floor(pl.x), cy = Math.floor(pl.y);
    for (let ty = cy - 2; ty <= cy + 2; ty++) {
      for (let tx = cx - 2; tx <= cx + 2; tx++) {
        const obj = objectAt(tx, ty);
        if (!NODES[obj]) continue;
        if (!this.world.isAlive(tx, ty, nowMs)) continue;
        const ox = tx + 0.5, oy = ty + 0.5;
        const dx = ox - pl.x, dy = oy - pl.y, d = Math.hypot(dx, dy);
        if (d > st.range + 0.35) continue;
        const dot = d < 0.001 ? 1 : (dx * pl.dx + dy * pl.dy) / d;
        if (d > 0.7 && dot < cosArc) continue;
        const res = this.world.hitNode(tx, ty, dmg, nowMs);
        if (!res) continue;
        hits++;
        this.spawnParticles(ox, oy, this.nodeColor(obj), 5);
        this.addText(ox, oy - 0.3, String(dmg), res.depleted ? '#ffe066' : '#ffffff', res.depleted ? 17 : 13);
        if (res.depleted) this.nodeLoot(obj, ox, oy);
      }
    }

    if (hits) this.cam.shake = Math.max(this.cam.shake, 1.8);
  }

  nodeColor(obj) {
    switch (obj) {
      case O.TREE: return '#4a9a50';
      case O.ROCK: return '#8a8f96';
      case O.BUSH: return '#3c8f46';
      case O.GOLDVEIN: return '#ffd23f';
      case O.CRYSTAL: return '#6fe9ff';
      default: return '#ffffff';
    }
  }

  hitEnemy(e, dmg, crit, nx, ny) {
    e.hp -= dmg;
    e.hitT = 0.12;
    e.aggro = true;
    this.moveEnt(e, nx * 0.22, ny * 0.22, e.r);
    this.addText(e.x + (Math.random() - 0.5) * 0.3, e.y - e.r - 0.25, (crit ? '✦ ' : '') + dmg, crit ? '#ffd54a' : '#ffffff', crit ? 19 : 15);
    this.spawnParticles(e.x, e.y, e.color, 4);
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    const p = this.p;
    p.stats.kills = (p.stats.kills || 0) + 1;
    const gold = Math.round((e.gold[0] + Math.random() * (e.gold[1] - e.gold[0])) * (1 + 0.03 * (p.level - 1)));
    p.gold += gold;
    this.addText(e.x, e.y - 0.55, `+${gold} 🪙`, '#ffd54a', 15);
    let k = 0;
    for (const [id, chance, count] of (e.drops || [])) {
      if (Math.random() >= chance) continue;
      const n = count || 1;
      const ty = -0.85 - (k++) * 0.3;
      if (id === 'diamond') {
        p.diamonds += n;
        this.addText(e.x, e.y + ty, `+${n} 💎`, '#7fe7ff', 16);
      } else if (this.addItem(id, n)) {
        this.addText(e.x, e.y + ty, `+${n} ${ITEMS[id].icon}`, '#c8f7a0', 14);
      } else {
        this.hooks.toast && this.hooks.toast('Инвентарь полон!', 'warn');
      }
    }
    this.spawnParticles(e.x, e.y, e.color, 14);
    const xp = Math.round(e.xp * (1 + 0.05 * (p.level - 1)));
    this.gainXp(xp, e.x, e.y);
  }

  nodeLoot(obj, ox, oy) {
    const nd = NODES[obj], p = this.p;
    this.spawnParticles(ox, oy, this.nodeColor(obj), 12);
    let k = 0;
    for (const [id, a, b] of nd.drops) {
      const n = a + Math.floor(Math.random() * (b - a + 1));
      const ty = -0.35 - (k++) * 0.3;
      if (id === 'gold') {
        p.gold += n;
        this.addText(ox, oy + ty, `+${n} 🪙`, '#ffd54a', 15);
      } else if (id === 'diamond') {
        p.diamonds += n;
        this.addText(ox, oy + ty, `+${n} 💎`, '#7fe7ff', 16);
      } else if (this.addItem(id, n)) {
        this.addText(ox, oy + ty, `+${n} ${ITEMS[id].icon}`, '#d9f7b0', 14);
      } else {
        this.hooks.toast && this.hooks.toast('Инвентарь полон!', 'warn');
      }
    }
    p.stats.mined = (p.stats.mined || 0) + 1;
    this.gainXp(nd.xp, ox, oy - 0.5);
  }

  gainXp(amount, x, y) {
    const p = this.p;
    p.xp += amount;
    this.addText(x, y - 0.9, `+${amount} XP`, '#9ecbff', 13);
    let leveled = 0;
    while (p.xp >= xpNeed(p.level)) {
      p.xp -= xpNeed(p.level);
      p.level++;
      leveled++;
    }
    if (leveled) {
      const st = this.stats();
      p.hp = Math.min(st.maxHp, p.hp + Math.round(st.maxHp * 0.3));
      this.addText(this.player.x, this.player.y - 1.1, `Уровень ${p.level}!`, '#ffe066', 24);
      this.spawnParticles(this.player.x, this.player.y, '#ffe066', 28);
      this.hooks.toast && this.hooks.toast(`Новый уровень: ${p.level}! +15 макс. HP, +2 урона`, 'good');
    }
  }

  damagePlayer(raw) {
    if (this.dead) return;
    const p = this.p, st = this.stats();
    const dmg = Math.max(1, Math.round(raw - st.def));
    p.hp -= dmg;
    this.hurtFlash = 0.28;
    this.cam.shake = 6;
    this.player.hitT = 0.15;
    this.addText(this.player.x, this.player.y - 0.7, `-${dmg}`, '#ff6b6b', 16);
    this.spawnParticles(this.player.x, this.player.y, '#ff6b6b', 6);
    if (p.hp <= 0) this.die();
  }

  die() {
    const p = this.p;
    p.hp = 0;
    this.dead = true;
    this.deadT = 2.6;
    const lost = Math.floor(p.gold * 0.1);
    p.gold -= lost;
    for (const e of this.enemies) e.aggro = false;
    if (typeof this.hooks.onDeath === 'function') this.hooks.onDeath(true, lost);
  }

  respawn() {
    const p = this.p, pl = this.player, st = this.stats();
    this.dead = false;
    pl.x = 0.5; pl.y = 0.5;
    this.cam.x = 0.5; this.cam.y = 0.5;
    p.hp = st.maxHp;
    this.enemies.length = 0;
    this.spawnT = 2.5;
    if (typeof this.hooks.onDeath === 'function') this.hooks.onDeath(false, 0);
    this.hooks.toast && this.hooks.toast('Вы возродились на спавне', 'info');
  }

  updateEnemies(dt) {
    const pl = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.hitT = Math.max(0, e.hitT - dt);
      e.atkCd = Math.max(0, e.atkCd - dt);
      e.anim = (e.anim || 0) + dt;
      const dx = pl.x - e.x, dy = pl.y - e.y, d = Math.hypot(dx, dy) || 0.001;
      if (d > 46) { e.dead = true; continue; } // ушёл далеко — убрать
      if (this.dead) { e.aggro = false; continue; }
      if (e.aggro || d < e.aggroR) {
        e.aggro = true;
        if (d > e.r + pl.r + 0.05) {
          const step = e.speed * dt;
          const nx = e.x + (dx / d) * step, ny = e.y + (dy / d) * step;
          // враги не заходят в безопасную зону спавна
          if (Math.hypot(nx, ny) >= SAFE_RADIUS) this.moveEnt(e, nx - e.x, ny - e.y, e.r);
          else e.aggro = false;
        } else if (e.atkCd <= 0) {
          e.atkCd = e.atkCdMax;
          this.damagePlayer(e.dmg);
        }
      } else {
        // ленивое блуждание
        e.wanderT = (e.wanderT || 0) - dt;
        if (e.wanderT <= 0) {
          e.wanderT = 1.8 + Math.random() * 2.6;
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() < 0.4 ? 0 : 0.45;
          e.wx = Math.cos(a) * r; e.wy = Math.sin(a) * r;
        }
        if (e.wx || e.wy) this.moveEnt(e, e.wx * dt, e.wy * dt, e.r);
      }
    }
    // расталкивание, чтобы враги не слипались
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r + 0.05;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0001 && d2 < min * min) {
          const d = Math.sqrt(d2), push = (min - d) * 0.5;
          const nx = dx / d, ny = dy / d;
          this.moveEnt(a, -nx * push, -ny * push, a.r);
          this.moveEnt(b, nx * push, ny * push, b.r);
        }
      }
    }
    if (list.some(e => e.dead)) this.enemies = list.filter(e => !e.dead);
  }

  spawnEnemies(dt) {
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.8;
    const cap = Math.min(MAX_ENEMIES, 10 + Math.floor(this.p.level / 2));
    if (this.enemies.length >= cap) return;
    const pl = this.player;
    const nowMs = this.time * 1000;
    for (let tries = 0; tries < 10; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 15 + Math.random() * 11;
      const x = pl.x + Math.cos(a) * r, y = pl.y + Math.sin(a) * r;
      const ds = Math.hypot(x, y);
      if (ds < SAFE_RADIUS + 3) continue;
      const tx = Math.floor(x), ty = Math.floor(y);
      if (this.world.blockedTile(tx, ty, nowMs)) continue;
      if (objectAt(tx, ty) !== O.NONE) continue;
      this.addEnemy(pickEnemy(ds), x, y);
      return;
    }
  }

  addEnemy(type, x, y) {
    const b = ENEMIES[type], p = this.p;
    const hpM = 1 + 0.085 * (p.level - 1), dmgM = 1 + 0.06 * (p.level - 1);
    const hp = Math.round(b.hp * hpM);
    this.enemies.push({
      type, name: b.name, x, y, r: b.r, color: b.color,
      hp, hpMax: hp, dmg: b.dmg * dmgM, speed: b.speed,
      xp: b.xp, gold: b.gold, drops: b.drops,
      aggro: false, aggroR: b.aggro, atkCd: 0.4, atkCdMax: b.atkCd,
      hitT: 0, wanderT: Math.random() * 2, wx: 0, wy: 0, dead: false,
      seed: Math.random() * 100, anim: Math.random() * 6,
    });
  }

  // ---------- эффекты ----------

  addText(x, y, str, color, size) {
    this.texts.push({ x, y, str, color, size: size || 15, life: 1.05, max: 1.05 });
    if (this.texts.length > 80) this.texts.shift();
  }

  spawnParticles(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 3.2;
      this.parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.35, max: 0.6,
        color, size: 2 + Math.random() * 4,
      });
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }

  updateFx(dt) {
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; p.life -= dt; }
    if (this.parts.some(p => p.life <= 0)) this.parts = this.parts.filter(p => p.life > 0);
    for (const t of this.texts) { t.y -= dt * 0.85; t.life -= dt; }
    if (this.texts.some(t => t.life <= 0)) this.texts = this.texts.filter(t => t.life > 0);
  }

  // ---------- действия игрока (вызываются из UI) ----------

  addTextAtPlayer(str, color, size) {
    this.addText(this.player.x, this.player.y - 0.8, str, color, size || 16);
  }

  consumeItem(id) {
    const p = this.p, it = ITEMS[id];
    if (this.dead) return { ok: false, msg: 'Вы погибли' };
    if (!it || (it.type !== 'food' && it.type !== 'potion')) return { ok: false, msg: '' };
    if (this.countItem(id) <= 0) return { ok: false, msg: `Нет: ${it.name}` };
    const st = this.stats();
    if (p.hp >= st.maxHp) return { ok: false, msg: 'HP уже полное' };
    this.removeItem(id, 1);
    const heal = Math.min(st.maxHp - p.hp, it.heal);
    p.hp = Math.min(st.maxHp, p.hp + it.heal);
    this.addTextAtPlayer(`+${Math.round(heal)} HP`, '#7dff9b', 16);
    this.spawnParticles(this.player.x, this.player.y, '#7dff9b', 8);
    return { ok: true, msg: `${it.icon} ${it.name}: +${Math.round(heal)} HP` };
  }

  usePotion(kind) {
    const id = 'potion_' + kind;
    if (this.countItem(id) <= 0) {
      this.hooks.toast && this.hooks.toast(`Нет зелья: ${ITEMS[id].name}`, 'warn');
      return;
    }
    const res = this.consumeItem(id);
    if (res.msg) this.hooks.toast && this.hooks.toast(res.msg, res.ok ? 'good' : 'warn');
  }

  equipFromInv(id) {
    const p = this.p, it = ITEMS[id];
    if (!it || (it.type !== 'weapon' && it.type !== 'armor')) return { ok: false, msg: '' };
    const slot = it.type === 'weapon' ? 'weapon' : 'armor';
    const prev = p.equip[slot];
    if (this.countItem(id) <= 0) return { ok: false, msg: '' };
    this.removeItem(id, 1);
    if (prev) {
      if (!this.addItem(prev, 1)) {
        this.addItem(id, 1);
        return { ok: false, msg: 'Нет места для снятого предмета' };
      }
    }
    p.equip[slot] = id;
    const st = this.stats();
    if (p.hp > st.maxHp) p.hp = st.maxHp;
    this.hooks.toast && this.hooks.toast(`Надето: ${it.name}${prev ? ` (снято: ${ITEMS[prev].name})` : ''}`, 'good');
    return { ok: true, msg: `Надето: ${it.name}` };
  }

  unequip(slot) {
    const p = this.p, id = p.equip[slot];
    if (!id) return { ok: false, msg: '' };
    if (!this.addItem(id, 1)) return { ok: false, msg: 'Инвентарь полон' };
    p.equip[slot] = null;
    const st = this.stats();
    if (p.hp > st.maxHp) p.hp = st.maxHp;
    this.hooks.toast && this.hooks.toast(`Снято: ${ITEMS[id].name}`, 'info');
    return { ok: true, msg: `Снято: ${ITEMS[id].name}` };
  }

  buyItem(shopId, id) {
    const shop = SHOPS.find(s => s.id === shopId), it = ITEMS[id], p = this.p;
    if (!shop || !it || !shop.sells.includes(id)) return { ok: false, msg: 'Нет в продаже' };
    if (p.gold < (it.gold || 0)) return { ok: false, msg: 'Не хватает золота' };
    if (p.diamonds < (it.diamonds || 0)) return { ok: false, msg: 'Не хватает алмазов' };
    const isGear = it.type === 'weapon' || it.type === 'armor';
    if (isGear) {
      const slot = it.type === 'weapon' ? 'weapon' : 'armor';
      // если слот пуст — надеваем сразу, место в инвентаре не нужно
      if (!p.equip[slot]) {
        p.gold -= it.gold || 0; p.diamonds -= it.diamonds || 0;
        p.equip[slot] = id;
        return { ok: true, msg: `Куплено и надето: ${it.name}` };
      }
      if (!this.canAdd(id, 1)) return { ok: false, msg: 'Инвентарь полон' };
    } else if (!this.canAdd(id, 1)) {
      return { ok: false, msg: 'Инвентарь полон' };
    }
    p.gold -= it.gold || 0;
    p.diamonds -= it.diamonds || 0;
    this.addItem(id, 1);
    return { ok: true, msg: `Куплено: ${it.name}` };
  }

  buyUpgrade(shopId, id) {
    const shop = SHOPS.find(s => s.id === shopId), up = UPGRADES[id], p = this.p;
    if (!shop || !up || !(shop.upgrades || []).includes(id)) return { ok: false, msg: 'Нет в продаже' };
    const n = p.upgrades[id] || 0;
    const c = upgradeCost(id, n);
    if (p.gold < c.gold) return { ok: false, msg: 'Не хватает золота' };
    if (p.diamonds < c.diamonds) return { ok: false, msg: 'Не хватает алмазов' };
    p.gold -= c.gold; p.diamonds -= c.diamonds;
    p.upgrades[id] = n + 1;
    if (id === 'elixir_hp') p.hp = Math.min(this.stats().maxHp, p.hp + 20);
    this.ensureCapacity();
    if (id === 'backpack') {
      // сразу добавить новые пустые ячейки в массив
      while (p.inv.length < this.stats().capacity) p.inv.push(null);
    }
    return { ok: true, msg: `${up.name} куплено!` };
  }

  sellItem(id, n) {
    const it = ITEMS[id], p = this.p;
    if (!it || it.value <= 0 || (it.type !== 'mat' && it.type !== 'food' && it.type !== 'potion')) {
      return { ok: false, msg: 'Это не продаётся' };
    }
    const have = this.countItem(id);
    const qty = Math.min(have, n || have);
    if (qty <= 0) return { ok: false, msg: 'Нет предметов' };
    this.removeItem(id, qty);
    const sum = Math.max(1, Math.floor(it.value * qty * 0.8));
    p.gold += sum;
    return { ok: true, msg: `Продано: ${it.name} ×${qty} за ${sum} 🪙` };
  }

  teleportSpawn() {
    if (this.dead) return false;
    const pl = this.player;
    this.spawnParticles(pl.x, pl.y, '#9ecbff', 18);
    pl.x = 0.5; pl.y = 0.5;
    this.cam.x = 0.5; this.cam.y = 0.5;
    for (const e of this.enemies) e.aggro = false;
    this.spawnParticles(pl.x, pl.y, '#ffe066', 18);
    this.hooks.toast && this.hooks.toast('Вы телепортировались на спавн', 'info');
    return true;
  }

  // ---------- данные для HUD ----------

  getHud() {
    const p = this.p, pl = this.player, st = this.stats();
    const dist = Math.hypot(pl.x, pl.y);
    return {
      name: p.name || '',
      level: p.level, xp: p.xp, xpNeed: xpNeed(p.level),
      hp: Math.max(0, Math.ceil(p.hp)), maxHp: st.maxHp,
      gold: p.gold, diamonds: p.diamonds,
      zone: zoneName(dist), coords: [Math.floor(pl.x), Math.floor(pl.y)],
      potS: this.countItem('potion_s'), potL: this.countItem('potion_l'),
      dead: this.dead, deadT: Math.max(0, this.deadT),
      nearShop: this.nearShop ? this.nearShop.name : '',
    };
  }

  // =====================================================================
  // ОТРИСОВКА
  // =====================================================================

  render() {
    const ctx = this.ctx, w = this.w, h = this.h, s = PX;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#213a52';
    ctx.fillRect(0, 0, w, h);

    let shx = 0, shy = 0;
    if (this.cam.shake > 0.15) {
      shx = (Math.random() - 0.5) * this.cam.shake * 1.6;
      shy = (Math.random() - 0.5) * this.cam.shake * 1.6;
    }
    const left = this.cam.x * s - w / 2 + shx;
    const top = this.cam.y * s - h / 2 + shy;

    ctx.save();
    ctx.translate(-left, -top);

    const tx0 = Math.floor(left / s) - 1, tx1 = Math.floor((left + w) / s) + 1;
    const ty0 = Math.floor(top / s) - 1, ty1 = Math.floor((top + h) / s) + 1;
    const nowMs = this.time * 1000;

    // 1. блоки
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        this.drawTile(ctx, tx, ty, s);
      }
    }

    // 2. объекты (цветы, деревья, камни, кусты, ресурсы) — по строкам, чтобы ниже стоящие рисовались поверх
    const trees = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const obj = objectAt(tx, ty);
        if (obj === O.NONE) continue;
        if (obj === O.FLOWER) {
          this.drawFlower(ctx, tx, ty, s);
          continue;
        }
        if (obj === O.BUSH) {
          // куст можно срубить: пока жив — рисуем
          if (this.world.isAlive(tx, ty, nowMs)) this.drawBush(ctx, tx, ty, s);
          else this.drawBushStub(ctx, tx, ty, s);
          continue;
        }
        if (!this.world.isAlive(tx, ty, nowMs)) {
          // пенёк/обломки
          this.drawNodeStub(ctx, tx, ty, s, obj);
          continue;
        }
        const cx = (tx + 0.5) * s, cy = (ty + 0.5) * s;
        if (obj === O.TREE) trees.push([cx, cy, tx, ty]);
        else if (obj === O.ROCK) this.drawRock(ctx, cx, cy, s, tx, ty);
        else if (obj === O.GOLDVEIN) this.drawGoldVein(ctx, cx, cy, s, tx, ty);
        else if (obj === O.CRYSTAL) this.drawCrystal(ctx, cx, cy, s, tx, ty, true);
      }
    }

    // 3. магазины
    for (const shop of SHOPS) this.drawShop(ctx, shop, s);

    // 4. деревья (рисуем после магазинов, но перед сущностями, кроны крупные)
    for (const [cx, cy, tx, ty] of trees) this.drawTree(ctx, cx, cy, s, tx, ty);

    // 5. существа: игрок и враги, сортировка по Y
    const drawList = [];
    for (const e of this.enemies) {
      if (!e.dead) drawList.push({ y: e.y, kind: 'enemy', e });
    }
    if (!this.dead) drawList.push({ y: this.player.y, kind: 'player' });
    drawList.sort((a, b) => a.y - b.y);
    for (const d of drawList) {
      if (d.kind === 'player') this.drawPlayer(ctx, s);
      else this.drawEnemy(ctx, d.e, s);
    }

    // 6. частицы
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.5));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * s - p.size / 2, p.y * s - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 7. всплывающий текст
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const a = Math.max(0, Math.min(1, t.life / t.max * 2));
      ctx.globalAlpha = a;
      ctx.font = `800 ${t.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10,14,22,0.85)';
      ctx.strokeText(t.str, t.x * s, t.y * s);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x * s, t.y * s);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // 8. вспышка урона
    if (this.hurtFlash > 0) {
      ctx.fillStyle = `rgba(220,30,30,${(this.hurtFlash / 0.28) * 0.28})`;
      ctx.fillRect(0, 0, w, h);
    }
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

  drawShop(ctx, shop, s) {
    const cx = (0.5 + shop.tx) * s, cy = (0.5 + shop.ty) * s;
    const hw = SHOP_HALF_W * s, hh = SHOP_HALF_H * s;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(cx + 5, cy + hh + 2, hw * 1.15, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    // прилавок
    ctx.fillStyle = '#6d4a28';
    ctx.fillRect(cx - hw, cy - hh * 0.1, hw * 2, hh * 1.1);
    ctx.fillStyle = '#8a6034';
    ctx.fillRect(cx - hw, cy - hh * 0.1, hw * 2, hh * 0.28);
    // доски
    ctx.strokeStyle = 'rgba(40,24,10,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      const x = cx - hw + (hw * 2 * i) / 4;
      ctx.beginPath(); ctx.moveTo(x, cy + hh * 0.2); ctx.lineTo(x, cy + hh); ctx.stroke();
    }
    // навес в цвет магазина
    const roofTop = cy - hh * 1.25, roofBot = cy - hh * 0.1;
    const stripes = 8;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? shop.color : '#f3e6c8';
      const x0 = cx - hw * 1.12 + (hw * 2.24 * i) / stripes;
      const x1 = cx - hw * 1.12 + (hw * 2.24 * (i + 1)) / stripes;
      ctx.beginPath();
      ctx.moveTo(x0 + (cx - x0) * 0.12, roofTop);
      ctx.lineTo(x1 + (cx - x1) * 0.12, roofTop);
      ctx.lineTo(x1, roofBot);
      ctx.lineTo(x0, roofBot);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(30,20,10,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - hw * 1.12, roofBot); ctx.lineTo(cx + hw * 1.12, roofBot); ctx.stroke();
    // иконка
    ctx.font = `${Math.round(s * 0.5)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shop.icon, cx, (roofTop + roofBot) / 2 + 1);
    // табличка с названием и подсказка
    const near = this.nearShop && this.nearShop.id === shop.id;
    const label = near ? `[E] ${shop.name}` : shop.name;
    ctx.font = `700 ${near ? 14 : 12}px "Segoe UI", system-ui, sans-serif`;
    const tw = ctx.measureText(label).width + 16;
    const ty = roofTop - 16;
    ctx.fillStyle = near ? 'rgba(20,16,10,0.9)' : 'rgba(20,16,10,0.62)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, ty - 11, tw, 22, 8);
    ctx.fill();
    if (near) {
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = near ? '#ffe066' : '#f1e8d2';
    ctx.fillText(label, cx, ty + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  drawPlayer(ctx, s) {
    const pl = this.player;
    const cx = pl.x * s, cy = pl.y * s, r = pl.r * s;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.85, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    // покачивание при ходьбе
    const bob = pl.moving ? Math.sin(pl.walk * 13) * r * 0.08 : 0;
    const by = cy + bob - r * 0.1;
    // оружие за спиной/в руке
    const wId = this.p.equip.weapon;
    const swingP = this.swing > 0 ? 1 - this.swing / 0.2 : -1;
    const aim = swingP >= 0 ? this.swingAngle + (-1.05 + 2.1 * swingP) : Math.atan2(pl.dy, pl.dx) + 0.55;
    if (wId) this.drawSword(ctx, cx, by, aim, r * 0.75, r * 1.55, WEAPON_COLORS[wId] || '#dfe3e8');
    // тело
    ctx.beginPath(); ctx.arc(cx, by, r * 1.05, 0, Math.PI * 2);
    ctx.fillStyle = pl.hitT > 0 ? '#ff9a9a' : '#f2c14e';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#6b4a17';
    ctx.stroke();
    // блик
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.arc(cx - r * 0.3, by - r * 0.35, r * 0.32, 0, Math.PI * 2); ctx.fill();
    // цвет брони — ободок
    const aId = this.p.equip.armor;
    if (aId) {
      ctx.strokeStyle = ARMOR_COLORS[aId] || '#aeb6c2';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, by, r * 1.2, 0.25, Math.PI - 0.25); ctx.stroke();
    }
    // глаза по направлению прицела
    const px = -pl.dy, py = pl.dx;
    for (const side of [-1, 1]) {
      const ex = cx + pl.dx * r * 0.42 + px * side * r * 0.34;
      const ey = by + pl.dy * r * 0.42 + py * side * r * 0.34;
      ctx.fillStyle = '#20160a';
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(2, r * 0.15), 0, Math.PI * 2); ctx.fill();
    }
    // дуга удара
    if (swingP >= 0) {
      const alpha = Math.max(0, this.swing / 0.2);
      ctx.strokeStyle = `rgba(255,255,255,${0.75 * alpha})`;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      const range = this.stats().range * s * 0.92;
      ctx.beginPath();
      ctx.arc(cx, by, range, this.swingAngle - 0.95, this.swingAngle + 0.95);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }

  drawSword(ctx, cx, cy, angle, from, len, color) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const x1 = cx + ux * from, y1 = cy + uy * from;
    const x2 = cx + ux * (from + len), y2 = cy + uy * (from + len);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2a1f12';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // гарда
    const gx = cx + ux * (from + 2), gy = cy + uy * (from + 2);
    const px = -uy, py = ux;
    ctx.strokeStyle = '#3a2a14';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx + px * 5, gy + py * 5);
    ctx.lineTo(gx - px * 5, gy - py * 5);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  drawEnemy(ctx, e, s) {
    const cx = e.x * s, cy = e.y * s, r = e.r * s;
    const pl = this.player;
    const dirX = pl.x - e.x, dirY = pl.y - e.y;
    const dl = Math.hypot(dirX, dirY) || 1;
    const ax = dirX / dl, ay = dirY / dl;
    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(cx + 1, cy + r * 0.85, r * 1.1, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();

    const flash = e.hitT > 0;
    if (e.type === 'slime') {
      const sq = Math.sin(e.anim * 5) * r * 0.08;
      ctx.fillStyle = flash ? '#ffffff' : '#5fd35f';
      ctx.beginPath();
      ctx.ellipse(cx, cy - r * 0.1 + sq, r * 1.12, r * (0.98 - sq / r * 0.5), 0, Math.PI, 0);
      ctx.lineTo(cx + r * 1.12, cy + r * 0.55);
      ctx.lineTo(cx - r * 1.12, cy + r * 0.55);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2f8f3a'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(cx - r * 0.4, cy - r * 0.3, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
      // глаза
      for (const side of [-1, 1]) {
        const ex = cx + ax * r * 0.3 + (-ay) * side * r * 0.36;
        const ey = cy - r * 0.1 + ay * r * 0.3 + ax * side * r * 0.36;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#132a13';
        ctx.beginPath(); ctx.arc(ex + ax * r * 0.06, ey + ay * r * 0.06, r * 0.09, 0, Math.PI * 2); ctx.fill();
      }
    } else if (e.type === 'wolf') {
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
    } else if (e.type === 'skeleton') {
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
    } else if (e.type === 'golem') {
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
}
