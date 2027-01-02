// Подземелья: описания, порталы в мире и генератор подземелья
import { T, O, SHOPS } from './data.js';
import { tileAt, objectAt } from './world.js';

// Шесть подземелий. Боссы описаны в ENEMIES (data.js) с флагом boss: true
export const DUNGEONS = [
  {
    id: 'slime', name: 'Слизневый склеп', tier: 1, lvl: '1–4', icon: '🟢', boss: 'boss_slime',
    angle: -140, radius: 58, rooms: 4, theme: 'moss',
    mobs: [['slime', 0.75], ['wolf', 0.25]], elite: 0.08,
    desc: 'Мокрые залы и слизни. Хороший первый шаг для новичка.',
    reward: { gold: [220, 320], diamonds: 2, trophy: 'trophy_slime', extra: ['potion_l', 'potion_l'] },
  },
  {
    id: 'wolf', name: 'Волчье логово', tier: 2, lvl: '5–9', icon: '🐺', boss: 'boss_wolf',
    angle: -50, radius: 92, rooms: 5, theme: 'ice',
    mobs: [['wolf', 0.55], ['skeleton', 0.3], ['slime', 0.15]], elite: 0.12,
    desc: 'Ледяные тоннели. Альфа-волк быстро бросается в рывок — уходи в сторону.',
    reward: { gold: [340, 460], diamonds: 3, trophy: 'trophy_wolf', extra: ['potion_l', 'potion_l', 'potion_s'] },
  },
  {
    id: 'zombie', name: 'Зомби-некрополь', tier: 3, lvl: '9–14', icon: '🧟', boss: 'boss_zombie',
    angle: 95, radius: 110, rooms: 5, theme: 'grave',
    mobs: [['zombie', 0.6], ['skeleton', 0.25], ['wolf', 0.15]], elite: 0.14,
    desc: 'Сырые склепы и толпы мертвецов. Зомби-повелитель призывает слуг и бьёт по площади.',
    reward: { gold: [400, 560], diamonds: 3, trophy: 'trophy_zombie', extra: ['potion_l', 'potion_l', 'potion_s'] },
  },
  {
    id: 'skeleton', name: 'Костяная цитадель', tier: 3, lvl: '10–15', icon: '💀', boss: 'boss_skeleton',
    angle: 140, radius: 128, rooms: 5, theme: 'bone',
    mobs: [['skeleton', 0.6], ['golem', 0.2], ['wolf', 0.2]], elite: 0.15,
    desc: 'Костяной лорд засыпает залпы огненными кругами. Держись в движении.',
    reward: { gold: [480, 650], diamonds: 4, trophy: 'trophy_skeleton', extra: ['potion_l', 'potion_l', 'potion_l'] },
  },
  {
    id: 'golem', name: 'Горн голема', tier: 4, lvl: '16–22', icon: '🔥', boss: 'boss_golem',
    angle: 40, radius: 164, rooms: 6, theme: 'lava',
    mobs: [['golem', 0.4], ['skeleton', 0.4], ['shadow', 0.2]], elite: 0.18,
    desc: 'Раскалённые залы. Древний голем бьёт по площади — не стой рядом.',
    reward: { gold: [700, 920], diamonds: 6, trophy: 'trophy_golem', extra: ['potion_l', 'potion_l', 'potion_l'] },
  },
  {
    id: 'shadow', name: 'Бездна тени', tier: 5, lvl: '23+', icon: '🔮', boss: 'boss_shadow',
    angle: 180, radius: 200, rooms: 6, theme: 'void',
    mobs: [['shadow', 0.45], ['golem', 0.3], ['skeleton', 0.25]], elite: 0.2,
    desc: 'Самое опасное место мира. Теневой владыка телепортируется и призывает рыцарей.',
    reward: { gold: [1000, 1350], diamonds: 10, trophy: 'trophy_shadow', extra: ['potion_l', 'potion_l', 'potion_l'] },
  },
];

export const THEMES = {
  grave: { floor: ['#3a423d', '#343c37', '#2f3732'], wall: '#202824', wallTop: '#4a5a50', crack: 'rgba(8,16,12,0.55)', accent: '#8fd38f', torch: '#bfe9c8' },
  moss: { floor: ['#3c4a3f', '#36443b', '#334038'], wall: '#26312b', wallTop: '#475843', crack: 'rgba(12,22,16,0.5)', accent: '#7fe08f', torch: '#ffd27a' },
  ice: { floor: ['#44546a', '#3d4c61', '#3a485c'], wall: '#263142', wallTop: '#5f7b9a', crack: 'rgba(12,22,38,0.5)', accent: '#a8e6ff', torch: '#bfe9ff' },
  bone: { floor: ['#4c4842', '#45413c', '#403c37'], wall: '#2b2723', wallTop: '#70695d', crack: 'rgba(18,14,10,0.5)', accent: '#efe8d2', torch: '#ffd27a' },
  lava: { floor: ['#4a3a34', '#41322d', '#3c2d29'], wall: '#281d1a', wallTop: '#74493c', crack: 'rgba(28,10,6,0.55)', accent: '#ff9a3c', torch: '#ffb347' },
  void: { floor: ['#332b4c', '#2c2542', '#29213c'], wall: '#1a152f', wallTop: '#50407d', crack: 'rgba(9,5,22,0.55)', accent: '#c58bff', torch: '#c58bff' },
};

// Куда ставить портал: ищем свободную площадку 5x5 без воды и объектов
function areaFree(cx, cy) {
  const d = Math.hypot(cx + 0.5, cy + 0.5);
  if (d < 30) return false;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (tileAt(cx + dx, cy + dy) === T.WATER) return false;
      if (objectAt(cx + dx, cy + dy) !== O.NONE) return false;
    }
  }
  return true;
}

function findPortalSpot(def) {
  const a = (def.angle * Math.PI) / 180;
  const x0 = Math.round(Math.cos(a) * def.radius), y0 = Math.round(Math.sin(a) * def.radius);
  for (let r = 0; r <= 20; r++) {
    const steps = Math.max(1, r * 8);
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const cx = Math.round(x0 + Math.cos(ang) * r), cy = Math.round(y0 + Math.sin(ang) * r);
      if (areaFree(cx, cy)) return { x: cx + 0.5, y: cy + 0.5, tx: cx, ty: cy };
    }
  }
  return { x: x0 + 0.5, y: y0 + 0.5, tx: x0, ty: y0 };
}

// Арена: отдельное PvP-подземелье с оградой, зрителями и торговцами
export const ARENA_DEF = { id: 'arena', name: 'Арена', lvl: 'PvP', icon: '⚔️', theme: 'bone', boss: null };
export const ARENA_SPAWNS = { spectator: { x: 17.5, y: 20.5 }, a: { x: 12.5, y: 11.5 }, b: { x: 22.5, y: 11.5 } };
export const ARENA_SIGN = { x: 23.5, y: 20.5 };
export const ARENA_SHOPS = [
  { shop: 'weapons', x: 3.5, y: 3.5 },
  { shop: 'armor', x: 30.5, y: 3.5 },
  { shop: 'forge', x: 17.5, y: 3.5 },
  { shop: 'general', x: 3.5, y: 19.5 },
  { shop: 'alchemy', x: 30.5, y: 19.5 },
  { shop: 'scrolls', x: 3.5, y: 11.5 },
];

// Порталы в мир (вычисляются один раз, одинаковы у всех игроков)
export const PORTALS = DUNGEONS.map(def => {
  const spot = findPortalSpot(def);
  return { type: 'dungeon', id: def.id, name: def.name, icon: def.icon, lvl: def.lvl, x: spot.x, y: spot.y, tx: spot.tx, ty: spot.ty };
});
{
  const spot = findPortalSpot({ angle: 90, radius: 76 });
  PORTALS.push({ type: 'dungeon', id: 'arena', name: ARENA_DEF.name, icon: ARENA_DEF.icon, lvl: ARENA_DEF.lvl, x: spot.x, y: spot.y, tx: spot.tx, ty: spot.ty, arena: true });
}

// Подземелье вечности: бесконечные коридоры с комнатами, врагами и боссами.
// Карта растёт вправо по мере продвижения игрока.
export const ETERNITY_DEF = { id: 'eternity', name: 'Подземелье вечности', lvl: '∞', icon: '♾️', theme: 'void', boss: null };
export const ETERNITY_H = 21;
{
  const spot = findPortalSpot({ angle: -100, radius: 130 });
  PORTALS.push({ type: 'dungeon', id: 'eternity', name: ETERNITY_DEF.name, icon: ETERNITY_DEF.icon, lvl: ETERNITY_DEF.lvl, x: spot.x, y: spot.y, tx: spot.tx, ty: spot.ty, eternity: true });
}

export function generateEternity() {
  const d = {
    def: ETERNITY_DEF, theme: THEMES.void, W: 0, H: ETERNITY_H, tiles: new Uint8Array(1), rooms: [], isEternity: true,
    exit: null, exit2: null, spawn: null, bossSpawn: { x: 0, y: 0 }, gate: null, gateClosed: false,
    bossTriggerX: 1e9, bossRoom: null, bossSpawned: true, bossDead: false, bossEnemy: null,
    torches: [], mobSpawns: [], startTime: 0, eternityRooms: [], nextRoom: 0, depth: 1,
  };
  extendEternity(d);
  const r0 = d.eternityRooms[0];
  d.spawn = { x: r0.cx + 0.5, y: r0.cy + 0.5 };
  d.exit = { x: r0.x + 1.5, y: r0.cy + 0.5 };
  d.exit2 = { ...d.exit };
  return d;
}

// Добавить следующую комнату и коридор к подземелью вечности (мутирует d)
export function extendEternity(d) {
  const H = d.H;
  const idx0 = d.nextRoom || 0;
  const first = idx0 === 0;
  const isBoss = !first && idx0 % 4 === 0;
  const w = isBoss ? 17 : 11, h = isBoss ? 15 : 9;
  const y = Math.max(1, Math.floor(H / 2 - h / 2));
  const oldW = d.W;
  const x = first ? 1 : (oldW - 2) + 6;
  const newW = x + w + 2;
  const tiles = new Uint8Array(newW * H);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < oldW; tx++) tiles[ty * newW + tx] = d.tiles[ty * oldW + tx];
  const idx = (tx, ty) => ty * newW + tx;
  // коридор 3 ряда в центре от прошлой комнаты до новой
  if (!first) {
    const cy = Math.floor(H / 2);
    for (let tx = Math.max(0, oldW - 3); tx <= x + 1 && tx < newW; tx++) for (let ty = cy - 1; ty <= cy + 1; ty++) tiles[idx(tx, ty)] = 1;
  }
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) tiles[idx(tx, ty)] = 1;
  // стены вокруг всего пола
  const nearFloor = (tx, ty) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = tx + dx, ny = ty + dy;
      if (nx >= 0 && ny >= 0 && nx < newW && ny < H && tiles[idx(nx, ny)] === 1) return true;
    }
    return false;
  };
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < newW; tx++) if (tiles[idx(tx, ty)] === 0 && nearFloor(tx, ty)) tiles[idx(tx, ty)] = 2;
  d.W = newW; d.tiles = tiles;
  // факелы новой комнаты
  for (let tx = x + 2; tx <= x + w - 3; tx += 3) {
    if (tiles[idx(tx, y - 1)] === 2) d.torches.push({ tx, ty: y - 1 });
    if (y + h < H && tiles[idx(tx, y + h)] === 2) d.torches.push({ tx, ty: y + h });
  }
  const room = { x, y, w, h, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2), isBoss, spawned: false, idx: idx0 };
  d.eternityRooms.push(room);
  d.nextRoom = idx0 + 1;
  return room;
}

// Арена: один зал. В центре — боевая площадка (x 9..25, y 5..17) в ограде с воротами,
// снаружи — зона зрителей, торговцы со спавна и стойка «Выйти на бой».
// Тайлы: 0 — пусто, 1 — пол, 2 — стена/ограда, 3 — ворота арены (проходимы только для бойцов по телепорту).
export function generateArena() {
  const W = 35, H = 23;
  const tiles = new Uint8Array(W * H);
  const idx = (tx, ty) => ty * W + tx;
  for (let ty = 1; ty <= 21; ty++) for (let tx = 1; tx <= 33; tx++) tiles[idx(tx, ty)] = 1;
  for (let tx = 0; tx < W; tx++) { tiles[idx(tx, 0)] = 2; tiles[idx(tx, H - 1)] = 2; }
  for (let ty = 0; ty < H; ty++) { tiles[idx(0, ty)] = 2; tiles[idx(W - 1, ty)] = 2; }
  // ограда боевой площадки
  for (let ty = 4; ty <= 18; ty++) { tiles[idx(8, ty)] = 2; tiles[idx(26, ty)] = 2; }
  for (let tx = 8; tx <= 26; tx++) { tiles[idx(tx, 4)] = 2; tiles[idx(tx, 18)] = 2; }
  // ворота внизу по центру
  tiles[idx(17, 18)] = 3; tiles[idx(18, 18)] = 3;
  // факелы по стенам зала
  const torches = [];
  for (let tx = 3; tx <= 31; tx += 4) { torches.push({ tx, ty: 0 }); torches.push({ tx, ty: H - 1 }); }
  for (let ty = 3; ty <= 19; ty += 4) { torches.push({ tx: 0, ty }); torches.push({ tx: W - 1, ty }); }
  return {
    def: ARENA_DEF, theme: THEMES.bone, W, H, tiles, rooms: [], isArena: true,
    exit: { x: 2.5, y: 20.5 }, exit2: { x: 2.5, y: 20.5 }, spawn: { ...ARENA_SPAWNS.spectator },
    bossSpawn: { x: ARENA_SPAWNS.a.x, y: ARENA_SPAWNS.a.y }, gate: null, gateClosed: false,
    bossTriggerX: 1e9, bossRoom: null, bossSpawned: true, bossDead: false, bossEnemy: null,
    torches, mobSpawns: [], startTime: 0,
  };
}

function pickWeighted(list) {
  let r = Math.random(), acc = 0;
  for (const [type, w] of list) { acc += w; if (r <= acc) return type; }
  return list[list.length - 1][0];
}

// Генерация подземелья: комнаты слева направо, коридоры, последняя комната — зал босса
export function generateDungeon(def) {
  const theme = THEMES[def.theme] || THEMES.moss;
  const H = 30;
  const rooms = [];
  let x = 2, prev = null;
  for (let i = 0; i < def.rooms; i++) {
    const isBoss = i === def.rooms - 1;
    const w = isBoss ? 17 : 9 + Math.floor(Math.random() * 4); // 9..12
    const h = isBoss ? 13 : 8 + Math.floor(Math.random() * 3); // 8..10
    let y;
    if (!prev) y = Math.floor(H / 2 - h / 2);
    else y = Math.max(2, Math.min(H - h - 2, prev.y + Math.floor((Math.random() - 0.5) * 8)));
    const room = { x, y, w, h, isBoss, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2) };
    rooms.push(room);
    x += w + 4 + Math.floor(Math.random() * 3); // разрыв 4..6 под коридор
    prev = room;
  }
  const W = prev.x + prev.w + 3;
  const tiles = new Uint8Array(W * H); // 0 — пустота, 1 — пол, 2 — стена
  const idx = (tx, ty) => ty * W + tx;
  const inB = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < H;
  const carve = (tx, ty) => { if (inB(tx, ty)) tiles[idx(tx, ty)] = 1; };

  for (const r of rooms) {
    for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) carve(tx, ty);
  }

  // коридоры между соседними комнатами
  const gates = [];
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], b = rooms[i];
    const xv = a.x + a.w;              // первая свободная колонка после стены комнаты a
    const y1 = Math.min(a.cy, H - 3), y2 = Math.min(b.cy, H - 3);
    // горизонталь от комнаты a до вертикального участка
    for (let ty = y1; ty <= y1 + 1; ty++) for (let tx = a.x + a.w - 1; tx <= xv + 1; tx++) carve(tx, ty);
    // вертикальный участок
    for (let tx = xv; tx <= xv + 1; tx++) for (let ty = Math.min(y1, y2); ty <= Math.max(y1, y2) + 1; ty++) carve(tx, ty);
    // горизонталь до комнаты b
    for (let ty = y2; ty <= y2 + 1; ty++) for (let tx = xv; tx <= b.x + 1; tx++) carve(tx, ty);
    // ворота в зал босса — в колонке входа в комнату b
    if (b.isBoss) gates.push({ x: b.x, y0: y2, y1: y2 + 1 });
  }

  // стены вокруг пола
  const nearFloor = (tx, ty) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (inB(tx + dx, ty + dy) && tiles[idx(tx + dx, ty + dy)] === 1) return true;
    }
    return false;
  };
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    if (tiles[idx(tx, ty)] === 0 && nearFloor(tx, ty)) tiles[idx(tx, ty)] = 2;
  }

  // факелы на стенах комнат
  const torches = [];
  const torchSeen = new Set();
  for (const r of rooms) {
    const rows = [r.y - 1, r.y + r.h];
    for (const ty of rows) {
      for (let tx = r.x + 2; tx <= r.x + r.w - 3; tx += 3) {
        if (inB(tx, ty) && tiles[idx(tx, ty)] === 2) {
          const k = tx + ',' + ty;
          if (!torchSeen.has(k)) { torchSeen.add(k); torches.push({ tx, ty }); }
        }
      }
    }
  }

  // случайная точка на полу комнаты (с отступом от краёв)
  const floorInRoom = (r, margin = 1, avoid = null, avoidD = 0) => {
    for (let tries = 0; tries < 40; tries++) {
      const tx = r.x + margin + Math.floor(Math.random() * (r.w - margin * 2));
      const ty = r.y + margin + Math.floor(Math.random() * (r.h - margin * 2));
      if (tiles[idx(tx, ty)] !== 1) continue;
      if (avoid && Math.hypot(tx + 0.5 - avoid.x, ty + 0.5 - avoid.y) < avoidD) continue;
      return { x: tx + 0.5, y: ty + 0.5, tx, ty };
    }
    return { x: r.cx + 0.5, y: r.cy + 0.5, tx: r.cx, ty: r.cy };
  };

  const start = rooms[0];
  const exit = { x: start.cx + 0.5, y: start.cy + 0.5 };
  const spawn = { x: start.cx + 2.5, y: start.cy + 0.5 };

  const bossRoom = rooms[rooms.length - 1];
  const bossSpawn = { x: bossRoom.x + bossRoom.w - 5.5, y: bossRoom.y + bossRoom.h / 2 + 0.5 };
  const exit2 = { x: bossRoom.cx + 0.5, y: bossRoom.cy + 0.5 };

  // сундуки с ресурсами в комнатах
  const chests = [];
  const chestLoot = (tier) => {
    const pool = ['wood', 'stone', 'copper', 'fiber', 'berries', 'gel', 'bone'];
    const map = {};
    const count = 3 + tier;
    for (let i = 0; i < count; i++) {
      const id = pool[Math.floor(Math.random() * pool.length)];
      map[id] = (map[id] || 0) + 1;
    }
    return { loot: Object.entries(map).map(([id, n]) => ({ id, n })), gold: 40 * tier + Math.floor(Math.random() * 60 * tier), diamonds: tier >= 3 ? 1 + Math.floor(Math.random() * tier) : 0 };
  };
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    const spot = floorInRoom(r, 2, null, 0);
    const c = Object.assign({ x: spot.x, y: spot.y, id: 'dchest_' + i, opened: false }, chestLoot(def.tier));
    chests.push(c);
  }

  // мобы в комнатах (кроме стартовой и зала босса)
  const mobSpawns = [];
  for (let i = 1; i < rooms.length - 1; i++) {
    const r = rooms[i];
    const count = 2 + Math.floor(def.tier * 0.6) + (Math.random() < 0.5 ? 1 : 0);
    const used = [];
    for (let k = 0; k < count; k++) {
      let spot = floorInRoom(r, 1, null, 0);
      for (let t = 0; t < 8; t++) {
        const s = floorInRoom(r, 1);
        if (!used.some(u => Math.hypot(u.x - s.x, u.y - s.y) < 1.4)) { spot = s; break; }
      }
      used.push(spot);
      mobSpawns.push({ type: pickWeighted(def.mobs), x: spot.x, y: spot.y, elite: Math.random() < def.elite });
    }
  }

  return {
    def, theme, W, H, tiles, rooms,
    exit, exit2, spawn, bossSpawn,
    gate: gates[0] || null, gateClosed: false,
    bossTriggerX: bossRoom.x + 1.6,
    bossRoom, bossSpawned: false, bossDead: false, bossEnemy: null,
    torches, mobSpawns, chests,
    startTime: 0,
  };
}

// Крепость клана: фиксированная планировка с главным залом, 12 спальнями, стеной, туалетом и доской лидеров.
export function generateClanFortress(clan) {
  const W = 40, H = 28;
  const tiles = new Uint8Array(W * H);
  const idx = (tx, ty) => ty * W + tx;
  const carveFloor = (x0, y0, w, h) => {
    for (let ty = y0; ty < y0 + h; ty++) for (let tx = x0; tx < x0 + w; tx++) if (tx >= 0 && ty >= 0 && tx < W && ty < H) tiles[idx(tx, ty)] = 1;
  };
  const carveWall = (x0, y0, w, h) => {
    for (let ty = y0; ty < y0 + h; ty++) for (let tx = x0; tx < x0 + w; tx++) if (tx >= 0 && ty >= 0 && tx < W && ty < H) tiles[idx(tx, ty)] = 2;
  };
  // внешние стены
  for (let tx = 0; tx < W; tx++) { tiles[idx(tx, 0)] = 2; tiles[idx(tx, H - 1)] = 2; }
  for (let ty = 0; ty < H; ty++) { tiles[idx(0, ty)] = 2; tiles[idx(W - 1, ty)] = 2; }
  // пол внутри
  carveFloor(1, 1, W - 2, H - 2);

  // 12 спален по периметру
  const roomSpecs = [];
  // верх: 3
  for (let i = 0; i < 3; i++) roomSpecs.push({ x: 3 + i * 9, y: 2, w: 6, h: 4, side: 'top' });
  // низ: 3
  for (let i = 0; i < 3; i++) roomSpecs.push({ x: 3 + i * 9, y: H - 6, w: 6, h: 4, side: 'bottom' });
  // лево: 3
  for (let i = 0; i < 3; i++) roomSpecs.push({ x: 2, y: 7 + i * 5, w: 5, h: 4, side: 'left' });
  // право: 3
  for (let i = 0; i < 3; i++) roomSpecs.push({ x: W - 7, y: 7 + i * 5, w: 5, h: 4, side: 'right' });

  const chests = [];
  const furniture = [];
  const doors = [];
  for (let i = 0; i < roomSpecs.length; i++) {
    const r = roomSpecs[i];
    // стены вокруг комнаты
    carveWall(r.x - 1, r.y - 1, r.w + 2, 1);
    carveWall(r.x - 1, r.y + r.h, r.w + 2, 1);
    carveWall(r.x - 1, r.y, 1, r.h);
    carveWall(r.x + r.w, r.y, 1, r.h);
    // дверь в сторону центра
    let doorX, doorY;
    if (r.side === 'top') { doorX = r.x + Math.floor(r.w / 2); doorY = r.y + r.h; }
    else if (r.side === 'bottom') { doorX = r.x + Math.floor(r.w / 2); doorY = r.y - 1; }
    else if (r.side === 'left') { doorX = r.x + r.w; doorY = r.y + Math.floor(r.h / 2); }
    else { doorX = r.x - 1; doorY = r.y + Math.floor(r.h / 2); }
    if (doorX >= 0 && doorX < W && doorY >= 0 && doorY < H) doors.push({ x: doorX, y: doorY });
    // пол внутри
    carveFloor(r.x, r.y, r.w, r.h);
    const member = (clan.members || [])[i];
    if (member) {
      chests.push({ x: r.x + Math.floor(r.w / 2) + 0.5, y: r.y + Math.floor(r.h / 2) + 0.5, owner: member.name });
    }
    // мебель в спальне
    const rx = r.x, ry = r.y, rw = r.w, rh = r.h;
    // ковёр на полу — размером с комнату (тайлы пола)
    furniture.push({ type: 'carpet', x: rx + rw / 2, y: ry + rh / 2, w: rw, h: rh, color: (i % 3 === 0) ? '#7a3a2a' : (i % 3 === 1 ? '#2a4a7a' : '#3a7a4a') });
    // кровать
    furniture.push({ type: 'bed', x: rx + 1.0, y: ry + 0.5, w: 2, h: 1 });
    // тумбочка
    furniture.push({ type: 'nightstand', x: rx + 2.5 > rx + rw - 0.5 ? rx + rw - 0.5 : rx + 2.5, y: ry + 0.5, w: 1, h: 1 });

  }

  // двери спален (после всех стен)
  for (const dr of doors) tiles[idx(dr.x, dr.y)] = 1;

  // туалет (маленькое здание)
  carveWall(30, 20, 6, 5);
  carveFloor(31, 21, 4, 3);
  tiles[idx(33, 24)] = 1; // дверь туалета снизу
  // 4 средневековых унитаза (дыры в полу)
  furniture.push({ type: 'toilet', x: 31.5, y: 21.5 });
  furniture.push({ type: 'toilet', x: 33.5, y: 21.5 });
  furniture.push({ type: 'toilet', x: 31.5, y: 22.5 });
  furniture.push({ type: 'toilet', x: 33.5, y: 22.5 });

  // факелы
  const torches = [];
  for (let tx = 4; tx < W - 4; tx += 6) { torches.push({ tx, ty: 1 }); torches.push({ tx, ty: H - 2 }); }
  for (let ty = 4; ty < H - 4; ty += 6) { torches.push({ tx: 1, ty }); torches.push({ tx: W - 2, ty }); }

  const shops = [
    { shop: 'weapons', x: 12.5, y: 10.5 },
    { shop: 'armor', x: 26.5, y: 10.5 },
    { shop: 'forge', x: 19.5, y: 6.5 },
    { shop: 'general', x: 12.5, y: 17.5 },
    { shop: 'alchemy', x: 26.5, y: 17.5 },
    { shop: 'scrolls', x: 19.5, y: 17.5 },
  ];

  const board = { x: 19.5, y: 12.5 };
  // верстак и чаровальня в центральном зале
  furniture.push({ type: 'workbench', x: 16.5, y: 12.5, w: 1.2, h: 0.8 });
  furniture.push({ type: 'enchanter', x: 22.5, y: 12.5, w: 1.2, h: 0.8 });

  return {
    def: { id: 'clanfortress_' + clan.id, name: 'Крепость клана ' + clan.name, lvl: 'Клан', icon: '🏰', boss: null },
    theme: THEMES.bone,
    W, H, tiles, rooms: [], isClanFortress: true, clanId: clan.id,
    exit: { x: 10.5, y: Math.floor(H / 2) + 0.5 },
    exit2: { x: 10.5, y: Math.floor(H / 2) + 0.5 },
    spawn: { x: 10.5, y: Math.floor(H / 2) + 0.5 },
    bossSpawn: { x: 0, y: 0 }, gate: null, gateClosed: false,
    bossTriggerX: 1e9, bossRoom: null, bossSpawned: true, bossDead: true, bossEnemy: null,
    torches, mobSpawns: [], startTime: 0,
    shops, chests, board, furniture, clan,
    workbench: { x: 16.5, y: 12.5 },
    enchanter: { x: 22.5, y: 12.5 },
  };
}
