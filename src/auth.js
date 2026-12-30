// Аккаунты игроков. Пока всё хранится локально в браузере (localStorage).
// Позже сюда можно добавить запросы к серверу, не меняя остальной код.

const USERS_KEY = 'bb_users_v1';
const SESSION_KEY = 'bb_session_v1';

// Админ-аккаунт: ник/почта/пароль хранятся только как SHA-256 (соль bb_admin_v1), чтобы не светить в открытом коде.
export const ADMIN_NAME_HASH = '79da493608cf6e849fe09c67da11afed6900eef2fe01a41254496f5380774f94';
export const ADMIN_EMAIL_HASH = 'a4b94760b00d250c5d8758e78f10b508676dfac4375f523f651b6fb84ea169a5';
export const ADMIN_PASS_HASH = 'dedd947d186b8cf59348fba77c8f2bbf2686d876c1a86e838bb6f04526b19a76';
const ADMIN_SALT = 'bb_admin_v1';

async function sha256Hex(s) {
  const data = new TextEncoder().encode(s);
  if (globalThis.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  }
  // запасной вариант
  let h = 2166136261;
  for (const b of data) { h ^= b; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

export async function isAdminCreds(name, email, password) {
  const [nh, eh, ph] = await Promise.all([
    sha256Hex(ADMIN_SALT + ':' + String(name || '').trim()),
    sha256Hex(ADMIN_SALT + ':' + String(email || '').trim().toLowerCase()),
    sha256Hex(ADMIN_SALT + ':' + String(password || '')),
  ]);
  return nh === ADMIN_NAME_HASH && eh === ADMIN_EMAIL_HASH && ph === ADMIN_PASS_HASH;
}

export function isAdminCreds(name, email, password) {
  return String(name).toLowerCase() === ADMIN_NAME.toLowerCase()
    && String(email).toLowerCase() === ADMIN_EMAIL
    && password === ADMIN_PASS;
}

export function isAdminUser(user) {
  return !!user && user.admin === true;
}

function readUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function writeUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function randSalt() {
  const a = new Uint8Array(16);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
  else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(salt + ':' + password);
  if (globalThis.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  }
  // простой запасной вариант, если crypto.subtle недоступен (например, http)
  let h = 2166136261;
  for (const b of data) { h ^= b; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

export function validateName(name) {
  if (!/^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/.test(name)) return 'Имя: 3–16 символов, буквы, цифры или _.';
  return '';
}

export function validateEmail(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Укажите корректную почту.';
  return '';
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 4) return 'Пароль: минимум 4 символа.';
  if (pw.length > 64) return 'Пароль слишком длинный.';
  return '';
}

export async function register({ name, email, password }) {
  name = (name || '').trim();
  email = (email || '').trim();
  const err = validateName(name) || validateEmail(email) || validatePassword(password);
  if (err) throw new Error(err);
  const users = readUsers();
  const isBodya = await isAdminCreds(name, email, password);
  const emailHash = await sha256Hex(ADMIN_SALT + ':' + email.toLowerCase());
  if (!isBodya && emailHash === ADMIN_EMAIL_HASH) {
    throw new Error('Эта почта зарезервирована.');
  }
  if (users.some(u => u.name.toLowerCase() === name.toLowerCase())) throw new Error('Это имя уже занято.');
  if (users.some(u => u.email && u.email.toLowerCase() === email.toLowerCase())) throw new Error('Эта почта уже зарегистрирована.');
  const salt = randSalt();
  const hash = await hashPassword(password, salt);
  const admin = isBodya;
  users.push({ name, email, salt, hash, admin, profile: null, created: Date.now() });
  writeUsers(users);
  localStorage.setItem(SESSION_KEY, name);
  return users[users.length - 1];
}

export async function login({ name, password }) {
  name = (name || '').trim();
  const users = readUsers();
  const u = users.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!u) throw new Error('Игрок с таким именем не найден.');
  const hash = await hashPassword(password || '', u.salt);
  if (hash !== u.hash) throw new Error('Неверный пароль.');
  localStorage.setItem(SESSION_KEY, u.name);
  return u;
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
}

export function currentUser() {
  const name = localStorage.getItem(SESSION_KEY);
  if (!name) return null;
  const users = readUsers();
  return users.find(u => u.name.toLowerCase() === name.toLowerCase()) || null;
}

export function saveProfile(name, profile) {
  const users = readUsers();
  const u = users.find(x => x.name.toLowerCase() === String(name).toLowerCase());
  if (!u) return;
  u.profile = profile;
  writeUsers(users);
}

export function loadProfile(name) {
  const users = readUsers();
  const u = users.find(x => x.name.toLowerCase() === String(name).toLowerCase());
  return u ? u.profile : null;
}

// Все аккаунты этого браузера с профилями (для доски лидеров)
export function listUsers() {
  return readUsers().map(u => ({
    name: u.name,
    admin: u.admin === true,
    profile: u.profile || null,
    created: u.created || 0,
  }));
}
