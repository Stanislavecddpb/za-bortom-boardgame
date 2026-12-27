export type CharacterId =
  | 'miledi'
  | 'snob'
  | 'kapitan'
  | 'botsman'
  | 'cherpak'
  | 'shket';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  nameAcc: string;
  nameGen: string;
  nameDat: string;
  nameInst: string;
  pronoun: 'он' | 'она';
  seatOrder: number; // 0 = bow (Миледи), 5 = stern (Шкет)
  strength: number;
  survivalBonus: number;
  abilityTitle: string;
  abilityText: string;
  doubleTreasure?: 'jewels' | 'painting' | 'cash';
  color: string;
  accentBg: string;
}

export type ProvisionKind =
  | 'water'
  | 'cash'
  | 'jewels'
  | 'painting'
  | 'medkit'
  | 'oar'
  | 'chum'
  | 'gaff'
  | 'knife'
  | 'blackjack'
  | 'flare_gun'
  | 'parasol'
  | 'compass'
  | 'lifebuoy';

export interface ProvisionCard {
  id: string;
  kind: ProvisionKind;
  artKey: string;
  name: string;
  points?: number;
  weaponStrength?: number;
  description: string;
  isTreasure?: boolean;
  isWeapon?: boolean;
  isSingleUse?: boolean;
}

export interface NavigationCard {
  id: string;
  title: string;
  seagull: -1 | 0 | 1;
  overboard: CharacterId[] | 'all';
  thirst: CharacterId[] | 'all';
  thirstRowers: boolean;
  thirstFighters: boolean;
}

export type PlayerStatus = 'conscious' | 'unconscious' | 'dead';

export interface PlayerState {
  id: string; // seat "0".."5"
  name: string;
  character: CharacterId;
  friend: CharacterId;
  enemy: CharacterId;
  wounds: number;
  status: PlayerStatus;
  inBoat: boolean;
  rowedToday: boolean;
  foughtToday: boolean;
  actedToday: boolean;
  parasolUsedTonight: boolean;
  hand: ProvisionCard[];
  open: ProvisionCard[];
}

export type Phase =
  | 'morning'
  | 'day'
  | 'evening_pick'
  | 'evening_overboard'
  | 'evening_thirst'
  | 'gameover';

export interface MorningDraftState {
  activePlayerId: string;
  cards: ProvisionCard[];
  remainingOrder: string[];
}

export type DayPending =
  | {
      kind: 'row_pick';
      actorId: string;
      drawn: NavigationCard[];
      usedOars: number;
    }
  | {
      kind: 'target_response';
      actorId: string;
      targetId: string;
      intent: 'swap' | 'rob';
      robCardId?: string; // if targeting a specific open card
      robClosed?: boolean; // if targeting a random closed card
    }
  | {
      kind: 'fight_allies';
      attackerId: string;
      defenderId: string;
      intent: 'swap' | 'rob';
      robCardId?: string;
      robClosed?: boolean;
      attackers: string[];
      defenders: string[];
      neutrals: string[];
      pendingAllies: string[];
    }
  | {
      kind: 'fight_weapons';
      attackerId: string;
      defenderId: string;
      intent: 'swap' | 'rob';
      robCardId?: string;
      robClosed?: boolean;
      attackers: string[];
      defenders: string[];
      pendingWeapons: string[];
      chosenWeapons: Record<string, string[]>;
    };

export interface EveningPickState {
  navigatorId: string;
  cards: NavigationCard[];
  compassBonusAdded: boolean;
  canOpenCompass: boolean;
  fateRuled: boolean;
}

export interface EveningOverboardState {
  card: NavigationCard;
  victims: string[]; // playerIds slated to go overboard
  stage: 'lifebuoy' | 'chum';
  lifebuoyPromptPlayerId?: string; // player who owns lifebuoy and can save someone
  lifebuoyCandidateIds?: string[]; // eligible victims to save
  savedByLifebuoy: string[]; // playerIds protected from overboard
  inWater: string[]; // playerIds actually in water (not protected by lifebuoy)
  chumPromptOrder: string[]; // conscious playerIds who have Chum
  chumUsedBy: string[];
  autoChumTriggered: boolean;
}

export interface EveningThirstState {
  card: NavigationCard;
  thirstRequired: Record<string, number>; // playerId -> thirst points still unmitigated
  confirmedDone: string[]; // conscious players who finished helping / drinking
}

export type GameEvent =
  | {
      seq: number;
      kind: 'nav_reveal';
      day: number;
      card: NavigationCard;
      navigatorId: string | null;
      fateRuled: boolean;
      seagullsBefore: number;
      seagullsAfter: number;
    }
  | {
      seq: number;
      kind: 'fight_result';
      attackerId: string;
      defenderId: string;
      intent: 'swap' | 'rob';
      attackers: string[];
      defenders: string[];
      attackerWeapons: Array<{ ownerId: string; card: ProvisionCard }>;
      defenderWeapons: Array<{ ownerId: string; card: ProvisionCard }>;
      attackForce: number;
      defendForce: number;
      attackerWon: boolean;
      woundedIds: string[];
      killedIds: string[];
      outcomeText: string;
    }
  | {
      seq: number;
      kind: 'overboard';
      victims: string[];
      savedByLifebuoy: string[];
      swimmerSavedIds: string[];
      woundedIds: string[];
      drownedIds: string[];
      autoChumTriggered: boolean;
    }
  | {
      seq: number;
      kind: 'shark_attack';
      throwerId: string | null;
      victims: string[];
      woundedIds: string[];
      drownedIds: string[];
    }
  | {
      seq: number;
      kind: 'flare_gun';
      actorId: string;
      cards: NavigationCard[];
      seagullsBefore: number;
      seagullsAfter: number;
    }
  | {
      seq: number;
      kind: 'death';
      playerId: string;
      character: CharacterId;
      cause: 'drowned' | 'sharks' | 'thirst' | 'fight';
    }
  | {
      seq: number;
      kind: 'land_ho';
      seaWon: boolean;
      seagulls: number;
      day: number;
    }
  | {
      seq: number;
      kind: 'toast';
      actorId: string | null;
      text: string;
    };

export interface ScoreBreakdown {
  playerId: string;
  name: string;
  character: CharacterId;
  friend: CharacterId;
  enemy: CharacterId;
  isNarcissist: boolean;
  isPsychopath: boolean;
  alive: boolean;
  inBoat: boolean;
  survivalPoints: number;
  friendPoints: number;
  enemyPoints: number;
  treasurePoints: number;
  total: number;
  details: string[];
}

export interface GameResult {
  winners: string[];
  scores: Record<string, number>;
  seaWon: boolean;
  breakdown: ScoreBreakdown[];
}

export interface GameState {
  seed: string;
  rngState: number;
  day: number;
  phase: Phase;
  seagulls: number; // 0..4
  boatOrder: string[]; // playerIds currently in boat from bow (0) to stern
  players: Record<string, PlayerState>;
  playerOrder: string[]; // stable seat IDs "0".."N-1"
  provisionsDeck: ProvisionCard[];
  provisionsDiscard: ProvisionCard[];
  navigationDeck: NavigationCard[];
  rowStack: NavigationCard[];
  currentNavCard: NavigationCard | null;
  morningDraft: MorningDraftState | null;
  dayTurnPlayerId: string | null;
  dayPending: DayPending | null;
  eveningPick: EveningPickState | null;
  eveningOverboard: EveningOverboardState | null;
  eveningThirst: EveningThirstState | null;
  eventSeq: number;
  events: GameEvent[];
  log: string[];
  result: GameResult | null;
  manualModeLogCount: number;
}

export interface SetupOptions {
  names?: string[];
  preferredCharacters?: Array<CharacterId | null>;
}

export type ManualEdit =
  | { kind: 'set_wounds'; targetId: string; delta: number }
  | { kind: 'set_seagulls'; delta: number }
  | { kind: 'swap_seats'; aId: string; bId: string }
  | { kind: 'toggle_fatigue'; targetId: string; fatigue: 'row' | 'fight' }
  | { kind: 'advance_phase' };

export type GameAction =
  | { type: 'morning_pick'; cardId: string }
  | { type: 'day_row'; useOarIds?: string[] }
  | { type: 'row_resolve'; keepCardIds: string[] }
  | { type: 'day_swap'; targetId: string }
  | { type: 'day_rob'; targetId: string; cardId?: string; closed?: boolean }
  | { type: 'day_use_medkit'; cardId: string; targetId: string }
  | { type: 'day_open_item'; cardId: string } // parasol (costs action) or free-open compass/lifebuoy/weapon
  | { type: 'day_fire_flare'; cardId: string }
  | { type: 'day_pass' }
  | { type: 'target_respond'; accept: boolean }
  | { type: 'fight_ally_choice'; side: 'attacker' | 'defender' | 'neutral' }
  | { type: 'fight_choose_weapons'; cardIds: string[] }
  | { type: 'evening_open_compass'; cardId: string }
  | { type: 'evening_pick_nav'; cardId: string }
  | { type: 'overboard_lifebuoy'; use: boolean; targetId?: string }
  | { type: 'overboard_chum'; use: boolean; cardId?: string }
  | { type: 'thirst_defend'; cardId: string; targetId: string }
  | { type: 'thirst_done' }
  | { type: 'manual_edit'; edit: ManualEdit };

export interface PublicPlayerView {
  id: string;
  name: string;
  character: CharacterId;
  wounds: number;
  status: PlayerStatus;
  inBoat: boolean;
  rowedToday: boolean;
  foughtToday: boolean;
  actedToday: boolean;
  parasolUsedTonight: boolean;
  handCount: number;
  open: ProvisionCard[];
  // Only populated for self OR when phase === 'gameover':
  hand?: ProvisionCard[];
  friend?: CharacterId;
  enemy?: CharacterId;
}

export interface ClientView {
  day: number;
  phase: Phase;
  seagulls: number;
  boatOrder: string[];
  playerOrder: string[];
  players: Record<string, PublicPlayerView>;
  viewerId: string | null;
  provisionsDeckCount: number;
  provisionsDiscardCount: number;
  navigationDeckCount: number;
  rowStackCount: number;
  currentNavCard: NavigationCard | null;
  morningDraft: {
    activePlayerId: string;
    cardCount: number;
    cards?: ProvisionCard[]; // only for activePlayerId!
  } | null;
  dayTurnPlayerId: string | null;
  dayPending:
    | {
        kind: 'row_pick';
        actorId: string;
        drawnCount: number;
        drawn?: NavigationCard[]; // only for actorId!
        usedOars: number;
      }
    | Exclude<DayPending, { kind: 'row_pick' }>
    | null;
  eveningPick: {
    navigatorId: string;
    cardCount: number;
    cards?: NavigationCard[]; // only for navigatorId!
    compassBonusAdded: boolean;
    canOpenCompass: boolean;
    fateRuled: boolean;
  } | null;
  eveningOverboard: EveningOverboardState | null;
  eveningThirst: EveningThirstState | null;
  waitingFor: string[];
  promptText: string;
  events: GameEvent[];
  log: string[];
  result: GameResult | null;
}
