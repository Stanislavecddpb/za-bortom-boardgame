import type { CharacterId, ProvisionCard } from '@zb/engine';

export const charCardImg = (id: CharacterId) => `/assets/characters/${id}.webp`;
export const portraitImg = (id: CharacterId) => `/assets/portraits/${id}.webp`;
export const friendCardImg = (id: CharacterId) => `/assets/friends/${id}.webp`;
export const enemyCardImg = (id: CharacterId) => `/assets/enemies/${id}.webp`;
export const provisionImg = (card: Pick<ProvisionCard, 'artKey'>) =>
  `/assets/provisions/${card.artKey}.webp`;

export const BACKS = {
  provisions: '/assets/backs/provisions.webp',
  navigation: '/assets/backs/navigation.webp',
  friend: '/assets/backs/friend.webp',
  enemy: '/assets/backs/enemy.webp',
  character: '/assets/backs/character.webp',
} as const;

export const TOKENS = {
  wound: '/assets/tokens/wound.webp',
  seagull: '/assets/tokens/seagull.webp',
  fatigueRow: '/assets/tokens/fatigue-row.webp',
  fatigueFight: '/assets/tokens/fatigue-fight.webp',
} as const;

export const NAV_ART = {
  template: '/assets/navigation/template.webp',
  oars: '/assets/navigation/oars-icon.webp',
  fight: '/assets/navigation/fight-icon.webp',
  seagull: '/assets/navigation/seagull-icon.webp',
  seagullCrossed: '/assets/navigation/seagull-crossed.webp',
} as const;

export const BOAT_ART = {
  benches: ['/assets/boat/bench-1.webp', '/assets/boat/bench-2.webp', '/assets/boat/bench-3.webp'],
  cover: '/assets/cover.webp',
} as const;

export const MEMO_PAGES = [
  { title: 'Схема игрового дня', src: '/assets/memo/memo-1.webp' },
  { title: 'Действия и вечер', src: '/assets/memo/memo-2.webp' },
  { title: 'Подсказки про припасы', src: '/assets/memo/memo-3.webp' },
] as const;
