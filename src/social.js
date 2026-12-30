// Кланы. Реестр хранится в Firebase (общий для всех устройств) и кэшируется локально.
// Функции синхронные: работают с кэшем; запись уходит на сервер в фоне.

import * as Net from './net.js';
import { tileAt, objectAt } from './world.js';

const CLANS_KEY = 'bb_clans_v1';

let _cache = { nextId: 1, clans: [] };

function readLocal() {
  try {
    const raw = localStorage.getItem(CLANS_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && Array.isArray(data.clans)) return { nextId: data.nextId || 1, clans: data.clans };
  } catch {}
  return null;
}

// начальный кэш из localStorage (для офлайна и старых данных)
const _init = readLocal();
if (_init) _cache = _init;

function read() { return _cache; }

function write(data) {
  _cache = data && Array.isArray(data.clans) ? data : { nextId: 1, clans: [] };
  try { localStorage.setItem(CLANS_KEY, JSON.stringify(_cache)); } catch {}
  try { Net.saveClansRemote(_cache).catch(() => {}); } catch {}
}

export async function ensureClansLoaded() {
  try {
    const remote = await Net.loadClansRemote();
    if (remote) {
      _cache = { nextId: remote.nextId || 1, clans: remote.clans || [] };
      try { localStorage.setItem(CLANS_KEY, JSON.stringify(_cache)); } catch {}
    } else if (_cache.clans && _cache.clans.length) {
      // на сервере нет данных — выгружаем локальные (миграция)
      await Net.saveClansRemote(_cache).catch(() => {});
    }
  } catch {}
  return _cache;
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
  if (data.clans.length >= 30) return { ok: false, msg: 'Слишком много кланов.' };
  const clan = {
    id: data.nextId++, name, tag, leader,
    members: [{ name: leader, role: 'leader', joined: Date.now() }],
    treasury: 0, created: Date.now(),
    fortress: null,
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

export async function placeClanFortress(leaderName, x, y) {
  const data = read();
  const low = String(leaderName || '').toLowerCase();
  const clan = data.clans.find(c => c.leader.toLowerCase() === low);
  if (!clan) return { ok: false, msg: 'Крепость может поставить только глава клана.' };
  if (clan.fortress) return { ok: false, msg: 'У вашего клана уже есть крепость.' };
  // проверка места
  const d = Math.hypot(x, y);
  if (d < 40) return { ok: false, msg: 'Поставьте крепость подальше от спавна (более 40 блоков).' };
  // не на воде и не на объектах
  const tx = Math.floor(x), ty = Math.floor(y);
  if (tileAt(tx, ty) === 3) return { ok: false, msg: 'Здесь вода — выберите сушу.' };
  if (objectAt(tx, ty) !== 0) return { ok: false, msg: 'Здесь есть объект — выберите свободное место.' };
  // не слишком близко к другой крепости
  for (const c of data.clans) {
    if (c.fortress) {
      const dd = Math.hypot(c.fortress.x - x, c.fortress.y - y);
      if (dd < 25) return { ok: false, msg: 'Слишком близко к крепости другого клана.' };
    }
  }
  clan.fortress = { x: +x, y: +y, placedAt: Date.now() };
  // обновляем кэш
  _cache = data;
  try { localStorage.setItem(CLANS_KEY, JSON.stringify(_cache)); } catch {}
  // надёжно сохраняем в Firebase до ответа
  const saved = await Net.saveClansRemote(_cache);
  if (!saved) return { ok: false, msg: 'Не удалось сохранить крепость в Firebase. Проверьте интернет и попробуйте снова.' };
  return { ok: true, msg: `Крепость клана «${clan.name}» основана!`, clan };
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