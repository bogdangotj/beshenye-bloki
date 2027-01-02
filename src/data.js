// Игровые данные и баланс «Бешеных Блоков»

export const TILE = 32;            // логический размер блока
export const ZOOM = 1.35;          // масштаб камеры
export const PX = TILE * ZOOM;     // размер блока на экране в пикселях
export const SEED = 20261229;      // сид мира (одинаковый у всех игроков)

export const SAFE_RADIUS = 11;     // радиус безопасной зоны вокруг спавна (блоки)
export const MAX_ENEMIES = 16;
export const SAVE_EVERY = 10;      // автосохранение, секунд
export const NODE_RESPAWN = 90000; // время восстановления дерева/камня, мс
export const STACK = 99;

export const T = { GRASS: 0, FOREST: 1, SAND: 2, WATER: 3, STONE: 4, PATH: 5, BIRCH: 6, FIELD: 7 };
export const O = { NONE: 0, TREE: 1, ROCK: 2, BUSH: 3, FLOWER: 4, GOLDVEIN: 5, CRYSTAL: 6, COPPERVEIN: 7, APPLE_TREE: 8, PEAR_TREE: 9, PLUM_TREE: 10, WHEAT: 11, SILVERVEIN: 12, SULFURVEIN: 13, RUBYVEIN: 14, EMERALDVEIN: 15 };
export const BLOCKING = new Set([O.TREE, O.ROCK, O.GOLDVEIN, O.CRYSTAL, O.COPPERVEIN, O.APPLE_TREE, O.PEAR_TREE, O.PLUM_TREE, O.SILVERVEIN, O.SULFURVEIN, O.RUBYVEIN, O.EMERALDVEIN]);

// Рынок возле спавна: игроки занимают палатки и торгуют друг с другом
export const MARKET = {
  x: 0.5, y: 7.5,
  stalls: [
    { id: 0, x: -1.1, y: 7.5, color: '#c8553d' },
    { id: 1, x: 1.1, y: 7.5, color: '#3f9c63' },
  ],
};

// Объекты, которые можно добывать
export const NODES = {
  [O.TREE]: { name: 'Дерево', hp: 26, xp: 4, drops: [['wood', 2, 4]] },
  [O.ROCK]: { name: 'Камень', hp: 40, xp: 5, drops: [['stone', 2, 3]] },
  [O.BUSH]: { name: 'Куст', hp: 10, xp: 2, drops: [['berries', 1, 2], ['fiber', 1, 1]] },
  [O.GOLDVEIN]: { name: 'Золотая жила', hp: 75, xp: 14, drops: [['gold', 10, 18]] },
  [O.CRYSTAL]: { name: 'Кристалл', hp: 120, xp: 28, drops: [['diamond', 1, 2]] },
  [O.RUBYVEIN]: { name: 'Рубиновая руда', hp: 90, xp: 18, drops: [['ruby', 1, 2]] },
  [O.EMERALDVEIN]: { name: 'Изумрудная руда', hp: 105, xp: 24, drops: [['emerald', 1, 2]] },
  [O.COPPERVEIN]: { name: 'Медная жила', hp: 55, xp: 8, drops: [['copper', 2, 4]] },
  [O.SILVERVEIN]: { name: 'Серебряная жила', hp: 65, xp: 10, drops: [['silver', 2, 4]] },
  [O.SULFURVEIN]: { name: 'Серная жила', hp: 60, xp: 9, drops: [['sulfur', 2, 4]] },
  [O.APPLE_TREE]: { name: 'Яблоня', hp: 22, xp: 3, drops: [['apple', 1, 2], ['wood', 1, 2]] },
  [O.PEAR_TREE]: { name: 'Грушевое дерево', hp: 22, xp: 3, drops: [['pear', 1, 2], ['wood', 1, 2]] },
  [O.PLUM_TREE]: { name: 'Сливовое дерево', hp: 22, xp: 3, drops: [['plum', 1, 2], ['wood', 1, 2]] },
  [O.WHEAT]: { name: 'Колосок', hp: 6, xp: 1, drops: [['fiber', 1, 2]] },
};

export const FISTS = { name: 'Кулаки', icon: '✊', type: 'weapon', dmg: 5, speed: 0.4, range: 1.45 };

export const ITEMS = {
  // материалы и еда
  wood: { name: 'Древесина', type: 'mat', icon: '🪵', value: 2, gold: 4 },
  stone: { name: 'Камень', type: 'mat', icon: '🪨', value: 2, gold: 4 },
  copper: { name: 'Медь', type: 'mat', icon: '🟠', value: 3, gold: 6, desc: 'Медная руда. Продаётся торговцу.' },
  silver: { name: 'Серебро', type: 'mat', icon: '⬜', value: 4, gold: 8, desc: 'Серебряная руда.' },
  sulfur: { name: 'Сера', type: 'mat', icon: '🟡', value: 3, gold: 5, desc: 'Серная руда.' },
  ruby: { name: 'Рубин', type: 'mat', icon: '♦️', value: 35, gold: 70, desc: 'Красный самоцвет из рубиновой руды.' },
  emerald: { name: 'Изумруд', type: 'mat', icon: '🟢', value: 50, gold: 100, desc: 'Зелёный самоцвет из изумрудной руды.' },
  fiber: { name: 'Волокно', type: 'mat', icon: '🌾', value: 1, gold: 3 },
  stick: { name: 'Палка', type: 'mat', icon: '🥢', value: 1, gold: 3, desc: 'Палка из дерева или воды. Нужна для жареной рыбы и топоров.' },
  gel: { name: 'Слизь', type: 'mat', icon: '🟢', value: 4 },
  pelt: { name: 'Шкура', type: 'mat', icon: '🟫', value: 9 },
  bone: { name: 'Кость', type: 'mat', icon: '🦴', value: 12 },
  berries: { name: 'Ягоды', type: 'food', icon: '🍓', value: 2, gold: 5, heal: 12, desc: 'Восстанавливает 12 HP.' },
  apple: { name: 'Яблоко', type: 'food', icon: '🍎', value: 3, gold: 6, heal: 8, desc: 'Восстанавливает 8 HP.' },
  pear: { name: 'Груша', type: 'food', icon: '🍐', value: 3, gold: 6, heal: 8, desc: 'Восстанавливает 8 HP.' },
  plum: { name: 'Слива', type: 'food', icon: '🟣', value: 3, gold: 6, heal: 8, desc: 'Восстанавливает 8 HP.' },
  bread: { name: 'Хлеб', type: 'food', icon: '🍞', value: 4, gold: 8, heal: 15, desc: 'Восстанавливает 15 HP.' },
  fish: { name: 'Рыба', type: 'food', icon: '🐟', value: 5, gold: 10, heal: 6, desc: 'Сырая рыба. Восстанавливает 6 HP. Из неё можно сделать жареную рыбу.' },
  fried_fish: { name: 'Жареная рыба', type: 'food', icon: '🍤', value: 15, gold: 25, heal: 30, desc: 'Восстанавливает 30 HP.' },
  potion_s: { name: 'Малое зелье', type: 'potion', icon: '🧪', value: 15, heal: 50, desc: 'Восстанавливает 50 HP.' },
  potion_l: { name: 'Большое зелье', type: 'potion', icon: '⚗️', value: 40, heal: 120, desc: 'Восстанавливает 120 HP.' },
  // удочка: рыбалка у воды. Нажми «Рыбачить» в инвентаре или E у воды. Зачаровывается Удачей (удочка + серебро).
  fishing_rod: { name: 'Удочка', type: 'tool', fishing: true, icon: '🎣', value: 45, price: 90, gold: 90, lvl: 1, desc: 'Ловит рыбу у воды. Можно выловить волокно, палку или с малым шансом золотой меч. Зачаруй Удачей у чаровальни: удочка + серебро.' },
  // топоры: надеваются в отдельную ячейку топора. mult — множитель древесины и фруктов, radius — радиус, в котором ломаются соседние деревья
  axe_wood: { name: 'Деревянный топор', type: 'tool', axe: true, icon: '🪓', value: 20, lvl: 1, gold: 45, mult: 1.5, radius: 0, color: '#9a6a3a', desc: 'Рубит деревья. Древесина и фрукты: ×1.5. Ломает только одно дерево.' },
  axe_copper: { name: 'Медный топор', type: 'tool', axe: true, icon: '🪓', value: 35, lvl: 3, gold: 130, mult: 1.75, radius: 1, color: '#d97a3a', desc: 'Древесина и фрукты: ×1.75. Ломает деревья в радиусе 1 блока.' },
  axe_stone: { name: 'Каменный топор', type: 'tool', axe: true, icon: '🪓', value: 50, lvl: 5, gold: 230, mult: 2, radius: 1.25, color: '#8e949c', desc: 'Древесина и фрукты: ×2. Ломает деревья в радиусе 1.25 блока.' },
  axe_silver: { name: 'Серебряный топор', type: 'tool', axe: true, icon: '🪓', value: 75, lvl: 7, gold: 380, mult: 2.25, radius: 1.5, color: '#e8eef5', desc: 'Древесина и фрукты: ×2.25. Ломает деревья в радиусе 1.5 блока.' },
  axe_iron: { name: 'Железный топор', type: 'tool', axe: true, icon: '🪓', value: 110, lvl: 10, gold: 600, mult: 2.5, radius: 1.5, color: '#d6dbe2', desc: 'Древесина и фрукты: ×2.5. Ломает деревья в радиусе 1.5 блока.' },
  axe_golden: { name: 'Золотой топор', type: 'tool', axe: true, icon: '🪓', value: 220, lvl: 13, gold: 900, diamonds: 1, mult: 3, radius: 2, color: '#ffd54a', desc: 'Древесина и фрукты: ×3. Ломает деревья в радиусе 2 блоков.' },
  axe_ruby: { name: 'Рубиновый топор', type: 'tool', axe: true, icon: '🪓', value: 320, lvl: 16, gold: 1250, diamonds: 1, mult: 3.5, radius: 2, color: '#ff4a5a', desc: 'Древесина и фрукты: ×3.5. Ломает деревья в радиусе 2 блоков. Нужен 16 уровень.' },
  axe_emerald: { name: 'Изумрудный топор', type: 'tool', axe: true, icon: '🪓', value: 420, lvl: 19, gold: 1650, diamonds: 2, mult: 4, radius: 2.5, color: '#3fdc7a', desc: 'Древесина и фрукты: ×4. Ломает деревья в радиусе 2.5 блока. Нужен 19 уровень.' },
  axe_diamond: { name: 'Алмазный топор', type: 'tool', axe: true, icon: '🪓', value: 560, lvl: 23, gold: 2300, diamonds: 4, mult: 5, radius: 3, color: '#7ff0ff', desc: 'Древесина и фрукты: ×5. Ломает деревья в радиусе 3 блоков. Нужен 23 уровень.' },
  // кирки: надеваются в ячейку кирки. mult — множитель камня, руды и самоцветов
  pick_wood: { name: 'Деревянная кирка', type: 'tool', pick: true, icon: '⛏️', value: 20, lvl: 1, gold: 45, mult: 1.5, color: '#9a6a3a', desc: 'Добывает камень, руду и самоцветы. Добыча: ×1.5.' },
  pick_copper: { name: 'Медная кирка', type: 'tool', pick: true, icon: '⛏️', value: 35, lvl: 3, gold: 130, mult: 1.75, color: '#d97a3a', desc: 'Камень, руда и самоцветы: ×1.75.' },
  pick_stone: { name: 'Каменная кирка', type: 'tool', pick: true, icon: '⛏️', value: 50, lvl: 5, gold: 230, mult: 2, color: '#8e949c', desc: 'Камень, руда и самоцветы: ×2.' },
  pick_silver: { name: 'Серебряная кирка', type: 'tool', pick: true, icon: '⛏️', value: 75, lvl: 7, gold: 380, mult: 2.25, color: '#e8eef5', desc: 'Камень, руда и самоцветы: ×2.25.' },
  pick_iron: { name: 'Железная кирка', type: 'tool', pick: true, icon: '⛏️', value: 110, lvl: 10, gold: 600, mult: 2.5, color: '#d6dbe2', desc: 'Камень, руда и самоцветы: ×2.5.' },
  pick_golden: { name: 'Золотая кирка', type: 'tool', pick: true, icon: '⛏️', value: 220, lvl: 13, gold: 900, diamonds: 1, mult: 3, color: '#ffd54a', desc: 'Камень, руда и самоцветы: ×3.' },
  pick_ruby: { name: 'Рубиновая кирка', type: 'tool', pick: true, icon: '⛏️', value: 320, lvl: 16, gold: 1250, diamonds: 1, mult: 3.5, color: '#ff4a5a', desc: 'Камень, руда и самоцветы: ×3.5. Нужен 16 уровень.' },
  pick_emerald: { name: 'Изумрудная кирка', type: 'tool', pick: true, icon: '⛏️', value: 420, lvl: 19, gold: 1650, diamonds: 2, mult: 4, color: '#3fdc7a', desc: 'Камень, руда и самоцветы: ×4. Нужен 19 уровень.' },
  pick_diamond: { name: 'Алмазная кирка', type: 'tool', pick: true, icon: '⛏️', value: 560, lvl: 23, gold: 2300, diamonds: 4, mult: 5, color: '#7ff0ff', desc: 'Камень, руда и самоцветы: ×5. Нужен 23 уровень.' },
  // свитки: дорогие, нужен 20 уровень. Свиток применяется к врагу, по которому пришёлся следующий удар
  scroll_obsession: { name: 'Свиток одержимости', type: 'scroll', useLvl: 20, lvl: 20, icon: '🌀', value: 600, gold: 2200, diamonds: 2, desc: 'Враг, по которому пришёл удар, 15 секунд бьёт своих же. Нужен 20 уровень.' },
  scroll_blind: { name: 'Свиток слепоты', type: 'scroll', useLvl: 20, lvl: 20, icon: '🌫️', value: 500, gold: 1800, diamonds: 2, desc: 'Враг, по которому пришёл удар, 12 секунд не видит игрока. Нужен 20 уровень.' },
  scroll_curse: { name: 'Свиток порчи', type: 'scroll', useLvl: 20, lvl: 20, icon: '☠️', value: 650, gold: 2400, diamonds: 2, desc: 'Враг, по которому пришёл удар, 15 секунд не наносит урона игроку. Нужен 20 уровень.' },
  scroll_refine: { name: 'Свиток изысканности', type: 'scroll', useLvl: 20, lvl: 20, icon: '👑', value: 800, gold: 3000, diamonds: 3, desc: 'Враг, по которому пришёл удар, превращается в версию босса. Нужен 20 уровень.' },
  scroll_vampire: { name: 'Свиток вампиризма', type: 'scroll', useLvl: 20, lvl: 20, icon: '🩸', value: 700, gold: 2600, diamonds: 3, desc: '15 секунд удары по этому врагу лечат игрока на нанесённый урон. Нужен 20 уровень.' },
  // оружие: lvl — минимальный уровень для покупки. Сила растёт плавно по ступеням.
  wooden_sword: { name: 'Деревянный меч', type: 'weapon', icon: '🗡️', value: 15, lvl: 1, dmg: 8, speed: 0.46, range: 1.65, gold: 30, color: '#9a6a3a' },
  bone_sword: { name: 'Костяной меч', type: 'weapon', icon: '🗡️', value: 28, lvl: 2, dmg: 12, speed: 0.46, range: 1.66, gold: 70, color: '#e8e2cf' },
  copper_sword: { name: 'Медный меч', type: 'weapon', icon: '🗡️', value: 30, lvl: 3, dmg: 16, speed: 0.47, range: 1.68, gold: 120, color: '#d97a3a' },
  stone_sword: { name: 'Каменный меч', type: 'weapon', icon: '🗡️', value: 42, lvl: 5, dmg: 21, speed: 0.48, range: 1.7, gold: 210, color: '#8e949c' },
  silver_sword: { name: 'Серебряный меч', type: 'weapon', icon: '🗡️', value: 60, lvl: 7, dmg: 27, speed: 0.49, range: 1.72, gold: 340, color: '#e8eef5' },
  iron_sword: { name: 'Железный меч', type: 'weapon', icon: '⚔️', value: 95, lvl: 10, dmg: 34, speed: 0.5, range: 1.75, gold: 540, color: '#d6dbe2' },
  golden_sword: { name: 'Золотой меч', type: 'weapon', icon: '⚔️', value: 200, lvl: 13, dmg: 42, speed: 0.52, range: 1.8, gold: 820, diamonds: 1, color: '#ffd54a' },
  ruby_sword: { name: 'Рубиновый меч', type: 'weapon', icon: '🗡️', value: 280, lvl: 16, dmg: 51, speed: 0.53, range: 1.84, gold: 1150, diamonds: 1, color: '#ff4a5a', desc: 'Меч из рубинов. Нужен 16 уровень.' },
  emerald_sword: { name: 'Изумрудный меч', type: 'weapon', icon: '🗡️', value: 360, lvl: 19, dmg: 61, speed: 0.54, range: 1.87, gold: 1500, diamonds: 2, color: '#3fdc7a', desc: 'Меч из изумрудов. Нужен 19 уровень.' },
  diamond_sword: { name: 'Алмазный меч', type: 'weapon', icon: '💠', value: 480, lvl: 23, dmg: 74, speed: 0.55, range: 1.9, gold: 2100, diamonds: 4, color: '#7ff0ff', desc: 'Вершина обычных мечей. Нужен 23 уровень.' },
  // луки: стреляют в сторону курсора. speed — задержка между выстрелами (сек), range — дальность в блоках
  short_bow: { name: 'Короткий лук', type: 'weapon', bow: true, icon: '🏹', value: 35, lvl: 1, dmg: 9, speed: 0.45, range: 6.5, gold: 60, color: '#9a6a3a', desc: 'Стреляет стрелами в сторону курсора. Дальность 6.5 блоков, быстрый выстрел.' },
  hunter_bow: { name: 'Охотничий лук', type: 'weapon', bow: true, icon: '🏹', value: 90, lvl: 4, dmg: 16, speed: 0.55, range: 7.5, gold: 180, color: '#b98a4a', desc: 'Стреляет стрелами в сторону курсора. Дальность 7.5 блоков.' },
  bone_bow: { name: 'Костяной лук', type: 'weapon', bow: true, icon: '🏹', value: 150, lvl: 8, dmg: 25, speed: 0.65, range: 8.5, gold: 420, color: '#e6dfc8', desc: 'Стреляет стрелами в сторону курсора. Дальность 8.5 блоков.' },
  crystal_bow: { name: 'Кристальный лук', type: 'weapon', bow: true, icon: '🏹', value: 380, lvl: 22, dmg: 44, speed: 0.75, range: 9.5, gold: 1800, diamonds: 3, color: '#7ff0ff', desc: 'Стреляет стрелами в сторону курсора. Дальность 9.5 блоков, самый сильный обычный лук.' },
  // броня: у каждой свой цвет, вид на персонаже и свой бонус (def — защита, остальное — бонусы)
  leather_armor: { name: 'Кожаная броня', type: 'armor', icon: '🥋', value: 20, lvl: 1, def: 2, gold: 40, spdMult: 1.10, desc: 'Лёгкая: +10% к скорости передвижения.' },
  copper_armor: { name: 'Медная броня', type: 'armor', icon: '🛡️', value: 55, lvl: 2, def: 3, gold: 95, goldMult: 1.10, desc: 'Медный грош: +10% золота с врагов.' },
  chainmail: { name: 'Кольчужная броня', type: 'armor', icon: '⛓️', value: 90, lvl: 4, def: 5, gold: 180, dmgTaken: 0.85, desc: 'Гибкие кольца: получаемый урон −15%.' },
  bone_armor: { name: 'Костяная броня', type: 'armor', icon: '🦴', value: 125, lvl: 6, def: 6, gold: 280, dmgMult: 1.10, desc: 'Шипы мёртвых: +10% к урону.' },
  silver_armor: { name: 'Серебряная броня', type: 'armor', icon: '🛡️', value: 150, lvl: 8, def: 8, gold: 420, critAdd: 0.04, desc: 'Благородный металл: +4% крита.' },
  iron_armor: { name: 'Железная броня', type: 'armor', icon: '🛡️', value: 165, lvl: 10, def: 10, gold: 560, hpAdd: 20, desc: 'Тяжёлые пластины: +20 к макс. HP.' },
  golden_armor: { name: 'Золотая броня', type: 'armor', icon: '🛡️', value: 225, lvl: 12, def: 12, gold: 760, diamonds: 1, goldMult: 1.20, critAdd: 0.05, desc: 'Блеск и жадность: +20% золота с врагов, +5% крита.' },
  platinum_armor: { name: 'Платиновая броня', type: 'armor', icon: '🛡️', value: 310, lvl: 14, def: 14, gold: 980, diamonds: 1, hpAdd: 25, critAdd: 0.08, desc: 'Благородный металл: +25 к макс. HP, +8% крита.' },
  ruby_armor: { name: 'Рубиновая броня', type: 'armor', icon: '🛡️', value: 400, lvl: 17, def: 18, gold: 1400, diamonds: 1, hpAdd: 30, desc: 'Рубиновая броня: +30 к макс. HP. Нужен 17 уровень.' },
  emerald_armor: { name: 'Изумрудная броня', type: 'armor', icon: '🛡️', value: 520, lvl: 20, def: 22, gold: 1900, diamonds: 2, dmgTaken: 0.85, hpAdd: 35, desc: 'Изумрудная броня: +35 HP, получаемый урон −15%. Нужен 20 уровень.' },
  diamond_armor: { name: 'Алмазная броня', type: 'armor', icon: '💠', value: 700, lvl: 24, def: 27, gold: 2600, diamonds: 4, dmgMult: 1.12, hpAdd: 40, desc: 'Кристальная мощь: +40 к макс. HP, +12% к урону. Нужен 24 уровень.' },
  // кузнечные мечи: кузнец на арене делает их из алмазного меча и трофея босса. На арену с ними нельзя.
  forge_sword_slime: { name: 'Слизневый меч кузнеца', type: 'weapon', forge: true, icon: '🗡️', value: 500, dmg: 82, speed: 0.56, range: 1.95, color: '#5fd35f', desc: 'Кузнечный меч. Сильный урон. С кузнечным оружием на арену нельзя.' },
  forge_sword_wolf: { name: 'Волчий меч кузнеца', type: 'weapon', forge: true, icon: '🗡️', value: 560, dmg: 88, speed: 0.56, range: 1.95, color: '#9aa0a6', desc: 'Кузнечный меч. Сильный урон. С кузнечным оружием на арену нельзя.' },
  forge_sword_skeleton: { name: 'Костяной меч кузнеца', type: 'weapon', forge: true, icon: '⚔️', value: 620, dmg: 95, speed: 0.57, range: 2.0, color: '#ece7d5', desc: 'Кузнечный меч. Сильный урон. С кузнечным оружием на арену нельзя.' },
  forge_sword_golem: { name: 'Древний меч', type: 'weapon', forge: true, icon: '⚔️', value: 900, dmg: 108, speed: 0.6, range: 2.1, color: '#ffb347', desc: 'Очень мощный кузнечный меч из алмазного меча и ядра голема.' },
  forge_sword_shadow: { name: 'Меч пустоты', type: 'weapon', forge: true, oneshot: true, icon: '🌑', value: 1500, dmg: 120, speed: 0.65, range: 2.2, color: '#c58bff', desc: 'Убивает с одного удара любого врага, кроме боссов. На арену нельзя.' },
  // кузнечные луки
  forge_bow_slime: { name: 'Слизневый лук кузнеца', type: 'weapon', bow: true, forge: true, icon: '🏹', value: 420, dmg: 50, speed: 0.7, range: 9.5, color: '#5fd35f', desc: 'Кузнечный лук. На арену с кузнечным оружием нельзя.' },
  forge_bow_wolf: { name: 'Волчий лук кузнеца', type: 'weapon', bow: true, forge: true, icon: '🏹', value: 480, dmg: 57, speed: 0.72, range: 9.5, color: '#9aa0a6', desc: 'Кузнечный лук. На арену с кузнечным оружием нельзя.' },
  forge_bow_skeleton: { name: 'Костяной лук кузнеца', type: 'weapon', bow: true, forge: true, icon: '🏹', value: 540, dmg: 64, speed: 0.74, range: 10, color: '#ece7d5', desc: 'Кузнечный лук. На арену с кузнечным оружием нельзя.' },
  forge_bow_golem: { name: 'Лук голема кузнеца', type: 'weapon', bow: true, forge: true, icon: '🏹', value: 720, dmg: 74, speed: 0.76, range: 10, color: '#ffb347', desc: 'Кузнечный лук. На арену с кузнечным оружием нельзя.' },
  forge_bow_shadow: { name: 'Лук пустоты кузнеца', type: 'weapon', bow: true, forge: true, icon: '🏹', value: 1100, dmg: 86, speed: 0.78, range: 10.5, color: '#c58bff', desc: 'Самый сильный кузнечный лук. На арену с кузнечным оружием нельзя.' },
  // кузнечная броня: с ней на арену можно
  forge_armor_slime: { name: 'Слизневая броня кузнеца', type: 'armor', forge: true, icon: '🛡️', value: 600, def: 30, spdMult: 1.05, desc: 'Кузнечная броня. С ней на арену можно.' },
  forge_armor_wolf: { name: 'Волчья броня кузнеца', type: 'armor', forge: true, icon: '🛡️', value: 680, def: 33, spdMult: 1.12, desc: 'Кузнечная броня: +12% скорости. С ней на арену можно.' },
  forge_armor_skeleton: { name: 'Костяная броня кузнеца', type: 'armor', forge: true, icon: '🛡️', value: 760, def: 36, dmgMult: 1.15, desc: 'Кузнечная броня: +15% урона. С ней на арену можно.' },
  forge_armor_golem: { name: 'Броня голема кузнеца', type: 'armor', forge: true, icon: '🛡️', value: 900, def: 41, hpAdd: 50, desc: 'Кузнечная броня: +50 к макс. HP. С ней на арену можно.' },
  forge_armor_shadow: { name: 'Броня пустоты кузнеца', type: 'armor', forge: true, icon: '🛡️', value: 1200, def: 48, hpAdd: 60, dmgTaken: 0.85, desc: 'Лучшая кузнечная броня: +60 HP и −15% получаемого урона. С ней на арену можно.' },
  // трофеи боссов подземелий (дорого продаются)
  trophy_slime: { name: 'Корона слизня', type: 'mat', icon: '👑', value: 120 },
  trophy_wolf: { name: 'Клык альфа-волка', type: 'mat', icon: '🦷', value: 180 },
  trophy_skeleton: { name: 'Корона костяного лорда', type: 'mat', icon: '💀', value: 260 },
  trophy_golem: { name: 'Ядро голема', type: 'mat', icon: '🔶', value: 380 },
  trophy_shadow: { name: 'Осколок бездны', type: 'mat', icon: '🔮', value: 600 },
  trophy_zombie: { name: 'Сердце некрополя', type: 'mat', icon: '🧟', value: 240 },
};

// Рецепты кузнеца на арене: что нужно принести и что получится.
export const FORGE_RECIPES = [
  { id: 'sword_slime', out: 'forge_sword_slime', need: ['diamond_sword', 'trophy_slime'] },
  { id: 'sword_wolf', out: 'forge_sword_wolf', need: ['diamond_sword', 'trophy_wolf'] },
  { id: 'sword_skeleton', out: 'forge_sword_skeleton', need: ['diamond_sword', 'trophy_skeleton'] },
  { id: 'sword_golem', out: 'forge_sword_golem', need: ['diamond_sword', 'trophy_golem'] },
  { id: 'sword_shadow', out: 'forge_sword_shadow', need: ['forge_sword_golem', 'trophy_shadow'] },
  { id: 'bow_slime', out: 'forge_bow_slime', need: ['crystal_bow', 'trophy_slime'] },
  { id: 'bow_wolf', out: 'forge_bow_wolf', need: ['crystal_bow', 'trophy_wolf'] },
  { id: 'bow_skeleton', out: 'forge_bow_skeleton', need: ['crystal_bow', 'trophy_skeleton'] },
  { id: 'bow_golem', out: 'forge_bow_golem', need: ['crystal_bow', 'trophy_golem'] },
  { id: 'bow_shadow', out: 'forge_bow_shadow', need: ['crystal_bow', 'trophy_shadow'] },
  { id: 'armor_slime', out: 'forge_armor_slime', need: ['diamond_armor', 'trophy_slime'] },
  { id: 'armor_wolf', out: 'forge_armor_wolf', need: ['diamond_armor', 'trophy_wolf'] },
  { id: 'armor_skeleton', out: 'forge_armor_skeleton', need: ['diamond_armor', 'trophy_skeleton'] },
  { id: 'armor_golem', out: 'forge_armor_golem', need: ['diamond_armor', 'trophy_golem'] },
  { id: 'armor_shadow', out: 'forge_armor_shadow', need: ['diamond_armor', 'trophy_shadow'] },
];

// Боссы подземелий. boss: true — рисуется корона и полоса HP, призыв слуг и способности.
export const BOSSES = {
  boss_slime: {
    name: 'Король слизней', boss: true, hp: 900, dmg: 30, speed: 1.9, r: 0.9, xp: 300, gold: [220, 300],
    color: '#3fbf6a', drops: [['gel', 1, 3]], aggro: 16, atkCd: 1.1,
    abilities: ['slam', 'summon'], minions: ['slime'], minionCount: 4,
  },
  boss_wolf: {
    name: 'Альфа-волк', boss: true, hp: 1600, dmg: 44, speed: 2.8, r: 0.8, xp: 520, gold: [320, 440],
    color: '#8a9096', drops: [['pelt', 1, 2]], aggro: 17, atkCd: 0.85,
    abilities: ['dash', 'summon', 'dash'], minions: ['wolf'], minionCount: 4,
  },
  boss_skeleton: {
    name: 'Костяной лорд', boss: true, hp: 2600, dmg: 58, speed: 2.1, r: 0.85, xp: 780, gold: [460, 620],
    color: '#e8e2cf', drops: [['bone', 2, 4]], aggro: 17, atkCd: 0.95,
    abilities: ['volley', 'summon', 'slam'], minions: ['skeleton'], minionCount: 4,
  },
  boss_golem: {
    name: 'Древний голем', boss: true, hp: 4200, dmg: 78, speed: 1.8, r: 1.05, xp: 1150, gold: [620, 840],
    color: '#8d7f6a', drops: [['stone', 3, 5]], aggro: 17, atkCd: 1.3,
    abilities: ['slam', 'volley', 'summon'], minions: ['golem'], minionCount: 3,
  },
  boss_shadow: {
    name: 'Теневой владыка', boss: true, hp: 6500, dmg: 100, speed: 2.5, r: 1.0, xp: 1700, gold: [900, 1250],
    color: '#5b3f8f', drops: [['bone', 2, 3]], aggro: 18, atkCd: 1.0,
    abilities: ['blink', 'dash', 'volley', 'summon'], minions: ['shadow'], minionCount: 3,
  },
  boss_zombie: {
    name: 'Зомби-повелитель', boss: true, hp: 2000, dmg: 50, speed: 2.0, r: 0.85, xp: 640, gold: [380, 520],
    color: '#3f5a3c', drops: [['bone', 2, 4], ['pelt', 1, 2]], aggro: 17, atkCd: 1.05,
    abilities: ['slam', 'summon', 'slam'], minions: ['zombie'], minionCount: 4,
  },
};

// Доски на спавне (патчноут и лидеры)
export const BOARDS = [
  { id: 'patch', name: 'Патчноут', icon: '📜', color: '#8a6a3a', tx: -5, ty: 0 },
  { id: 'leaders', name: 'Доска лидеров', icon: '🏆', color: '#9a7a22', tx: 5, ty: 0 },
  { id: 'news', name: 'Новости', icon: '📰', color: '#2a6a8a', tx: 0, ty: -6 },
];

// Магазины на спавне. tx/ty — смещение в блоках от центра спавна (0.5, 0.5)
export const SHOPS = [
  { id: 'weapons', name: 'Оружейная', icon: '⚔️', color: '#c8553d', tx: -5, ty: -5, sells: ['wooden_sword', 'bone_sword', 'copper_sword', 'stone_sword', 'silver_sword', 'iron_sword', 'golden_sword', 'ruby_sword', 'emerald_sword', 'diamond_sword', 'short_bow', 'hunter_bow', 'bone_bow', 'crystal_bow', 'axe_wood', 'axe_copper', 'axe_stone', 'axe_silver', 'axe_iron', 'axe_golden', 'axe_ruby', 'axe_emerald', 'axe_diamond', 'pick_wood', 'pick_copper', 'pick_stone', 'pick_silver', 'pick_iron', 'pick_golden', 'pick_ruby', 'pick_emerald', 'pick_diamond'] },
  { id: 'armor', name: 'Бронник', icon: '🛡️', color: '#4a78b5', tx: 5, ty: -5, sells: ['leather_armor', 'copper_armor', 'chainmail', 'bone_armor', 'silver_armor', 'iron_armor', 'golden_armor', 'platinum_armor', 'ruby_armor', 'emerald_armor', 'diamond_armor'] },
  { id: 'alchemy', name: 'Аптекарь', icon: '🧪', color: '#3f9c63', tx: -5, ty: 5, sells: ['berries', 'potion_s', 'potion_l'], upgrades: ['elixir_hp', 'tome_power'] },
  { id: 'general', name: 'Торговец', icon: '💰', color: '#b98a2e', tx: 5, ty: 5, sells: ['wood', 'stone', 'fiber', 'fishing_rod'], upgrades: ['backpack', 'boots'] },
  { id: 'pets', name: 'Зоомагазин', icon: '🐾', color: '#8a5ab8', tx: 0, ty: -3, pets: ['cat', 'dog', 'rabbit', 'tiger_cub', 'wolf_pup', 'slime_baby'] },
  // торговец свитками есть только на арене и в крепости кланов (на спавне его нет)
  { id: 'scrolls', name: 'Торговец свитками', icon: '📜', color: '#6a4ab0', sells: ['scroll_obsession', 'scroll_blind', 'scroll_curse', 'scroll_refine', 'scroll_vampire'] },
];

// Питомцы для зоомагазина. Бессмертные помощники, слабее игрока.
export const PETS = {
  cat: { name: 'Кот', icon: '🐱', price: 400, dmgMult: 0.4, atkCd: 0.9, range: 1.5, speed: 4.4, r: 0.22, color: '#e8a94a', desc: 'Быстрый помощник. Урон — 40% от твоего. Бессмертный.' },
  dog: { name: 'Собака', icon: '🐶', price: 500, dmgMult: 0.45, atkCd: 1.1, range: 1.6, speed: 4.6, r: 0.26, color: '#b07a4a', desc: 'Верный боец. Урон — 45% от твоего. Бессмертный.' },
  rabbit: { name: 'Кролик', icon: '🐰', price: 450, dmgMult: 0.3, atkCd: 0.7, range: 1.4, speed: 5.2, r: 0.20, color: '#e8d8c0', desc: 'Очень быстрый. Урон — 30% от твоего. Подбирает добычу в радиусе 2 блоков. Бессмертный.' },
  tiger_cub: { name: 'Тигрёнок', icon: '🐯', price: 600, dmgMult: 0.5, atkCd: 1.3, range: 1.7, speed: 4.0, r: 0.24, color: '#e89a3a', desc: 'Сильный удар. Урон — 50% от твоего, шанс 20% нанести двойной урон. Бессмертный.' },
  wolf_pup: { name: 'Волчонок', icon: '🐺', price: 550, dmgMult: 0.4, atkCd: 1.0, range: 1.6, speed: 4.8, r: 0.24, color: '#9aa0a6', desc: 'Быстрый и злой. Урон — 40% от твоего, +50% урона при низком HP игрока. Бессмертный.' },
  slime_baby: { name: 'Детёныш слизня', icon: '🟢', price: 500, dmgMult: 0.25, atkCd: 1.2, range: 1.3, speed: 3.8, r: 0.28, color: '#5fd35f', desc: 'Танк. Урон — 25% от твоего. Поглощает 5% получаемого игроком урона. Бессмертный.' },
};

// Постоянные улучшения. Цена растёт с каждой покупкой.
export const UPGRADES = {
  elixir_hp: { name: 'Эликсир жизни', icon: '❤️', desc: '+20 к макс. HP навсегда', gold: 120, diamonds: 1 },
  tome_power: { name: 'Том силы', icon: '📕', desc: '+3 к урону навсегда', gold: 150, diamonds: 1 },
  backpack: { name: 'Рюкзак', icon: '🎒', desc: '+4 ячейки инвентаря (прокачивается 1 раз)', gold: 150, diamonds: 0, max: 1 },
  boots: { name: 'Сапоги скорости', icon: '👢', desc: '+8% к скорости передвижения (макс. 10 ур.)', gold: 120, diamonds: 0, max: 10 },
};

export function upgradeCost(id, n) {
  const u = UPGRADES[id];
  const growth = id === 'boots' ? 0.6 : 0.9;
  return { gold: Math.round(u.gold * (1 + n * growth)), diamonds: u.diamonds ? Math.ceil(u.diamonds * (1 + n * 0.5)) : 0 };
}

// Враги. Урон и HP масштабируются от уровня игрока.
export const ENEMIES = {
  slime: { name: 'Слизень', hp: 24, dmg: 6, speed: 2.2, r: 0.4, xp: 9, gold: [3, 7], color: '#5fd35f', drops: [['gel', 0.7]], aggro: 9, atkCd: 1.1 },
  wolf: { name: 'Волк', hp: 42, dmg: 11, speed: 3.4, r: 0.4, xp: 16, gold: [7, 13], color: '#9aa0a6', drops: [['pelt', 0.55]], aggro: 11, atkCd: 0.9 },
  skeleton: { name: 'Скелет', hp: 70, dmg: 16, speed: 2.7, r: 0.4, xp: 26, gold: [13, 22], color: '#e8e2cf', drops: [['bone', 0.65]], aggro: 11, atkCd: 1.0 },
  golem: { name: 'Голем', hp: 140, dmg: 24, speed: 2.0, r: 0.55, xp: 48, gold: [26, 44], color: '#8d7f6a', drops: [['stone', 0.9, 2], ['diamond', 0.06, 1]], aggro: 10, atkCd: 1.4 },
  zombie: { name: 'Зомби', hp: 58, dmg: 13, speed: 1.9, r: 0.42, xp: 21, gold: [9, 16], color: '#5f8f5a', drops: [['bone', 0.35], ['pelt', 0.2]], aggro: 10, atkCd: 1.1 },
  shadow: { name: 'Теневой рыцарь', hp: 230, dmg: 33, speed: 3.0, r: 0.5, xp: 85, gold: [55, 90], color: '#5b3f8f', drops: [['diamond', 0.18, 1], ['bone', 0.5, 1]], aggro: 13, atkCd: 1.1 },
};
Object.assign(ENEMIES, BOSSES);

// Верстак на спавне: 3 слота для материалов и крафт по рецептам
export const WORKBENCH = { x: 0.5, y: 4.0, color: '#8a6a3a' };

export const WORKBENCH_RECIPES = [
  { id: 'bread', out: 'bread', need: [['fiber', 4]] },
  { id: 'fishing_rod', out: 'fishing_rod', need: [['wood', 3], ['fiber', 4]] },
  { id: 'axe_wood', out: 'axe_wood', need: [['wood', 3], ['stick', 2]] },
  { id: 'axe_copper', out: 'axe_copper', need: [['wood', 3], ['copper', 8], ['stick', 2]] },
  { id: 'axe_stone', out: 'axe_stone', need: [['wood', 3], ['stone', 6], ['stick', 2]] },
  { id: 'axe_silver', out: 'axe_silver', need: [['wood', 3], ['silver', 8], ['stick', 2]] },
  { id: 'axe_ruby', out: 'axe_ruby', need: [['wood', 4], ['ruby', 6], ['stick', 2]] },
  { id: 'axe_emerald', out: 'axe_emerald', need: [['wood', 4], ['emerald', 6], ['stick', 2]] },
  { id: 'pick_wood', out: 'pick_wood', need: [['wood', 3], ['stone', 3]] },
  { id: 'pick_copper', out: 'pick_copper', need: [['wood', 3], ['copper', 8], ['stick', 2]] },
  { id: 'pick_stone', out: 'pick_stone', need: [['wood', 3], ['stone', 8], ['stick', 2]] },
  { id: 'pick_silver', out: 'pick_silver', need: [['wood', 3], ['silver', 8], ['stick', 2]] },
  { id: 'pick_ruby', out: 'pick_ruby', need: [['wood', 4], ['ruby', 6], ['stick', 2]] },
  { id: 'pick_emerald', out: 'pick_emerald', need: [['wood', 4], ['emerald', 6], ['stick', 2]] },
  { id: 'fried_fish', out: 'fried_fish', need: [['fish', 1], ['stick', 1]] },
  { id: 'leather_armor', out: 'leather_armor', need: [['pelt', 10]] },
  { id: 'bone_armor', out: 'bone_armor', need: [['bone', 12]] },
  { id: 'copper_armor', out: 'copper_armor', need: [['copper', 20]] },
  { id: 'silver_armor', out: 'silver_armor', need: [['silver', 20]] },
  { id: 'stone_sword', out: 'stone_sword', need: [['wood', 3], ['stone', 5]] },
  { id: 'copper_sword', out: 'copper_sword', need: [['wood', 3], ['copper', 10]] },
  { id: 'bone_sword', out: 'bone_sword', need: [['bone', 10]] },
  { id: 'silver_sword', out: 'silver_sword', need: [['wood', 3], ['silver', 10]] },
  { id: 'ruby_sword', out: 'ruby_sword', need: [['wood', 4], ['ruby', 8]] },
  { id: 'emerald_sword', out: 'emerald_sword', need: [['wood', 4], ['emerald', 8]] },
  { id: 'ruby_armor', out: 'ruby_armor', need: [['ruby', 16]] },
  { id: 'emerald_armor', out: 'emerald_armor', need: [['emerald', 16]] },
];

export const ENCHANTMENTS = {
  fire: { name: 'Огонь', icon: '🔥', mat: 'sulfur', cost: 5, desc: 'Поджигает противника на 3 секунды.' },
  impenetrable: { name: 'Непробиваемость', icon: '🛡️', mat: 'stone', cost: 5, desc: 'Защита брони +15%.' },
  shine: { name: 'Блеск', icon: '✨', mat: 'silver', cost: 5, desc: 'Белое сияние оружия или брони.' },
  thorns: { name: 'Шипы', icon: '🌵', mat: 'bone', cost: 5, desc: 'Отражает часть урона врагу при ударе по игроку.' },
  luck: { name: 'Удача', icon: '🍀', mat: 'silver', cost: 5, desc: 'Удочка ловит рыбу, волокно и палки в 2–3 раза больше.' },
};

export function xpNeed(level) {
  const L = Math.max(1, Math.floor(level));
  const base = 60 * Math.pow(Math.min(L, 30), 1.55);
  const extra = L > 30 ? 40 * (L - 30) : 0;
  return Math.floor(base + extra);
}

export function zoneName(dist) {
  if (dist < SAFE_RADIUS) return 'Спавн · безопасно';
  if (dist < 38) return 'Окраины';
  if (dist < 75) return 'Дикие земли';
  if (dist < 120) return 'Пустоши';
  if (dist < 180) return 'Тёмные земли';
  return 'Бездна';
}

// Какой враг появляется на таком расстоянии от спавна
export function pickEnemy(dist) {
  const r = Math.random();
  if (dist < 38) return r < 0.5 ? 'slime' : r < 0.75 ? 'wolf' : 'zombie';
  if (dist < 75) return r < 0.4 ? 'wolf' : r < 0.75 ? 'zombie' : 'skeleton';
  if (dist < 120) return r < 0.45 ? 'skeleton' : r < 0.65 ? 'zombie' : 'golem';
  if (dist < 180) return r < 0.6 ? 'golem' : r < 0.75 ? 'zombie' : 'shadow';
  return r < 0.75 ? 'shadow' : 'golem';
}

export function baseCapacity(p) {
  return 20 + 4 * Math.min(1, (p.upgrades && p.upgrades.backpack) || 0);
}

export function newProfile() {
  return {
    v: 1, level: 1, xp: 0, hp: 100, gold: 25, diamonds: 0,
    inv: [{ id: 'potion_s', n: 2 }, { id: 'berries', n: 3 }],
    equip: { weapon: null, armor: null, axe: null, pick: null },
    equipEnch: { weapon: null, armor: null },
    pet: null,
    pets: [],
    upgrades: {},
    quick: { q: 'potion_s', r: 'potion_l', f: null },
    clan: null,
    clanChest: [],
    dungeons: {},
    pos: { x: 0.5, y: 0.5 },
    stats: { kills: 0, mined: 0, xpTotal: 0, bosses: 0, killsDark: 0 },
    created: Date.now(), updated: Date.now(),
    settings: { labels: true, graphics: 'high' },
    dailyLast: null,
    nameChangedAt: 0,
  };
}

export function normalizeProfile(raw) {
  const base = newProfile();
  if (!raw || typeof raw !== 'object') return base;
  const p = Object.assign(base, raw);
  p.equip = Object.assign({ weapon: null, armor: null, axe: null, pick: null }, raw.equip || {});
  const legacyEnch = { weapon: raw.enchantWeapon || null, armor: raw.enchantArmor || null };
  p.equipEnch = Object.assign(legacyEnch, raw.equipEnch || {});
  if (p.equipEnch.weapon && !ENCHANTMENTS?.[p.equipEnch.weapon]) p.equipEnch.weapon = null;
  if (p.equipEnch.armor && !ENCHANTMENTS?.[p.equipEnch.armor]) p.equipEnch.armor = null;
  if (p.equip.weapon && ITEMS[p.equip.weapon]?.type !== 'weapon') p.equip.weapon = null;
  if (p.equip.armor && ITEMS[p.equip.armor]?.type !== 'armor') p.equip.armor = null;
  if (p.equip.axe && !ITEMS[p.equip.axe]?.axe) p.equip.axe = null;
  if (p.equip.pick && !ITEMS[p.equip.pick]?.pick) p.equip.pick = null;
  p.pet = raw.pet === 'cat' || raw.pet === 'dog' ? raw.pet : null;
  // купленные питомцы: питомец покупается один раз, потом можно менять бесплатно
  const ownedPets = Array.isArray(raw.pets) ? raw.pets.filter(id => PETS[id]) : [];
  if (p.pet && !ownedPets.includes(p.pet)) ownedPets.push(p.pet);
  p.pets = ownedPets;
  p.upgrades = Object.assign({}, raw.upgrades || {});
  p.upgrades.boots = Math.min(10, Math.max(0, Math.floor(+p.upgrades.boots || 0)));
  p.upgrades.backpack = Math.min(1, Math.max(0, Math.floor(+p.upgrades.backpack || 0)));
  // быстрые слоты Q/R: id предмета, 'switch' (смена оружия) или null
  p.quick = raw.quick && typeof raw.quick === 'object' ? {
    q: raw.quick.q === 'switch' || ITEMS[raw.quick.q] ? raw.quick.q : 'potion_s',
    r: raw.quick.r === 'switch' || ITEMS[raw.quick.r] ? raw.quick.r : 'potion_l',
    f: raw.quick.f === 'switch' || ITEMS[raw.quick.f] ? raw.quick.f : null,
  } : { q: 'potion_s', r: 'potion_l', f: null };
  p.stats = Object.assign({ kills: 0, mined: 0, xpTotal: 0, bosses: 0, killsDark: 0 }, raw.stats || {});
  p.dungeons = raw.dungeons && typeof raw.dungeons === 'object' ? Object.assign({}, raw.dungeons) : {};
  p.clan = raw.clan || null;
  p.clanChest = Array.isArray(raw.clanChest) ? raw.clanChest.map(s => (s && ITEMS[s.id] ? { id: s.id, n: Math.max(1, Math.floor(+(s.n ?? s.count) || 1)), ench: s.ench && ENCHANTMENTS[s.ench] ? s.ench : null } : null)).filter(Boolean) : [];
  p.pos = raw.pos && isFinite(raw.pos.x) && isFinite(raw.pos.y) ? { x: +raw.pos.x, y: +raw.pos.y } : { x: 0.5, y: 0.5 };
  p.inv = Array.isArray(raw.inv)
    ? raw.inv.map(s => (s && ITEMS[s.id] ? { id: s.id, n: Math.max(1, Math.floor(+(s.n ?? s.count) || 1)), ench: s.ench && ENCHANTMENTS[s.ench] ? s.ench : null } : null)).filter(Boolean)
    : base.inv;
  // старые сохранения: лучший топор из инвентаря автоматически встаёт в ячейку топора
  if (!p.equip.axe && p.inv.length) {
    let bi = -1;
    for (let i = 0; i < p.inv.length; i++) {
      const it = ITEMS[p.inv[i].id];
      if (!it || !it.axe) continue;
      if (bi < 0 || (it.mult || 1) > (ITEMS[p.inv[bi].id].mult || 1)) bi = i;
    }
    if (bi >= 0) { p.equip.axe = p.inv[bi].id; p.inv.splice(bi, 1); }
  }
  if (!p.equip.pick && p.inv.length) {
    let bi = -1;
    for (let i = 0; i < p.inv.length; i++) {
      const it = ITEMS[p.inv[i].id];
      if (!it || !it.pick) continue;
      if (bi < 0 || (it.mult || 1) > (ITEMS[p.inv[bi].id].mult || 1)) bi = i;
    }
    if (bi >= 0) { p.equip.pick = p.inv[bi].id; p.inv.splice(bi, 1); }
  }
  // инвентарь строго по числу ячеек: скрытые ячейки сверх лимита убираем
  const invCap = baseCapacity(p);
  if (p.inv.length > invCap) p.inv.length = invCap;
  p.level = Math.max(1, Math.min(100, Math.floor(+p.level || 1)));
  p.xp = Math.max(0, Math.floor(+p.xp || 0));
  p.gold = Math.max(0, Math.min(p.level * 2000 + 5000, Math.floor(+p.gold || 0)));
  p.diamonds = Math.max(0, Math.min(p.level * 100 + 500, Math.floor(+p.diamonds || 0)));
  p.hp = Math.max(1, Math.floor(+p.hp || 100));
  while (p.level < 100 && p.xp >= xpNeed(p.level)) { p.xp -= xpNeed(p.level); p.level++; }
  if (p.level >= 100) p.xp = 0;
  p.settings = Object.assign({ labels: true, graphics: 'high' }, raw.settings || {});
  p.dailyLast = raw.dailyLast || null;
  p.nameChangedAt = raw.nameChangedAt || 0;
  return p;
}
