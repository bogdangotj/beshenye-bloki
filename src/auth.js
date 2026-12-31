import * as Net from './net.js';

const SESSION_KEY = 'bb_session_v1';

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
  const user = await Net.registerUser({ name, email, password });
  if (user.pendingVerification) return { name: user.name, email: user.email, admin: user.admin, profile: user.profile, pendingVerification: true };
  localStorage.setItem(SESSION_KEY, user.name);
  try { sessionStorage.setItem('bb_pw_v1', password); } catch (e) {}
  try { Net.setSessionPassword(password); } catch (e) {}
  return { name: user.name, email: user.email, admin: user.admin, profile: user.profile };
}

export async function login({ name, password }) {
  name = (name || '').trim();
  const user = await Net.loginUser({ name, password });
  localStorage.setItem(SESSION_KEY, user.name);
  try { sessionStorage.setItem('bb_pw_v1', password); } catch (e) {}
  try { Net.setSessionPassword(password); } catch (e) {}
  return { name: user.name, email: user.email, admin: user.admin, profile: user.profile };
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
  try { sessionStorage.removeItem('bb_pw_v1'); } catch (e) {}
  try { Net.setSessionPassword(null); } catch (e) {}
}

export function currentUser() {
  const name = localStorage.getItem(SESSION_KEY);
  if (!name) return null;
  return { name, admin: false, profile: null };
}

export async function getUser(name) {
  return await Net.getUserRemote(name);
}

export async function loadProfile(name) {
  return await Net.loadProfileRemote(name);
}

export async function saveProfile(name, profile) {
  await Net.saveProfileRemote(name, profile);
}

export async function listUsers() {
  const users = await Net.listUsersRemote();
  return users.map(u => ({ name: u.name, admin: u.admin, banned: u.banned === true, profile: u.profile, created: u.created || 0 }));
}