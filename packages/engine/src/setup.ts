import {
  buildProvisionsDeck,
  CHARACTER_ORDER,
  CHARACTERS,
  NAVIGATION_CARDS,
} from './cards.js';
import { hashSeed, shuffle } from './rng.js';
import type { CharacterId, GameState, PlayerState, SetupOptions } from './types.js';

export function setup(
  numPlayers: number,
  seed: string,
  options: SetupOptions = {},
): GameState {
  if (!Number.isInteger(numPlayers) || numPlayers < 4 || numPlayers > 6) {
    throw new Error('В «За бортом!» играют от 4 до 6 человек.');
  }

  let rng = hashSeed(seed);

  // Pick which characters participate (remove 1 random for 5p, 2 random for 4p — rulebook p.4)
  let pool: CharacterId[] = [...CHARACTER_ORDER];
  if (numPlayers < 6) {
    const preferred = (options.preferredCharacters ?? []).filter(
      (c): c is CharacterId => Boolean(c && CHARACTER_ORDER.includes(c)),
    );
    const uniquePref = [...new Set(preferred)];
    let shuffledRest: CharacterId[];
    [shuffledRest, rng] = shuffle(
      CHARACTER_ORDER.filter((c) => !uniquePref.includes(c)),
      rng,
    );
    pool = [...uniquePref, ...shuffledRest].slice(0, numPlayers);
  }

  // Assign characters to seats (respecting preferredCharacters if unique, otherwise random)
  const seatChars: Array<CharacterId | null> = Array.from({ length: numPlayers }, () => null);
  const used = new Set<CharacterId>();
  if (options.preferredCharacters) {
    for (let i = 0; i < numPlayers; i++) {
      const pref = options.preferredCharacters[i];
      if (pref && pool.includes(pref) && !used.has(pref)) {
        seatChars[i] = pref;
        used.add(pref);
      }
    }
  }
  let remainingChars: CharacterId[];
  [remainingChars, rng] = shuffle(
    pool.filter((c) => !used.has(c)),
    rng,
  );
  for (let i = 0; i < numPlayers; i++) {
    if (!seatChars[i]) {
      seatChars[i] = remainingChars.shift()!;
    }
  }

  // Deal secret Best Friend and Sworn Enemy decks (only from active characters — rulebook p.4)
  let friendDeck: CharacterId[];
  [friendDeck, rng] = shuffle(pool, rng);
  let enemyDeck: CharacterId[];
  [enemyDeck, rng] = shuffle(pool, rng);

  // Shuffle 42 Provisions & 24 Navigation cards
  let provisionsDeck;
  [provisionsDeck, rng] = shuffle(buildProvisionsDeck(), rng);
  let navigationDeck;
  [navigationDeck, rng] = shuffle([...NAVIGATION_CARDS], rng);

  const playerOrder: string[] = [];
  const players: Record<string, PlayerState> = {};

  for (let i = 0; i < numPlayers; i++) {
    const id = String(i);
    playerOrder.push(id);
    const charId = seatChars[i]!;
    const name = options.names?.[i]?.trim() || CHARACTERS[charId].name;
    const starterCard = provisionsDeck.shift()!;
    players[id] = {
      id,
      name,
      character: charId,
      friend: friendDeck[i],
      enemy: enemyDeck[i],
      wounds: 0,
      status: 'conscious',
      inBoat: true,
      rowedToday: false,
      foughtToday: false,
      actedToday: false,
      parasolUsedTonight: false,
      hand: [starterCard],
      open: [],
    };
  }

  // Arrange boat seats from bow (Миледи = 0) to stern (Шкет = 5)
  const boatOrder = [...playerOrder].sort(
    (a, b) => CHARACTERS[players[a].character].seatOrder - CHARACTERS[players[b].character].seatOrder,
  );

  // Day 1 Morning draft: draw 1 provision card per conscious character
  const draftCards = provisionsDeck.splice(0, boatOrder.length);
  const [firstQuartermaster, ...restOrder] = boatOrder;

  const firstPlayer = players[firstQuartermaster];
  const state: GameState = {
    seed,
    rngState: rng,
    day: 1,
    phase: 'morning',
    seagulls: 0,
    boatOrder,
    players,
    playerOrder,
    provisionsDeck,
    provisionsDiscard: [],
    navigationDeck,
    rowStack: [],
    currentNavCard: null,
    morningDraft: {
      activePlayerId: firstQuartermaster,
      cards: draftCards,
      remainingOrder: restOrder,
    },
    dayTurnPlayerId: null,
    dayPending: null,
    eveningPick: null,
    eveningOverboard: null,
    eveningThirst: null,
    eventSeq: 0,
    events: [],
    log: [
      `Шлюпка спущена на воду! В лодке ${numPlayers} выживших: ${boatOrder
        .map((id) => `${players[id].name} (${CHARACTERS[players[id].character].name})`)
        .join(', ')}.`,
      `День 1 — Утро. ${firstPlayer.name} (${CHARACTERS[firstPlayer.character].name}) разбирает припасы на носу.`,
    ],
    result: null,
    manualModeLogCount: 0,
  };

  return state;
}
