// Процедурная генерация бесконечного мира
import { T, O, SEED, BLOCKING, NODES, NODE_RESPAWN, SAFE_RADIUS } from './data.js';

export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed) {
  return vnoise(x, y, seed) * 0.6 + vnoise(x * 2.1 + 17, y * 2.1 + 31, seed + 7) * 0.3 + vnoise(x * 4.3 + 41, y * 4.3 + 13, seed + 13) * 0.1;
}

// Тип блока в точке (tx, ty)
export function tileAt(tx, ty) {
  const x = tx + 0.5, y = ty + 0.5;
  const d = Math.hypot(x, y);
  if (d < 7) return T.PATH;         // мощёная площадь спавна
  if (d < 9.5) return T.GRASS;      // поляна вокруг спавна
  const e = fbm(tx * 0.026, ty * 0.026, SEED);
  if (e < 0.335) return T.WATER;
  if (e < 0.37) return T.SAND;
  if (e > 0.665) return T.STONE;
  const f = fbm(tx * 0.012 + 300, ty * 0.012 - 200, SEED + 57);
  if (f > 0.74) return T.FIELD;
  const m = fbm(tx * 0.019 + 100, ty * 0.019 - 40, SEED + 31);
  if (m > 0.72) return T.BIRCH;
  if (m > 0.55) return T.FOREST;
  return T.GRASS;
}

// Растительность и ресурсы на блоке
export function objectAt(tx, ty) {
  const x = tx + 0.5, y = ty + 0.5;
  const d = Math.hypot(x, y);
  if (d < SAFE_RADIUS) return O.NONE;
  const tile = tileAt(tx, ty);
  if (tile === T.WATER || tile === T.PATH) return O.NONE;
  const r = hash2(tx, ty, SEED + 777);
  if (tile === T.FOREST) {
    if (r < 0.007) return O.APPLE_TREE;
    if (r < 0.013) return O.PEAR_TREE;
    if (r < 0.020) return O.PLUM_TREE;
    if (r < 0.220) return O.TREE;
    if (r < 0.250) return O.BUSH;
    if (r < 0.280) return O.FLOWER;
  } else if (tile === T.BIRCH) {
    if (r < 0.220) return O.TREE;
    if (r < 0.250) return O.BUSH;
    if (r < 0.280) return O.FLOWER;
  } else if (tile === T.GRASS) {
    if (r < 0.002) return O.APPLE_TREE;
    if (r < 0.004) return O.PEAR_TREE;
    if (r < 0.006) return O.PLUM_TREE;
    if (r < 0.066) return O.TREE;
    if (r < 0.096) return O.BUSH;
    if (r < 0.136) return O.FLOWER;
    if (r < 0.156 && d > 25) return O.ROCK;
  } else if (tile === T.FIELD) {
    if (r < 0.45) return O.WHEAT;
    if (r < 0.48) return O.FLOWER;
  } else if (tile === T.STONE) {
    if (r < 0.15) return O.ROCK;
    if (r < 0.175 && d > 22) return O.GOLDVEIN;
    if (r < 0.205 && d > 95) return O.CRYSTAL;
    if (r < 0.225 && d > 48) return O.RUBYVEIN;
    if (r < 0.24 && d > 70) return O.EMERALDVEIN;
    if (r < 0.265 && d > 18) return O.COPPERVEIN;
    if (r < 0.29 && d > 20) return O.SILVERVEIN;
    if (r < 0.315 && d > 25) return O.SULFURVEIN;
  } else if (tile === T.SAND) {
    if (r < 0.025) return O.ROCK;
    if (r < 0.045) return O.FLOWER;
  }
  return O.NONE;
}

// Состояние добытых объектов (сколько HP осталось / когда восстановится)
export class World {
  constructor() {
    this.nodes = new Map();
  }

  blockedTile(tx, ty, nowMs) {
    if (tileAt(tx, ty) === T.WATER) return true;
    const obj = objectAt(tx, ty);
    if (!BLOCKING.has(obj)) return false;
    return this.isAlive(tx, ty, nowMs);
  }

  nodeState(tx, ty) {
    const k = tx + ',' + ty;
    let s = this.nodes.get(k);
    if (!s) {
      const obj = objectAt(tx, ty);
      if (!NODES[obj]) return null;
      s = { hp: NODES[obj].hp, deadUntil: 0 };
      this.nodes.set(k, s);
    }
    return s;
  }

  isAlive(tx, ty, nowMs) {
    const s = this.nodeState(tx, ty);
    return !!s && s.deadUntil <= nowMs;
  }

  // Удар по объекту. Возвращает { depleted, obj } или null.
  hitNode(tx, ty, dmg, nowMs) {
    const obj = objectAt(tx, ty);
    const nd = NODES[obj];
    if (!nd) return null;
    const s = this.nodeState(tx, ty);
    if (s.deadUntil > nowMs) return null;
    s.hp -= dmg;
    if (s.hp <= 0) {
      s.hp = 0;
      s.deadUntil = nowMs + NODE_RESPAWN;
      return { depleted: true, obj };
    }
    return { depleted: false, obj };
  }
}
