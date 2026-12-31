// Ранги игроков по месту в топе. Цвет ранга — для ника в мире, чате и HUD.
export const RANKS = [
  { name: 'Платина', color: '#d9e6f2' },
  { name: 'Алмаз', color: '#6fe8ff' },
  { name: 'Золото', color: '#ffd54a' },
  { name: 'Серебро', color: '#c9d1db' },
  { name: 'Железо', color: '#9aa0ae' },
  { name: 'Медь', color: '#c9804a' },
  { name: 'Камень', color: '#8b8574' },
];
const LIMITS = [3, 6, 9, 12, 15, 18];

export function rankByPlace(place) {
  let k = 0;
  while (k < LIMITS.length && place >= LIMITS[k]) k++;
  return RANKS[k];
}

let rankMap = {};

// users: [{ name, profile }] — как отдаёт список игроков
export function setRankUsers(users) {
  const list = (users || []).filter(u => u && u.profile && u.name && String(u.name).toLowerCase() !== 'undefined' && !u.banned).map(u => {
    const p = u.profile;
    const level = Math.min(100, Math.max(1, Math.floor(+p.level || 1)));
    return { name: String(u.name || '').toLowerCase(), level, xp: (p.stats && p.stats.xpTotal) || 0 };
  }).filter(u => u.level <= 100).sort((a, b) => b.level - a.level || b.xp - a.xp).slice(0, 20);
  const map = {};
  list.forEach((u, i) => { if (u.name) map[u.name] = rankByPlace(i); });
  rankMap = map;
}

export function rankOf(name) {
  return rankMap[String(name || '').toLowerCase()] || null;
}
export function rankColor(name) {
  const r = rankOf(name);
  return r ? r.color : null;
}
