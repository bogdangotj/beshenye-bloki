import { ITEMS, ENEMIES, SHOPS, BOARDS, FISTS, UPGRADES, upgradeCost } from './data.js';
import { PORTALS } from './dungeons.js';
import { clanLevel, clanPerks } from './social.js';
import { CURRENT_PATCH } from './patches.js';
export default class UI {
  constructor(game) {
    this.g = game;
    this.$ = (id) => document.getElementById(id);
    this.toastT = null;
    this._cache = {};
    this.infoView = 'patch';
    this.infoTab = 'players';
    this.adminMsg = '';
    this.selectedInvSlot = -1;
    this._dragSlot = -1;
    this.bind();
  }

  bind() {
    // кнопки HUD
    this.$('btnInv').addEventListener('click', () => this.toggleInventory());
    this.$('btnMap').addEventListener('click', () => this.toggleMap());
    this.$('btnClan').addEventListener('click', () => this.toggleClan());
    const bc = this.$('btnChat'); if (bc) bc.addEventListener('click', () => this.toggleChat());
    const ba = this.$('btnAdmin');
    if (ba) ba.addEventListener('click', () => this.toggleAdmin());
    this.$('btnLogout').addEventListener('click', () => this.g.hooks.onLogout && this.g.hooks.onLogout());
    const qs = this.$('quickS'), ql = this.$('quickL');
    if (qs) qs.addEventListener('click', () => this.g.usePotion('s'));
    if (ql) ql.addEventListener('click', () => this.g.usePotion('l'));
    // закрытие модалок по клику на фон и по data-close
    for (const id of ['invModal', 'shopModal', 'mapModal', 'clanModal', 'infoModal', 'adminModal']) {
      const m = this.$(id);
      if (!m) continue;
      m.addEventListener('click', (e) => {
        if (e.target === m || e.target.hasAttribute('data-close')) this.closeModal(id.replace('Modal', ''));
      });
    }
    // клавиатура
    window.addEventListener('keydown', (e) => this.onKey(e));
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
    // карта
    this.$('mapCanvas').addEventListener('click', (e) => this.onMapClick(e));
    // клан
    this.$('clanBody').addEventListener('click', (e) => this.onClanClick(e));
    // инфо
    this.$('infoBody').addEventListener('click', (e) => this.onInfoClick(e));
    // админ
    this.$('adminBody').addEventListener('click', (e) => this.onAdminClick(e));
    // чат
    const ci = this.$('chatInput');
    if (ci) ci.addEventListener('keydown', (e) => { if (e.key === 'Enter') { this.sendChat(); e.preventDefault(); } });
    const cc = document.querySelector('[data-close-chat]');
    if (cc) cc.addEventListener('click', () => this.toggleChat(false));
  }

  onKey(e) {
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
        else if (n.type === 'board') this.openInfo(n.id === 'patch' ? 'patch' : 'leaders');
        else if (n.type === 'dungeon') g.enterDungeon(n.id);
        else if (n.type === 'exit') g.leaveDungeon();
      }
    } else if (e.code === 'KeyQ') { g.usePotion('s'); }
    else if (e.code === 'KeyR') { g.usePotion('l'); }
    else if (e.code === 'Escape') {
      this.closeModal('inv'); this.closeModal('shop'); this.closeModal('map'); this.closeModal('clan'); this.closeModal('info'); this.closeModal('admin'); this.toggleChat(false);
    }
  }

  updateHud(h) {
    this.$('hudLvl').textContent = 'Ур. ' + h.lvl;
    this.$('hudName').textContent = h.name + (h.admin ? ' 👑' : '');
    this.$('hudHpText').textContent = Math.ceil(h.hp) + ' / ' + h.maxHp;
    this.$('hudHpFill').style.width = Math.max(0, Math.min(100, h.hp / h.maxHp * 100)) + '%';
    this.$('hudXpText').textContent = h.xp + ' / ' + h.need;
    this.$('hudXpFill').style.width = Math.max(0, Math.min(100, h.xp / h.need * 100)) + '%';
    this.$('hudGold').textContent = h.gold;
    this.$('hudDia').textContent = h.diamonds;
    this.$('hudZone').textContent = h.zone;
    this.$('hudCoords').textContent = h.coords.x.toFixed(1) + ', ' + h.coords.y.toFixed(1);
    this.$('hudHint').textContent = h.hint || '';
    const qS = this.$('qS'), qL = this.$('qL');
    if (qS) qS.textContent = this.g.countItem('potion_s');
    if (qL) qL.textContent = this.g.countItem('potion_l');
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
    if (name === 'info') this.renderInfo();
    if (name === 'admin') this.renderAdmin();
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
    const atBottom = (log.scrollTop + log.clientHeight >= log.scrollHeight - 20);
    log.innerHTML = msgs.map(m => `<div><span class="name">${escapeHtml(m.name || 'Игрок')}:</span> ${escapeHtml(m.text || '')}</div>`).join('');
    if (atBottom) log.scrollTop = log.scrollHeight;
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
    if (!Net.chatSendThrottled(g.p.name, text)) this.toast('Слишком часто. Подождите 2 сек.', 'warn');
  }
  async handleCommand(text) {
    const g = this.g;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').trim();
    const Net = await import('./net.js');
    if (cmd === '/help') {
      this.systemChat('Команды: /help · /tp <ник> (запрос на телепорт, игрок должен принять) · /kick <ник> (жалоба на читера админу)');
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
    this.systemChat('Неизвестная команда. /help — список.');
  }
  systemChat(text) {
    const log = this.$('chatLog'); if (!log) return;
    const d = document.createElement('div'); d.className = 'sys'; d.textContent = text;
    log.appendChild(d); log.scrollTop = log.scrollHeight;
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
    const w = p.equip.weapon, a = p.equip.armor;
    eq.innerHTML = `<div class="eq-row"><span>⚔️ Оружие:</span> <b>${w ? ITEMS[w].name : 'кулаки'}</b> ${w ? `<button class="btn xs" data-act="unequip" data-slot="weapon">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>🛡 Броня:</span> <b>${a ? ITEMS[a].name : 'нет'}</b> ${a ? `<button class="btn xs" data-act="unequip" data-slot="armor">Снять</button>` : ''}</div>
                    <div class="eq-row"><span>Ячейки:</span> ${p.inv.length}/${cap}</div>`;
    eq.onclick = (e) => {
      const b = e.target.closest('[data-act="unequip"]');
      if (b) { g.unequip(b.dataset.slot); this.renderInventory(); }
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
      detail.innerHTML = `<div class="inv-detail-head"><span class="ic">${it.icon}</span> <b>${it.name}</b> ×${sl.n}</div>
        <div class="inv-detail-desc">${it.desc || (it.type === 'mat' ? 'Материал для крафта.' : '')}</div>
        ${stats.length ? `<div class="inv-detail-stats">${stats.join(' · ')}</div>` : ''}
        <div class="inv-detail-acts">
          ${(it.type === 'weapon' || it.type === 'armor') ? '<button class="btn xs primary" data-act="equip-sel">Экипировать</button>' : ''}
          ${(it.type === 'food' || it.type === 'potion') ? '<button class="btn xs primary" data-act="use-sel">Использовать</button>' : ''}
          ${it.type !== 'weapon' && it.type !== 'armor' ? '<button class="btn xs" data-act="sell-sel">Продать</button>' : ''}
        </div>`;
      detail.onclick = (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const i = this.selectedInvSlot;
        if (b.dataset.act === 'equip-sel') { g.equipFromInv(i); this.renderInventory(); this.toast('Экипировано: ' + it.name, 'good'); }
        if (b.dataset.act === 'use-sel') { g.consumeItem(sl.id); this.renderInventory(); }
        if (b.dataset.act === 'sell-sel') { g.sellItem(i); this.selectedInvSlot = -1; this.renderInventory(); }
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
      if (it.type === 'weapon' || it.type === 'armor') { g.equipFromInv(i); this.toast('Экипировано: ' + it.name, 'good'); }
      else if (it.type === 'food' || it.type === 'potion') { g.consumeItem(sl.id); }
    }
    this.renderInventory();
  }

  // ---------- магазин ----------
  renderShop() {
    const g = this.g;
    const shop = SHOPS.find(s => s.id === g.shopOpen);
    if (!shop) return;
    this.$('shopTitle').textContent = shop.name + ' ' + shop.icon;
    const tabs = this.$('shopTabs');
    tabs.innerHTML = `<button class="tab ${this._shopTab !== 'sell' ? 'active' : ''}" data-tab="buy">Купить</button><button class="tab ${this._shopTab === 'sell' ? 'active' : ''}" data-tab="sell">Продать</button>`;
    tabs.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this._shopTab = b.dataset.tab; this.renderShop(); } };
    const grid = this.$('shopGrid'); grid.innerHTML = '';
    if (this._shopTab === 'sell') {
      const items = g.p.inv.map((sl, i) => ({ sl, i })).filter(o => { const it = ITEMS[o.sl.id]; return it.type !== 'weapon' && it.type !== 'armor'; });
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
        const price = (it.type === 'weapon' || it.type === 'armor') ? `${it.gold} 🪙${it.diamonds ? ' · ' + it.diamonds + ' 💎' : ''}` : `${it.price || it.value} 🪙`;
        const c = document.createElement('div'); c.className = 'shop-card';
        c.innerHTML = `<div class="ic">${it.icon}</div><div class="nm">${it.name}</div><div class="desc">${it.desc || ''}</div><div class="pr">${price}</div><button class="btn xs primary" data-act="buy" data-id="${id}">Купить</button>`;
        grid.appendChild(c);
      }
      for (const id of (shop.upgrades || [])) {
        const u = UPGRADES[id]; if (!u) continue;
        const n = g.p.upgrades[id] || 0;
        const cost = upgradeCost(id, n);
        const price = `${cost.gold} 🪙${cost.diamonds ? ' · ' + cost.diamonds + ' 💎' : ''}`;
        const c = document.createElement('div'); c.className = 'shop-card';
        c.innerHTML = `<div class="ic">${u.icon}</div><div class="nm">${u.name} (ур. ${n})</div><div class="desc">${u.desc}</div><div class="pr">${price}</div><button class="btn xs primary" data-act="upgrade" data-id="${id}">Улучшить</button>`;
        grid.appendChild(c);
      }
    }
  }
  onShopClick(e) {
    const g = this.g;
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'buy') { g.buyItem(b.dataset.id); this.renderShop(); }
    if (b.dataset.act === 'sell') { g.sellItem(+b.dataset.i); this.renderShop(); }
    if (b.dataset.act === 'upgrade') { g.buyUpgrade(b.dataset.id); this.renderShop(); }
  }

  // ---------- карта ----------
  renderMap() {
    this.drawMap();
    const g = this.g;
    const info = this.$('mapInfo');
    if (g.dungeon) {
      info.innerHTML = `<div class="map-legend"><b>Подземелье «${g.dungeon.def.name}»</b> · опасность ${g.dungeon.def.lvl}<br>Босс: ${ENEMIES[g.dungeon.def.boss].name}${g.dungeon.bossDead ? ' · ПОБЕЖДЁН' : ''}</div>
        <div class="map-actions"><button class="btn small" data-act="leave">🚪 Покинуть подземелье</button> <button class="btn small" data-close>Закрыть</button></div>`;
    } else {
      info.innerHTML = `<div class="map-legend">Телепорт на спавн: точка (0.5, 0.5)</div>
        <div class="map-actions"><button class="btn small primary" data-act="tp">📍 Телепорт на спавн</button> <button class="btn small" data-close>Закрыть</button></div>`;
    }
    info.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'tp') { g.teleportSpawn(); this.closeModal('map'); }
      if (b.dataset.act === 'leave') { g.leaveDungeon(); this.closeModal('map'); }
    };
  }
  drawMap() {
    const canvas = this.$('mapCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = '#0a0f1a'; ctx.fillRect(0, 0, w, h);
    const g = this.g;
    if (g.dungeon) {
      const d = g.dungeon;
      const scale = Math.min(w / (d.W + 2), h / (d.H + 2));
      const ox = (w - d.W * scale) / 2, oy = (h - d.H * scale) / 2;
      for (let ty = 0; ty < d.H; ty++) for (let tx = 0; tx < d.W; tx++) {
        const t = d.tiles[ty * d.W + tx];
        if (t === 0) continue;
        ctx.fillStyle = t === 2 ? '#3a3a46' : (d.bossRoom && tx >= d.bossRoom.x && tx < d.bossRoom.x + d.bossRoom.w && ty >= d.bossRoom.y && ty < d.bossRoom.y + d.bossRoom.h ? '#5a2a2a' : '#4a5a4a');
        ctx.fillRect(ox + tx * scale, oy + ty * scale, scale + 0.5, scale + 0.5);
      }
      // враги
      ctx.fillStyle = '#ff5a5a';
      for (const e of g.enemies) { ctx.beginPath(); ctx.arc(ox + e.x * scale, oy + e.y * scale, Math.max(2, scale * 0.4), 0, Math.PI * 2); ctx.fill(); }
      // босс
      const boss = g.enemies.find(e => e.isBoss && !e.dead);
      if (boss) { ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.arc(ox + boss.x * scale, oy + boss.y * scale, Math.max(3, scale * 0.7), 0, Math.PI * 2); ctx.fill(); }
      // игрок
      ctx.fillStyle = '#6fe8ff'; ctx.beginPath(); ctx.arc(ox + g.player.x * scale, oy + g.player.y * scale, Math.max(3, scale * 0.5), 0, Math.PI * 2); ctx.fill();
      // выход
      ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(ox + d.exit.x * scale, oy + d.exit.y * scale, Math.max(2, scale * 0.4), 0, Math.PI * 2); ctx.fill();
      return;
    }
    // мир
    const scale = 3.2, cx = w / 2, cy = h / 2;
    const px = (x) => cx + x * scale, py = (y) => cy + y * scale;
    // сетка
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let i = -60; i <= 60; i += 10) { ctx.beginPath(); ctx.moveTo(cx + i * scale, 0); ctx.lineTo(cx + i * scale, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, cy + i * scale); ctx.lineTo(w, cy + i * scale); ctx.stroke(); }
    // вода/объекты грубо
    ctx.fillStyle = 'rgba(26,107,156,0.5)';
    // безопасная зона
    ctx.strokeStyle = 'rgba(111,232,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 11 * scale, 0, Math.PI * 2); ctx.stroke();
    // спавн
    ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    // магазины
    ctx.fillStyle = '#ffd54a';
    for (const s of SHOPS) { ctx.beginPath(); ctx.arc(px(s.tx + 0.5), py(s.ty + 0.5), 4, 0, Math.PI * 2); ctx.fill(); }
    // доски
    ctx.fillStyle = '#c9a227';
    for (const b of BOARDS) { ctx.beginPath(); ctx.arc(px(b.tx + 0.5), py(b.ty + 0.5), 4, 0, Math.PI * 2); ctx.fill(); }
    // порталы
    ctx.fillStyle = '#c58bff';
    for (const p of PORTALS) { ctx.beginPath(); ctx.arc(px(p.x), py(p.y), 5, 0, Math.PI * 2); ctx.fill(); }
    // враги
    ctx.fillStyle = '#ff5a5a';
    for (const e of g.enemies) { ctx.beginPath(); ctx.arc(px(e.x), py(e.y), 2.5, 0, Math.PI * 2); ctx.fill(); }
    // игрок
    ctx.fillStyle = '#6fe8ff'; ctx.beginPath(); ctx.arc(px(g.player.x), py(g.player.y), 4, 0, Math.PI * 2); ctx.fill();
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
      listHtml = all.length ? all.map(c => `<div class="clan-row"><b>${c.name}</b> [${c.tag}] · ур. ${c.level} · ${c.members.length} чел. <button class="btn xs" data-act="join" data-id="${c.id}">Вступить</button></div>`).join('') : '<div class="empty-note">Кланов пока нет. Создайте первый!</div>';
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
      const members = clan.members.map(m => `<div class="clan-member ${m.name === g.p.name ? 'me' : ''}">${m.role === 'leader' ? '★ ' : ''}${m.name}${m.name === g.p.name ? ' (вы)' : ''} <span class="role">${m.role === 'leader' ? 'лидер' : 'участник'}</span></div>`).join('');
      const isLeader = clan.leader.toLowerCase() === g.p.name.toLowerCase();
      body.innerHTML = `
        <div class="clan-card">
          <div class="clan-head"><span class="clan-tag">[${clan.tag}]</span> <b>${clan.name}</b> <span class="clan-lvl">Уровень ${lvl}</span></div>
          <div class="clan-stats">Казна: ${clan.treasury} 🪙 · Бонус: +${Math.round((perk.xp - 1) * 100)}% опыта, +${Math.round((perk.gold - 1) * 100)}% золота</div>
          <div class="clan-members"><h4>Участники (${clan.members.length}/12)</h4>${members}</div>
          <div class="clan-actions">
            <div class="row"><input id="donateAmt" type="number" min="1" value="100" placeholder="Сумма"><button class="btn xs primary" data-act="donate">Пожертвовать</button></div>
            <button class="btn xs" data-act="leave">Покинуть клан</button>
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
        const html = all.length ? all.map(c => `<div class="clan-row"><b>${c.name}</b> [${c.tag}] · ур. ${m.clanLevel(c.treasury)} · ${c.members.length} чел. <button class="btn xs" data-act="join" data-id="${c.id}">Вступить</button></div>`).join('') : '<div class="empty-note">Кланов пока нет. Создайте первый!</div>';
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
        if (res.ok) { g.refreshClan(); this.renderClan(); }
      } else if (act === 'join') {
        const res = m.joinClan(+b.dataset.id, g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); this.renderClan(); }
      } else if (act === 'donate') {
        const amt = +this.$('donateAmt').value;
        if (g.p.gold < amt) { this.toast('Не хватает золота', 'warn'); return; }
        const res = m.donateToClan(g.p.name, amt);
        if (res.ok) { g.p.gold -= res.amount; g.refreshClan(); this.toast(res.msg, 'good'); this.renderClan(); }
        else this.toast(res.msg, 'warn');
      } else if (act === 'leave') {
        const res = m.leaveClan(g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); this.renderClan(); }
      } else if (act === 'disband') {
        const res = m.disbandClan(g.p.name);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); this.renderClan(); }
      } else if (act === 'kick') {
        const target = this.$('kickName').value;
        const res = m.kickMember(g.p.name, target);
        this.toast(res.msg, res.ok ? 'good' : 'warn');
        if (res.ok) { g.refreshClan(); this.renderClan(); }
      }
    });
  }

  // ---------- инфо (патчноут / лидеры) ----------
  renderInfo() {
    const body = this.$('infoBody');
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
        const users = (await auth.listUsers()).filter(u => u.profile).map(u => {
          const p = u.profile;
          return { name: u.name, admin: u.admin, clan: p.clan ? (soc.loadClans().find(c => c.id === p.clan) || null) : null, level: p.level || 1, xpTotal: (p.stats && p.stats.xpTotal) || 0, kills: (p.stats && p.stats.kills) || 0, gold: p.gold || 0, bosses: (p.stats && p.stats.bosses) || 0, dungeons: Object.keys(p.dungeons || {}).length };
        }).sort((a, b) => b.level - a.level || b.xpTotal - a.xpTotal);
        const clans = soc.loadClans().map(c => ({ ...c, level: soc.clanLevel(c.treasury) })).sort((a, b) => b.level - a.level || b.treasury - a.treasury);
        let html = `<div class="lb-tabs"><button class="tab ${this.infoTab === 'players' ? 'active' : ''}" data-tab="players">Игроки</button><button class="tab ${this.infoTab === 'clans' ? 'active' : ''}" data-tab="clans">Кланы</button></div>`;
        if (this.infoTab === 'players') {
          const rankOf = (i) => {
            const names = ['Платина', 'Алмаз', 'Золото', 'Серебро', 'Железо', 'Медь', 'Камень'];
            const colors = ['#d9e6f2', '#6fe8ff', '#ffd54a', '#c9d1db', '#9aa0ae', '#c9804a', '#8b8574'];
            const lim = [3, 6, 9, 12, 15, 18];
            let k = 0; while (k < lim.length && i >= lim[k]) k++;
            return { name: names[k], color: colors[k] };
          };
          html += `<div class="lb-table"><div class="lb-head"><span>#</span><span>Игрок</span><span>Ранг</span><span>Клан</span><span>Ур.</span><span>Опыт</span><span>Убийств</span><span>Боссов</span></div>`;
          users.slice(0, 20).forEach((u, i) => {
            const me = u.name === this.g.p.name ? ' me' : '';
            const rk = rankOf(i);
            html += `<div class="lb-row${me}"><span>${i + 1}</span><span>${u.admin ? '👑 ' : ''}${u.name}</span><span class="lb-rank" style="color:${rk.color}">${rk.name}</span><span>${u.clan ? '[' + u.clan.tag + ']' : '—'}</span><span>${u.level}</span><span>${u.xpTotal}</span><span>${u.kills}</span><span>${u.bosses}</span></div>`;
          });
          if (!users.length) html += `<div class="empty-note">Пока никого нет</div>`;
          html += `</div>`;
        } else {
          html += `<div class="lb-table lb-clans"><div class="lb-head"><span>#</span><span>Клан</span><span>Ур.</span><span>Участников</span><span>Казна</span></div>`;
          clans.slice(0, 20).forEach((c, i) => {
            const me = this.g.clan && this.g.clan.id === c.id ? ' me' : '';
            html += `<div class="lb-row${me}"><span>${i + 1}</span><span>[${c.tag}] ${c.name}</span><span>${c.level}</span><span>${c.members.length}</span><span>${c.treasury}</span></div>`;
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
    body.innerHTML = `
      <div class="admin-sec"><h3>Предметы</h3>
        <div class="row"><select id="adItem">${itemOpts}</select><input id="adCount" type="number" min="1" max="999" value="5"><button class="btn xs primary" data-act="give">Выдать</button></div>
      </div>
      <div class="admin-sec"><h3>Уровень и ресурсы</h3>
        <div class="row"><input id="adLevel" type="number" min="1" max="999" value="${g.p.level}" placeholder="Уровень"><button class="btn xs primary" data-act="setlevel">Установить</button></div>
        <div class="row"><button class="btn xs" data-act="gold">+1000 🪙</button><button class="btn xs" data-act="diamonds">+100 💎</button><button class="btn xs" data-act="heal">Полное HP</button></div>
      </div>
      <div class="admin-sec"><h3>Мобы</h3>
        <div class="row"><select id="adMob">${mobOpts}</select><input id="adMobCount" type="number" min="1" max="20" value="3"><button class="btn xs primary" data-act="spawn">Призвать</button><button class="btn xs danger" data-act="killnear">Убить всех вокруг</button></div>
      </div>
      <div class="admin-sec"><h3>Игрок</h3>
        <div class="row"><input id="adX" type="number" step="0.1" value="${g.player.x.toFixed(1)}" placeholder="X"><input id="adY" type="number" step="0.1" value="${g.player.y.toFixed(1)}" placeholder="Y"><button class="btn xs primary" data-act="tp">Телепорт</button></div>
        <div class="row"><button class="btn xs" data-act="god">${g.god ? 'Бессмертие: ВКЛ' : 'Бессмертие: ВЫКЛ'}</button><button class="btn xs" data-act="equipall">Выдать снаряжение</button></div>
      </div>
      <div class="admin-sec"><h3>Жалобы на читеров</h3>
        <div class="admin-reports">${(this._reports || []).map(r => `<div class="report-row">${escapeHtml(r.reporter)} → ${escapeHtml(r.target)} <span class="dim">${new Date(r.t || 0).toLocaleString()}</span></div>`).join('') || '<div class="empty-note">Жалоб нет</div>'}</div>
        <div class="row"><button class="btn xs danger" data-act="clearreports">Очистить</button></div>
      </div>
      ${this.adminMsg ? `<div class="admin-msg">${this.adminMsg}</div>` : ''}`;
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
    else if (act === 'tp') res = g.adminTeleport(+this.$('adX').value, +this.$('adY').value);
    else if (act === 'god') res = g.adminToggleGod();
    else if (act === 'equipall') res = g.adminEquipAll();
    else if (act === 'clearreports') { import('./net.js').then(N => N.clearReports()); this.adminMsg = 'Жалобы очищены.'; this.renderAdmin(); return; }
    if (res) { this.adminMsg = res.msg; this.toast(res.msg, res.ok ? 'good' : 'warn'); this.renderAdmin(); }
  }
}

window.ITEMS = ITEMS; window.ENEMIES = ENEMIES;

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
