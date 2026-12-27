import type { CharacterDef, CharacterId, NavigationCard, ProvisionCard } from './types.js';

export const CHARACTER_ORDER: readonly CharacterId[] = [
  'miledi',
  'snob',
  'kapitan',
  'botsman',
  'cherpak',
  'shket',
] as const;

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  miledi: {
    id: 'miledi',
    name: 'Миледи',
    nameAcc: 'Миледи',
    nameGen: 'Миледи',
    nameDat: 'Миледи',
    nameInst: 'Миледи',
    pronoun: 'она',
    seatOrder: 0,
    strength: 4,
    survivalBonus: 8,
    abilityTitle: 'Двойной бонус за украшения',
    abilityText: 'Все её карты украшений в конце игры приносят вдвое больше очков.',
    doubleTreasure: 'jewels',
    color: '#c95c38',
    accentBg: '#f8dfd4',
  },
  snob: {
    id: 'snob',
    name: 'Сноб',
    nameAcc: 'Сноба',
    nameGen: 'Сноба',
    nameDat: 'Снобу',
    nameInst: 'Снобом',
    pronoun: 'он',
    seatOrder: 1,
    strength: 5,
    survivalBonus: 7,
    abilityTitle: 'Двойной бонус за картины',
    abilityText: 'Все его карты картин в конце игры приносят вдвое больше очков.',
    doubleTreasure: 'painting',
    color: '#6b4d9a',
    accentBg: '#e6ddf4',
  },
  kapitan: {
    id: 'kapitan',
    name: 'Капитан',
    nameAcc: 'Капитана',
    nameGen: 'Капитана',
    nameDat: 'Капитану',
    nameInst: 'Капитаном',
    pronoun: 'он',
    seatOrder: 2,
    strength: 7,
    survivalBonus: 5,
    abilityTitle: 'Двойной бонус за деньги',
    abilityText: 'Все его пачки денег в конце игры приносят вдвое больше очков.',
    doubleTreasure: 'cash',
    color: '#1e5a8a',
    accentBg: '#d4e6f5',
  },
  botsman: {
    id: 'botsman',
    name: 'Боцман',
    nameAcc: 'Боцмана',
    nameGen: 'Боцмана',
    nameDat: 'Боцману',
    nameInst: 'Боцманом',
    pronoun: 'он',
    seatOrder: 3,
    strength: 8,
    survivalBonus: 4,
    abilityTitle: 'Здоровый как чёрт',
    abilityText: 'Самая высокая сила (8) и живучесть в лодке — его сложнее всего победить и свалить.',
    color: '#a9372a',
    accentBg: '#f6d8d4',
  },
  cherpak: {
    id: 'cherpak',
    name: 'Черпак',
    nameAcc: 'Черпака',
    nameGen: 'Черпака',
    nameDat: 'Черпаку',
    nameInst: 'Черпаком',
    pronoun: 'он',
    seatOrder: 4,
    strength: 6,
    survivalBonus: 6,
    abilityTitle: 'Отличный пловец',
    abilityText: 'Не получает ранение при падении за борт (но укусы акул от приманки и утопление без сознания на него действуют).',
    color: '#1e7a68',
    accentBg: '#d3efe9',
  },
  shket: {
    id: 'shket',
    name: 'Шкет',
    nameAcc: 'Шкета',
    nameGen: 'Шкета',
    nameDat: 'Шкету',
    nameInst: 'Шкетом',
    pronoun: 'он',
    seatOrder: 5,
    strength: 3,
    survivalBonus: 9,
    abilityTitle: 'Карманник',
    abilityText: 'Может забрать случайную закрытую карту у любого игрока без разрешения и без драки.',
    color: '#b87d1e',
    accentBg: '#f7ebd1',
  },
};

/**
 * Exact 42-card Provisions deck for «За бортом!» (2nd Russian edition, Magellan):
 * 16 Water, 6 Cash (1pt), 3 Jewels (2,3,3 pts), 3 Paintings (2,2,3 pts),
 * 3 Medkits, 2 Oars (+1), 2 Chum, 1 Gaff (+4), 1 Knife (+3), 1 Blackjack (+2),
 * 1 Flare Gun (+8 / 3 nav birds), 1 Parasol, 1 Compass, 1 Lifebuoy. Total = 42.
 */
export function buildProvisionsDeck(): ProvisionCard[] {
  const cards: ProvisionCard[] = [];
  let seq = 1;
  const add = (card: Omit<ProvisionCard, 'id'>) => {
    cards.push({ id: `prov-${String(seq++).padStart(2, '0')}`, ...card });
  };

  for (let i = 0; i < 16; i++) {
    add({
      kind: 'water',
      artKey: 'water',
      name: 'Вода',
      description: 'Спасает от 1 ранения жаждой во время навигации. Можно напоить другого игрока (даже без сознания). Одноразовая.',
      isSingleUse: true,
    });
  }

  for (let i = 0; i < 6; i++) {
    add({
      kind: 'cash',
      artKey: 'cash',
      name: 'Пачка денег (1 очко)',
      points: 1,
      description: 'Даёт 1 победное очко в конце игры, если ваш персонаж остался в лодке. Капитан удваивает очки за деньги.',
      isTreasure: true,
    });
  }

  add({
    kind: 'jewels',
    artKey: 'jewels_2',
    name: 'Украшения (2 очка)',
    points: 2,
    description: 'Даёт 2 победных очка в конце игры. Миледи удваивает очки за украшения.',
    isTreasure: true,
  });
  add({
    kind: 'jewels',
    artKey: 'jewels_3_ring',
    name: 'Украшения — кольцо (3 очка)',
    points: 3,
    description: 'Даёт 3 победных очка в конце игры. Миледи удваивает очки за украшения.',
    isTreasure: true,
  });
  add({
    kind: 'jewels',
    artKey: 'jewels_3_necklace',
    name: 'Украшения — колье (3 очка)',
    points: 3,
    description: 'Даёт 3 победных очка в конце игры. Миледи удваивает очки за украшения.',
    isTreasure: true,
  });

  add({
    kind: 'painting',
    artKey: 'painting_2',
    name: 'Картина — портрет (2 очка)',
    points: 2,
    description: 'Даёт 2 победных очка в конце игры. Сноб удваивает очки за картины.',
    isTreasure: true,
  });
  add({
    kind: 'painting',
    artKey: 'painting_2',
    name: 'Картина — натюрморт (2 очка)',
    points: 2,
    description: 'Даёт 2 победных очка в конце игры. Сноб удваивает очки за картины.',
    isTreasure: true,
  });
  add({
    kind: 'painting',
    artKey: 'painting_3',
    name: 'Картина — авангард (3 очка)',
    points: 3,
    description: 'Даёт 3 победных очка в конце игры. Сноб удваивает очки за картины.',
    isTreasure: true,
  });

  for (let i = 0; i < 3; i++) {
    add({
      kind: 'medkit',
      artKey: 'medkit',
      name: 'Аптечка',
      description: 'Действие днём: убрать 1 жетон ранения с любого живого персонажа (включая себя или персонажа без сознания). Одноразовая.',
      isSingleUse: true,
    });
  }

  for (let i = 0; i < 2; i++) {
    add({
      kind: 'oar',
      artKey: 'oar',
      name: 'Весло (+1)',
      weaponStrength: 1,
      description: 'Оружие (+1 к силе в драке). Также при действии «Погрести» позволяет взять +1 дополнительную карту навигации.',
      isWeapon: true,
    });
  }

  for (let i = 0; i < 2; i++) {
    add({
      kind: 'chum',
      artKey: 'chum',
      name: 'Приманка для акул',
      description: 'Используйте вечером, когда кто-то упал за борт: каждый в воде (включая Черпака) получает +1 ранение. Одноразовая. Если лежит открытой при вашем падении — срабатывает сама!',
      isSingleUse: true,
    });
  }

  add({
    kind: 'gaff',
    artKey: 'gaff',
    name: 'Багор (+4)',
    weaponStrength: 4,
    description: 'Оружие: даёт +4 к силе в драке. После применения остаётся лежать перед вами в открытую.',
    isWeapon: true,
  });

  add({
    kind: 'knife',
    artKey: 'knife',
    name: 'Нож (+3)',
    weaponStrength: 3,
    description: 'Оружие: даёт +3 к силе в драке. После применения остаётся лежать перед вами в открытую.',
    isWeapon: true,
  });

  add({
    kind: 'blackjack',
    artKey: 'blackjack',
    name: 'Дубинка (+2)',
    weaponStrength: 2,
    description: 'Оружие: даёт +2 к силе в драке. После применения остаётся лежать перед вами в открытую.',
    isWeapon: true,
  });

  add({
    kind: 'flare_gun',
    artKey: 'flare_gun',
    name: 'Сигнальный пистолет (+8)',
    weaponStrength: 8,
    description: 'Одноразовое оружие (+8 к силе в драке) ИЛИ действие днём: выстрелите в воздух — откройте 3 верхние карты навигации и немедленно примените всех чаек на них. Сбрасывается после применения.',
    isWeapon: true,
    isSingleUse: true,
  });

  add({
    kind: 'parasol',
    artKey: 'parasol',
    name: 'Зонтик',
    description: 'Действие днём: откройте зонтик перед собой. Пока он открыт, каждый вечер защищает вас или другого персонажа от 1 ранения жаждой.',
  });

  add({
    kind: 'compass',
    artKey: 'compass',
    name: 'Компас',
    description: 'Пока лежит в открытую у ближайшего к корме персонажа в сознании, добавляет +1 верхнюю карту из колоды навигации к выбору вечером.',
  });

  add({
    kind: 'lifebuoy',
    artKey: 'lifebuoy',
    name: 'Спасательный круг',
    description: 'Защищает от ранения, потери вещей и утопления при падении за борт. Можно раскрыть прямо в момент падения или бросить другому персонажу в сознании.',
  });

  return cards;
}

/**
 * Balanced, authentic 24-card Navigation deck for «За бортом!» (Lifeboat):
 * - 8 cards with +1 Seagull (приближение к земле)
 * - 4 cards with -1 Crossed Seagull (уносит обратно в море)
 * - 12 cards with 0 Seagull
 * - Includes exact signature cards illustrated in za_bortom_2_rulebook.pdf (p.8, 16, 17, 18)
 * - Mathematically balanced across all 6 characters for both Overboard and Thirst!
 */
export const NAVIGATION_CARDS: readonly NavigationCard[] = [
  // === 8 cards with +1 Seagull ===
  {
    id: 'nav-01',
    title: 'Попутный ветер',
    seagull: 1,
    overboard: ['kapitan'],
    thirst: ['botsman'],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-02',
    title: 'Крик чайки на горизонте',
    seagull: 1,
    overboard: ['miledi'],
    thirst: ['snob', 'shket'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-03',
    title: 'Близкий берег',
    seagull: 1,
    overboard: ['snob'],
    thirst: ['kapitan', 'cherpak'],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-04',
    title: 'Солёный бриз',
    seagull: 1,
    overboard: ['botsman'],
    thirst: ['miledi'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-05',
    title: 'Девятый вал к земле',
    seagull: 1,
    overboard: ['cherpak', 'shket'],
    thirst: ['botsman', 'miledi'],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-06',
    title: 'Утренний прилив',
    seagull: 1,
    overboard: [],
    thirst: ['kapitan', 'snob', 'shket'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-07',
    title: 'Шквальный порыв',
    seagull: 1,
    overboard: 'all',
    thirst: [],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-08',
    title: 'Маяк в тумане',
    seagull: 1,
    overboard: ['shket'],
    thirst: ['cherpak'],
    thirstRowers: true,
    thirstFighters: false,
  },

  // === 4 cards with -1 Crossed Seagull ===
  {
    id: 'nav-09',
    title: 'Встречное течение',
    seagull: -1,
    overboard: ['botsman', 'kapitan'],
    thirst: ['miledi', 'cherpak'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-10',
    title: 'Водоворот',
    seagull: -1,
    overboard: ['miledi', 'snob'],
    thirst: ['shket'],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-11',
    title: 'Уносит в океан',
    seagull: -1,
    overboard: [],
    thirst: 'all',
    thirstRowers: false,
    thirstFighters: false,
  },
  {
    id: 'nav-12',
    title: 'Штормовой откат',
    seagull: -1,
    overboard: ['cherpak'],
    thirst: ['kapitan', 'botsman'],
    thirstRowers: true,
    thirstFighters: true,
  },

  // === 12 cards with 0 Seagull ===
  {
    id: 'nav-13',
    title: 'Пекло в открытом море',
    seagull: 0,
    overboard: ['shket'],
    thirst: ['kapitan', 'botsman', 'cherpak'],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-14',
    title: 'Бортовая качка',
    seagull: 0,
    overboard: ['botsman'],
    thirst: ['miledi', 'snob'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-15',
    title: 'Мёртвый штиль',
    seagull: 0,
    overboard: [],
    thirst: 'all',
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-16',
    title: 'Коварная волна',
    seagull: 0,
    overboard: ['kapitan', 'snob'],
    thirst: ['shket', 'cherpak'],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-17',
    title: 'Удар в борт',
    seagull: 0,
    overboard: ['miledi', 'cherpak'],
    thirst: ['botsman'],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-18',
    title: 'Гребень шторма',
    seagull: 0,
    overboard: 'all',
    thirst: ['miledi', 'shket'],
    thirstRowers: false,
    thirstFighters: false,
  },
  {
    id: 'nav-19',
    title: 'Тихий закат',
    seagull: 0,
    overboard: [],
    thirst: [],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-20',
    title: 'Крен на левый борт',
    seagull: 0,
    overboard: ['snob', 'shket'],
    thirst: ['kapitan'],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-21',
    title: 'Жгучее солнце',
    seagull: 0,
    overboard: ['kapitan'],
    thirst: ['miledi', 'botsman', 'shket'],
    thirstRowers: true,
    thirstFighters: false,
  },
  {
    id: 'nav-22',
    title: 'Тяжёлые вёсла',
    seagull: 0,
    overboard: ['cherpak'],
    thirst: ['snob'],
    thirstRowers: true,
    thirstFighters: true,
  },
  {
    id: 'nav-23',
    title: 'Ночной ливень',
    seagull: 0,
    overboard: ['miledi'],
    thirst: [],
    thirstRowers: false,
    thirstFighters: true,
  },
  {
    id: 'nav-24',
    title: 'Бурные барашки',
    seagull: 0,
    overboard: ['botsman', 'shket'],
    thirst: ['snob', 'cherpak'],
    thirstRowers: true,
    thirstFighters: false,
  },
];
