import { ITEMS, ENEMIES, SHOPS, BOARDS, MARKET, FISTS, UPGRADES, FORGE_RECIPES, WORKBENCH_RECIPES, ENCHANTMENTS, PETS, upgradeCost, T, O } from './data.js';
import { PORTALS, THEMES } from './dungeons.js';
import { tileAt, objectAt } from './world.js';
import { clanLevel, clanPerks } from './social.js';
import { CURRENT_PATCH } from './patches.js';
import { rankColor, rankByPlace, setRankUsers } from './ranks.js';
import * as Net from './net.js';
export default class UI {
  constructor(game) {
    this.g = game;
    this.$ = (id) => document.getElementById(id);
    this.toastT = null;
    this._cache = {};
    this.infoView = 'patch';
    this.news = [];
    this.infoTab = 'players';
    this.adminMsg = '';
    this._chatMsgs = [];
    this._chatExtra = [];
    this.mapZoom = 1;
    this.wbSlots = [null, null, null];
    this.enchSlots = [null, null];
    this.spectate = null;
    this.selectedInvSlot = -1;
    this._dragSlot = -1;
    this.bind();
  }

  bind() {
    // кнопки HUD
    this.$('btnInv').addEventListener('click', () => this.toggleInventory());
    this.$('btnMap').addEventListener('click', () => this.toggleMap());
    const mtp = this.$('mapTpBtn'); if (mtp) mtp.addEventListener('click', () => { const g = this.g; g.teleportSpawn(); this.closeModal('map'); });
    this.$('btnClan').addEventListener('click', () => this.toggleClan());
    const bc = this.$('btnChat'); if (bc) bc.addEventListener('click', () => this.toggleChat());
    const ba = this.$('btnAdmin');
    if (ba) ba.addEventListener('click', () => this.toggleAdmin());
    this.$('btnLogout').addEventListener('click', () => this.g.hooks.onLogout && this.g.hooks.onLogout());
    const hudName = this.$('hudName');
    if (hudName) hudName.addEventListener('click', () => this.toggleSettings());
    hudName && (hudName.style.cursor = 'pointer');
    const qs = this.$('quickS'), ql = this.$('quickL'), qf = this.$('quickF');
    if (qs) qs.addEventListener('click', () => this.g.useQuick('q'));
    if (ql) ql.addEventListener('click', () => this.g.useQuick('r'));
    if (qf) qf.addEventListener('click', () => this.g.useQuick('f'));
    // закрытие модалок по клику на фон и по data-close
    for (const id of ['invModal', 'shopModal', 'mapModal', 'clanModal', 'infoModal', 'adminModal', 'marketModal', 'chestModal', 'sellModal', 'workbenchModal', 'enchantModal', 'settingsModal']) {
      const m = this.$(id);
      if (!m) continue;
      m.addEventListener('click', (e) => {
        if (e.target === m || e.target.hasAttribute('data-close')) this.closeModal(id.replace('Modal', ''));
      });
    }
    // клавиатура
    window.addEventListener('keydown', (e) => this.onKey(e));
    try { this.applySettings(); } catch (e) {}
    // инвентарь
    this.$('invGrid').addEventListener('click', (e) => this.onInvClick(e));
    const ig = this.$('invGrid');
    ig.addEventListener('dragstart', (e) => { const c = e.target.closest('.inv-cell'); if (c && !c.classList.contains('empty')) { this._dragSlot = +c.dataset.i; e.dataTransfer.effectAllowed = 'move'; } else e.preventDefault(); });
    ig.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
    ig.addEventListener('drop', (e) => {
      e.preventDefault();
      const c = e.target.closest('.inv-cell'); if (!c) return;
      const to = +c.dataset.i;
      const from = this._dragSlot;
      if (from < 0 || from === to) return;
      const g = this.g, p = g.p;
      if (from >= p.inv.length) { this._dragSlot = -1; return; }
      const item = p.inv[from];
      if (to < p.inv.length) {
        // обмен местами
        p.inv[from] = p.inv[to];
        p.inv[to] = item;
      } else {
        // перенос в конец
        p.inv.splice(from, 1);
        p.inv.push(item);
      }
      this._dragSlot = -1;
      this.renderInventory();
    });
    ig.addEventListener('dragend', () => { this._dragSlot = -1; });
    // магазин
    this.$('shopGrid').addEventListener('click', (e) => this.onShopClick(e));
    const sc = this.$('sellConfirm'); if (sc) sc.addEventListener('click', () => this.confirmSell());
    const sq = this.$('sellQty'); if (sq) sq.addEventListener('keydown', (e) => { if (e.key === 'Enter') { this.confirmSell(); e.preventDefault(); } });
    // карта
    this.$('mapCanvas').addEventListener('click', (e) => this.onMapClick(e));
    const zi = this.$('mapZoomIn'), zo = this.$('mapZoomOut');
    if (zi) zi.addEventListener('click', () => { this.mapZoom = Math.min(3, Math.round((this.mapZoom + 0.5) * 10) / 10); this.drawMap(); });
    if (zo) zo.addEventListener('click', () => { this.mapZoom = Math.max(1, Math.round((this.mapZoom - 0.5) * 10) / 10); this.drawMap(); });
    // панель слежки (админ)
    const sp = this.$('spectate');
    if (sp) sp.addEventListener('click', (e) => this.onSpectateClick(e));
    // клан
    this.$('clanBody').addEventListener('click', (e) => this.onClanClick(e));
    // инфо
    this.$('infoBody').addEventListener('click', (e) => this.onInfoClick(e));
    // админ
    this.$('adminBody').addEventListener('click', (e) => this.onAdminClick(e));
    // рынок
    const mb = this.$('marketBody'); if (mb) mb.addEventListener('click', (e) => this.onMarketClick(e));
    // чат
    const ci = this.$('chatInput');
    if (ci) ci.addEventListener('keydown', (e) => { if (e.key === 'Enter') { this.sendChat(); e.preventDefault(); } });
    const cc = document.querySelector('[data-close-chat]');
    if (cc) cc.addEventListener('click', () => this.toggleChat(false));
  }

  onKey(e) {
    const t = e.target || document.activeElement;
    const ae = document.activeElement;
    const typing = !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) || !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
    // Не перехватываем горячие клавиши, пока печатаем в поле ввода
    if (typing && e.code !== 'Escape') return;
    const g = this.g;
    if (e.code === 'KeyI') { this.toggleInventory(); e.preventDefault(); }
    else if (e.code === 'KeyM') { this.toggleMap(); e.preventDefault(); }
    else if (e.code === 'KeyK') { this.toggleClan(); e.preventDefault(); }
    else if (e.code === 'KeyT') { this.toggleChat(); e.preventDefault(); }
    else if (e.code === 'Backquote' && g.p && g.p.admin) { this.toggleAdmin(); e.preventDefault(); }
    else if (e.code === 'KeyE') {
      const n = g.near;
      if (n) {
        if (n.type === 'shop') this.openShop(n.id);
        else if (n.type === 'market') this.openMarket(+String(n.id).replace('stall', ''));
        else if (n.type === 'dungeon') g.enterDungeon(n.id);
        else if (n.type === 'clanfortress') g.enterClanFortress(n.id);
        else if (n.type === 'chest') { this.openChest(n.id); }
        else if (n.type === 'dchest') { g.openDungeonChest(n.id); }
        else if (n.type === 'workbench') { this.openWorkbench(); }
        else if (n.type === 'enchant') { this.openEnchant(); }
        else if (n.type === 'board' && n.id === 'clanleaders') { this.openClanLeaders(); }
        else if (n.type === 'board') this.openInfo(n.id === 'patch' ? 'patch' : (n.id === 'news' ? 'news' : 'leaders'));
        else if (n.type === 'arenaFight') g.arenaToggleQueue();
        else if (n.type === 'exit') g.leaveDungeon();
      }
      else if (g.canFish && g.canFish()) g.startFishing();
    } else if (e.code === 'KeyQ') { g.useQuick('q'); }
    else if (e.code === 'KeyR') { g.useQuick('r'); }
    else if (e.code === 'KeyF') { g.useQuick('f'); }
    else if (e.code === 'Escape') {
      this.closeModal('inv'); this.closeModal('shop'); this.closeModal('map'); this.closeModal('clan'); this.closeModal('info'); this.closeModal('admin'); this.closeModal('market'); this.closeModal('chest'); this.closeModal('sell'); this.closeModal('workbench'); this.closeModal('enchant'); this.toggleChat(false);
    }
  }

  toggleSettings() {
    const m = this.$('settingsModal');
    if (!m) return;
    if (m.hidden) { this.openModal('settings'); this.renderSettings(); }
    else this.closeModal('settings');
  }
  _settings() { const g = this.g; if (!g.p.settings) g.p.settings = { labels: true, graphics: 'high' }; return g.p.settings; }
  renderSettings() {
    const g = this.g, body = this.$('settingsBody'); if (!body) return;
    const s = this._settings();
    const p = g.p;
    const last = p.nameChangedAt || 0;
    const canRename = (Date.now() - last) >= 7 * 24 * 60 * 60 * 1000;
    const today = new Date().toISOString().slice(0, 10);
    const claimed = p.dailyLast === today;
    let html = '';
    // ежедневная награда
    html += '<div class="set-block"><b>Ежедневная награда</b><div class="empty-note">50 🪙 и 1 💎 раз в день.</div>';
    html += `<button class="btn small primary" data-act="daily-claim" ${claimed ? 'disabled' : ''}>${claimed ? 'Получено сегодня' : 'Забрать'}</button></div>`;
    // ник
    html += '<div class="set-block"><b>Сменить ник</b>';
    html += `<div class="empty-note">Не чаще раза в неделю.${!canRename ? ' Следующая смена доступна через ' + Math.ceil((7*24*60*60*1000 - (Date.now()-last))/(24*60*60*1000)) + ' дн.' : ''}</div>`;
    html += `<input id="setName" maxlength="16" placeholder="Новый ник" value="" style="width:100%;padding:6px;margin:6px 0" ${canRename ? '' : 'disabled'}>`;
    html += `<button class="btn small primary" data-act="rename" ${canRename ? '' : 'disabled'}>Сменить</button></div>`;
    // надписи
    html += '<div class="set-block"><b>Надписи (I, Q, R…)</b>';
    html += `<label><input type="checkbox" data-act="toggle-labels" ${s.labels ? 'checked' : ''}> Показывать</label></div>`;
    // графика
    html += '<div class="set-block"><b>Графика</b>';
    html += `<select data-act="graphics" style="padding:6px"><option value="high" ${s.graphics==='high'?'selected':''}>Высокая</option><option value="low" ${s.graphics==='low'?'selected':''}>Низкая</option></select>`;
    html += '<div class="empty-note">Низкая отключает эффекты и не рисует объекты за экраном.</div></div>';
    // выход
    html += '<div class="set-block"><button class="btn ghost" data-act="logout">Выйти</button></div>';
    body.innerHTML = html;
    this.applySettings();
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'daily-claim') { this.claimDaily(); this.renderSettings(); }
      else if (act === 'rename') { this.renameNick(); }
      else if (act === 'logout') { this.g.hooks.onLogout && this.g.hooks.onLogout(); }
    };
    const cb = body.querySelector('[data-act="toggle-labels"]');
    if (cb) cb.addEventListener('change', (e) => { s.labels = e.target.checked; g.p.settings = s; this.applySettings(); g.save(); });
    const sel = body.querySelector('[data-act="graphics"]');
    if (sel) sel.addEventListener('change', (e) => { s.graphics = e.target.value; g.p.settings = s; g.lowGraphics = (s.graphics === 'low'); this.applySettings(); g.save(); });
  }
  applySettings() {
    const s = this._settings();
    document.body.classList.toggle('hide-labels', !s.labels);
    this.g.lowGraphics = (s.graphics === 'low');
  }
  claimDaily() {
    const g = this.g, p = g.p;
    const today = new Date().toISOString().slice(0, 10);
    if (p.dailyLast === today) { this.toast('Награда уже получена сегодня.', 'info'); return; }
    p.dailyLast = today;
    p.gold = (p.gold || 0) + 50;
    p.diamonds = (p.diamonds || 0) + 1;
    g.save();
    this.toast('Ежедневная награда: 50 🪙 и 1 💎', 'good');
    this.updateHud(g.getHud());
  }
  async renameNick() {
    const g = this.g, p = g.p;
    const input = this.$('setName');
    const newName = (input ? input.value : '').trim();
    const err = (window.validateName ? window.validateName(newName) : '') || '';
    // basic validation
    if (!/^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/.test(newName)) { this.toast('Имя: 3–16 символов, буквы, цифры или _.', 'warn'); return; }
    if (newName.toLowerCase() === (p.name || '').toLowerCase()) { this.toast('Это твой текущий ник.', 'info'); return; }
    const last = p.nameChangedAt || 0;
    if (Date.now() - last < 7*24*60*60*1000) { this.toast('Смена ника раз в неделю.', 'warn'); return; }
    try {
      await Net.renameUser(p.name, newName);
      p.name = newName;
      p.nameChangedAt = Date.now();
      g.save();
      // update session
      try { localStorage.setItem('bb_session_v1', newName); } catch (e) {}
      this.toast('Ник изменён. Перезагрузка…', 'good');
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      this.toast(e.message || 'Не удалось сменить ник.', 'warn');
    }
  }
  openSettings() {
    if (!this.isModalOpen('settings')) { this.openModal('settings'); this.renderSettings(); }
  }
  updateHud(h) {
    this.$('hudLvl').textContent = 'Ур. ' + h.lvl;
    this.$('hudName').textContent = h.name + (h.admin ? ' 👑' : '');
    this.$('hudName').style.color = h.nameColor || '';
    this.$('hudHpText').textContent = Math.ceil(h.hp) + ' / ' + h.maxHp;
    this.$('hudHpFill').style.width = Math.max(0, Math.min(100, h.hp / h.maxHp * 100)) + '%';
    this.$('hudXpText').textContent = h.xp + ' / ' + h.need;
    this.$('hudXpFill').style.width = Math.max(0, Math.min(100, h.xp / h.need * 100)) + '%';
    this.$('hudGold').textContent = h.gold;
    this.$('hudDia').textContent = h.diamonds;
    this.$('hudZone').textContent = h.zone;
    this.$('hudCoords').textContent = h.coords.x.toFixed(1) + ', ' + h.coords.y.toFixed(1);
    this.$('hudHint').textContent = h.hint || '';
    // быстрые слоты Q/R: еда, зелье или смена оружия
    const g = this.g;
    for (const [slot, idB, idIc, idBtn] of [['q', 'qS', 'qSIc', 'quickS'], ['r', 'qL', 'qRIc', 'quickL'], ['f', 'qF', 'qFIc', 'quickF']]) {
      const v = g.getQuick ? g.getQuick(slot) : null;
      const b = this.$(idB), ic = this.$(idIc), btn = this.$(idBtn);
      if (!b) continue;
      if (v === 'switch') {
        if (ic) ic.textContent = '🔄';
        b.textContent = '';
        if (btn) btn.title = 'Смена оружия (' + slot.toUpperCase() + ')';
      } else if (v && ITEMS[v]) {
        if (ic) ic.textContent = ITEMS[v].icon;
        b.textContent = g.countItem(v);
        if (btn) btn.title = ITEMS[v].name + ' (' + slot.toUpperCase() + ')';
      } else {
        if (ic) ic.textContent = '➖';
        b.textContent = '';
        if (btn) btn.title = 'Слот пуст (' + slot.toUpperCase() + ') — назначь в инвентаре';
      }
    }
    // админ-кнопка
    const ba = this.$('btnAdmin');
    if (ba) ba.hidden = !h.admin;
    // босс-полоса HP рисуется на canvas; ничего
    // модалки не перерисовываем каждый кадр — иначе ломаются перетаскивание, ввод и клики
  }

  toast(text, kind) {
    const el = this.$('toasts');
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || 'info');
    t.textContent = text;
    el.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, 3200);
  }

  showDeath(loss) {
    const d = this.$('death');
    this.$('deathText').textContent = `Вы погибли. Потеряно золота: ${loss}. Возрождение...`;
    d.hidden = false;
    setTimeout(() => { d.hidden = true; }, 2400);
  }

  isModalOpen(name) { return !this.$(name + 'Modal').hidden; }
  openModal(name) {
    this.$(name + 'Modal').hidden = false;
    if (name === 'inv') this.renderInventory();
    if (name === 'shop') this.renderShop();
    if (name === 'map') this.renderMap();
    if (name === 'clan') this.renderClan();
    if (name === 'workbench') this.renderWorkbench();
    if (name === 'enchant') this.renderEnchant();
    if (name === 'info') this.renderInfo();
    if (name === 'admin') this.renderAdmin();
    if (name === 'market') this.renderMarket();
  }
  closeModal(name) { const m = this.$(name + 'Modal'); if (m) m.hidden = true; }
  toggleInventory() { if (this.isModalOpen('inv')) this.closeModal('inv'); else this.openModal('inv'); }
  toggleMap() { if (this.isModalOpen('map')) this.closeModal('map'); else this.openModal('map'); }
  toggleClan() { if (this.isModalOpen('clan')) this.closeModal('clan'); else this.openModal('clan'); }
  toggleAdmin() { if (this.isModalOpen('admin')) this.closeModal('admin'); else this.openModal('admin'); }
  toggleChat(force) {
    const el = this.$('chat'); if (!el) return;
    if (force === false) el.classList.add('hidden');
    else if (force === true) el.classList.remove('hidden');
    else el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) { const inp = this.$('chatInput'); if (inp) inp.focus(); }
  }
  renderChat(msgs) {
    const log = this.$('chatLog'); if (!log) return;
    this._chatMsgs = msgs || [];
    const atBottom = (log.scrollTop + log.clientHeight >= log.scrollHeight - 20);
    const extra = (this._chatExtra || []).map(e => `<div class="${e.cls}">${escapeHtml(e.text)}</div>`).join('');
    log.innerHTML = this._chatMsgs.map(m => {
      const rc = rankColor(m.name) || '#6fe8ff';
      return `<div><span class="name" style="color:${rc}">${escapeHtml(m.name || 'Игрок')}:</span> ${escapeHtml(m.text || '')}</div>`;
    }).join('') + extra;
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  // личные сообщения (/say): показываем только отправителю и получателю
  receiveWhispers(entries) {
    if (!entries || !entries.length) return;
    const keys = [];
    for (const w of entries) {
      if (!w) continue;
      keys.push(w.key);
      this.pushChatExtra(`${w.from || 'Игрок'} шепчет: ${w.text || ''}`, 'whisper');
    }
    import('./net.js').then(N => N.clearWhispers(keys));
  }
  pushChatExtra(text, cls) {
    this._chatExtra = this._chatExtra || [];
    this._chatExtra.push({ text, cls: cls || 'sys' });
    if (this._chatExtra.length > 40) this._chatExtra.shift();
    this.renderChat(this._chatMsgs || []);
    this.toggleChat(true);
    const log = this.$('chatLog'); if (log) log.scrollTop = log.scrollHeight;
  }
  async sendChat() {
    const inp = this.$('chatInput'); if (!inp) return;
    const text = inp.value.trim(); if (!text) return;
    inp.value = '';
    const g = this.g;
    if (text.startsWith('/')) {
      await this.handleCommand(text);
      return;
    }
    const Net = await import('./net.js');
    const res = await Net.chatSendThrottled(g.p.name, text);
    if (!res.ok) {
      this.toast(res.msg || 'Сообщение не отправлено.', 'warn');
      if (!res.throttle) inp.value = text;
    }
  }
  async handleCommand(text) {
    const g = this.g;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').trim();
    const Net = await import('./net.js');
    if (cmd === '/help') {
      this.systemChat('Команды: /help · /say <ник> <текст> · /tp <ник> · /kick <ник> · /clanhere (глава клана ставит крепость в этом месте) · /clear (только админ: очистить чат)');
      return;
    }
    if (cmd === '/say') {
      const m = arg.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m) { this.systemChat('Пиши: /say Ник сообщение'); return; }
      const res = Net.sendWhisper(m[1], m[2]);
      if (!res.ok) { this.systemChat(res.msg); return; }
      this.pushChatExtra('→ ' + res.target + ': ' + m[2], 'whisper');
      return;
    }
    if (cmd === '/tp') {
      if (!arg) { this.systemChat('Укажи ник: /tp Имя'); return; }
      const res = await Net.requestTp(arg);
      this.systemChat(res.msg);
      if (res.ok) {
        Net.listenTpResult(res.targetId, res.reqId, (r) => {
          if (r.ok) { g.player.x = r.x; g.player.y = r.y; g.cam.x = r.x; g.cam.y = r.y; this.toast('Телепорт выполнен', 'good'); }
          else this.toast(r.msg || 'Отклонено', 'warn');
        });
      }
      return;
    }
    if (cmd === '/kick') {
      if (!arg) { this.systemChat('Укажи ник: /kick Имя'); return; }
      Net.reportCheater(g.p.name, arg);
      this.systemChat('Жалоба на ' + arg + ' отправлена админу.');
      return;
    }
    if (cmd === '/clanhere') {
      const Soc = await import('./social.js');
      const clan = Soc.clanOf(g.p.name);
      if (!clan || clan.leader.toLowerCase() !== g.p.name.toLowerCase()) { this.systemChat('Крепость может поставить только глава клана.'); return; }
      if (clan.fortress) { this.systemChat('У вашего клана уже есть крепость.'); return; }
      const res = await Soc.placeClanFortress(g.p.name, g.player.x, g.player.y);
      this.systemChat(res.msg);
      if (res.ok) { g.save(); }
      return;
    }
    if (cmd === '/clear') {
      if (!g.isAdmin()) { this.systemChat('Команда только для админов.'); return; }
      const Net2 = await import('./net.js');
      const r = await Net2.clearChat();
      this.systemChat(r.msg);
      return;
    }
    this.systemChat('Неизвестная команда. /help — список.');
  }
  systemChat(text) {
    this._chatExtra = this._chatExtra || [];
    this._chatExtra.push({ text, cls: 'sys' });
    if (this._chatExtra.length > 40) this._chatExtra.shift();
    this.renderChat(this._chatMsgs || []);
    const log = this.$('chatLog'); if (log) log.scrollTop = log.scrollHeight;
  }
  handleTpRequests(reqs) {
    if (!reqs || !reqs.length) return;
    const r = reqs[0];
    const popup = this.$('tpPopup'); if (!popup) return;
    popup.classList.remove('hidden');
    popup.innerHTML = `<b>${escapeHtml(r.fromName)}</b> просит телепорт к тебе. <button class="btn xs primary" data-tp="accept">Принять</button> <button class="btn xs" data-tp="deny">Отклонить</button>`;
    popup.onclick = async (e) => {
      const b = e.target.closest('[data-tp]'); if (!b) return;
      const Net = await import('./net.js');
      const accept = b.dataset.tp === 'accept';
      Net.respondTp(r.fromId, r.reqId, accept, this.g.player.x, this.g.player.y);
      popup.classList.add('hidden');
      if (accept) this.toast('Телепорт разрешён', 'good');
    };
  }
  setReports(list) { this._reports = list; if (this.isModalOpen('admin')) this.renderAdmin(); }
  openShop(id) { this.g.shopOpen = id; this.openModal('shop'); }
  openInfo(view) { this.infoView = view || 'patch'; this.openModal('info'); }

  // ---------- рынок: палатки игроков ----------
  openMarket(idx) {
    this.marketStall = idx;
    this.marketMsg = '';
    this.openModal('market');
  }
  openWorkbench() {
    this.openModal('workbench');
  }
  openEnchant() {
    this.openModal('enchant');
  }
  openChest(owner) {
    const g = this.g;
    const me = g.p.name;
    if (String(owner || '').toLowerCase() !== String(me || '').toLowerCase() && !g.p.admin) { this.toast('Это чужой сундук.', 'warn'); return; }
    this.chestOwner = owner;
    this.renderChest();
    this.openModal('chest');
  }
  renderChest() {
    const g = this.g;
    const owner = this.chestOwner;
    const body = this.$('chestBody'); if (!body) return;
    this.$('chestTitle').textContent = 'Сундук: ' + owner;
    const chest = g.p.clanChest || [];
    let html = '<div class="row" style="gap:16px;align-items:flex-start">';
    html += '<div style="flex:1"><h3>Сундук</h3>';
    if (!chest.length) html += '<div class="empty-note">Пусто.</div>';
    for (const sl of chest) {
      const it = ITEMS[sl.id]; if (!it) continue;
      html += `<div class="market-row"><span class="ic">${it.icon}</span><span class="nm">${it.name} ×${sl.n}</span><button class="btn xs primary" data-act="chest-take" data-id="${sl.id}">Взять</button></div>`;
    }
    html += '</div><div style="flex:1"><h3>Инвентарь</h3>';
    const inv = g.p.inv.filter(sl => { const it = ITEMS[sl.id]; return it && it.type !== 'weapon' && it.type !== 'armor'; });
    if (!inv.length) html += '<div class="empty-note">Нет предметов для хранения.</div>';
    for (const sl of inv) {
      const it = ITEMS[sl.id];
      html += `<div class="market-row"><span class="ic">${it.icon}</span><span class="nm">${it.name} ×${sl.n}</span><button class="btn xs" data-act="chest-put" data-id="${sl.id}">Положить</button></div>`;
    }
    html += '</div></div>';
    body.innerHTML = html;
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const id = b.dataset.id;
      if (b.dataset.act === 'chest-take') { g.chestTake(id); this.renderChest(); }
      else if (b.dataset.act === 'chest-put') { g.chestPut(id); this.renderChest(); }
    };
  }
  // ---------- верстак ----------
  wbMatchRecipe() {
    const counts = {};
    let total = 0;
    for (const s of this.wbSlots) { if (s) { counts[s.id] = (counts[s.id] || 0) + s.n; total += s.n; } }
    let fallback = null;
    for (const rec of WORKBENCH_RECIPES) {
      let ok = true, needTotal = 0;
      for (const [id, n] of rec.need) {
        if ((counts[id] || 0) < n) { ok = false; break; }
        needTotal += n;
      }
      if (!ok) continue;
      // точное совпадение нужнее: иначе хлеб (волокно) перебивает удочку (дерево + волокно)
      if (needTotal === total) return rec;
      if (!fallback) fallback = rec;
    }
    return fallback;
  }
  renderWorkbench() {
    const g = this.g;
    const body = this.$('workbenchBody'); if (!body) return;
    let html = '<div style="margin-bottom:8px"><b>Слоты материалов (3)</b></div>';
    html += '<div style="display:flex;gap:8px;margin-bottom:10px">';
    for (let i = 0; i < 3; i++) {
      const s = this.wbSlots[i];
      if (s) {
        const it = ITEMS[s.id];
        html += `<div class="inv-cell" data-wbslot="${i}" draggable="true" style="flex:1;border:1px solid #3a4a6a;border-radius:6px;padding:6px;text-align:center;cursor:grab">
          <div style="font-size:22px">${it.icon}</div>
          <div style="font-size:12px">${it.name} ×${s.n}</div>
        </div>`;
      } else {
        html += `<div class="inv-cell" data-wbslot="${i}" style="flex:1;border:1px dashed #3a4a6a;border-radius:6px;padding:6px;text-align:center;color:#888">Пусто</div>`;
      }
    }
    html += '</div>';
    const match = this.wbMatchRecipe();
    if (match) {
      const out = ITEMS[match.out];
      html += `<div style="margin:8px 0"><b>Результат:</b> ${out.icon} ${out.name}</div>
        <button class="btn small primary" data-act="wb-take">Взять результат</button>`;
    } else {
      html += '<div class="empty-note" style="margin:8px 0">Положи материалы в слоты, чтобы получить результат.</div>';
    }
    html += '<h3 style="margin-top:10px">Инвентарь</h3>';
    if (!g.p.inv.length) html += '<div class="empty-note">Инвентарь пуст.</div>';
    html += '<div class="wb-inv" style="display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-top:6px">';
    for (const sl of g.p.inv) {
      const it = ITEMS[sl.id]; if (!it) continue;
      html += `<div class="inv-cell" data-act="wb-add" data-id="${sl.id}" draggable="true" style="cursor:grab"><div class="ic">${it.icon}</div><div class="nm">${escapeHtml(it.name)}</div><div class="ct">${sl.n > 1 ? '×' + sl.n : ''}</div></div>`;
    }
    html += '</div>';
    html += '<h3 style="margin-top:10px">Рецепты (по кнопке)</h3>';
    for (const rec of WORKBENCH_RECIPES) {
      const out = ITEMS[rec.out]; if (!out) continue;
      const can = rec.need.every(([id, n]) => g.countItem(id) >= n);
      const needHtml = rec.need.map(([id, n]) => {
        const it = ITEMS[id]; const have = g.countItem(id);
        return `<span class="forge-need ${have >= n ? 'ok' : 'no'}">${it.icon} ${it.name} ${have}/${n}</span>`;
      }).join(' + ');
      html += `<div class="shop-card"><div class="ic">${out.icon}</div><div class="nm">${out.name}</div><div class="pr forge-needs">${needHtml}</div><button class="btn xs ${can ? 'primary' : ''}" data-act="wb-recipe" data-id="${rec.id}" ${can ? '' : 'disabled'}>Скрафтить</button></div>`;
    }
    body.innerHTML = html;
    // drag-and-drop как в инвентаре
    this._wbDragId = null; this._wbDragSlot = -1; this._wbDragSlotBack = -1;
    const invCells = body.querySelectorAll('.wb-inv .inv-cell');
    invCells.forEach((c, idx) => {
      c.addEventListener('dragstart', (e) => { this._wbDragId = c.dataset.id; this._wbDragSlot = idx; e.dataTransfer.effectAllowed = 'move'; });
    });
    const slots = body.querySelectorAll('[data-wbslot]');
    slots.forEach((slot) => {
      const i = +slot.dataset.wbslot;
      if (this.wbSlots[i]) {
        slot.draggable = true;
        slot.addEventListener('dragstart', (e) => { this._wbDragSlotBack = i; e.dataTransfer.effectAllowed = 'move'; });
      }
      slot.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
      slot.addEventListener('drop', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (this._wbDragId) { this.wbAddItem(this._wbDragId); this._wbDragId = null; this.renderWorkbench(); }
      });
    });
    // перетаскивание обратно в инвентарь
    const invGrid = body.querySelector('.wb-inv');
    if (invGrid) {
      invGrid.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
      invGrid.addEventListener('drop', (e) => {
        e.preventDefault();
        if (this._wbDragSlotBack >= 0) {
          this.wbRemoveSlot(this._wbDragSlotBack);
          this._wbDragSlotBack = -1;
          this.renderWorkbench();
          return;
        }
        const slotEl = e.target.closest('[data-wbslot]');
        if (!slotEl) return;
        const i = +slotEl.dataset.wbslot;
        this.wbRemoveSlot(i);
        this.renderWorkbench();
      });
    }
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'wb-add') { this.wbAddItem(b.dataset.id); this.renderWorkbench(); }
      else if (b.dataset.act === 'wb-remove') { this.wbRemoveSlot(+b.dataset.i); this.renderWorkbench(); }
      else if (b.dataset.act === 'wb-take') { this.wbTakeResult(); this.renderWorkbench(); }
      else if (b.dataset.act === 'wb-recipe') { this.wbCraftRecipe(b.dataset.id); this.renderWorkbench(); }
    };
  }
  renderEnchant() {
    const g = this.g;
    const body = this.$('enchantBody'); if (!body) return;
    let html = '<div style="margin-bottom:8px"><b>Слоты (2)</b></div>';
    html += '<div style="display:flex;gap:8px;margin-bottom:10px">';
    for (let i = 0; i < 2; i++) {
      const s = this.enchSlots[i];
      if (s) {
        const it = ITEMS[s.id];
        html += `<div class="inv-cell" data-enchslot="${i}" style="flex:1;border:1px solid #3a4a6a;border-radius:6px;padding:6px;text-align:center;cursor:pointer">
          <div style="font-size:22px">${it.icon}</div>
          <div style="font-size:12px">${it.name}${s.ench ? ' ✨' : ''} ×${s.n}</div>
        </div>`;
      } else {
        html += `<div class="inv-cell" data-enchslot="${i}" style="flex:1;border:1px dashed #3a4a6a;border-radius:6px;padding:6px;text-align:center;color:#888">Пусто</div>`;
      }
    }
    html += '</div>';
    const match = this.enchMatch();
    if (match) {
      const it = ITEMS[match.base];
      const en = ENCHANTMENTS[match.ench];
      html += `<div style="margin:8px 0"><b>Результат:</b> ${it.icon} ${it.name} ${en.icon} ${en.name}</div>
        <button class="btn small primary" data-act="ench-take">Взять результат</button>`;
    } else {
      html += '<div class="empty-note" style="margin:8px 0">Положи предмет и материал в слоты: Огонь — оружие + сера, Непробиваемость — броня + камень, Шипы — броня + кость, Блеск — оружие/броня + серебро, Удача — удочка + серебро.</div>';
    }
    html += '<h3 style="margin-top:10px">Инвентарь</h3>';
    if (!g.p.inv.length) html += '<div class="empty-note">Инвентарь пуст.</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-top:6px">';
    for (let i = 0; i < g.p.inv.length; i++) {
      const sl = g.p.inv[i];
      const it = ITEMS[sl.id]; if (!it) continue;
      html += `<div class="inv-cell" data-act="ench-add" data-i="${i}" style="cursor:pointer"><div class="ic">${it.icon}</div><div class="nm">${escapeHtml(it.name)}${sl.ench ? ' ✨' : ''}</div><div class="ct">${sl.n > 1 ? '×' + sl.n : ''}</div></div>`;
    }
    html += '</div>';
    body.innerHTML = html;
    // drag-and-drop
    this._enchDragInv = -1;
    this._enchDragSlot = -1;
    const invCells = body.querySelectorAll('.inv-cell[data-act="ench-add"]');
    invCells.forEach((c) => {
      c.draggable = true;
      c.addEventListener('dragstart', (e) => { this._enchDragInv = +c.dataset.i; e.dataTransfer.effectAllowed = 'move'; });
    });
    const slots = body.querySelectorAll('[data-enchslot]');
    slots.forEach((slot) => {
      const i = +slot.dataset.enchslot;
      if (this.enchSlots[i]) {
        slot.draggable = true;
        slot.addEventListener('dragstart', (e) => { this._enchDragSlot = i; e.dataTransfer.effectAllowed = 'move'; });
      }
      slot.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
      slot.addEventListener('drop', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (this._enchDragInv >= 0) { this.enchAdd(this._enchDragInv); this._enchDragInv = -1; this.renderEnchant(); }
      });
    });
    const invGrid = body.querySelector('div[style*="grid-template-columns:repeat(6,1fr)"]');
    if (invGrid) {
      invGrid.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
      invGrid.addEventListener('drop', (e) => {
        e.preventDefault();
        if (this._enchDragSlot >= 0) { this.enchRemove(this._enchDragSlot); this._enchDragSlot = -1; this.renderEnchant(); }
      });
    }
    body.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (b) {
        if (b.dataset.act === 'ench-add') { this.enchAdd(+b.dataset.i); this.renderEnchant(); }
        else if (b.dataset.act === 'ench-take') { this.enchTake(); this.renderEnchant(); }
        return;
      }
      const slot = e.target.closest('[data-enchslot]');
      if (slot) { this.enchRemove(+slot.dataset.enchslot); this.renderEnchant(); }
    };
  }
  enchMatch() {
    const s0 = this.enchSlots[0], s1 = this.enchSlots[1];
    if (!s0 || !s1) return null;
    const it0 = ITEMS[s0.id], it1 = ITEMS[s1.id];
    if (!it0 || !it1) return null;
    const isGear = it0.type === 'weapon' || it0.type === 'armor';
    const isRod = !!it0.fishing;
    if (!isGear && !isRod) return null;
    if (it1.type !== 'mat') return null;
    let ench = null;
    if (it1.id === 'sulfur' && it0.type === 'weapon') ench = 'fire';
    else if (it1.id === 'stone' && it0.type === 'armor') ench = 'impenetrable';
    else if (it1.id === 'bone' && it0.type === 'armor') ench = 'thorns';
    else if (it1.id === 'silver' && isRod) ench = 'luck';
    else if (it1.id === 'silver' && isGear) ench = 'shine';
    if (!ench) return null;
    return { base: s0.id, ench };
  }
  enchAdd(i) {
    const g = this.g;
    const sl = g.p.inv[i]; if (!sl) return;
    const empty = this.enchSlots.findIndex(s => !s);
    if (empty < 0) { this.toast('Нет свободных слотов.', 'warn'); return; }
    // take one from stack
    this.enchSlots[empty] = { id: sl.id, n: 1, ench: sl.ench || null };
    sl.n -= 1;
    if (sl.n <= 0) g.p.inv.splice(i, 1);
  }
  enchRemove(i) {
    const s = this.enchSlots[i]; if (!s) return;
    const g = this.g;
    g.addItem(s.id, s.n, s.ench || null);
    this.enchSlots[i] = null;
  }
  enchTake() {
    const g = this.g;
    const m = this.enchMatch(); if (!m) return;
    // consume slots
    this.enchSlots[0] = null;
    this.enchSlots[1] = null;
    if (!g.addItem(m.base, 1, m.ench)) { this.toast('Инвентарь полон.', 'warn'); return; }
    g.save();
    this.toast('Зачаровано: ' + ITEMS[m.base].name + ' ' + ENCHANTMENTS[m.ench].icon, 'good');
  }
  wbAddItem(id) {
    const g = this.g;
    const idx = g.p.inv.findIndex(s => s && s.id === id);
    if (idx < 0) return;
    const sl = g.p.inv[idx];
    let target = this.wbSlots.findIndex(s => s && s.id === id);
    if (target < 0) target = this.wbSlots.findIndex(s => !s);
    if (target < 0) { this.toast('Нет свободных слотов.', 'warn'); return; }
    if (this.wbSlots[target]) this.wbSlots[target].n += sl.n;
    else this.wbSlots[target] = { id: sl.id, n: sl.n, ench: sl.ench || null };
    g.p.inv.splice(idx, 1);
  }
  wbRemoveSlot(i) {
    const s = this.wbSlots[i]; if (!s) return;
    const g = this.g;
    if (!g.addItem(s.id, s.n, s.ench || null)) this.toast('Инвентарь полон.', 'warn');
    else this.wbSlots[i] = null;
  }
  wbTakeResult() {
    const g = this.g;
    const rec = this.wbMatchRecipe(); if (!rec) return;
    // remove materials from slots
    for (const [id, n] of rec.need) {
      let left = n;
      for (let i = 0; i < 3 && left > 0; i++) {
        const s = this.wbSlots[i];
        if (s && s.id === id) {
          const take = Math.min(left, s.n);
          s.n -= take; left -= take;
          if (s.n <= 0) this.wbSlots[i] = null;
        }
      }
    }
    if (!g.addItem(rec.out, 1)) { this.toast('Инвентарь полон.', 'warn'); return; }
    g.save();
    this.toast(`Скрафчено: ${ITEMS[rec.out].icon} ${ITEMS[rec.out].name}`, 'good');
  }
  wbCraftRecipe(id) {
    const g = this.g;
    const rec = WORKBENCH_RECIPES.find(r => r.id === id); if (!rec) return;
    const out = ITEMS[rec.out]; if (!out) return;
    for (const [needId, n] of rec.need) {
      if (g.countItem(needId) < n) { this.toast('Не хватает: ' + ITEMS[needId].icon + ' ' + ITEMS[needId].name, 'warn'); return; }
    }
    for (const [needId, n] of rec.need) g.removeItem(needId, n);
    if (!g.addItem(rec.out, 1)) { for (const [needId, n] of rec.need) g.addItem(needId, n); this.toast('Инвентарь полон.', 'warn'); return; }
    g.save();
    this.toast(`Скрафчено: ${out.icon} ${out.name}`, 'good');
  }

  openClanLeaders() {
    this.toggleChat(true);
    const g = this.g;
    const Soc = (window.__bb && window.__bb.social) ? window.__bb.social : null;
    // загрузим клан
    import('./social.js').then(m => {
      const clan = m.clanOf(g.p.name);
      const targetClan = clan || (g.dungeon && g.dungeon.clan);
      if (!targetClan) { this.systemChat('Клан не найден.'); return; }
      const members = targetClan.members || [];
      const lines = members.map(mm => `${mm.name} (${mm.role})`).join('\n');
      this.systemChat('Лидеры клана «' + targetClan.name + '»:\n' + lines);
    });
  }
  renderMarket() {
    const g = this.g;
    const idx = this.marketStall;
    const body = this.$('marketBody'); if (!body) return;
    const st = MARKET.stalls[idx];
    if (!st) { body.innerHTML = '<div class="empty-note">Палатка не найдена.</div>'; return; }
    const info = (g.marketStalls || {})[idx];
    const msg = this.marketMsg ? `<div class="admin-msg">${escapeHtml(this.marketMsg)}</div>` : '';
    // своя палатка — продавец
    if (g.myStall === idx) {
      this.$('marketTitle').textContent = 'Рынок · твоя палатка';
      const items = (info && info.items) || {};
      const listed = Object.entries(items).map(([id, price]) => ({ id, price: +price })).filter(o => ITEMS[o.id]);
      const inv = g.p.inv.filter(sl => { const it = ITEMS[sl.id]; return it && it.type !== 'weapon' && it.type !== 'armor'; });
      let html = `<div class="market-head">🏪 <b>Твоя палатка</b> · <button class="btn xs" data-act="stand">Встать из палатки</button></div>`;
      html += `<div class="market-sec"><h3>Товары на прилавке</h3>`;
      if (!listed.length) html += `<div class="empty-note">Пока ничего не выставлено.</div>`;
      for (const o of listed) {
        const it = ITEMS[o.id];
        html += `<div class="market-row"><span class="ic">${it.icon}</span><span class="nm">${it.name}</span><span class="pr">${o.price} 🪙</span><button class="btn xs danger" data-act="unlist" data-id="${o.id}">Снять</button></div>`;
      }
      html += `</div><div class="market-sec"><h3>Выставить товар</h3>`;
      if (!inv.length) html += `<div class="empty-note">В инвентаре нет товаров для продажи.</div>`;
      for (const sl of inv) {
        const it = ITEMS[sl.id];
        const def = Math.max(1, Math.round((it.value || 1) * 1.5));
        html += `<div class="market-row"><span class="ic">${it.icon}</span><span class="nm">${it.name} ×${sl.n}</span><input class="market-price" id="mprice_${sl.id}" type="number" min="1" max="999999" value="${def}"><button class="btn xs primary" data-act="list" data-id="${sl.id}">Выставить</button></div>`;
      }
      html += `</div><div class="panel-foot">Покупатели видят товары на прилавке твоей палатки. Золото приходит сразу при покупке.</div>${msg}`;
      body.innerHTML = html;
      return;
    }
    // чужая палатка — покупатель
    if (info) {
      this.$('marketTitle').textContent = 'Рынок · палатка ' + (info.owner || 'Игрок');
      const items = Object.entries((info.items) || {}).map(([id, price]) => ({ id, price: +price })).filter(o => ITEMS[o.id]);
      let html = `<div class="market-head">🧺 <b>${escapeHtml(info.owner || 'Игрок')}</b> · твоё золото: ${g.p.gold} 🪙</div>`;
      if (!items.length) html += `<div class="empty-note">Продавец пока ничего не выставил.</div>`;
      for (const o of items) {
        const it = ITEMS[o.id];
        html += `<div class="market-row"><span class="ic">${it.icon}</span><span class="nm">${it.name}</span><span class="pr">${o.price} 🪙</span><button class="btn xs primary" data-act="buy" data-id="${o.id}">Купить</button></div>`;
      }
      html += `<div class="panel-foot">Товар и золото передаются сразу.</div>${msg}`;
      body.innerHTML = html;
      return;
    }
    // свободная палатка
    this.$('marketTitle').textContent = 'Рынок · свободная палатка';
    body.innerHTML = `<div class="empty-note">Палатка свободна. Сядь в неё, чтобы выставить свои товары и продавать их другим игрокам.</div>
      <div class="row" style="margin-top:10px"><button class="btn small primary" data-act="sit">Занять палатку и торговать</button></div>${msg}`;
  }
  onMarketClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const g = this.g, act = b.dataset.act, id = b.dataset.id, idx = this.marketStall;
    if (act === 'sit') { const r = g.sitStall(idx); this.marketMsg = r.msg || ''; this.toast(this.marketMsg, r.ok ? 'good' : 'warn'); this.renderMarket(); return; }
    if (act === 'stand') { g.standStall(); this.closeModal('market'); return; }
    if (act === 'list') {
      const inp = this.$('mprice_' + id);
      const r = g.listStallItem(id, inp ? inp.value : 0);
      this.marketMsg = r.msg || ''; this.toast(this.marketMsg, r.ok ? 'good' : 'warn'); this.renderMarket(); return;
    }
    if (act === 'unlist') { g.unlistStallItem(id); this.marketMsg = 'Товар снят с прилавка.'; this.renderMarket(); return; }
    if (act === 'buy') {
      const r = g.buyFromStall(idx, id);
      this.marketMsg = r.msg || ''; this.toast(this.marketMsg, r.ok ? 'good' : 'warn'); this.renderMarket(); return;
    }
  }

  // ---------- инвентарь ----------
  renderInventory() {
    const g = this.g, p = g.p;
    const grid = this.$('invGrid'); grid.innerHTML = '';
    const cap = g.capacity();
    for (let i = 0; i < cap; i++) {
      const sl = p.inv[i];
      const cell = document.createElement('div');
      cell.className = 'inv-cell' + (sl ? '' : ' empty') + (this.selectedInvSlot === i ? ' sel' : '');
      cell.dataset.i = i;
      cell.draggable = !!sl;
      if (sl) {
        const it = ITEMS[sl.id];
        cell.innerHTML = `<div class="ic">${it.icon}</div><div class="nm">${it.name}</div><div class="ct">${sl.n > 1 ? '×' + sl.n : ''}</div>`;
      }
      grid.appendChild(cell);
    }
    // экипировка
    const eq = this.$('equipBox');
    const w = p.equip.weapon, a = p.equip.armor, ax = p.equip.axe, pk = p.equip.pick;
    const fw = !w ? g.toolWeapon() : null;
    const ew = (g.p.equipEnch && g.p.equipEnch.weapon) ? ENCHANTMENTS[g.p.equipEnch.weapon] : null;
    const ea = (g.p.equipEnch && g.p.equipEnch.armor) ? ENCHANTMENTS[g.p.equipEnch.armor] : null;
    eq.innerHTML = `<div class="eq-row"><span>⚔️ Оружие:</span> <b>${w ? ITEMS[w].name : (fw ? fw.name + ' (как оружие)' : 'кулаки')}</b>${ew ? ' ' + ew.icon : ''} ${w ? `<button class="btn xs" data-act="unequip" data-slot="weapon">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>🪓 Топор:</span> <b>${ax ? ITEMS[ax].name : 'нет'}</b> ${ax ? `<button class="btn xs" data-act="unequip" data-slot="axe">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>⛏ Кирка:</span> <b>${pk ? ITEMS[pk].name : 'нет'}</b> ${pk ? `<button class="btn xs" data-act="unequip" data-slot="pick">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>🛡 Броня:</span> <b>${a ? ITEMS[a].name : 'нет'}</b>${ea ? ' ' + ea.icon : ''} ${a ? `<button class="btn xs" data-act="unequip" data-slot="armor">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>Ячейки:</span> ${p.inv.length}/${cap} <button class="btn xs" data-act="sort-inv">Сортировать</button></div>`;
    eq.onclick = (e) => {
      const b = e.target.closest('[data-act="unequip"]');
      if (b) {
        if (b.dataset.act === 'sort-inv') { g.sortInventory(); this.renderInventory(); return; }
        g.unequip(b.dataset.slot); this.renderInventory();
      }
    };
    // детали выбранного предмета
    let detail = this.$('invDetail');
    if (!detail) {
      detail = document.createElement('div');
      detail.id = 'invDetail'; detail.className = 'inv-detail';
      grid.parentElement.appendChild(detail);
    }
    const sl = this.selectedInvSlot >= 0 ? p.inv[this.selectedInvSlot] : null;
    if (sl) {
      const it = ITEMS[sl.id];
      const stats = [];
      if (it.dmg) stats.push('Урон: ' + it.dmg);
      if (it.def) stats.push('Защита: ' + it.def);
      if (it.heal) stats.push('Лечение: ' + it.heal);
      if (it.value) stats.push('Стоимость: ' + it.value + ' 🪙');
      if (it.lvl) stats.push('Нужен уровень: ' + it.lvl);
      if (it.fishing && sl.ench === 'luck') stats.push('Зачарование: 🍀 Удача (улов ×2–3)');
      if (it.axe) { stats.push('Древесина и фрукты: ×' + (it.mult || 1)); stats.push(it.radius > 0 ? 'Ломает деревья рядом: радиус ' + it.radius : 'Ломает одно дерево'); stats.push('Вместо оружия: урон меча того же материала ÷2'); }
      if (it.pick) { stats.push('Камень, руда и самоцветы: ×' + (it.mult || 1)); stats.push('Вместо оружия: урон меча того же материала ÷3'); }
      const gearLocked = (it.type === 'weapon' || it.type === 'armor' || (it.type === 'tool' && (it.axe || it.pick))) && it.lvl && (g.p.level || 1) < it.lvl;
      if (it.type === 'scroll') stats.push('Нужен уровень: ' + (it.useLvl || 20));
      detail.innerHTML = `<div class="inv-detail-head"><span class="ic">${it.icon}</span> <b>${it.name}</b> ×${sl.n}</div>
        <div class="inv-detail-desc">${it.desc || (it.type === 'mat' ? 'Материал для крафта.' : '')}</div>
        ${stats.length ? `<div class="inv-detail-stats">${stats.join(' · ')}</div>` : ''}
        <div class="inv-detail-acts">
          ${it.fishing ? '<button class="btn xs primary" data-act="fish-sel">Рыбачить</button>' : ''}
          ${(it.type === 'weapon' || it.type === 'armor' || (it.type === 'tool' && (it.axe || it.pick))) ? (gearLocked ? `<button class="btn xs" disabled>Нужен ур. ${it.lvl}</button>` : `<button class="btn xs primary" data-act="equip-sel">${it.axe ? 'В ячейку топора' : it.pick ? 'В ячейку кирки' : 'Экипировать'}</button>`) : ''}
          ${(it.type === 'food' || it.type === 'potion') ? `<button class="btn xs primary" data-act="use-sel">Использовать</button><button class="btn xs" data-act="q-sel">На Q</button><button class="btn xs" data-act="r-sel">На R</button><button class="btn xs" data-act="f-sel">На F</button>` : ''}
          ${it.type === 'scroll' ? `<button class="btn xs primary" data-act="scroll-sel">Использовать</button><button class="btn xs" data-act="q-sel">На Q</button><button class="btn xs" data-act="r-sel">На R</button><button class="btn xs" data-act="f-sel">На F</button>` : ''}
          ${it.type === 'weapon' ? '<button class="btn xs" data-act="q-switch">Смена оружия на Q</button><button class="btn xs" data-act="r-switch">Смена оружия на R</button>' : ''}
          <button class="btn xs danger" data-act="drop-sel">Выбросить</button>
        </div>`;
      detail.onclick = (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const i = this.selectedInvSlot;
        if (b.dataset.act === 'fish-sel') { this.closeModal('inv'); g.startFishing(); this.renderInventory(); }
        if (b.dataset.act === 'equip-sel') { if (g.equipFromInv(i)) this.toast('Экипировано: ' + it.name, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'use-sel') { g.consumeItem(sl.id); this.renderInventory(); }
        if (b.dataset.act === 'scroll-sel') { g.useScroll(sl.id); this.renderInventory(); }
        if (b.dataset.act === 'q-sel') { const r = g.setQuick('q', sl.id); this.toast(r.msg, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'r-sel') { const r = g.setQuick('r', sl.id); this.toast(r.msg, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'f-sel') { const r = g.setQuick('f', sl.id); this.toast(r.msg, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'q-switch') { const r = g.setQuick('q', 'switch'); this.toast(r.msg, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'r-switch') { const r = g.setQuick('r', 'switch'); this.toast(r.msg, 'good'); this.renderInventory(); }
        if (b.dataset.act === 'drop-sel') { const sl = g.p.inv[i]; if (sl) { if (g.dropItem(sl.id, 1, sl.ench || null)) { this.toast('Выброшено: ' + ITEMS[sl.id].name, 'good'); this.renderInventory(); } } }
      };
    } else {
      detail.innerHTML = '<div class="empty-note">Выбери предмет, чтобы посмотреть свойства.</div>';
      detail.onclick = null;
    }
    this.$('invTitle').textContent = `Инвентарь (${p.inv.length}/${cap})`;
  }
  onInvClick(e) {
    const cell = e.target.closest('.inv-cell'); if (!cell) return;
    const i = +cell.dataset.i;
    this.selectedInvSlot = i;
    const g = this.g, p = g.p;
    const sl = p.inv[i];
    if (sl) {
      const it = ITEMS[sl.id];
      if (it.type === 'weapon' || it.type === 'armor' || (it.type === 'tool' && (it.axe || it.pick))) { if (g.equipFromInv(i)) this.toast('Экипировано: ' + it.name, 'good'); }
      else if (it.type === 'scroll') { g.useScroll(sl.id); }
      else if (it.type === 'food' || it.type === 'potion') { g.consumeItem(sl.id); }
    }
    this.renderInventory();
  }

  // ---------- магазин ----------
  renderShop() {
    const g = this.g;
    if (g.shopOpen === 'forge') { this.renderForge(); return; }
    if (g.shopOpen === 'pets') { this.renderPetShop(); return; }
    const shop = SHOPS.find(s => s.id === g.shopOpen);
    if (!shop) return;
    this.$('shopTitle').textContent = shop.name + ' ' + shop.icon;
    const tabs = this.$('shopTabs');
    tabs.innerHTML = `<button class="tab ${this._shopTab !== 'sell' ? 'active' : ''}" data-tab="buy">Купить</button><button class="tab ${this._shopTab === 'sell' ? 'active' : ''}" data-tab="sell">Продать</button>`;
    tabs.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this._shopTab = b.dataset.tab; this.renderShop(); } };
    const grid = this.$('shopGrid'); grid.innerHTML = '';
    if (this._shopTab === 'sell') {
      const shopId = shop.id;
      const items = g.p.inv.map((sl, i) => ({ sl, i })).filter(o => {
        const it = ITEMS[o.sl.id]; if (!it) return false;
        const t = it.type;
        if (shopId === 'weapons') return t === 'weapon' || (t === 'tool' && it.gold);
        if (shopId === 'armor') return t === 'armor';
        if (shopId === 'scrolls') return t === 'scroll';
        if (shopId === 'alchemy') return t === 'food' || t === 'potion';
        if (shopId === 'general') return t !== 'weapon' && t !== 'armor' && t !== 'food' && t !== 'potion';
        return false;
      });
      if (!items.length) { grid.innerHTML = '<div class="empty-note">Нечего продавать</div>'; return; }
      for (const o of items) {
        const it = ITEMS[o.sl.id]; const price = Math.floor((it.value || 1) * 0.8);
        const c = document.createElement('div'); c.className = 'shop-card';
        c.innerHTML = `<div class="ic">${it.icon}</div><div class="nm">${it.name}</div><div class="pr">×${o.sl.n} · ${price} 🪙</div><button class="btn xs primary" data-act="sell" data-i="${o.i}">Продать</button>`;
        grid.appendChild(c);
      }
    } else {
      const ids = shop.sells || shop.items || [];
      for (const id of ids) {
        const it = ITEMS[id]; if (!it) continue;
        const price = (it.type === 'weapon' || it.type === 'armor' || it.type === 'scroll' || (it.type === 'tool' && it.gold)) ? `${it.gold} 🪙${it.diamonds ? ' · ' + it.diamonds + ' 💎' : ''}` : `${it.price || it.value} 🪙`;
        const locked = it.lvl && (g.p.level || 1) < it.lvl;
        const c = document.createElement('div'); c.className = 'shop-card';
        c.innerHTML = `<div class="ic">${it.icon}</div><div class="nm">${it.name}${it.lvl ? ` <span class="dim" style="font-size:11px">· Ур. ${it.lvl}</span>` : ''}</div><div class="desc">${it.desc || ''}</div><div class="pr">${price}</div>${locked ? `<button class="btn xs" disabled>Нужен ур. ${it.lvl}</button>` : `<button class="btn xs primary" data-act="buy" data-id="${id}">Купить</button>`}`;
        grid.appendChild(c);
      }
      for (const id of (shop.upgrades || [])) {
        const u = UPGRADES[id]; if (!u) continue;
        const n = g.p.upgrades[id] || 0;
        const maxed = u.max && n >= u.max;
        const cost = upgradeCost(id, n);
        const price = `${cost.gold} 🪙${cost.diamonds ? ' · ' + cost.diamonds + ' 💎' : ''}`;
        const c = document.createElement('div'); c.className = 'shop-card';
        c.innerHTML = `<div class="ic">${u.icon}</div><div class="nm">${u.name} (ур. ${n}${u.max ? '/' + u.max : ''})</div><div class="desc">${u.desc}</div><div class="pr">${maxed ? 'Максимум' : price}</div>${maxed ? '<button class="btn xs" disabled>Максимум</button>' : `<button class="btn xs primary" data-act="upgrade" data-id="${id}">Улучшить</button>`}`;
        grid.appendChild(c);
      }
    }
  }
  // Кузнец на арене: рецепты кузнечных мечей, луков и брони
  renderForge() {
    const g = this.g;
    this.$('shopTitle').textContent = 'Кузнец 🔨';
    const tabs = this.$('shopTabs'); if (tabs) { tabs.innerHTML = '<span class="dim" style="font-size:12px">Кузнечные мечи и луки — сильные, но с ними нельзя на арену. Кузнечная броня на арене разрешена.</span>'; tabs.onclick = null; }
    const grid = this.$('shopGrid'); grid.innerHTML = '';
    for (const rec of FORGE_RECIPES) {
      const out = ITEMS[rec.out]; if (!out) continue;
      const can = rec.need.every(n => g.countItem(n) >= 1);
      const needHtml = rec.need.map(n => {
        const it = ITEMS[n]; if (!it) return '';
        const have = g.countItem(n);
        return `<span class="forge-need ${have >= 1 ? 'ok' : 'no'}">${it.icon} ${escapeHtml(it.name)} ${have}/${1}</span>`;
      }).join(' + ');
      const stat = out.dmg ? `Урон: ${out.dmg}${out.oneshot ? ' · убивает с 1 удара (кроме боссов)' : ''}` : `Защита: ${out.def}`;
      const c = document.createElement('div'); c.className = 'shop-card';
      c.innerHTML = `<div class="ic">${out.icon}</div><div class="nm">${escapeHtml(out.name)}${out.forge && out.type === 'weapon' ? ' <span class="dim" style="font-size:11px">· на арену нельзя</span>' : ''}</div><div class="desc">${escapeHtml(out.desc || '')}<br>${stat}</div><div class="pr forge-needs">${needHtml}</div><button class="btn xs ${can ? 'primary' : ''}" data-act="forge" data-id="${rec.id}" ${can ? '' : 'disabled'}>Выковать</button>`;
      grid.appendChild(c);
    }
  }
  // Зоомагазин: коты и собаки
  renderPetShop() {
    const g = this.g;
    this.$('shopTitle').textContent = 'Зоомагазин 🐾';
    const tabs = this.$('shopTabs'); if (tabs) { tabs.innerHTML = '<span class="dim" style="font-size:12px">Питомцы бессмертные, но слабее игрока. Помогают бить монстров.</span>'; tabs.onclick = null; }
    const grid = this.$('shopGrid'); grid.innerHTML = '';
    const cur = g.p.pet;
    const ownedList = Array.isArray(g.p.pets) ? g.p.pets : (cur ? [cur] : []);
    for (const id of Object.keys(PETS)) {
      const pet = PETS[id];
      const owned = ownedList.includes(id);
      const active = cur === id;
      const c = document.createElement('div'); c.className = 'shop-card';
      c.innerHTML = `<div class="ic">${pet.icon}</div><div class="nm">${pet.name}</div><div class="desc">${escapeHtml(pet.desc || '')}</div><div class="pr">${owned ? 'Куплен' : pet.price + ' 🪙'}</div>${active ? '<button class="btn xs" disabled>С тобой</button>' : `<button class="btn xs primary" data-act="pet" data-id="${id}">${owned ? 'Выбрать' : 'Купить'}</button>`}`;
      grid.appendChild(c);
    }
  }
  onShopClick(e) {
    const g = this.g;
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'pet') { if (g.buyPet(b.dataset.id)) this.renderPetShop(); return; }
    if (b.dataset.act === 'forge') { const r = g.forgeCraft(b.dataset.id); this.toast(r.msg, r.ok ? 'good' : 'warn'); this.renderShop(); return; }
    if (b.dataset.act === 'buy') { g.buyItem(b.dataset.id); this.renderShop(); }
    if (b.dataset.act === 'sell') { this.openSell(+b.dataset.i, 'shop'); return; }
    if (b.dataset.act === 'upgrade') { g.buyUpgrade(b.dataset.id); this.renderShop(); }
  }

  // ---------- продажа с выбором количества ----------
  openSell(slot, ctx) {
    const g = this.g;
    const sl = g.p.inv[slot]; if (!sl) return;
    const it = ITEMS[sl.id];
    this._sellSlot = slot; this._sellCtx = ctx || 'shop'; this._sellShop = this.g.shopOpen;
    this.$('sellItemName').textContent = (it.icon || '') + ' ' + (it.name || '') + ' (×' + sl.n + ')';
    const price = Math.floor((it.value || 1) * 0.8);
    this.$('sellPrice').textContent = 'Цена за 1: ' + price + ' 🪙';
    const inp = this.$('sellQty'); inp.value = sl.n; inp.max = sl.n; inp.min = 1;
    this.$('sellModal').hidden = false;
  }
  confirmSell() {
    const g = this.g;
    const slot = this._sellSlot;
    const sl = (slot >= 0 && g.p.inv[slot]) ? g.p.inv[slot] : null;
    if (!sl) { this.closeModal('sell'); return; }
    const qty = Math.max(1, Math.min(sl.n, Math.floor(+this.$('sellQty').value || 1)));
    g.sellItem(slot, qty, this._sellShop);
    this.closeModal('sell');
    if (this._sellCtx === 'shop') this.renderShop();
    else { this.selectedInvSlot = -1; this.renderInventory(); }
  }

  // ---------- карта ----------
  renderMap() {
    this.drawMap();
    const g = this.g;
    const info = this.$('mapInfo');
    const zoomBox = this.$('mapZoom');
    if (zoomBox) zoomBox.style.display = g.dungeon ? 'none' : 'flex';
    if (g.dungeon && g.dungeon.isArena) {
      info.innerHTML = `<div class="map-legend"><b>Арена</b> · PvP 1 на 1<br>В центре — боевая площадка, снаружи — зона зрителей и торговцы. Победитель — 3 победы над соперником, награда 500–1500 🪙.</div>
        <div class="map-legend"><span><i class="map-dot" style="background:#4a5a4a"></i>Пол</span><span><i class="map-dot" style="background:#22262e"></i>Стена и ограда</span><span><i class="map-dot" style="background:#ffd54a"></i>Ворота арены</span><span><i class="map-dot" style="background:#7cffb2"></i>Выход</span><span><i class="map-dot" style="background:#6fe8ff"></i>Вы</span></div>
        <div class="map-actions"><button class="btn small primary" data-act="tp">📍 Телепорт на спавн</button> <button class="btn small" data-act="leave">🚪 Покинуть арену</button> <button class="btn small" data-close>Закрыть</button></div>`;
    } else if (g.dungeon.isEternity) {
      info.innerHTML = `<div class="map-legend"><b>Подземелье вечности</b> · бесконечные коридоры<br>Глубина: ${g.dungeon.depth || 1}. Босс каждые 4 комнаты, враги всё сильнее.</div>
        <div class="map-legend"><span><i class="map-dot" style="background:#4a5a4a"></i>Пол</span><span><i class="map-dot" style="background:#22262e"></i>Стена</span><span><i class="map-dot" style="background:#7cffb2"></i>Выход (в начале)</span><span><i class="map-dot" style="background:#6fe8ff"></i>Вы</span><span><i class="map-dot" style="background:#ff5a5a"></i>Враги</span></div>
        <div class="map-actions"><button class="btn small primary" data-act="tp">📍 Телепорт на спавн</button> <button class="btn small" data-act="leave">🚪 Покинуть подземелье</button> <button class="btn small" data-close>Закрыть</button></div>`;
    } else if (g.dungeon) {
      info.innerHTML = `<div class="map-legend"><b>Подземелье «${g.dungeon.def.name}»</b> · опасность ${g.dungeon.def.lvl}<br>Босс: ${ENEMIES[g.dungeon.def.boss].name}${g.dungeon.bossDead ? ' · ПОБЕЖДЁН' : ''}</div>
        <div class="map-legend"><span><i class="map-dot" style="background:#4a5a4a"></i>Пол</span><span><i class="map-dot" style="background:#22262e"></i>Стена</span><span><i class="map-dot" style="background:#ff6b6b"></i>Зал босса</span><span><i class="map-dot" style="background:#7cffb2"></i>Выход</span><span><i class="map-dot" style="background:#6fe8ff"></i>Вы</span><span><i class="map-dot" style="background:#ff5a5a"></i>Враги</span></div>
        <div class="map-actions"><button class="btn small primary" data-act="tp">📍 Телепорт на спавн</button> <button class="btn small" data-act="leave">🚪 Покинуть подземелье</button> <button class="btn small" data-close>Закрыть</button></div>`;
    } else {
      info.innerHTML = `<div class="map-legend"><span><i class="map-dot" style="background:#5a9a52"></i>Трава</span><span><i class="map-dot" style="background:#3d7c45"></i>Лес</span><span><i class="map-dot" style="background:#8a9098"></i>Камни</span><span><i class="map-dot" style="background:#d6c283"></i>Песок</span><span><i class="map-dot" style="background:#2c6e9e"></i>Вода</span><span><i class="map-dot" style="background:#c58bff"></i>Порталы</span><span><i class="map-dot" style="background:#ffd54a"></i>Спавн и лавки</span><span><i class="map-dot" style="background:#6fe8ff"></i>Вы</span><span><i class="map-dot" style="background:#ff5a5a"></i>Враги</span></div>
        <div class="map-actions"><button class="btn small primary" data-act="tp">📍 Телепорт на спавн</button> <button class="btn small" data-close>Закрыть</button></div>`;
    }
    info.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'tp') { g.teleportSpawn(); this.closeModal('map'); }
      if (b.dataset.act === 'leave') { g.leaveDungeon(); this.closeModal('map'); }
    };
  }
  // Кэш рельефа мира для карты (строится один раз)
  buildWorldMapTerrain(n, ppt) {
    const c = document.createElement('canvas');
    c.width = n * ppt; c.height = n * ppt;
    const x = c.getContext('2d');
    const half = n / 2;
    const col = {
      [T.WATER]: '#2c6e9e', [T.SAND]: '#d6c283', [T.GRASS]: '#5a9a52',
      [T.FOREST]: '#3d7c45', [T.BIRCH]: '#7ab066', [T.STONE]: '#8a9098', [T.PATH]: '#b7a27d', [T.FIELD]: '#b8a84a',
    };
    const objCol = {
      [O.TREE]: 'rgba(18,58,24,0.6)', [O.ROCK]: '#666c74', [O.BUSH]: 'rgba(34,86,38,0.55)',
      [O.GOLDVEIN]: '#ffd54a', [O.CRYSTAL]: '#8af0ff', [O.RUBYVEIN]: '#ff5a6a', [O.EMERALDVEIN]: '#4ad97a', [O.COPPERVEIN]: '#d97a3a', [O.SILVERVEIN]: '#c0c6d0', [O.SULFURVEIN]: '#e6d35a', [O.FLOWER]: 'rgba(255,240,150,0.5)',
      [O.APPLE_TREE]: '#e8455a', [O.PEAR_TREE]: '#c9d94a', [O.PLUM_TREE]: '#8b3a8b', [O.WHEAT]: 'rgba(214,194,74,0.7)',
    };
    for (let ty = 0; ty < n; ty++) {
      for (let tx = 0; tx < n; tx++) {
        const wx = tx - half, wy = ty - half;
        const t = tileAt(wx, wy);
        x.fillStyle = col[t] || '#5a9a52';
        x.fillRect(tx * ppt, ty * ppt, ppt, ppt);
        if (t !== T.WATER && t !== T.PATH) {
          const o = objectAt(wx, wy);
          if (o && objCol[o]) {
            x.fillStyle = objCol[o];
            x.fillRect(tx * ppt, ty * ppt, ppt, ppt);
          }
        }
      }
    }
    // лёгкое затемнение к краям
    const gr = x.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.25, c.width / 2, c.height / 2, c.width * 0.72);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(4,8,16,0.55)');
    x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  drawMap() {
    const canvas = this.$('mapCanvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const g = this.g;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (g.dungeon) { this.drawDungeonMap(ctx, W, H, g); return; }
    // масштаб: 1 — весь мир (-210..210), больше — ближе к игроку
    const Z = Math.max(1, Math.min(3, this.mapZoom || 1));
    this.mapZoom = Z;
    const R = 210 / Z, S = W / (R * 2);
    const cx = Z > 1 ? g.player.x : 0, cy = Z > 1 ? g.player.y : 0;
    const M = (v) => W / 2 + (v - cx) * S;
    const My = (v) => H / 2 + (v - cy) * S;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28); ctx.clip();
    ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, W, H);
    // рисуем тайлы мира напрямую — так карта показывает любую область, а не только -210..210
    const col = {
      [T.WATER]: '#2c6e9e', [T.SAND]: '#d6c283', [T.GRASS]: '#5a9a52',
      [T.FOREST]: '#3d7c45', [T.BIRCH]: '#7ab066', [T.STONE]: '#8a9098', [T.PATH]: '#b7a27d', [T.FIELD]: '#b8a84a',
    };
    const objCol = {
      [O.TREE]: 'rgba(18,58,24,0.6)', [O.ROCK]: '#666c74', [O.BUSH]: 'rgba(34,86,38,0.55)',
      [O.GOLDVEIN]: '#ffd54a', [O.CRYSTAL]: '#8af0ff', [O.RUBYVEIN]: '#ff5a6a', [O.EMERALDVEIN]: '#4ad97a', [O.COPPERVEIN]: '#d97a3a', [O.SILVERVEIN]: '#c0c6d0', [O.SULFURVEIN]: '#e6d35a', [O.FLOWER]: 'rgba(255,240,150,0.5)',
      [O.APPLE_TREE]: '#e8455a', [O.PEAR_TREE]: '#c9d94a', [O.PLUM_TREE]: '#8b3a8b', [O.WHEAT]: 'rgba(214,194,74,0.7)',
    };
    ctx.imageSmoothingEnabled = false;
    const wx0 = Math.floor(cx - R), wy0 = Math.floor(cy - R);
    const wx1 = Math.ceil(cx + R), wy1 = Math.ceil(cy + R);
    for (let wy = wy0; wy <= wy1; wy++) {
      for (let wx = wx0; wx <= wx1; wx++) {
        const t = tileAt(wx, wy);
        ctx.fillStyle = col[t] || '#5a9a52';
        ctx.fillRect(M(wx), My(wy), S + 0.5, S + 0.5);
        if (t !== T.WATER && t !== T.PATH) {
          const o = objectAt(wx, wy);
          if (o && objCol[o]) { ctx.fillStyle = objCol[o]; ctx.fillRect(M(wx), My(wy), S + 0.5, S + 0.5); }
        }
      }
    }
    // сетка координат
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    ctx.font = '600 18px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let i = -200; i <= 200; i += 50) {
      const px0 = M(i), py0 = My(i);
      if (px0 >= 0 && px0 <= W) { ctx.beginPath(); ctx.moveTo(px0, 0); ctx.lineTo(px0, H); ctx.stroke(); if (i !== 0) ctx.fillText(String(i), px0 + 14, 8); }
      if (py0 >= 0 && py0 <= H) { ctx.beginPath(); ctx.moveTo(0, py0); ctx.lineTo(W, py0); ctx.stroke(); if (i !== 0) ctx.fillText(String(i), 8, py0 - 12); }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('Север ↑', W / 2, 8);
    // безопасная зона и спавн
    ctx.strokeStyle = 'rgba(111,232,255,0.6)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(M(0), My(0), 11 * S, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const glow = ctx.createRadialGradient(M(0), My(0), 2, M(0), My(0), 26);
    glow.addColorStop(0, 'rgba(255,224,102,0.85)'); glow.addColorStop(1, 'rgba(255,224,102,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(M(0), My(0), 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe066'; ctx.strokeStyle = '#3a2c08'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(M(0), My(0), 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // магазины и доски на спавне
    for (const s of SHOPS) {
      if (s.tx == null || s.ty == null) continue;
      ctx.fillStyle = s.color; ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(M(s.tx + 0.5), My(s.ty + 0.5), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    for (const b of BOARDS) {
      ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(M(b.tx + 0.5), My(b.ty + 0.5), 3, 0, Math.PI * 2); ctx.fill();
    }
    // рынок: палатки игроков
    ctx.font = '20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const st of MARKET.stalls) {
      const sx = M(st.x), sy = My(st.y);
      ctx.fillStyle = '#b98a2e'; ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(sx - 6, sy - 5, 12, 10, 3); ctx.fill(); ctx.stroke();
    }
    const mkx = M(MARKET.x), mky = My(MARKET.y) + 22;
    ctx.fillStyle = '#ffe9b0'; ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('🏪 Рынок', mkx, mky);
    // порталы
    ctx.font = '30px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of PORTALS) {
      const px = M(p.x), py = My(p.y);
      if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue;
      const grd = ctx.createRadialGradient(px, py, 2, px, py, 30);
      grd.addColorStop(0, p.arena ? 'rgba(255,213,74,0.7)' : 'rgba(197,139,255,0.7)'); grd.addColorStop(1, p.arena ? 'rgba(255,213,74,0)' : 'rgba(197,139,255,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(px, py, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1030'; ctx.strokeStyle = p.arena ? '#ffd54a' : '#c58bff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px, py, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(p.icon || '🌀', px, py + 1);
      const label = `${p.name} · ур. ${p.lvl}`;
      ctx.font = '600 20px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 16;
      const lx = Math.max(tw / 2 + 6, Math.min(W - tw / 2 - 6, px));
      const ly = py + 38;
      ctx.fillStyle = 'rgba(8,12,22,0.82)';
      ctx.beginPath(); ctx.roundRect(lx - tw / 2, ly - 13, tw, 26, 9); ctx.fill();
      ctx.fillStyle = p.arena ? '#ffe9b0' : '#e8dfff'; ctx.fillText(label, lx, ly + 1);
      ctx.font = '30px system-ui, sans-serif';
    }
    // крепости кланов
    ctx.font = '28px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const cl of (g.clanFortresses ? g.clanFortresses() : [])) {
      const f = cl.fortress; if (!f) continue;
      const px = M(f.x), py = My(f.y);
      if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue;
      ctx.fillStyle = 'rgba(255,213,74,0.25)'; ctx.beginPath(); ctx.arc(px, py, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1030'; ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px, py, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText('🏰', px, py + 1);
      const label = `Крепость «${cl.name}»`;
      ctx.font = '600 16px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 12;
      const lx = Math.max(tw / 2 + 6, Math.min(W - tw / 2 - 6, px));
      const ly = py + 30;
      ctx.fillStyle = 'rgba(8,12,22,0.82)';
      ctx.beginPath(); ctx.roundRect(lx - tw / 2, ly - 11, tw, 22, 8); ctx.fill();
      ctx.fillStyle = '#ffe9b0'; ctx.fillText(label, lx, ly);
      ctx.font = '28px system-ui, sans-serif';
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // другие игроки
    for (const rp of (g.remotePlayers || [])) {
      ctx.fillStyle = '#7cffb2'; ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(M(rp.x), My(rp.y), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // враги
    ctx.lineWidth = 1.5;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const ex = M(e.x), ey = My(e.y);
      if (ex < 0 || ey < 0 || ex > W || ey > H) continue;
      ctx.fillStyle = e.isBoss ? '#ffd54a' : '#ff5a5a';
      ctx.strokeStyle = e.isBoss ? 'rgba(90,60,0,0.85)' : 'rgba(40,0,0,0.8)';
      ctx.beginPath(); ctx.arc(ex, ey, e.isBoss ? 8 : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (e.isBoss) {
        ctx.fillStyle = '#2a1c05'; ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('👑', ex, ey + 1);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
    }
    // игрок
    const px = M(g.player.x), py = My(g.player.y);
    const pglow = ctx.createRadialGradient(px, py, 2, px, py, 28);
    pglow.addColorStop(0, 'rgba(111,232,255,0.8)'); pglow.addColorStop(1, 'rgba(111,232,255,0)');
    ctx.fillStyle = pglow; ctx.beginPath(); ctx.arc(px, py, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6fe8ff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const heading = Math.atan2(g.player.dy || 0, g.player.dx || 1);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(heading) * 18, py + Math.sin(heading) * 18); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.restore();
  }

  drawDungeonMap(ctx, W, H, g) {
    const d = g.dungeon;
    const theme = THEMES[d.def.theme] || THEMES.moss;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28); ctx.clip();
    const bg = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.72);
    bg.addColorStop(0, '#151d2e'); bg.addColorStop(1, '#080d17');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const pad = 44;
    const scale = Math.min((W - pad * 2) / d.W, (H - pad * 2) / d.H);
    const ox = (W - d.W * scale) / 2, oy = (H - d.H * scale) / 2;
    const inBoss = (tx, ty) => d.bossRoom && tx >= d.bossRoom.x && tx < d.bossRoom.x + d.bossRoom.w && ty >= d.bossRoom.y && ty < d.bossRoom.y + d.bossRoom.h;
    for (let ty = 0; ty < d.H; ty++) for (let tx = 0; tx < d.W; tx++) {
      const t = d.tiles[ty * d.W + tx];
      if (t === 0) continue;
      const x = ox + tx * scale, y = oy + ty * scale;
      if (t === 2) {
        ctx.fillStyle = theme.wall; ctx.fillRect(x, y, scale + 0.6, scale + 0.6);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, scale + 0.6, Math.max(1.5, scale * 0.14));
      } else if (t === 3) {
        ctx.fillStyle = '#ffd54a'; ctx.fillRect(x, y, scale + 0.6, scale + 0.6);
      } else {
        ctx.fillStyle = inBoss(tx, ty) ? theme.floor[1] : ((tx + ty) % 2 ? theme.floor[0] : theme.floor[1]);
        ctx.fillRect(x, y, scale + 0.6, scale + 0.6);
      }
    }
    // зал босса
    if (d.bossRoom) {
      const b = d.bossRoom;
      const bx = ox + b.x * scale, by = oy + b.y * scale, bw = b.w * scale, bh = b.h * scale;
      ctx.fillStyle = 'rgba(220,70,70,0.16)'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(255,107,107,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([10, 7]);
      ctx.strokeRect(bx + 1.5, by + 1.5, bw - 3, bh - 3); ctx.setLineDash([]);
      ctx.font = '700 20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255,180,180,0.9)'; ctx.fillText('Зал босса', bx + bw / 2, by - 8);
    }
    // выход
    const ex = ox + d.exit.x * scale, ey = oy + d.exit.y * scale;
    const eglow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 26);
    eglow.addColorStop(0, 'rgba(124,255,178,0.8)'); eglow.addColorStop(1, 'rgba(124,255,178,0)');
    ctx.fillStyle = eglow; ctx.beginPath(); ctx.arc(ex, ey, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7cffb2'; ctx.strokeStyle = '#0a2014'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ex, ey, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0a2014'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ВЫХОД', ex, ey + 24);
    // враги
    for (const e of g.enemies) {
      if (e.dead) continue;
      const x = ox + e.x * scale, y = oy + e.y * scale;
      const rr = e.isBoss ? 10 : 5;
      ctx.fillStyle = e.isBoss ? '#ffd54a' : '#ff5a5a';
      ctx.strokeStyle = 'rgba(20,0,0,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (e.isBoss) {
        ctx.fillStyle = '#2a1c05'; ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('👑', x, y + 1);
      }
    }
    // игрок
    const px = ox + g.player.x * scale, py = oy + g.player.y * scale;
    const pglow = ctx.createRadialGradient(px, py, 2, px, py, 26);
    pglow.addColorStop(0, 'rgba(111,232,255,0.8)'); pglow.addColorStop(1, 'rgba(111,232,255,0)');
    ctx.fillStyle = pglow; ctx.beginPath(); ctx.arc(px, py, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6fe8ff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  onMapClick(e) { /* ничего, карта информативная */ }

  // ---------- кланы ----------
  renderClan() {
    const g = this.g;
    const body = this.$('clanBody');
    const clan = g.clan;
    if (!clan) {
      // список кланов
      const clans = (window.__bb_clans || []);
      let listHtml = '';
      // загрузим кланы из social
      const all = (window.bbClansList) ? window.bbClansList() : [];
      listHtml = all.length ? all.map(c => `<div class="clan-row"><b>${escapeHtml(c.name)}</b> [${escapeHtml(c.tag)}] · ур. ${c.level} · ${c.members.length} чел. <button class="btn xs" data-act="join" data-id="${c.id}">Вступить</button></div>`).join('') : '<div class="empty-note">Кланов пока нет. Создайте первый!</div>';
      body.innerHTML = `
        <div class="clan-create">
          <h3>Создать клан</h3>
          <div class="row"><input id="clanName" placeholder="Название клана" maxlength="20"><input id="clanTag" placeholder="Тег (2-5)" maxlength="5"></div>
          <button class="btn small primary" data-act="create">Создать</button>
        </div>
        <div class="clan-list"><h3>Все кланы</h3>${listHtml}</div>`;
      // подтянем список кланов
      this.refreshClanList(body);
    } else {
      const lvl = clanLevel(clan.treasury);
      const perk = clanPerks(clan);
      const members = clan.members.map(m => `<div class="clan-member ${m.name === g.p.name ? 'me' : ''}">${m.role === 'leader' ? '★ ' : ''}${escapeHtml(m.name)}${m.name === g.p.name ? ' (вы)' : ''} <span class="role">${m.role === 'leader' ? 'лидер' : 'участник'}</span></div>`).join('');
      const isLeader = clan.leader.toLowerCase() === g.p.name.toLowerCase();
      body.innerHTML = `
        <div class="clan-card">
          <div class="clan-head"><span class="clan-tag">[${escapeHtml(clan.tag)}]</span> <b>${escapeHtml(clan.name)}</b> <span class="clan-lvl">Уровень ${lvl}</span></div>
          <div class="clan-stats">Казна: ${clan.treasury} 🪙 · Бонус: +${Math.round((perk.xp - 1) * 100)}% опыта, +${Math.round((perk.gold - 1) * 100)}% золота</div>
          <div class="clan-members"><h4>Участники (${clan.members.length}/12)</h4>${members}</div>
          <div class="clan-actions">
            <div class="row"><input id="donateAmt" type="number" min="1" value="100" placeholder="Сумма"><button class="btn xs primary" data-act="donate">Пожертвовать</button></div>
            <button class="btn xs" data-act="leave">Покинуть клан</button>
            ${clan.fortress ? `<button class="btn xs primary" data-act="tpfortress">🏰 Телепорт в крепость</button>` : ''}
            ${isLeader ? `<button class="btn xs danger" data-act="disband">Распустить</button>` : ''}
          </div>
          ${isLeader ? `<div class="clan-kick"><h4>Исключить участника</h4><div class="row"><input id="kickName" placeholder="Ник"><button class="btn xs danger" data-act="kick">Исключить</button></div></div>` : ''}
        </div>`;
    }
  }
  refreshClanList(body) {
    // загрузим кланы через динамический импорт
    import('./social.js').then(m => {
      const all = m.loadClans();
      window.bbClansList = () => all.map(c => ({ ...c, level: m.clanLevel(c.treasury) }));
      // перерисуем список
      const list = body.querySelector('.clan-list');
      if (list) {
        const html = all.length ? all.map(c => `<div class="clan-row"><b>${escapeHtml(c.name)}</b> [${escapeHtml(c.tag)}] · ур. ${m.clanLevel(c.treasury)} · ${c.members.length} чел. <button class="btn xs" data-act="join" data-id="${c.id}">Вступить</button></div>`).join('') : '<div class="empty-note">Кланов пока нет. Создайте первый!</div>';
        list.innerHTML = `<h3>Все кланы</h3>${html}`;
      }
    });
  }
  onClanClick(e) {
    const g = this.g;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    import('./social.js').then(m => {
      if (act === 'create') {
        const name = this.$('clanName').value, tag = this.$('clanTag').value;
        const res = m.createClan({ name, tag, leader: g.p.name });
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); g.save(); this.renderClan(); }
      } else if (act === 'join') {
        const res = m.joinClan(+b.dataset.id, g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); g.save(); this.renderClan(); }
      } else if (act === 'donate') {
        const amt = +this.$('donateAmt').value;
        if (g.p.gold < amt) { this.toast('Не хватает золота', 'warn'); return; }
        const res = m.donateToClan(g.p.name, amt);
        if (res.ok) { g.p.gold -= res.amount; g.refreshClan(); g.save(); this.toast(res.msg, 'good'); this.renderClan(); }
        else this.toast(res.msg, 'warn');
      } else if (act === 'leave') {
        const res = m.leaveClan(g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); g.save(); this.renderClan(); }
      } else if (act === 'disband') {
        const res = m.disbandClan(g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); g.save(); this.renderClan(); }
      } else if (act === 'tpfortress') {
        if (g.dungeon) g.leaveDungeon();
        g.enterClanFortress(clan.id);
        this.closeModal('clan');
      } else if (act === 'kick') {
        const target = this.$('kickName').value;
        const res = m.kickMember(g.p.name, target);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); g.save(); this.renderClan(); }
      }
    });
  }

  // ---------- инфо (патчноут / лидеры) ----------
  renderInfo() {
    const body = this.$('infoBody');
    if (this.infoView === 'news') {
      this.$('infoTitle').textContent = 'Новости';
      const news = this.news || [];
      if (!news.length) { body.innerHTML = '<div class="empty-note">Новостей пока нет.</div>'; return; }
      let html = '';
      for (const n of [...news].reverse()) {
        html += `<div class="patch-sec"><h4>${escapeHtml(n.title || 'Новость')} <span class="dim" style="font-weight:400">· ${new Date(n.t || 0).toLocaleString()} · ${escapeHtml(n.author || '')}</span></h4><div>${escapeHtml(n.text || '').replace(/\n/g, '<br>')}</div></div>`;
      }
      body.innerHTML = html;
      return;
    }
    if (this.infoView === 'patch') {
      this.$('infoTitle').textContent = 'Патчноут';
      import('./patches.js').then(m => {
        const p = m.CURRENT_PATCH;
        let html = `<div class="patch-head"><span class="patch-ver">${p.version}</span> · ${p.date} · ${p.title}</div>`;
        for (const sec of p.sections) {
          html += `<div class="patch-sec"><h4>${sec.h}</h4><ul>${sec.items.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
        }
        body.innerHTML = html;
      });
    } else {
      this.$('infoTitle').textContent = 'Доска лидеров';
      this.renderLeaders(body);
    }
  }
  renderLeaders(body) {
    import('./auth.js').then(async auth => {
      const soc = await import('./social.js');
        const rawUsers = await auth.listUsers();
        setRankUsers(rawUsers);
        const users = rawUsers.filter(u => u && u.profile && u.name && String(u.name).toLowerCase() !== 'undefined' && !u.banned && (u.profile.level || 1) <= 100).map(u => {
          const p = u.profile;
          return { name: u.name, admin: u.admin, clan: p.clan ? (soc.loadClans().find(c => c.id === p.clan) || null) : null, level: Math.min(100, Math.max(1, Math.floor(+p.level || 1))), xpTotal: (p.stats && p.stats.xpTotal) || 0, kills: (p.stats && p.stats.kills) || 0, gold: p.gold || 0, bosses: (p.stats && p.stats.bosses) || 0, dungeons: Object.keys(p.dungeons || {}).length };
        }).sort((a, b) => b.level - a.level || b.xpTotal - a.xpTotal);
        const clans = soc.loadClans().map(c => ({ ...c, level: soc.clanLevel(c.treasury) })).sort((a, b) => b.level - a.level || b.treasury - a.treasury);
        let html = `<div class="lb-tabs"><button class="tab ${this.infoTab === 'players' ? 'active' : ''}" data-tab="players">Игроки</button><button class="tab ${this.infoTab === 'clans' ? 'active' : ''}" data-tab="clans">Кланы</button></div>`;
        if (this.infoTab === 'players') {
          const rankOf = (i) => rankByPlace(i);
          html += `<div class="lb-table"><div class="lb-head"><span>#</span><span>Игрок</span><span>Ранг</span><span>Клан</span><span>Ур.</span><span>Опыт</span><span>Убийств</span><span>Боссов</span></div>`;
          users.slice(0, 20).forEach((u, i) => {
            const me = u.name === this.g.p.name ? ' me' : '';
            const rk = rankOf(i);
            html += `<div class="lb-row${me}"><span>${i + 1}</span><span>${u.admin ? '👑 ' : ''}${escapeHtml(u.name)}</span><span class="lb-rank" style="color:${rk.color}">${rk.name}</span><span>${u.clan ? '[' + escapeHtml(u.clan.tag) + ']' : '—'}</span><span>${u.level}</span><span>${u.xpTotal}</span><span>${u.kills}</span><span>${u.bosses}</span></div>`;
          });
          if (!users.length) html += `<div class="empty-note">Пока никого нет</div>`;
          html += `</div>`;
        } else {
          html += `<div class="lb-table lb-clans"><div class="lb-head"><span>#</span><span>Клан</span><span>Ур.</span><span>Участников</span><span>Казна</span></div>`;
          clans.slice(0, 20).forEach((c, i) => {
            const me = this.g.clan && this.g.clan.id === c.id ? ' me' : '';
            html += `<div class="lb-row${me}"><span>${i + 1}</span><span>[${escapeHtml(c.tag)}] ${escapeHtml(c.name)}</span><span>${c.level}</span><span>${c.members.length}</span><span>${c.treasury}</span></div>`;
          });
          if (!clans.length) html += `<div class="empty-note">Кланов пока нет</div>`;
          html += `</div>`;
        }
        body.innerHTML = html;
        body.onclick = (e) => {
          const b = e.target.closest('[data-tab]');
          if (b) { this.infoTab = b.dataset.tab; this.renderInfo(); }
        };
    });
  }
  onInfoClick(e) {
    const b = e.target.closest('[data-tab]');
    if (b) { this.infoTab = b.dataset.tab; this.renderInfo(); }
  }

  // ---------- админ ----------
  renderAdmin() {
    const g = this.g;
    const body = this.$('adminBody');
    if (!g.isAdmin()) { body.innerHTML = '<div class="empty-note">Доступ запрещён.</div>'; return; }
    const itemOpts = Object.keys(ITEMS).map(id => `<option value="${id}">${ITEMS[id].icon} ${ITEMS[id].name}</option>`).join('');
    const mobOpts = Object.keys(ENEMIES).map(id => `<option value="${id}">${ENEMIES[id].name}${ENEMIES[id].boss ? ' (босс)' : ''}</option>`).join('');
    const myId = Net.getMyId ? Net.getMyId() : null;
    const online = (Net.getPlayers ? Net.getPlayers() : []).filter(p => p && p.id && p.id !== myId && p.id !== 'undefined');
    const plOpts = online.map(p => `<option value="${p.id}" data-name="${escapeHtml(p.name || 'Игрок')}">${escapeHtml(p.name || 'Игрок')}${p.d ? ' (в подземелье)' : ''}</option>`).join('');
    const playersSec = `<div class="admin-sec"><h3>Игроки в сети</h3>
        ${online.length ? `<select id="adPlayer">${plOpts}</select>
        <div class="row"><button class="btn xs primary" data-act="tpplayer">📍 Телепорт к игроку</button><button class="btn xs" data-act="spectate">👁 Следить</button><button class="btn xs danger" data-act="banplayer">🚫 Забанить</button></div>
        <div class="dim">Телепорт перенесёт тебя к выбранному игроку в мире. Слежка — камера идёт за игроком, в панели виден его инвентарь и снаряжение.</div>` : '<div class="empty-note">Других игроков в сети нет.</div>'}
      </div>`;
    body.innerHTML = `
      ${playersSec}
      <div class="admin-sec"><h3>Предметы</h3>
        <div class="row"><select id="adItem">${itemOpts}</select><input id="adCount" type="number" min="1" max="999" value="5"><button class="btn xs primary" data-act="give">Выдать</button></div>
      </div>
      <div class="admin-sec"><h3>Уровень и ресурсы</h3>
        <div class="row"><input id="adLevel" type="number" min="1" max="999" value="${g.p.level}" placeholder="Уровень"><button class="btn xs primary" data-act="setlevel">Установить</button></div>
        <div class="row"><button class="btn xs" data-act="gold">+1000 🪙</button><button class="btn xs" data-act="diamonds">+100 💎</button><button class="btn xs" data-act="heal">Полное HP</button></div>
      </div>
      <div class="admin-sec"><h3>Мобы</h3>
        <div class="row"><select id="adMob">${mobOpts}</select><input id="adMobCount" type="number" min="1" max="20" value="3"><button class="btn xs primary" data-act="spawn">Призвать</button><button class="btn xs danger" data-act="killnear">Убить всех вокруг</button><button class="btn xs danger" data-act="killtype">Убить выбранный тип</button></div>
      </div>
      <div class="admin-sec"><h3>Игрок</h3>
        <div class="row"><input id="adX" type="number" step="0.1" value="${g.player.x.toFixed(1)}" placeholder="X"><input id="adY" type="number" step="0.1" value="${g.player.y.toFixed(1)}" placeholder="Y"><button class="btn xs primary" data-act="tp">Телепорт</button></div>
        <div class="row"><button class="btn xs" data-act="god">${g.god ? 'Бессмертие: ВКЛ' : 'Бессмертие: ВЫКЛ'}</button><button class="btn xs" data-act="noclip">${g.noclip ? 'Ноклип: ВКЛ' : 'Ноклип: ВЫКЛ'}</button><button class="btn xs" data-act="equipall">Выдать снаряжение</button></div>
      </div>
      <div class="admin-sec"><h3>Тех. обслуживание</h3>
        <div class="row"><button class="btn xs ${window.__bb_maint ? 'danger' : 'primary'}" data-act="maint">${window.__bb_maint ? 'Выключить (сейчас ВКЛ)' : 'Включить (сейчас ВЫКЛ)'}</button></div>
        <div class="dim">Экран «Игра на техническом обслуживании» для всех игроков. Флаг в Firebase: DatabaseV2/maintenance</div>
      </div>
      <div class="admin-sec"><h3>Новости на доску</h3>
        <div class="row"><input id="adNewsTitle" type="text" maxlength="60" placeholder="Заголовок" style="flex:1"><button class="btn xs primary" data-act="publishnews">Опубликовать</button></div>
        <textarea id="adNewsText" rows="3" maxlength="500" placeholder="Текст новости" style="width:100%;margin-top:6px"></textarea>
        <div class="dim">Публикуется на доску «Новости» на спавне. Видно всем игрокам.</div>
      </div>
      <div class="admin-sec"><h3>Бот Gemini в чате</h3>
        <div class="row"><input id="adGeminiKey" type="password" placeholder="Gemini API ключ" style="flex:1" value="${localStorage.getItem('bb_gemini_key') || ''}"><button class="btn xs primary" data-act="geminisave">Сохранить</button><button class="btn xs ${localStorage.getItem('bb_gemini_on') === '1' ? 'danger' : ''}" data-act="geminibot">${localStorage.getItem('bb_gemini_on') === '1' ? 'Выключить' : 'Включить'}</button></div>
        <div class="dim">Бот отвечает в чате на сообщения, где есть «бот» или «gemini» или «/». Ключ хранится только в этом браузере.</div>
      </div>
      <div class="admin-sec"><h3>Жалобы на читеров</h3>
        <div class="admin-reports">${(this._reports || []).map(r => `<div class="report-row">${escapeHtml(r.reporter)} → ${escapeHtml(r.target)} <span class="dim">${new Date(r.t || 0).toLocaleString()}</span></div>`).join('') || '<div class="empty-note">Жалоб нет</div>'}</div>
        <div class="row"><button class="btn xs danger" data-act="clearreports">Очистить</button></div>
      </div>
      ${this.adminMsg ? `<div class="admin-msg">${this.adminMsg}</div>` : ''}`;
  }
  // ---------- слежка админа за игроком ----------
  startSpectate(id) {
    const p = (Net.getPlayers ? Net.getPlayers() : []).find(x => x.id === id);
    if (!p) { this.toast('Игрок уже не в сети.', 'warn'); return; }
    this.g.spectate = { id: p.id, name: p.name || 'Игрок' };
    this.spectate = { id: p.id, name: p.name || 'Игрок', profile: null };
    this.closeModal('admin');
    const el = this.$('spectate'); if (el) el.hidden = false;
    this.renderSpectate();
    this.refreshSpectate();
    if (this._specTimer) clearInterval(this._specTimer);
    this._specTimer = setInterval(() => { if (this.spectate && this.g.spectate) this.refreshSpectate(); }, 5000);
    this.toast(`Слежка за игроком ${this.spectate.name}. WASD и атака отключены, пока следишь.`, 'info');
  }
  stopSpectate() {
    if (this.g) this.g.spectate = null;
    this.spectate = null;
    if (this._specTimer) { clearInterval(this._specTimer); this._specTimer = null; }
    const el = this.$('spectate'); if (el) el.hidden = true;
  }
  async refreshSpectate() {
    if (!this.spectate) return;
    try {
      const auth = await import('./auth.js');
      const users = await auth.listUsers();
      const u = users.find(x => x.name && this.spectate && x.name.toLowerCase() === this.spectate.name.toLowerCase());
      if (this.spectate) { this.spectate.profile = (u && u.profile) || null; this.renderSpectate(); }
    } catch (e) {}
  }
  renderSpectate() {
    const el = this.$('spectate'); if (!el || !this.spectate) return;
    const sp = this.spectate, prof = sp.profile;
    let html = `<div class="spec-head"><b>👁 Слежка: ${escapeHtml(sp.name)}</b><button class="x" data-act="stop">✕</button></div>`;
    if (!prof) {
      html += `<div class="empty-note">Профиль загружается…</div>`;
    } else {
      const w = prof.equip && prof.equip.weapon ? ITEMS[prof.equip.weapon] : null;
      const a = prof.equip && prof.equip.armor ? ITEMS[prof.equip.armor] : null;
      const ax = prof.equip && prof.equip.axe ? ITEMS[prof.equip.axe] : null;
      const pk = prof.equip && prof.equip.pick ? ITEMS[prof.equip.pick] : null;
      const inv = (prof.inv || []).filter(sl => sl && ITEMS[sl.id]);
      html += `<div class="spec-stats"><span>Ур. <b>${prof.level || 1}</b></span><span>HP <b>${Math.round(prof.hp || 0)}</b></span><span>🪙 <b>${prof.gold || 0}</b></span><span>💎 <b>${prof.diamonds || 0}</b></span></div>`;
      html += `<div class="spec-sec"><h4>Снаряжение</h4><div class="spec-equip"><span>⚔ ${w ? w.icon + ' ' + escapeHtml(w.name) : 'Кулаки'}</span><span>🪓 ${ax ? ax.icon + ' ' + escapeHtml(ax.name) : 'Нет топора'}</span><span>⛏ ${pk ? pk.icon + ' ' + escapeHtml(pk.name) : 'Нет кирки'}</span><span>🛡 ${a ? a.icon + ' ' + escapeHtml(a.name) : 'Нет брони'}</span></div></div>`;
      html += `<div class="spec-sec"><h4>Инвентарь (${inv.length})</h4>`;
      if (!inv.length) html += `<div class="empty-note">Пусто</div>`;
      else {
        html += `<div class="spec-inv">` + inv.map(sl => {
          const it = ITEMS[sl.id];
          return `<span class="spec-item" title="${escapeHtml(it.name)}">${it.icon} ${escapeHtml(it.name)}${it.type !== 'weapon' && it.type !== 'armor' ? ' ×' + (sl.n || 1) : ''}</span>`;
        }).join('') + `</div>`;
      }
      html += `</div>`;
    }
    html += `<div class="row"><button class="btn xs" data-act="refresh">🔄 Обновить</button><button class="btn xs danger" data-act="stop">Стоп</button></div>`;
    el.innerHTML = html;
  }
  onSpectateClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'refresh') this.refreshSpectate();
    else if (b.dataset.act === 'stop') this.stopSpectate();
  }

  onAdminClick(e) {
    const g = this.g;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    let res = null;
    if (act === 'give') res = g.adminGive(this.$('adItem').value, +this.$('adCount').value);
    else if (act === 'setlevel') res = g.adminSetLevel(+this.$('adLevel').value);
    else if (act === 'gold') res = g.adminAdd('gold', 1000);
    else if (act === 'diamonds') res = g.adminAdd('diamonds', 100);
    else if (act === 'heal') res = g.adminHeal();
    else if (act === 'spawn') res = g.adminSpawn(this.$('adMob').value, +this.$('adMobCount').value);
    else if (act === 'killnear') res = g.adminKillNear();
    else if (act === 'killtype') res = g.adminKillType(this.$('adMob').value);
    else if (act === 'tp') res = g.adminTeleport(+this.$('adX').value, +this.$('adY').value);
    else if (act === 'tpplayer') {
      const sel = this.$('adPlayer');
      if (!sel || !sel.value) { this.adminMsg = 'Других игроков в сети нет.'; this.renderAdmin(); return; }
      res = g.adminTeleportToPlayer(sel.value);
    }
    else if (act === 'spectate') {
      const sel = this.$('adPlayer');
      if (!sel || !sel.value) { this.adminMsg = 'Других игроков в сети нет.'; this.renderAdmin(); return; }
      this.startSpectate(sel.value);
      return;
    }
    else if (act === 'banplayer') {
      const sel = this.$('adPlayer');
      if (!sel || !sel.value) { this.adminMsg = 'Других игроков в сети нет.'; this.renderAdmin(); return; }
      const name = sel.options[sel.selectedIndex]?.dataset?.name || sel.options[sel.selectedIndex]?.textContent || '';
      const cleanName = name.replace(/ \(в подземелье\)$/, '').trim();
      if (!cleanName) { this.adminMsg = 'Игрок не выбран.'; this.renderAdmin(); return; }
      import('./net.js').then(async N => {
        const ok = await N.banUserRemote(cleanName, true);
        try { await N.removePlayersByName(cleanName); } catch (e) {}
        this.adminMsg = ok ? `Игрок ${cleanName} забанен.` : 'Не удалось забанить.';
        this.toast(this.adminMsg, ok ? 'good' : 'warn');
        this.renderAdmin();
      });
      return;
    }
    else if (act === 'god') res = g.adminToggleGod();
    else if (act === 'noclip') res = g.adminToggleNoclip();
    else if (act === 'equipall') res = g.adminEquipAll();
    else if (act === 'clearreports') { import('./net.js').then(N => N.clearReports()); this.adminMsg = 'Жалобы очищены.'; this.renderAdmin(); return; }
    else if (act === 'publishnews') {
      const title = (this.$('adNewsTitle').value || '').trim();
      const text = (this.$('adNewsText').value || '').trim();
      if (!title || !text) { this.adminMsg = 'Введите заголовок и текст.'; this.renderAdmin(); return; }
      import('./net.js').then(async N => {
        N.initDb && N.initDb();
        const list = await N.loadNewsRemote();
        const arr = Array.isArray(list) ? list : [];
        arr.push({ title, text, author: g.p.name, t: Date.now() });
        if (arr.length > 20) arr.splice(0, arr.length - 20);
        const ok = await N.saveNewsRemote(arr);
        this.news = arr;
        this.adminMsg = ok ? 'Новость опубликована.' : 'Не удалось сохранить новость.';
        this.toast(this.adminMsg, ok ? 'good' : 'warn');
        this.renderAdmin();
        if (ok && this.infoView === 'news') this.renderInfo();
      });
      return;
    }
    else if (act === 'maint') {
      import('./net.js').then(async N => {
        const r = await N.setMaintenance(!window.__bb_maint);
        this.adminMsg = r.msg;
        this.toast(r.msg, r.ok ? 'good' : 'warn');
        this.renderAdmin();
        setTimeout(() => this.renderAdmin(), 600);
      });
      return;
    }
    else if (act === 'geminisave') {
      const key = (this.$('adGeminiKey').value || '').trim();
      localStorage.setItem('bb_gemini_key', key);
      this.adminMsg = key ? 'Ключ сохранён.' : 'Ключ удалён.';
      this.toast(this.adminMsg, 'good');
      this.renderAdmin();
      return;
    }
    else if (act === 'geminibot') {
      const on = localStorage.getItem('bb_gemini_on') === '1';
      localStorage.setItem('bb_gemini_on', on ? '0' : '1');
      this.adminMsg = on ? 'Бот выключен.' : 'Бот включён.';
      this.toast(this.adminMsg, 'good');
      this.renderAdmin();
      if (!on) import('./net.js').then(N => N.chatSend('Gemini', '🤖 Gemini бот включён. Пишите «бот» или «gemini» в чат.')).catch(() => {});
      return;
    }
    if (res) { this.adminMsg = res.msg; this.toast(res.msg, res.ok ? 'good' : 'warn'); this.renderAdmin(); }
  }
}

window.ITEMS = ITEMS; window.ENEMIES = ENEMIES;

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
