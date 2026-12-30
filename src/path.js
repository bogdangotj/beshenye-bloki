// Поиск пути A* по сетке блоков (для умного ИИ врагов)

const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

const key = (x, y) => x * 100000 + y;

// blocked(tx, ty) -> true, если клетка занята (стена, вода, дерево...)
// Возвращает массив точек {x, y} (центры клеток) от следующей клетки после старта до цели.
// null — путь не найден.
export function findPath(blocked, sx, sy, gx, gy, maxNodes = 600) {
  if (sx === gx && sy === gy) return [];
  const H = (x, y) => {
    const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
    return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
  };
  const open = [{ x: sx, y: sy, g: 0, f: H(sx, sy), parent: null }];
  const best = new Map([[key(sx, sy), 0]]);
  const closed = new Set();
  let nodes = 0;

  while (open.length && nodes < maxNodes) {
    // берём узел с минимальной оценкой f (открытый список маленький, линейный поиск быстрый)
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.x, cur.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    nodes++;

    if (cur.x === gx && cur.y === gy) {
      const path = [];
      let n = cur;
      while (n && !(n.x === sx && n.y === sy)) {
        path.push({ x: n.x + 0.5, y: n.y + 0.5 });
        n = n.parent;
      }
      return path.reverse();
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      const isGoal = nx === gx && ny === gy;
      if (!isGoal && blocked(nx, ny)) continue;
      // не срезаем углы по диагонали
      if (dx && dy && (blocked(cur.x + dx, cur.y) || blocked(cur.x, cur.y + dy))) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const g = cur.g + (dx && dy ? 1.4142 : 1);
      const prev = best.get(nk);
      if (prev !== undefined && prev <= g) continue;
      best.set(nk, g);
      open.push({ x: nx, y: ny, g, f: g + H(nx, ny), parent: cur });
    }
  }
  return null;
}
