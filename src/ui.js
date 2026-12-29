// Интерфейс: HUD, инвентарь, магазин, карта, уведомления
import { ITEMS, FISTS, SHOPS, UPGRADES, ENEMIES, T, upgradeCost } from './data.js';
import { tileAt } from './world.js';

const MAP_COLORS = {
  [T.GRASS]: '#4c9647', [T.FOREST]: '#35733b', [T.SAND]: '#d6bf78',
  [T.WATER]: '#3574b5', [T.STONE]: '#7d8188', [T.PATH]: '#c9b98f',
};
const MAP_R = 48; // радиус карты в блоках

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => Math.round(n).toLocaleString('ru-RU');

function shortDesc(id) {
  const it = ITEMS[id];
  if (it.type === 'weapon') return `Урон ${it.dmg} · ${(1 / it.speed).toFixed(1)} уд/с · дальность ${it.range.toFixed(2)} бл.`;
  if (it.type === 'armor') return `Защита ${it.def}`;
  if (it.desc) return it.desc;
  return `Материал · продажа ${it.value} 🪙`;
}

function itemTitle(id) {
  const it = ITEMS[id];
  let s = it.name;
  if (it.type === 'weapon') s += `\nУрон: ${it.dmg}\nСкорость: ${(1 / it.speed).toFixed(1)} уд/с\nДальность: ${it.range.toFixed(2)} блока`;
  else if (it.type === 'armor') s += `\nЗащита: ${it.def}`;
  else if (it.desc) s += `\n${it.desc}`;
  if (it.value) s += `\nЦена продажи: ${it.value} 🪙`;
  return s;
}

function priceHtml(gold, dia) {
  let s = '';
  if (gold) s += `<span class="p-gold">🪙 ${fmt(gold)}</span>`;
  if (dia) s += `<span class="p-dia">💎 ${fmt(dia)}</span>`;
  return s || '<span class="p-gold">Бесплатно</span>';
}

export class UI {
  constructor(game) {
    this.g = game;
    this.modal = null;        // null | 'inv' | 'shop' | 'map'
    this.shopId = null;
    this.shopTab = 'buy';
    this.deathLost = 0;
    this.deathShown = false;
    this._cache = {};
    this.$ = id => document.getElementById(id);

    // кнопки HUD
    this.$('btnInv').addEventListener('click', () => this.toggleInventory());
    this.$('btnMap').addEventListener('click', () => this.toggleMap());
    this.$('quickS').addEventListener('click', () => this.g.usePotion('s'));
    this.$('quickL').addEventListener('click', () => this.g.usePotion('l'));

    // клики по подложке закрывают окно
    for (const id of ['invModal', 'shopModal', 'mapModal']) {
      this.$(id).addEventListener('mousedown', e => { if (e.target === this.$(id)) this.closeModal(); });
    }
    // делегирование кликов
    this.$('invModal').addEventListener('click', e => this.onInvClick(e));
    this.$('shopModal').addEventListener('click', e => this.onShopClick(e));
    this.$('mapModal').addEventListener('click', e => this.onMapClick(e));

    // горячие клавиши интерфейса
    this._onKey = e => this.onKey(e);
    window.addEventListener('keydown', this._onKey);
  }

  // ---------- горячие клавиши ----------
  onKey(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.repeat) return;
    switch (e.code) {
      case 'Escape':
        if (this.modal) { e.preventDefault(); this.closeModal(); }
        break;
      case 'KeyI':
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        this.toggleInventory();
        break;
      case 'KeyM':
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        this.toggleMap();
        break;
      case 'KeyE':
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (this.modal === 'shop') this.closeModal();
        else if (!this.modal && this.g.nearShop && !this.g.dead) this.openShop(this.g.nearShop.id);
        break;
      case 'KeyQ':
        if (!this.modal && !this.g.dead) { e.preventDefault(); this.g.usePotion('s'); }
        break;
      case 'KeyR':
        if (!this.modal && !this.g.dead) { e.preventDefault(); this.g.usePotion('l'); }
        break;
      default: break;
    }
  }

  // ---------- уведомления ----------
  toast(msg, kind = 'info') {
    if (!msg) return;
    const box = this.$('toasts');
    // не дублируем одинаковый текст подряд
    const last = box.lastElementChild;
    if (last && last.dataset.msg === msg && !last.classList.contains('out')) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.dataset.msg = msg;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 2200);
    while (box.children.length > 5) box.firstElementChild.remove();
  }

  // ---------- HUD ----------
  updateHud(h) {
    const c = this._cache;
    const set = (key, val, fn) => { if (c[key] !== val) { c[key] = val; fn(val); } };
    const $ = this.$;
    set('name', h.name, v => { $('hudName').textContent = v; });
    set('lvl', h.level, v => { $('hudLvl').textContent = v; });
    set('hpPct', Math.round(Math.max(0, h.hp) / h.maxHp * 100), v => { $('hudHpFill').style.width = v + '%'; });
    set('hpTxt', h.hp + '/' + h.maxHp, () => { $('hudHpText').textContent = `${fmt(h.hp)} / ${fmt(h.maxHp)}`; });
    set('xpPct', Math.round(Math.min(1, h.xp / h.xpNeed) * 100), v => { $('hudXpFill').style.width = v + '%'; });
    set('xpTxt', h.xp + '/' + h.xpNeed, () => { $('hudXpText').textContent = `${fmt(h.xp)} / ${fmt(h.xpNeed)} XP`; });
    set('gold', h.gold, v => { $('hudGold').textContent = fmt(v); });
    set('dia', h.diamonds, v => { $('hudDia').textContent = fmt(v); });
    set('zone', h.zone, v => { $('hudZone').textContent = v; });
    set('coords', h.coords[0] + ',' + h.coords[1], () => { $('hudCoords').textContent = `X ${h.coords[0]} · Y ${h.coords[1]}`; });
    set('potS', h.potS, v => { $('qS').textContent = v; $('quickS').classList.toggle('empty', v === 0); });
    set('potL', h.potL, v => { $('qL').textContent = v; $('quickL').classList.toggle('empty', v === 0); });
    set('hint', h.nearShop || '-', v => {
      const el = $('hudHint');
      if (v && v !== '-') { el.textContent = `E — открыть магазин «${v}»`; el.classList.add('shop'); }
      else { el.textContent = 'ЛКМ или Пробел — удар · WASD — движение · I — инвентарь · M — карта'; el.classList.remove('shop'); }
    });

    // экран смерти
    if (h.dead !== this.deathShown) {
      this.deathShown = h.dead;
      $('death').classList.toggle('hidden', !h.dead);
    }
    if (h.dead) {
      const t = h.deadT.toFixed(1);
      const txt = this.deathLost > 0
        ? `Возрождение через ${t} с · потеряно ${this.deathLost} 🪙`
        : `Возрождение через ${t} с`;
      set('deathT', txt, v => { $('deathText').textContent = v; });
    }
  }

  showDeath(on, lost) {
    this.deathLost = lost || 0;
    this.deathShown = !!on;
    this.$('death').classList.toggle('hidden', !on);
    if (on) {
      this._cache.deathT = null;
      this.closeModal();
    }
  }

  // ---------- модальные окна ----------
  openModal(which) {
    this.modal = which;
    this.$('invModal').classList.toggle('hidden', which !== 'inv');
    this.$('shopModal').classList.toggle('hidden', which !== 'shop');
    this.$('mapModal').classList.toggle('hidden', which !== 'map');
    this.g.pause(true);
  }

  closeModal() {
    if (!this.modal) return;
    this.modal = null;
    this.$('invModal').classList.add('hidden');
    this.$('shopModal').classList.add('hidden');
    this.$('mapModal').classList.add('hidden');
    this.g.pause(false);
  }

  toggleInventory() {
    if (this.modal === 'inv') { this.closeModal(); return; }
    if (this.g.dead) return;
    this.openModal('inv');
    this.renderInventory();
  }

  toggleMap() {
    if (this.modal === 'map') { this.closeModal(); return; }
    if (this.g.dead) return;
    this.openModal('map');
    this.renderMap();
  }

  openShop(shopId) {
    if (this.g.dead) return;
    this.shopId = shopId;
    this.shopTab = 'buy';
    this.openModal('shop');
    this.renderShop();
  }

  // ---------- инвентарь ----------
  renderInventory() {
    const g = this.g, p = g.p, st = g.stats();
    g.ensureCapacity();
    const cap = st.capacity;
    const wIt = p.equip.weapon ? ITEMS[p.equip.weapon] : FISTS;
    const aIt = p.equip.armor ? ITEMS[p.equip.armor] : null;

    const eqSlot = (slot, label) => {
      const id = p.equip[slot], it = id ? ITEMS[id] : null;
      const emptyName = slot === 'weapon' ? 'Кулаки · урон 5' : 'Нет брони';
      const title = it ? esc(itemTitle(id)) + '&#10;Клик — снять' : (label + ': пусто');
      return `<button class="eqslot ${it ? 'filled' : ''}" data-unequip="${slot}" ${it ? '' : 'disabled'} title="${title}">
        <span class="eqlabel">${label}</span>
        <span class="eqic">${it ? it.icon : '—'}</span>
        <span class="eqname">${it ? it.name : emptyName}</span>
      </button>`;
    };

    let slots = '';
    for (let i = 0; i < cap; i++) {
      const s = p.inv[i], it = s ? ITEMS[s.id] : null;
      const cls = it ? (it.type === 'mat' ? 'mat' : '') : '';
      slots += `<button class="slot ${it ? 'filled' : ''} ${cls}" data-slot="${i}" ${it ? '' : 'disabled'} title="${it ? esc(itemTitle(s.id)) : ''}">
        <span class="ic">${it ? it.icon : ''}</span>${s && s.n > 1 ? `<span class="cnt">${s.n}</span>` : ''}
      </button>`;
    }

    const html = `<div class="panel inv-panel" role="dialog" aria-label="Инвентарь">
      <div class="panel-head">
        <h2>🎒 Инвентарь</h2>
        <span class="head-note">Клик по оружию или броне — надеть. Клик по зелью или ягодам — использовать.</span>
        <button class="x" data-close title="Закрыть (Esc)">✕</button>
      </div>
      <div class="inv-body">
        <div class="inv-left">
          <div class="eq-row">${eqSlot('weapon', 'Оружие')}${eqSlot('armor', 'Броня')}</div>
          <div class="stats">
            <div><span>Урон удара</span><b>${st.dmg}</b></div>
            <div><span>Защита</span><b>${st.def}</b></div>
            <div><span>Скорость</span><b>${st.speed.toFixed(1)} бл/с</b></div>
            <div><span>Шанс крита</span><b>${Math.round(st.crit * 100)}%</b></div>
            <div><span>Макс. HP</span><b>${st.maxHp}</b></div>
            <div><span>Уровень</span><b>${p.level}</b></div>
            <div><span>Убито врагов</span><b>${p.stats.kills || 0}</b></div>
            <div><span>Добыто объектов</span><b>${p.stats.mined || 0}</b></div>
          </div>
          <div class="equipped-note">В руке: ${wIt.name} (урон ${wIt.dmg})${aIt ? `<br>Броня: ${aIt.name} (защита ${aIt.def})` : '<br>Броня: нет'}</div>
        </div>
        <div class="inv-right">
          <div class="inv-grid">${slots}</div>
          <div class="inv-foot">Занято ${p.inv.filter(Boolean).length} из ${cap} ячеек · ⚔️ оружие и 🛡️ броня надеваются кликом, материалы продаются торговцу 💰 на спавне</div>
        </div>
      </div>
    </div>`;
    this.$('invModal').innerHTML = html;
  }

  onInvClick(e) {
    const t = e.target.closest('[data-close],[data-unequip],[data-slot]');
    if (!t) return;
    if (t.hasAttribute('data-close')) { this.closeModal(); return; }
    const g = this.g;
    if (t.dataset.unequip) {
      const r = g.unequip(t.dataset.unequip);
      if (!r.ok && r.msg) this.toast(r.msg, 'warn');
      this.renderInventory();
      return;
    }
    if (t.dataset.slot !== undefined) {
      const i = +t.dataset.slot;
      const s = g.p.inv[i];
      if (!s) return;
      const it = ITEMS[s.id];
      if (it.type === 'weapon' || it.type === 'armor') {
        const r = g.equipFromInv(s.id);
        if (!r.ok && r.msg) this.toast(r.msg, 'warn');
      } else if (it.type === 'food' || it.type === 'potion') {
        const r = g.consumeItem(s.id);
        if (r.msg) this.toast(r.msg, r.ok ? 'good' : 'warn');
      } else {
        this.toast('Это материал. Продайте его торговцу 💰 на спавне.', 'info');
      }
      this.renderInventory();
    }
  }

  // ---------- магазин ----------
  renderShop() {
    const g = this.g, p = g.p;
    const shop = SHOPS.find(s => s.id === this.shopId);
    if (!shop) { this.closeModal(); return; }
    const tab = this.shopTab;

    let list = '';
    if (tab === 'buy') {
      list += '<div class="shop-section">Товары</div>';
      for (const id of shop.sells) {
        const it = ITEMS[id];
        const gold = it.gold || 0, dia = it.diamonds || 0;
        const can = p.gold >= gold && p.diamonds >= dia;
        list += `<div class="card">
          <div class="card-ic">${it.icon}</div>
          <div class="card-info"><b>${it.name}</b><span>${shortDesc(id)}</span></div>
          <div class="card-buy">
            <div class="price">${priceHtml(gold, dia)}</div>
            <button class="btn small ${can ? 'primary' : 'cant'}" data-buy="${id}">Купить</button>
          </div>
        </div>`;
      }
      if (shop.upgrades && shop.upgrades.length) {
        list += '<div class="shop-section">Улучшения навсегда</div>';
        for (const id of shop.upgrades) {
          const up = UPGRADES[id];
          const n = p.upgrades[id] || 0;
          const c = upgradeCost(id, n);
          const can = p.gold >= c.gold && p.diamonds >= c.diamonds;
          list += `<div class="card upg">
            <div class="card-ic">${up.icon}</div>
            <div class="card-info"><b>${up.name}${n ? ` <span class="dim">· ур. ${n}</span>` : ''}</b><span>${up.desc}</span></div>
            <div class="card-buy">
              <div class="price">${priceHtml(c.gold, c.diamonds)}</div>
              <button class="btn small ${can ? 'primary' : 'cant'}" data-upg="${id}">Купить</button>
            </div>
          </div>`;
        }
      }
    } else {
      // продажа: суммируем материалы, еду и зелья
      const counts = new Map();
      for (const s of p.inv) {
        if (!s) continue;
        const it = ITEMS[s.id];
        if (!it || it.value <= 0) continue;
        if (it.type !== 'mat' && it.type !== 'food' && it.type !== 'potion') continue;
        counts.set(s.id, (counts.get(s.id) || 0) + s.n);
      }
      if (!counts.size) {
        list = '<div class="empty-note">Нечего продавать.<br>Материалы, ягоды и зелья появятся здесь.</div>';
      } else {
        list += '<div class="shop-section">Ваши предметы · цена 80% от стоимости</div>';
        for (const [id, n] of counts) {
          const it = ITEMS[id];
          const gain = Math.max(1, Math.floor(it.value * n * 0.8));
          list += `<div class="card">
            <div class="card-ic">${it.icon}</div>
            <div class="card-info"><b>${it.name} ×${n}</b><span>${shortDesc(id)}</span></div>
            <div class="card-buy">
              <div class="price"><span class="p-gold">+ 🪙 ${fmt(gain)}</span></div>
              <button class="btn small" data-sell="${id}">Продать</button>
            </div>
          </div>`;
        }
      }
    }

    const html = `<div class="panel shop-panel" role="dialog" aria-label="${esc(shop.name)}">
      <div class="panel-head">
        <div class="shop-title">
          <span class="shop-ic" style="background:${shop.color}">${shop.icon}</span>
          <div><h2>${shop.name}</h2><span class="dim">Магазин на спавне</span></div>
        </div>
        <span class="wallet"><span class="g">🪙 ${fmt(p.gold)}</span> · <span class="d">💎 ${fmt(p.diamonds)}</span></span>
        <button class="x" data-close title="Закрыть (Esc)">✕</button>
      </div>
      <div class="shop-tabs">
        <button class="tab ${tab === 'buy' ? 'active' : ''}" data-tab="buy">Купить</button>
        <button class="tab ${tab === 'sell' ? 'active' : ''}" data-tab="sell">Продать</button>
      </div>
      <div class="shop-list">${list}</div>
    </div>`;
    this.$('shopModal').innerHTML = html;
  }

  onShopClick(e) {
    const t = e.target.closest('[data-close],[data-tab],[data-buy],[data-upg],[data-sell]');
    if (!t) return;
    const g = this.g;
    if (t.hasAttribute('data-close')) { this.closeModal(); return; }
    if (t.dataset.tab) { this.shopTab = t.dataset.tab; this.renderShop(); return; }
    let r = null;
    if (t.dataset.buy) r = g.buyItem(this.shopId, t.dataset.buy);
    else if (t.dataset.upg) r = g.buyUpgrade(this.shopId, t.dataset.upg);
    else if (t.dataset.sell) r = g.sellItem(t.dataset.sell);
    if (r) {
      if (r.msg) this.toast(r.msg, r.ok ? 'good' : 'warn');
      this.renderShop();
      this._cache = {}; // заставить HUD обновиться
    }
  }

  // ---------- карта ----------
  renderMap() {
    const g = this.g, pl = g.player;
    const dist = Math.round(Math.hypot(pl.x, pl.y));
    const html = `<div class="panel map-panel" role="dialog" aria-label="Карта мира">
      <div class="panel-head">
        <h2>🗺️ Карта мира</h2>
        <span class="wallet"><span class="g">🪙 ${fmt(g.p.gold)}</span> · <span class="d">💎 ${fmt(g.p.diamonds)}</span></span>
        <button class="x" data-close title="Закрыть (Esc)">✕</button>
      </div>
      <div class="map-wrap"><canvas id="mapCanvas" width="600" height="600"></canvas></div>
      <div class="map-legend">
        <span><i class="dot" style="background:#ffe066"></i><b>Вы</b></span>
        <span><i class="dot" style="background:#ffffff"></i><b>Спавн и магазины</b></span>
        <span><i class="dot" style="background:#ff4b4b"></i><b>Враги</b></span>
        <span><i class="dot" style="background:#3574b5"></i><b>Вода</b></span>
        <span><i class="dot" style="background:#7d8188"></i><b>Камни и руда</b></span>
      </div>
      <div class="map-info">Радиус карты: ${MAP_R} блоков · до спавна: ${dist} бл. · враги и руда появляются дальше от спавна</div>
      <div class="map-actions">
        <button class="btn primary" data-teleport>🏠 Телепортироваться на спавн</button>
        <button class="btn" data-close>Закрыть</button>
      </div>
    </div>`;
    this.$('mapModal').innerHTML = html;
    this.drawMap();
  }

  drawMap() {
    const g = this.g, pl = g.player;
    const cv = document.getElementById('mapCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const S = cv.width, R = MAP_R;
    const cell = S / (R * 2 + 1);
    const pcx = Math.floor(pl.x), pcy = Math.floor(pl.y);
    const mx = wx => (wx - pcx + R) * cell;
    const my = wy => (wy - pcy + R) * cell;

    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const t = tileAt(pcx + dx, pcy + dy);
        ctx.fillStyle = MAP_COLORS[t] || '#000';
        ctx.fillRect((dx + R) * cell, (dy + R) * cell, cell + 0.6, cell + 0.6);
      }
    }
    // лёгкое затемнение к краям
    const vg = ctx.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, S, S);

    // кольца зон вокруг спавна
    const sx = mx(0.5), sy = my(0.5);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.2;
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const rings = [[38, 'Окраины'], [75, 'Дикие земли'], [120, 'Пустоши'], [180, 'Тёмные земли']];
    for (const [r, name] of rings) {
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.arc(sx, sy, r * cell, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // спавн
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1b2233';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = '11px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏠', sx, sy - 12);

    // магазины
    for (const s of SHOPS) {
      const x = mx(0.5 + s.tx), y = my(0.5 + s.ty);
      ctx.fillStyle = s.color;
      ctx.strokeStyle = '#0d1320';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // враги
    for (const e of g.enemies) {
      if (e.dead) continue;
      const x = mx(e.x), y = my(e.y);
      if (x < 0 || y < 0 || x > S || y > S) continue;
      ctx.fillStyle = '#ff4b4b';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // игрок
    const px = mx(pl.x), py = my(pl.y);
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = '#1b2233';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px, py, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // направление взгляда
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + pl.dx * 12, py + pl.dy * 12);
    ctx.stroke();

    // если спавн вне карты — стрелка у края
    if (sx < 6 || sy < 6 || sx > S - 6 || sy > S - 6) {
      const cx = S / 2, cy = S / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const ax = cx + Math.cos(ang) * (S / 2 - 18), ay = cy + Math.sin(ang) * (S / 2 - 18);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1b2233';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  onMapClick(e) {
    const t = e.target.closest('[data-close],[data-teleport]');
    if (!t) return;
    if (t.hasAttribute('data-close')) { this.closeModal(); return; }
    if (t.hasAttribute('data-teleport')) {
      if (this.g.teleportSpawn()) this.closeModal();
    }
  }
}
