// Кланы. Хранятся в localStorage этого браузера (общий реестр для всех аккаунтов).
// Позже реестр можно перенести на сервер, функции останутся те же.

const CLANS_KEY = 'bb_clans_v1';

function read() {
  try {
    const raw = localStorage.getItem(CLANS_KEY);
    const data = raw ? JSON.parse(raw) : null;
    return data && Array.isArray(data.clans) ? data : { nextId: 1, clans: [] };
  } catch {
    return { nextId: 1, clans: [] };
  }
}

function write(data) {
  localStorage.setItem(CLANS_KEY, JSON.stringify(data));
}

export function loadClans() {
  return read().clans;
}

export function clanLevel(treasury) {
  return Math.min(10, 1 + Math.floor(Math.sqrt(Math.max(0, treasury || 0) / 250)));
}

export function clanPerks(clan) {
  const lvl = clan ? clanLevel(clan.treasury) : 0;
  return { level: lvl, xp: 1 + 0.02 * lvl, gold: 1 + 0.01 * lvl };
}

export function clanOf(playerName) {
  if (!playerName) return null;
  const low = playerName.toLowerCase();
  return read().clans.find(c => c.members.some(m => m.name.toLowerCase() === low)) || null;
}

export function normalizeTag(tag) {
  return String(tag || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function validateClan(name, tag) {
  name = String(name || '').trim();
  tag = normalizeTag(tag);
  if (name.length < 3 || name.length > 20) return 'Название клана: от 3 до 20 символов.';
  if (!/^[A-Za-zА-Яа-яЁё0-9 _-]+$/.test(name)) return 'Название: буквы, цифры, пробел, _ и -.';
  if (!/^[A-Za-zА-Яа-яЁё0-9]{2,5}$/.test(tag)) return 'Тег клана: от 2 до 5 букв или цифр.';
  return '';
}

export function createClan({ name, tag, leader }) {
  const err = validateClan(name, tag);
  if (err) return { ok: false, msg: err };
  const data = read();
  if (clanOf(leader)) return { ok: false, msg: 'Вы уже состоите в клане.' };
  name = name.trim();
  tag = normalizeTag(tag);
  if (data.clans.some(c => c.name.toLowerCase() === name.toLowerCase())) return { ok: false, msg: 'Клан с таким названием уже есть.' };
  if (data.clans.some(c => c.tag === tag)) return { ok: false, msg: 'Такой тег уже занят.' };
  if (data.clans.length >= 30) return { ok: false, msg: 'Слишком много кланов в этом браузере.' };
  const clan = {
    id: data.nextId++, name, tag, leader,
    members: [{ name: leader, role: 'leader', joined: Date.now() }],
    treasury: 0, created: Date.now(),
  };
  data.clans.push(clan);
  write(data);
  return { ok: true, msg: `Клан «${name}» [${tag}] создан!`, clan };
}

export function joinClan(clanId, playerName) {
  const data = read();
  const clan = data.clans.find(c => c.id === clanId);
  if (!clan) return { ok: false, msg: 'Клан не найден.' };
  const cur = clanOf(playerName);
  if (cur) return { ok: false, msg: `Вы уже в клане «${cur.name}».` };
  if (clan.members.length >= 12) return { ok: false, msg: 'В клане уже 12 участников.' };
  clan.members.push({ name: playerName, role: 'member', joined: Date.now() });
  write(data);
  return { ok: true, msg: `Вы вступили в клан «${clan.name}» [${clan.tag}].` };
}

export function leaveClan(playerName) {
  const data = read();
  const low = playerName.toLowerCase();
  const clan = data.clans.find(c => c.members.some(m => m.name.toLowerCase() === low));
  if (!clan) return { ok: false, msg: 'Вы не состоите в клане.' };
  if (clan.leader.toLowerCase() === low) {
    if (clan.members.length > 1) {
      return { ok: false, msg: 'Вы лидер. Сначала передайте клан или распустите его.' };
    }
    data.clans = data.clans.filter(c => c.id !== clan.id);
    write(data);
    return { ok: true, msg: `Клан «${clan.name}» распущен.` };
  }
  clan.members = clan.members.filter(m => m.name.toLowerCase() !== low);
  write(data);
  return { ok: true, msg: `Вы покинули клан «${clan.name}».` };
}

export function donateToClan(playerName, amount) {
  const data = read();
  const low = playerName.toLowerCase();
  const clan = data.clans.find(c => c.members.some(m => m.name.toLowerCase() === low));
  if (!clan) return { ok: false, msg: 'Вы не состоите в клане.' };
  amount = Math.floor(+amount);
  if (!(amount > 0)) return { ok: false, msg: 'Введите сумму больше нуля.' };
  const before = clanLevel(clan.treasury);
  clan.treasury += amount;
  write(data);
  const after = clanLevel(clan.treasury);
  return { ok: true, msg: after > before ? `В казну: ${amount} 🪙. Уровень клана вырос до ${after}!` : `В казну: ${amount} 🪙.`, amount };
}

export function kickMember(playerName, targetName) {
  const data = read();
  const low = playerName.toLowerCase();
  const clan = data.clans.find(c => c.leader.toLowerCase() === low);
  if (!clan) return { ok: false, msg: 'Исключать может только лидер клана.' };
  if (targetName.toLowerCase() === low) return { ok: false, msg: 'Нельзя исключить себя.' };
  const before = clan.members.length;
  clan.members = clan.members.filter(m => m.name.toLowerCase() !== targetName.toLowerCase());
  if (clan.members.length === before) return { ok: false, msg: 'Такого участника нет.' };
  write(data);
  return { ok: true, msg: `Участник ${targetName} исключён.` };
}

export function disbandClan(playerName) {
  const data = read();
  const low = playerName.toLowerCase();
  const clan = data.clans.find(c => c.leader.toLowerCase() === low);
  if (!clan) return { ok: false, msg: 'Распустить клан может только лидер.' };
  data.clans = data.clans.filter(c => c.id !== clan.id);
  write(data);
  return { ok: true, msg: `Клан «${clan.name}» распущен.` };
}

export function transferLeader(playerName, targetName) {
  const data = read();
  const low = playerName.toLowerCase();
  const clan = data.clans.find(c => c.leader.toLowerCase() === low);
  if (!clan) return { ok: false, msg: 'Передать клан может только лидер.' };
  const m = clan.members.find(x => x.name.toLowerCase() === String(targetName).toLowerCase());
  if (!m || m.name.toLowerCase() === low) return { ok: false, msg: 'Такого участника нет.' };
  clan.members.forEach(x => { if (x.name.toLowerCase() === low) x.role = 'member'; });
  m.role = 'leader';
  clan.leader = m.name;
  write(data);
  return { ok: true, msg: `Новый лидер клана: ${m.name}.` };
}
