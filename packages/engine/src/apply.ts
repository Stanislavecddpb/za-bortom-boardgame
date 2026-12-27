import { CHARACTERS } from './cards.js';
import { nextInt } from './rng.js';
import { computeResult } from './scoring.js';
import type {
  GameAction,
  GameEvent,
  GameState,
  NavigationCard,
  PlayerState,
  ProvisionCard,
} from './types.js';

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function labelOf(state: GameState, pid: string): string {
  const p = state.players[pid];
  if (!p) return 'Неизвестный';
  const charName = CHARACTERS[p.character].name;
  return p.name === charName ? charName : `${p.name} (${charName})`;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function pushEvent(state: GameState, ev: DistributiveOmit<GameEvent, 'seq'>): void {
  state.eventSeq += 1;
  state.events.push({ ...ev, seq: state.eventSeq } as GameEvent);
  if (state.events.length > 60) {
    state.events = state.events.slice(-60);
  }
}

function pushLog(state: GameState, text: string): void {
  state.log.push(text);
}

function consciousInBoat(state: GameState): string[] {
  return state.boatOrder.filter((id) => state.players[id]?.status === 'conscious');
}

function removeCardFromPlayer(
  p: PlayerState,
  cardId: string,
): { card: ProvisionCard; from: 'hand' | 'open' } | null {
  const hi = p.hand.findIndex((c) => c.id === cardId);
  if (hi >= 0) {
    const [card] = p.hand.splice(hi, 1);
    return { card, from: 'hand' };
  }
  const oi = p.open.findIndex((c) => c.id === cardId);
  if (oi >= 0) {
    const [card] = p.open.splice(oi, 1);
    return { card, from: 'open' };
  }
  return null;
}

function findCardOnPlayer(
  p: PlayerState,
  cardId: string,
): { card: ProvisionCard; from: 'hand' | 'open' } | null {
  const h = p.hand.find((c) => c.id === cardId);
  if (h) return { card: h, from: 'hand' };
  const o = p.open.find((c) => c.id === cardId);
  if (o) return { card: o, from: 'open' };
  return null;
}

function applyWoundsInBoat(
  state: GameState,
  pid: string,
  amount: number,
  cause: 'fight' | 'thirst',
): { died: boolean; knockedOut: boolean } {
  const p = state.players[pid];
  if (!p || p.status === 'dead' || amount <= 0) {
    return { died: false, knockedOut: false };
  }
  const strength = CHARACTERS[p.character].strength;
  const wasStatus = p.status;
  p.wounds += amount;

  if (p.wounds >= strength + 1) {
    p.status = 'dead';
    pushLog(state, `☠ ${labelOf(state, pid)} погибает (${cause === 'fight' ? 'в драке' : 'от жажды'})! Тело остаётся в лодке.`);
    pushEvent(state, { kind: 'death', playerId: pid, character: p.character, cause });
    return { died: true, knockedOut: false };
  }
  if (p.wounds >= strength && wasStatus === 'conscious') {
    p.status = 'unconscious';
    pushLog(state, `😵 ${labelOf(state, pid)} теряет сознание (${p.wounds}/${strength} ран).`);
    return { died: false, knockedOut: true };
  }
  return { died: false, knockedOut: false };
}

function drownPlayer(state: GameState, pid: string, cause: 'drowned' | 'sharks'): void {
  const p = state.players[pid];
  if (!p || !p.inBoat) return;
  p.inBoat = false;
  p.status = 'dead';
  const strength = CHARACTERS[p.character].strength;
  if (p.wounds < strength + 1) p.wounds = strength + 1;
  state.boatOrder = state.boatOrder.filter((id) => id !== pid);
  // All remaining open & closed provisions sink into the sea
  state.provisionsDiscard.push(...p.open, ...p.hand);
  p.open = [];
  p.hand = [];
  pushLog(
    state,
    cause === 'sharks'
      ? `🦈 Акулы нападают на ${labelOf(state, pid)} — персонаж уходит на дно вместе со всеми вещами!`
      : `🌊 ${labelOf(state, pid)} тонет за бортом вместе со всеми припасами!`,
  );
  pushEvent(state, { kind: 'death', playerId: pid, character: p.character, cause });
}

function triggerGameOver(state: GameState, seaWon: boolean): void {
  state.phase = 'gameover';
  state.morningDraft = null;
  state.dayTurnPlayerId = null;
  state.dayPending = null;
  state.eveningPick = null;
  state.eveningOverboard = null;
  state.eveningThirst = null;
  state.result = computeResult(state);
  pushEvent(state, { kind: 'land_ho', seaWon, seagulls: state.seagulls, day: state.day });
  if (seaWon) {
    pushLog(state, '🌊 Никто не выжил. Шлюпку поглотило море — победило Море!');
  } else {
    const winNames = state.result.winners.map((id) => labelOf(state, id)).join(', ');
    pushLog(state, `🏝️ Четыре чайки! Шлюпка пристаёт к берегу! Победитель: ${winNames}!`);
  }
}

function checkAllDead(state: GameState): boolean {
  const anyAlive = state.playerOrder.some((id) => state.players[id].status !== 'dead');
  if (!anyAlive) {
    triggerGameOver(state, true);
    return true;
  }
  return false;
}

function startMorning(state: GameState): void {
  const conscious = consciousInBoat(state);
  if (conscious.length === 0) {
    // All survivors are unconscious — skip straight to Fate navigation!
    pushLog(state, `День ${state.day} — все выжившие без сознания. Шлюпкой правит судьба.`);
    startEveningPick(state);
    return;
  }
  const drawCount = Math.min(conscious.length, state.provisionsDeck.length);
  if (drawCount === 0) {
    pushLog(state, `День ${state.day} — Утро. Колода припасов пуста — переходим к дневным действиям.`);
    startDay(state);
    return;
  }
  const cards = state.provisionsDeck.splice(0, drawCount);
  if (cards.length === 1) {
    const sole = conscious[0];
    state.players[sole].hand.push(cards[0]);
    pushLog(state, `День ${state.day} — Утро. ${labelOf(state, sole)} забирает последнюю карту припасов.`);
    startDay(state);
    return;
  }
  const [first, ...rest] = conscious;
  state.phase = 'morning';
  state.morningDraft = {
    activePlayerId: first,
    cards,
    remainingOrder: rest,
  };
  pushLog(state, `День ${state.day} — Утро. ${labelOf(state, first)} разбирает ${cards.length} карт припасов.`);
}

function startDay(state: GameState): void {
  state.phase = 'day';
  state.morningDraft = null;
  state.dayPending = null;
  advanceDayTurn(state);
}

function advanceDayTurn(state: GameState): void {
  if (checkAllDead(state)) return;
  const next = state.boatOrder.find(
    (id) => state.players[id].status === 'conscious' && !state.players[id].actedToday,
  );
  if (!next) {
    state.dayTurnPlayerId = null;
    startEveningPick(state);
    return;
  }
  state.dayTurnPlayerId = next;
}

function startEveningPick(state: GameState): void {
  if (checkAllDead(state)) return;
  state.dayTurnPlayerId = null;
  state.dayPending = null;

  const conscious = consciousInBoat(state);
  if (conscious.length === 0) {
    // Nobody conscious: return any rowStack to bottom and flip top navigation card by Fate!
    if (state.rowStack.length > 0) {
      state.navigationDeck.push(...state.rowStack);
      state.rowStack = [];
    }
    const card = state.navigationDeck.shift();
    if (!card) {
      triggerGameOver(state, true);
      return;
    }
    revealNavigationCard(state, card, null, true);
    return;
  }

  const navigatorId = conscious[conscious.length - 1]; // closest to stern!
  const navPlayer = state.players[navigatorId];
  const hasOpenCompass = navPlayer.open.some((c) => c.kind === 'compass');
  const hasClosedCompass = navPlayer.hand.some((c) => c.kind === 'compass');

  const candidates = [...state.rowStack];
  state.rowStack = [];

  if (candidates.length === 0) {
    // "Fate rules you" — unless navigator has Compass! (FAQ p.22)
    if (hasOpenCompass) {
      const drawn = state.navigationDeck.splice(0, Math.min(2, state.navigationDeck.length));
      if (drawn.length === 1) {
        revealNavigationCard(state, drawn[0], navigatorId, false);
        return;
      }
      state.phase = 'evening_pick';
      state.eveningPick = {
        navigatorId,
        cards: drawn,
        compassBonusAdded: true,
        canOpenCompass: false,
        fateRuled: false,
      };
      pushLog(state, `День ${state.day} — Вечер. Гребцы не оставили карт, но Компас даёт игроку ${labelOf(state, navigatorId)} выбор из 2 верхних карт навигации!`);
      return;
    }
    if (hasClosedCompass && state.navigationDeck.length >= 2) {
      // Allow navigator to open closed Compass right before Fate draws!
      const top = state.navigationDeck.splice(0, 1);
      state.phase = 'evening_pick';
      state.eveningPick = {
        navigatorId,
        cards: top,
        compassBonusAdded: false,
        canOpenCompass: true,
        fateRuled: true,
      };
      pushLog(state, `День ${state.day} — Вечер. На корме нет карт от гребцов — судьба тянет верхнюю карту (можно открыть Компас!).`);
      return;
    }
    const card = state.navigationDeck.shift();
    if (!card) {
      triggerGameOver(state, true);
      return;
    }
    pushLog(state, `День ${state.day} — Вечер. Никто не оставил карт навигации — лодкой правит судьба!`);
    revealNavigationCard(state, card, null, true);
    return;
  }

  let compassBonusAdded = false;
  if (hasOpenCompass && state.navigationDeck.length > 0) {
    candidates.push(state.navigationDeck.shift()!);
    compassBonusAdded = true;
    pushLog(state, `🧭 Компас на корме добавляет игроку ${labelOf(state, navigatorId)} дополнительную карту навигации!`);
  }

  if (candidates.length === 1 && !hasClosedCompass) {
    // Only 1 card left by rowers and no closed compass -> reveal it automatically!
    pushLog(state, `День ${state.day} — Вечер. ${labelOf(state, navigatorId)} открывает единственную карту навигации на корме.`);
    revealNavigationCard(state, candidates[0], navigatorId, false);
    return;
  }

  state.phase = 'evening_pick';
  state.eveningPick = {
    navigatorId,
    cards: candidates,
    compassBonusAdded,
    canOpenCompass: !compassBonusAdded && hasClosedCompass && state.navigationDeck.length > 0,
    fateRuled: false,
  };
  pushLog(state, `День ${state.day} — Вечер. ${labelOf(state, navigatorId)} выбирает 1 из ${candidates.length} карт навигации.`);
}

function revealNavigationCard(
  state: GameState,
  card: NavigationCard,
  navigatorId: string | null,
  fateRuled: boolean,
): void {
  state.eveningPick = null;
  state.currentNavCard = card;

  const seagullsBefore = state.seagulls;
  if (card.seagull === 1) {
    state.seagulls = Math.min(4, state.seagulls + 1);
  } else if (card.seagull === -1) {
    state.seagulls = Math.max(0, state.seagulls - 1);
  }
  const seagullsAfter = state.seagulls;

  const sgDesc =
    card.seagull === 1
      ? `Чайка +1 (всего ${seagullsAfter}/4)!`
      : card.seagull === -1
        ? `Перечёркнутая чайка −1 (осталось ${seagullsAfter}/4)!`
        : 'Без чаек.';
  pushLog(state, `🧭 Карта навигации «${card.title}»: ${sgDesc}`);
  pushEvent(state, {
    kind: 'nav_reveal',
    day: state.day,
    card,
    navigatorId,
    fateRuled,
    seagullsBefore,
    seagullsAfter,
  });

  // Step 2: Overboard!
  const victims = state.boatOrder.filter((id) => {
    const ch = state.players[id].character;
    return card.overboard === 'all' || card.overboard.includes(ch);
  });

  if (victims.length === 0) {
    startEveningThirst(state, card);
    return;
  }

  // Anyone with an already OPEN Lifebuoy is automatically saved!
  const savedByLifebuoy: string[] = [];
  for (const vid of victims) {
    if (state.players[vid].open.some((c) => c.kind === 'lifebuoy')) {
      savedByLifebuoy.push(vid);
      pushLog(state, `🛟 Спасательный круг спасает от падения за борт: ${labelOf(state, vid)}!`);
    }
  }

  const unprotected = victims.filter((v) => !savedByLifebuoy.includes(v));
  if (unprotected.length === 0) {
    pushEvent(state, {
      kind: 'overboard',
      victims,
      savedByLifebuoy,
      swimmerSavedIds: [],
      woundedIds: [],
      drownedIds: [],
      autoChumTriggered: false,
    });
    startEveningThirst(state, card);
    return;
  }

  // Check if any conscious player owns a Lifebuoy that can still save an unprotected conscious victim!
  // Case A: A conscious unprotected victim has a CLOSED Lifebuoy in hand -> can open it mid-air (FAQ p.22)!
  // Case B: Another conscious player has a Lifebuoy (open or closed) -> can throw it to a conscious victim!
  let promptOwner: string | undefined;
  let candidateIds: string[] = [];

  for (const pid of state.boatOrder) {
    const p = state.players[pid];
    if (p.status !== 'conscious') continue;
    const hasClosed = p.hand.some((c) => c.kind === 'lifebuoy');
    const hasOpen = p.open.some((c) => c.kind === 'lifebuoy');
    if (!hasClosed && !hasOpen) continue;
    // If owner ALREADY used their open lifebuoy to save themselves above, they can't throw it to another!
    if (savedByLifebuoy.includes(pid)) continue;
    const eligible = unprotected.filter((vid) => {
      if (vid === pid) return true; // self can open closed lifebuoy!
      return state.players[vid].status === 'conscious'; // can throw to conscious victim overboard (p.23)
    });
    if (eligible.length > 0) {
      promptOwner = pid;
      candidateIds = eligible;
      break;
    }
  }

  state.phase = 'evening_overboard';
  state.eveningOverboard = {
    card,
    victims,
    stage: 'lifebuoy',
    lifebuoyPromptPlayerId: promptOwner,
    lifebuoyCandidateIds: candidateIds,
    savedByLifebuoy,
    inWater: [],
    chumPromptOrder: [],
    chumUsedBy: [],
    autoChumTriggered: false,
  };

  if (!promptOwner) {
    resolveOverboardSplash(state);
  }
}

function resolveOverboardSplash(state: GameState): void {
  const ob = state.eveningOverboard;
  if (!ob) return;

  const inWater: string[] = [];
  const swimmerSavedIds: string[] = [];
  const woundedIds: string[] = [];
  const drownedIds: string[] = [];
  let autoChumCount = 0;

  for (const vid of ob.victims) {
    if (ob.savedByLifebuoy.includes(vid)) continue;
    const p = state.players[vid];
    if (!p || !p.inBoat) continue;

    // Open chum falls into the water with all other open provisions -> attracts sharks! (p.17)
    const openChums = p.open.filter((c) => c.kind === 'chum').length;
    autoChumCount += openChums;

    if (p.open.length > 0) {
      const lostNames = p.open.map((c) => c.name).join(', ');
      state.provisionsDiscard.push(...p.open);
      p.open = [];
      pushLog(state, `🌊 Открытые припасы игрока ${labelOf(state, vid)} смыло за борт: ${lostNames}.`);
    }

    if (p.status !== 'conscious') {
      // Unconscious or dead falling overboard immediately drowns! (p.16 & FAQ p.22)
      drownPlayer(state, vid, 'drowned');
      drownedIds.push(vid);
      continue;
    }

    inWater.push(vid);
    if (p.character === 'cherpak') {
      swimmerSavedIds.push(vid);
      pushLog(state, `🏊 ${labelOf(state, vid)} падает за борт, но отлично плавает — без ранения!`);
    } else {
      const strength = CHARACTERS[p.character].strength;
      p.wounds += 1;
      woundedIds.push(vid);
      if (p.wounds >= strength) {
        // Reaching unconsciousness in the water -> drowns immediately! (FAQ p.22 #4)
        drownPlayer(state, vid, 'drowned');
        drownedIds.push(vid);
      } else {
        pushLog(state, `🌊 ${labelOf(state, vid)} падает за борт и получает ранение (${p.wounds}/${strength}).`);
      }
    }
  }

  ob.inWater = inWater.filter((id) => state.players[id]?.inBoat && state.players[id]?.status === 'conscious');
  ob.autoChumTriggered = autoChumCount > 0;

  pushEvent(state, {
    kind: 'overboard',
    victims: ob.victims,
    savedByLifebuoy: ob.savedByLifebuoy,
    swimmerSavedIds,
    woundedIds,
    drownedIds,
    autoChumTriggered: ob.autoChumTriggered,
  });

  // Trigger automatic shark bites from open Chum that fell overboard (p.17)!
  if (autoChumCount > 0 && ob.inWater.length > 0) {
    for (let k = 0; k < autoChumCount; k++) {
      applySharkBite(state, null);
      if (ob.inWater.length === 0) break;
    }
  }

  if (checkAllDead(state)) return;

  // Now check if any conscious survivor has Chum to throw at whoever is still in the water!
  if (ob.inWater.length > 0) {
    const chumHolders = state.boatOrder.filter((id) => {
      const p = state.players[id];
      return (
        p.status === 'conscious' &&
        (p.hand.some((c) => c.kind === 'chum') || p.open.some((c) => c.kind === 'chum'))
      );
    });
    if (chumHolders.length > 0) {
      ob.stage = 'chum';
      ob.chumPromptOrder = chumHolders;
      return;
    }
  }

  startEveningThirst(state, ob.card);
}

function applySharkBite(state: GameState, throwerId: string | null): void {
  const ob = state.eveningOverboard;
  if (!ob || ob.inWater.length === 0) return;

  const victims = [...ob.inWater];
  const woundedIds: string[] = [];
  const drownedIds: string[] = [];

  for (const vid of victims) {
    const p = state.players[vid];
    if (!p || !p.inBoat || p.status === 'dead') continue;
    const strength = CHARACTERS[p.character].strength;
    p.wounds += 1;
    woundedIds.push(vid);
    if (p.wounds >= strength) {
      drownPlayer(state, vid, 'sharks');
      drownedIds.push(vid);
    } else {
      pushLog(state, `🦈 Акулы кусают в воде: ${labelOf(state, vid)}! Ранений: ${p.wounds}/${strength}.`);
    }
  }

  ob.inWater = ob.inWater.filter((id) => state.players[id]?.inBoat && state.players[id]?.status === 'conscious');

  pushEvent(state, {
    kind: 'shark_attack',
    throwerId,
    victims,
    woundedIds,
    drownedIds,
  });
}

function startEveningThirst(state: GameState, card: NavigationCard): void {
  state.eveningOverboard = null;
  if (checkAllDead(state)) return;

  const thirstRequired: Record<string, number> = {};
  for (const pid of state.boatOrder) {
    const p = state.players[pid];
    if (p.status === 'dead') continue;
    let req = 0;
    if (card.thirst === 'all' || card.thirst.includes(p.character)) req += 1;
    if (card.thirstRowers && p.rowedToday) req += 1;
    if (card.thirstFighters && p.foughtToday) req += 1;
    if (req > 0) thirstRequired[pid] = req;
  }

  const thirstyIds = Object.keys(thirstRequired);
  if (thirstyIds.length === 0) {
    pushLog(state, '☀️ Никто сегодня не страдает от жажды.');
    finishEvening(state);
    return;
  }

  state.phase = 'evening_thirst';
  state.eveningThirst = {
    card,
    thirstRequired,
    confirmedDone: [],
  };

  // If nobody conscious can spend water or open parasol, resolve thirst wounds immediately!
  if (thirstEligibleResponders(state).length === 0) {
    resolveRemainingThirst(state);
  }
}

export function thirstEligibleResponders(state: GameState): string[] {
  const th = state.eveningThirst;
  if (!th) return [];
  const hasAnyThirst = Object.values(th.thirstRequired).some((n) => n > 0);
  if (!hasAnyThirst) return [];

  return state.boatOrder.filter((pid) => {
    const p = state.players[pid];
    if (p.status !== 'conscious') return false;
    if (th.confirmedDone.includes(pid)) return false;
    const hasWater = p.hand.some((c) => c.kind === 'water') || p.open.some((c) => c.kind === 'water');
    const hasParasol = !p.parasolUsedTonight && p.open.some((c) => c.kind === 'parasol');
    return hasWater || hasParasol;
  });
}

function resolveRemainingThirst(state: GameState): void {
  const th = state.eveningThirst;
  if (!th) return;

  for (const pid of state.boatOrder) {
    const rem = th.thirstRequired[pid] ?? 0;
    if (rem <= 0) continue;
    const p = state.players[pid];
    if (!p || p.status === 'dead') continue;
    const strength = CHARACTERS[p.character].strength;
    pushLog(
      state,
      `🥵 ${labelOf(state, pid)} не утоляет жажду и получает ${rem} ${rem === 1 ? 'ранение' : 'ранения'} (${Math.min(p.wounds + rem, strength + 1)}/${strength}).`,
    );
    applyWoundsInBoat(state, pid, rem, 'thirst');
  }

  state.eveningThirst = null;
  finishEvening(state);
}

function finishEvening(state: GameState): void {
  if (state.currentNavCard) {
    state.navigationDeck.push(state.currentNavCard);
    state.currentNavCard = null;
  }

  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    p.rowedToday = false;
    p.foughtToday = false;
    p.actedToday = false;
    p.parasolUsedTonight = false;
  }

  if (checkAllDead(state)) return;

  if (state.seagulls >= 4) {
    triggerGameOver(state, false);
    return;
  }

  // Safety guard against theoretical infinite all-unconscious loop
  if (state.day >= 60) {
    triggerGameOver(state, false);
    return;
  }

  state.day += 1;
  startMorning(state);
}

function executePeacefulOrWonIntent(
  state: GameState,
  actorId: string,
  targetId: string,
  intent: 'swap' | 'rob',
  robCardId?: string,
  robClosed?: boolean,
): string {
  const actor = state.players[actorId];
  const target = state.players[targetId];

  if (intent === 'swap') {
    const ia = state.boatOrder.indexOf(actorId);
    const it = state.boatOrder.indexOf(targetId);
    if (ia >= 0 && it >= 0) {
      state.boatOrder[ia] = targetId;
      state.boatOrder[it] = actorId;
    }
    return `${labelOf(state, actorId)} и ${labelOf(state, targetId)} меняются местами.`;
  }

  // Rob!
  if (robCardId) {
    const idx = target.open.findIndex((c) => c.id === robCardId);
    if (idx >= 0) {
      const [stolen] = target.open.splice(idx, 1);
      actor.hand.push(stolen);
      return `${labelOf(state, actorId)} забирает открытую карту «${stolen.name}» (цель: ${labelOf(state, targetId)}).`;
    }
  }
  if (robClosed && target.hand.length > 0) {
    const [pickIdx, nextRng] = nextInt(state.rngState, target.hand.length);
    state.rngState = nextRng;
    const [stolen] = target.hand.splice(pickIdx, 1);
    actor.hand.push(stolen);
    return `${labelOf(state, actorId)} забирает закрытую карту припасов (цель: ${labelOf(state, targetId)}).`;
  }
  // Fallback if targeted open card was spent during fight (e.g. Flare Gun)
  if (target.hand.length > 0) {
    const [pickIdx, nextRng] = nextInt(state.rngState, target.hand.length);
    state.rngState = nextRng;
    const [stolen] = target.hand.splice(pickIdx, 1);
    actor.hand.push(stolen);
    return `${labelOf(state, actorId)} забирает закрытую карту (цель: ${labelOf(state, targetId)}; открытая карта была потрачена в драке).`;
  }
  return `У игрока ${labelOf(state, targetId)} не осталось карт для ограбления.`;
}

function proceedToFightWeaponsOrResolve(
  state: GameState,
  attackerId: string,
  defenderId: string,
  intent: 'swap' | 'rob',
  robCardId: string | undefined,
  robClosed: boolean | undefined,
  attackers: string[],
  defenders: string[],
): void {
  const participants = [...attackers, ...defenders];
  const withWeapons = participants.filter((pid) => {
    const p = state.players[pid];
    return p.open.some((c) => c.isWeapon) || p.hand.some((c) => c.isWeapon);
  });

  if (withWeapons.length === 0) {
    resolveFight(state, attackerId, defenderId, intent, robCardId, robClosed, attackers, defenders, {});
    return;
  }

  state.dayPending = {
    kind: 'fight_weapons',
    attackerId,
    defenderId,
    intent,
    robCardId,
    robClosed,
    attackers,
    defenders,
    pendingWeapons: withWeapons,
    chosenWeapons: {},
  };
}

function resolveFight(
  state: GameState,
  attackerId: string,
  defenderId: string,
  intent: 'swap' | 'rob',
  robCardId: string | undefined,
  robClosed: boolean | undefined,
  attackers: string[],
  defenders: string[],
  chosenWeapons: Record<string, string[]>,
): void {
  const attackerWeapons: Array<{ ownerId: string; card: ProvisionCard }> = [];
  const defenderWeapons: Array<{ ownerId: string; card: ProvisionCard }> = [];

  const processSide = (
    side: string[],
    outList: Array<{ ownerId: string; card: ProvisionCard }>,
  ): number => {
    let total = 0;
    for (const pid of side) {
      const p = state.players[pid];
      total += CHARACTERS[p.character].strength;
      p.foughtToday = true;
      const wIds = chosenWeapons[pid] ?? [];
      for (const wid of wIds) {
        const found = removeCardFromPlayer(p, wid);
        if (!found || !found.card.isWeapon) continue;
        total += found.card.weaponStrength ?? 0;
        outList.push({ ownerId: pid, card: found.card });
        if (found.card.kind === 'flare_gun') {
          // Single-use weapon!
          state.provisionsDiscard.push(found.card);
        } else {
          // Weapon remains OPEN in front of owner!
          p.open.push(found.card);
        }
      }
    }
    return total;
  };

  const attackForce = processSide(attackers, attackerWeapons);
  const defendForce = processSide(defenders, defenderWeapons);

  // Tie goes to defender! (rulebook p.19)
  const attackerWon = attackForce > defendForce;
  const losers = attackerWon ? defenders : attackers;

  const woundedIds: string[] = [];
  const killedIds: string[] = [];
  for (const lid of losers) {
    woundedIds.push(lid);
    const res = applyWoundsInBoat(state, lid, 1, 'fight');
    if (res.died) killedIds.push(lid);
  }

  let outcomeText: string;
  if (attackerWon) {
    outcomeText = executePeacefulOrWonIntent(state, attackerId, defenderId, intent, robCardId, robClosed);
  } else {
    outcomeText = `${labelOf(state, defenderId)} отбивается! ${intent === 'swap' ? 'Смена мест не состоялась.' : 'Ограбление сорвалось.'}`;
  }

  pushLog(
    state,
    `🥊 Драка (${attackForce} против ${defendForce}): ${attackerWon ? 'побеждает нападение' : 'побеждает защита'}! ${outcomeText}`,
  );
  pushEvent(state, {
    kind: 'fight_result',
    attackerId,
    defenderId,
    intent,
    attackers,
    defenders,
    attackerWeapons,
    defenderWeapons,
    attackForce,
    defendForce,
    attackerWon,
    woundedIds,
    killedIds,
    outcomeText,
  });

  state.players[attackerId].actedToday = true;
  state.dayPending = null;
  advanceDayTurn(state);
}

export function apply(state: GameState, action: GameAction, playerId: string): GameState {
  const next = cloneState(state);

  if (action.type === 'manual_edit') {
    if (!next.players[playerId]) throw new Error('Неизвестный игрок.');
    applyManualEdit(next, action.edit, playerId);
    return next;
  }

  if (next.phase === 'gameover') {
    throw new Error('Партия уже завершена.');
  }

  const player = next.players[playerId];
  if (!player) throw new Error('Неизвестный игрок.');

  // === PHASE 1: MORNING DRAFT ===
  if (next.phase === 'morning') {
    if (action.type !== 'morning_pick') {
      throw new Error('Сейчас утро: нужно выбрать карту припасов.');
    }
    const draft = next.morningDraft;
    if (!draft || draft.activePlayerId !== playerId) {
      throw new Error('Сейчас припасы выбирает другой игрок.');
    }
    const idx = draft.cards.findIndex((c) => c.id === action.cardId);
    if (idx < 0) throw new Error('Этой карты нет среди предложенных припасов.');

    const [picked] = draft.cards.splice(idx, 1);
    player.hand.push(picked);
    pushLog(next, `📦 ${labelOf(next, playerId)} берёт карту припасов и передаёт оставшиеся дальше.`);
    pushEvent(next, { kind: 'toast', actorId: playerId, text: `${labelOf(next, playerId)} берёт припас` });

    if (draft.cards.length === 0 || draft.remainingOrder.length === 0) {
      startDay(next);
      return next;
    }

    if (draft.cards.length === 1 && draft.remainingOrder.length === 1) {
      const lastId = draft.remainingOrder[0];
      next.players[lastId].hand.push(draft.cards[0]);
      pushLog(next, `📦 ${labelOf(next, lastId)} забирает последнюю карту припасов.`);
      startDay(next);
      return next;
    }

    const [nextPicker, ...rest] = draft.remainingOrder;
    draft.activePlayerId = nextPicker;
    draft.remainingOrder = rest;
    return next;
  }

  // === PHASE 2: DAY ===
  if (next.phase === 'day') {
    const pending = next.dayPending;

    if (pending) {
      if (pending.kind === 'row_pick') {
        if (action.type !== 'row_resolve' || playerId !== pending.actorId) {
          throw new Error('Нужно выбрать, какие карты навигации оставить на корме.');
        }
        const keepSet = new Set(action.keepCardIds);
        for (const kid of keepSet) {
          if (!pending.drawn.some((c) => c.id === kid)) {
            throw new Error('Выбрана недопустимая карта навигации.');
          }
        }
        const kept: NavigationCard[] = [];
        const returned: NavigationCard[] = [];
        for (const c of pending.drawn) {
          if (keepSet.has(c.id)) kept.push(c);
          else returned.push(c);
        }
        next.rowStack.push(...kept);
        next.navigationDeck.push(...returned);
        player.actedToday = true;
        next.dayPending = null;
        const msg =
          kept.length === 0
            ? `${labelOf(next, playerId)} гребёт и убирает все карты под колоду.`
            : `${labelOf(next, playerId)} гребёт и оставляет на корме ${kept.length} ${kept.length === 1 ? 'карту' : 'карты'} навигации.`;
        pushLog(next, `🚣 ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
        advanceDayTurn(next);
        return next;
      }

      if (pending.kind === 'target_response') {
        if (action.type !== 'target_respond' || playerId !== pending.targetId) {
          throw new Error('Сейчас отвечает цель действия.');
        }
        if (action.accept) {
          const outcome = executePeacefulOrWonIntent(
            next,
            pending.actorId,
            pending.targetId,
            pending.intent,
            pending.robCardId,
            pending.robClosed,
          );
          pushLog(next, `🤝 ${labelOf(next, pending.targetId)} уступает мирно. ${outcome}`);
          pushEvent(next, { kind: 'toast', actorId: pending.targetId, text: outcome });
          next.players[pending.actorId].actedToday = true;
          next.dayPending = null;
          advanceDayTurn(next);
          return next;
        }
        // Refuse -> FIGHT!
        pushLog(next, `⚔️ ${labelOf(next, pending.targetId)} отказывается уступать — ЗАВЯЗЫВАЕТСЯ ДРАКА!`);
        const otherConscious = next.boatOrder.filter(
          (id) =>
            id !== pending.actorId &&
            id !== pending.targetId &&
            next.players[id].status === 'conscious',
        );
        if (otherConscious.length === 0) {
          proceedToFightWeaponsOrResolve(
            next,
            pending.actorId,
            pending.targetId,
            pending.intent,
            pending.robCardId,
            pending.robClosed,
            [pending.actorId],
            [pending.targetId],
          );
          return next;
        }
        next.dayPending = {
          kind: 'fight_allies',
          attackerId: pending.actorId,
          defenderId: pending.targetId,
          intent: pending.intent,
          robCardId: pending.robCardId,
          robClosed: pending.robClosed,
          attackers: [pending.actorId],
          defenders: [pending.targetId],
          neutrals: [],
          pendingAllies: otherConscious,
        };
        return next;
      }

      if (pending.kind === 'fight_allies') {
        if (action.type !== 'fight_ally_choice' || playerId !== pending.pendingAllies[0]) {
          throw new Error('Сейчас союзники решают, чью сторону принять в драке.');
        }
        pending.pendingAllies.shift();
        if (action.side === 'attacker') {
          pending.attackers.push(playerId);
          pushLog(next, `🥊 ${labelOf(next, playerId)} поддерживает нападение (${labelOf(next, pending.attackerId)})!`);
        } else if (action.side === 'defender') {
          pending.defenders.push(playerId);
          pushLog(next, `🛡️ ${labelOf(next, playerId)} поддерживает защиту (${labelOf(next, pending.defenderId)})!`);
        } else {
          pending.neutrals.push(playerId);
          pushLog(next, `👀 ${labelOf(next, playerId)} остаётся в стороне.`);
        }
        if (pending.pendingAllies.length === 0) {
          proceedToFightWeaponsOrResolve(
            next,
            pending.attackerId,
            pending.defenderId,
            pending.intent,
            pending.robCardId,
            pending.robClosed,
            pending.attackers,
            pending.defenders,
          );
        }
        return next;
      }

      if (pending.kind === 'fight_weapons') {
        if (action.type !== 'fight_choose_weapons' || playerId !== pending.pendingWeapons[0]) {
          throw new Error('Сейчас другой участник драки выбирает оружие.');
        }
        const uniqueIds = [...new Set(action.cardIds)];
        for (const wid of uniqueIds) {
          const found = findCardOnPlayer(player, wid);
          if (!found || !found.card.isWeapon) {
            throw new Error('Выбранная карта не является вашим оружием.');
          }
        }
        pending.chosenWeapons[playerId] = uniqueIds;
        pending.pendingWeapons.shift();
        if (pending.pendingWeapons.length === 0) {
          resolveFight(
            next,
            pending.attackerId,
            pending.defenderId,
            pending.intent,
            pending.robCardId,
            pending.robClosed,
            pending.attackers,
            pending.defenders,
            pending.chosenWeapons,
          );
        }
        return next;
      }
    }

    // Normal Day action by active player!
    if (playerId !== next.dayTurnPlayerId) {
      throw new Error('Сейчас ход другого игрока.');
    }
    if (player.status !== 'conscious') {
      throw new Error('Персонаж без сознания не может действовать.');
    }

    switch (action.type) {
      case 'day_row': {
        const oarIds = [...new Set(action.useOarIds ?? [])];
        for (const oid of oarIds) {
          const found = findCardOnPlayer(player, oid);
          if (!found || found.card.kind !== 'oar') {
            throw new Error('Указанная карта не является вашим веслом.');
          }
          if (found.from === 'hand') {
            // Reveal oar when rowing with it!
            const removed = removeCardFromPlayer(player, oid)!;
            player.open.push(removed.card);
            pushLog(next, `🚣 ${labelOf(next, playerId)} достаёт Весло для гребли.`);
          }
        }
        player.rowedToday = true;
        const drawCount = Math.min(2 + oarIds.length, next.navigationDeck.length);
        if (drawCount === 0) {
          player.actedToday = true;
          pushLog(next, `🚣 ${labelOf(next, playerId)} гребёт, но в колоде навигации не осталось карт.`);
          advanceDayTurn(next);
          return next;
        }
        const drawn = next.navigationDeck.splice(0, drawCount);
        next.dayPending = {
          kind: 'row_pick',
          actorId: playerId,
          drawn,
          usedOars: oarIds.length,
        };
        return next;
      }

      case 'day_swap': {
        if (action.targetId === playerId) throw new Error('Нельзя поменяться местами с самим собой.');
        const target = next.players[action.targetId];
        if (!target || !target.inBoat) throw new Error('Этот персонаж не в лодке.');
        if (target.status !== 'conscious') {
          const msg = executePeacefulOrWonIntent(next, playerId, action.targetId, 'swap');
          pushLog(next, `🪑 ${msg}`);
          pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
          player.actedToday = true;
          advanceDayTurn(next);
          return next;
        }
        pushLog(next, `🪑 ${labelOf(next, playerId)} требует обмена местами (цель: ${labelOf(next, action.targetId)}).`);
        next.dayPending = {
          kind: 'target_response',
          actorId: playerId,
          targetId: action.targetId,
          intent: 'swap',
        };
        return next;
      }

      case 'day_rob': {
        if (action.targetId === playerId) throw new Error('Нельзя ограбить самого себя.');
        const target = next.players[action.targetId];
        if (!target || !target.inBoat) throw new Error('Этот персонаж не в лодке.');
        if (action.closed) {
          if (target.hand.length === 0) throw new Error('У этого персонажа нет закрытых карт.');
        } else if (action.cardId) {
          if (!target.open.some((c) => c.id === action.cardId)) {
            throw new Error('У этого персонажа нет такой открытой карты.');
          }
        } else {
          throw new Error('Укажите открытую карту или закрытую руку для ограбления.');
        }

        // Шкет (Карманник): steals closed card without asking and without fight! (rulebook p.19)
        if (player.character === 'shket' && action.closed) {
          const msg = executePeacefulOrWonIntent(next, playerId, action.targetId, 'rob', undefined, true);
          pushLog(next, `🕵️ Карманник! ${msg}`);
          pushEvent(next, { kind: 'toast', actorId: playerId, text: `Карманник! ${msg}` });
          player.actedToday = true;
          advanceDayTurn(next);
          return next;
        }

        // Unconscious or dead targets cannot resist!
        if (target.status !== 'conscious') {
          const msg = executePeacefulOrWonIntent(
            next,
            playerId,
            action.targetId,
            'rob',
            action.cardId,
            action.closed,
          );
          pushLog(next, `🎒 ${msg}`);
          pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
          player.actedToday = true;
          advanceDayTurn(next);
          return next;
        }

        const what = action.closed
          ? 'закрытую карту'
          : `карту «${target.open.find((c) => c.id === action.cardId)!.name}»`;
        pushLog(next, `💰 ${labelOf(next, playerId)} требует ${what} (цель: ${labelOf(next, action.targetId)}).`);
        next.dayPending = {
          kind: 'target_response',
          actorId: playerId,
          targetId: action.targetId,
          intent: 'rob',
          robCardId: action.cardId,
          robClosed: action.closed,
        };
        return next;
      }

      case 'day_use_medkit': {
        const found = removeCardFromPlayer(player, action.cardId);
        if (!found || found.card.kind !== 'medkit') {
          throw new Error('У вас нет этой аптечки.');
        }
        const target = next.players[action.targetId];
        if (!target || !target.inBoat || target.status === 'dead') {
          throw new Error('Лечить можно только живого персонажа в лодке.');
        }
        if (target.wounds <= 0) {
          throw new Error('У этого персонажа нет ранений.');
        }
        target.wounds -= 1;
        const strength = CHARACTERS[target.character].strength;
        const revived = target.status === 'unconscious' && target.wounds < strength;
        if (revived) target.status = 'conscious';
        next.provisionsDiscard.push(found.card);
        const msg = revived
          ? `${labelOf(next, playerId)} применяет аптечку (${labelOf(next, action.targetId)}) — персонаж приходит в сознание!`
          : `${labelOf(next, playerId)} применяет аптечку (${labelOf(next, action.targetId)}, ран: ${target.wounds}/${strength}).`;
        pushLog(next, `🩹 ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
        player.actedToday = true;
        advanceDayTurn(next);
        return next;
      }

      case 'day_open_item': {
        const hi = player.hand.findIndex((c) => c.id === action.cardId);
        if (hi < 0) throw new Error('Этой карты нет у вас в закрытой руке.');
        const card = player.hand[hi];
        const openableKinds = new Set([
          'parasol',
          'compass',
          'lifebuoy',
          'gaff',
          'knife',
          'blackjack',
          'oar',
          'flare_gun',
          'chum',
        ]);
        if (!openableKinds.has(card.kind)) {
          throw new Error('Эту карту нельзя открыть перед собой как снаряжение.');
        }
        player.hand.splice(hi, 1);
        player.open.push(card);

        if (card.kind === 'parasol') {
          // Opening Parasol costs your day action! (rulebook p.23)
          const msg = `${labelOf(next, playerId)} открывает Зонтик!`;
          pushLog(next, `☂️ ${msg}`);
          pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
          player.actedToday = true;
          advanceDayTurn(next);
          return next;
        }

        // Opening permanent gear (Compass, Lifebuoy, Weapon) is free on your turn!
        const msg = `${labelOf(next, playerId)} выкладывает в открытую «${card.name}».`;
        pushLog(next, `🎒 ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
        return next;
      }

      case 'day_fire_flare': {
        const found = removeCardFromPlayer(player, action.cardId);
        if (!found || found.card.kind !== 'flare_gun') {
          throw new Error('У вас нет сигнального пистолета.');
        }
        next.provisionsDiscard.push(found.card);
        const drawn = next.navigationDeck.splice(0, Math.min(3, next.navigationDeck.length));
        const seagullsBefore = next.seagulls;
        for (const c of drawn) {
          if (c.seagull === 1) next.seagulls = Math.min(4, next.seagulls + 1);
          else if (c.seagull === -1) next.seagulls = Math.max(0, next.seagulls - 1);
        }
        next.navigationDeck.push(...drawn);
        const seagullsAfter = next.seagulls;
        pushLog(
          next,
          `🎆 ${labelOf(next, playerId)} стреляет из сигнального пистолета! Открыто карт: ${drawn.length}. Чайки: ${seagullsBefore} → ${seagullsAfter}/4!`,
        );
        pushEvent(next, {
          kind: 'flare_gun',
          actorId: playerId,
          cards: drawn,
          seagullsBefore,
          seagullsAfter,
        });
        player.actedToday = true;
        if (next.seagulls >= 4) {
          triggerGameOver(next, false);
          return next;
        }
        advanceDayTurn(next);
        return next;
      }

      case 'day_pass': {
        const msg = `${labelOf(next, playerId)} бездельничает и бережёт силы.`;
        pushLog(next, `😌 ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
        player.actedToday = true;
        advanceDayTurn(next);
        return next;
      }

      default:
        throw new Error('Это действие сейчас недоступно.');
    }
  }

  // === PHASE 3A: EVENING PICK NAVIGATION ===
  if (next.phase === 'evening_pick') {
    const ep = next.eveningPick;
    if (!ep || playerId !== ep.navigatorId) {
      throw new Error('Сейчас карту навигации выбирает ближайший к корме игрок.');
    }

    if (action.type === 'evening_open_compass') {
      if (!ep.canOpenCompass) throw new Error('Компас уже применён или недоступен.');
      const found = removeCardFromPlayer(player, action.cardId);
      if (!found || found.card.kind !== 'compass') {
        throw new Error('У вас нет Компаса в руке.');
      }
      player.open.push(found.card);
      if (next.navigationDeck.length > 0) {
        ep.cards.push(next.navigationDeck.shift()!);
      }
      ep.compassBonusAdded = true;
      ep.canOpenCompass = false;
      ep.fateRuled = false;
      pushLog(next, `🧭 ${labelOf(next, playerId)} открывает Компас и добирает +1 карту навигации!`);
      return next;
    }

    if (action.type === 'evening_pick_nav') {
      const idx = ep.cards.findIndex((c) => c.id === action.cardId);
      if (idx < 0) throw new Error('Этой карты нет на выборе навигации.');
      const [chosen] = ep.cards.splice(idx, 1);
      next.navigationDeck.push(...ep.cards);
      revealNavigationCard(next, chosen, playerId, ep.fateRuled);
      return next;
    }

    throw new Error('Выберите карту навигации на корме.');
  }

  // === PHASE 3B: EVENING OVERBOARD & SHARKS ===
  if (next.phase === 'evening_overboard') {
    const ob = next.eveningOverboard;
    if (!ob) throw new Error('Нет активного падения за борт.');

    if (ob.stage === 'lifebuoy') {
      if (action.type !== 'overboard_lifebuoy' || playerId !== ob.lifebuoyPromptPlayerId) {
        throw new Error('Сейчас владелец спасательного круга решает, кого спасти.');
      }
      if (action.use) {
        const targetId = action.targetId ?? (ob.lifebuoyCandidateIds?.length === 1 ? ob.lifebuoyCandidateIds[0] : undefined);
        if (!targetId || !ob.lifebuoyCandidateIds?.includes(targetId)) {
          throw new Error('Выберите допустимую цель для спасательного круга.');
        }
        const buoy =
          player.hand.find((c) => c.kind === 'lifebuoy') ??
          player.open.find((c) => c.kind === 'lifebuoy');
        if (!buoy) throw new Error('У вас нет спасательного круга.');
        removeCardFromPlayer(player, buoy.id);
        // Lifebuoy goes face-up in front of the rescued player!
        next.players[targetId].open.push(buoy);
        ob.savedByLifebuoy.push(targetId);
        if (targetId === playerId) {
          pushLog(next, `🛟 ${labelOf(next, playerId)} раскрывает Спасательный круг на лету и остаётся в лодке!`);
        } else {
          pushLog(next, `🛟 ${labelOf(next, playerId)} бросает Спасательный круг — спасён игрок ${labelOf(next, targetId)}!`);
        }
      } else {
        pushLog(next, `${labelOf(next, playerId)} решает не использовать спасательный круг.`);
      }
      ob.lifebuoyPromptPlayerId = undefined;
      ob.lifebuoyCandidateIds = undefined;
      resolveOverboardSplash(next);
      return next;
    }

    if (ob.stage === 'chum') {
      if (action.type !== 'overboard_chum' || playerId !== ob.chumPromptOrder[0]) {
        throw new Error('Сейчас владелец приманки решает, приманивать ли акул.');
      }
      if (action.use) {
        const chumCard = action.cardId
          ? findCardOnPlayer(player, action.cardId)?.card
          : player.hand.find((c) => c.kind === 'chum') ?? player.open.find((c) => c.kind === 'chum');
        if (!chumCard || chumCard.kind !== 'chum') {
          throw new Error('У вас нет приманки для акул.');
        }
        removeCardFromPlayer(player, chumCard.id);
        next.provisionsDiscard.push(chumCard);
        ob.chumUsedBy.push(playerId);
        pushLog(next, `🦈 ${labelOf(next, playerId)} выливает в воду ПРИМАНКУ ДЛЯ АКУЛ!`);
        applySharkBite(next, playerId);
        if (checkAllDead(next)) return next;
        // If this player still has a 2nd chum and people are still in water, keep them at front; else shift
        const stillHasChum =
          player.hand.some((c) => c.kind === 'chum') || player.open.some((c) => c.kind === 'chum');
        if (!stillHasChum || ob.inWater.length === 0) {
          ob.chumPromptOrder.shift();
        }
      } else {
        ob.chumPromptOrder.shift();
      }

      if (ob.inWater.length === 0 || ob.chumPromptOrder.length === 0) {
        startEveningThirst(next, ob.card);
      }
      return next;
    }
  }

  // === PHASE 3C: EVENING THIRST ===
  if (next.phase === 'evening_thirst') {
    const th = next.eveningThirst;
    if (!th) throw new Error('Нет активной фазы жажды.');
    if (player.status !== 'conscious') {
      throw new Error('Персонаж без сознания не может пить воду или делиться ею.');
    }

    if (action.type === 'thirst_defend') {
      const rem = th.thirstRequired[action.targetId] ?? 0;
      if (rem <= 0) throw new Error('Этому персонажу сейчас не угрожает жажда.');
      const found = findCardOnPlayer(player, action.cardId);
      if (!found) throw new Error('У вас нет этой карты.');

      if (found.card.kind === 'water') {
        removeCardFromPlayer(player, found.card.id);
        next.provisionsDiscard.push(found.card);
        th.thirstRequired[action.targetId] = rem - 1;
        const msg =
          action.targetId === playerId
            ? `${labelOf(next, playerId)} выпивает Воду и спасается от жажды.`
            : `${labelOf(next, playerId)} делится Водой с игроком ${labelOf(next, action.targetId)}!`;
        pushLog(next, `💧 ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
      } else if (found.card.kind === 'parasol' && found.from === 'open') {
        if (player.parasolUsedTonight) {
          throw new Error('Зонтик уже использован этим вечером.');
        }
        player.parasolUsedTonight = true;
        th.thirstRequired[action.targetId] = rem - 1;
        const msg =
          action.targetId === playerId
            ? `${labelOf(next, playerId)} укрывается Зонтиком от жажды.`
            : `${labelOf(next, playerId)} укрывает Зонтиком игрока ${labelOf(next, action.targetId)}!`;
        pushLog(next, `☂️ ${msg}`);
        pushEvent(next, { kind: 'toast', actorId: playerId, text: msg });
      } else {
        throw new Error('От жажды спасают только Вода или открытый Зонтик.');
      }

      // If no eligible responders remain (or all thirst cleared), finish!
      if (thirstEligibleResponders(next).length === 0) {
        resolveRemainingThirst(next);
      }
      return next;
    }

    if (action.type === 'thirst_done') {
      if (!th.confirmedDone.includes(playerId)) {
        th.confirmedDone.push(playerId);
      }
      if (thirstEligibleResponders(next).length === 0) {
        resolveRemainingThirst(next);
      }
      return next;
    }

    throw new Error('Используйте Воду / Зонтик или подтвердите завершение жажды.');
  }

  throw new Error('Недопустимое действие в текущей фазе.');
}

function applyManualEdit(
  state: GameState,
  edit: Extract<GameAction, { type: 'manual_edit' }>['edit'],
  actorId: string,
): void {
  state.manualModeLogCount += 1;
  const actorLabel = labelOf(state, actorId);

  if (edit.kind === 'set_wounds') {
    const t = state.players[edit.targetId];
    if (!t) throw new Error('Игрок не найден.');
    const strength = CHARACTERS[t.character].strength;
    t.wounds = Math.max(0, Math.min(strength + 1, t.wounds + edit.delta));
    if (t.wounds >= strength + 1) t.status = 'dead';
    else if (t.wounds >= strength) t.status = 'unconscious';
    else t.status = 'conscious';
    pushLog(state, `🔧 [Ручная правка — ${actorLabel}] Ранения ${labelOf(state, edit.targetId)}: ${t.wounds}/${strength}.`);
    return;
  }

  if (edit.kind === 'set_seagulls') {
    state.seagulls = Math.max(0, Math.min(4, state.seagulls + edit.delta));
    pushLog(state, `🔧 [Ручная правка — ${actorLabel}] Чайки: ${state.seagulls}/4.`);
    if (state.seagulls >= 4 && state.phase !== 'gameover') {
      triggerGameOver(state, false);
    }
    return;
  }

  if (edit.kind === 'swap_seats') {
    const ia = state.boatOrder.indexOf(edit.aId);
    const it = state.boatOrder.indexOf(edit.bId);
    if (ia < 0 || it < 0) throw new Error('Персонажи должны быть в лодке.');
    state.boatOrder[ia] = edit.bId;
    state.boatOrder[it] = edit.aId;
    pushLog(state, `🔧 [Ручная правка — ${actorLabel}] Переставлены местами ${labelOf(state, edit.aId)} и ${labelOf(state, edit.bId)}.`);
    return;
  }

  if (edit.kind === 'toggle_fatigue') {
    const t = state.players[edit.targetId];
    if (!t) throw new Error('Игрок не найден.');
    if (edit.fatigue === 'row') t.rowedToday = !t.rowedToday;
    else t.foughtToday = !t.foughtToday;
    pushLog(
      state,
      `🔧 [Ручная правка — ${actorLabel}] Усталость (${edit.fatigue === 'row' ? 'гребля' : 'драка'}) для ${labelOf(state, edit.targetId)}.`,
    );
    return;
  }

  if (edit.kind === 'advance_phase') {
    pushLog(state, `🔧 [Ручная правка — ${actorLabel}] Принудительный переход к следующему шагу.`);
    if (state.phase === 'morning') {
      startDay(state);
    } else if (state.phase === 'day') {
      if (state.dayPending) {
        state.dayPending = null;
      }
      if (state.dayTurnPlayerId) {
        state.players[state.dayTurnPlayerId].actedToday = true;
      }
      advanceDayTurn(state);
    } else if (state.phase === 'evening_pick' && state.eveningPick) {
      const first = state.eveningPick.cards[0];
      if (first) {
        state.navigationDeck.push(...state.eveningPick.cards.slice(1));
        revealNavigationCard(state, first, state.eveningPick.navigatorId, false);
      } else {
        finishEvening(state);
      }
    } else if (state.phase === 'evening_overboard' && state.eveningOverboard) {
      if (state.eveningOverboard.stage === 'lifebuoy') {
        state.eveningOverboard.lifebuoyPromptPlayerId = undefined;
        resolveOverboardSplash(state);
      } else {
        startEveningThirst(state, state.eveningOverboard.card);
      }
    } else if (state.phase === 'evening_thirst') {
      resolveRemainingThirst(state);
    }
  }
}
