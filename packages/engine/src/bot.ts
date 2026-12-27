import { apply } from './apply.js';
import { CHARACTERS } from './cards.js';
import { getWaitingFor } from './view.js';
import type { GameAction, GameState, NavigationCard, PlayerState, ProvisionCard } from './types.js';

function scoreProvisionForPlayer(p: PlayerState, c: ProvisionCard): number {
  const def = CHARACTERS[p.character];
  if (c.kind === 'water') {
    const waterCount = [...p.hand, ...p.open].filter((x) => x.kind === 'water').length;
    return waterCount < 2 ? 12 : 7;
  }
  if (c.kind === 'medkit') return p.wounds > 0 ? 13 : 8;
  if (c.kind === 'lifebuoy') return p.character === 'cherpak' ? 5 : 10;
  if (c.kind === 'parasol') return 11;
  if (c.kind === 'flare_gun') return 11;
  if (c.kind === 'compass') return 8;
  if (c.kind === 'gaff') return 9;
  if (c.kind === 'knife') return 8;
  if (c.kind === 'blackjack') return 6;
  if (c.kind === 'oar') return 7;
  if (c.kind === 'chum') return 6;
  if (c.isTreasure && c.points) {
    const mult = def.doubleTreasure === c.kind ? 2 : 1;
    return 4 + c.points * mult * 1.5;
  }
  return 1;
}

function scoreNavCardForPlayer(state: GameState, p: PlayerState, c: NavigationCard): number {
  let score = 0;
  // Prefer advancing seagulls unless enemy is still alive & we are healthy
  const enemyPlayer = Object.values(state.players).find((o) => o.character === p.enemy);
  const enemyAlive = enemyPlayer && enemyPlayer.status !== 'dead' && p.enemy !== p.character;
  score += c.seagull * (enemyAlive && state.seagulls >= 3 ? 2 : 6);

  const hitsOverboard = (ch: string) => c.overboard === 'all' || c.overboard.includes(ch as any);
  const hitsThirst = (ch: string) => c.thirst === 'all' || c.thirst.includes(ch as any);

  if (hitsOverboard(p.character) && p.character !== 'cherpak') score -= 10;
  if (hitsThirst(p.character)) score -= 5;
  if (c.thirstRowers && p.rowedToday) score -= 4;
  if (c.thirstFighters && p.foughtToday) score -= 4;

  if (p.friend !== p.character) {
    if (hitsOverboard(p.friend)) score -= 5;
    if (hitsThirst(p.friend)) score -= 3;
  }
  if (p.enemy !== p.character) {
    if (hitsOverboard(p.enemy)) score += 9;
    if (hitsThirst(p.enemy)) score += 4;
  } else {
    // Psychopath likes chaos!
    if (c.overboard === 'all') score += 5;
  }
  return score;
}

export function chooseBotAction(state: GameState, playerId: string): GameAction {
  const p = state.players[playerId];
  const def = CHARACTERS[p.character];

  if (state.phase === 'morning' && state.morningDraft) {
    const best = [...state.morningDraft.cards].sort(
      (a, b) => scoreProvisionForPlayer(p, b) - scoreProvisionForPlayer(p, a),
    )[0];
    return { type: 'morning_pick', cardId: best.id };
  }

  if (state.phase === 'day') {
    const pend = state.dayPending;
    if (pend) {
      if (pend.kind === 'row_pick') {
        const sorted = [...pend.drawn].sort(
          (a, b) => scoreNavCardForPlayer(state, p, b) - scoreNavCardForPlayer(state, p, a),
        );
        // Keep the best card (especially if it has +1 seagull or hurts enemy!)
        const keep = sorted.filter((c, i) => i === 0 || c.seagull === 1).slice(0, 2);
        return { type: 'row_resolve', keepCardIds: keep.map((c) => c.id) };
      }

      if (pend.kind === 'target_response') {
        const attacker = state.players[pend.actorId];
        const myStr = def.strength + [...p.hand, ...p.open].reduce((s, c) => s + (c.weaponStrength ?? 0), 0);
        const attStr = CHARACTERS[attacker.character].strength + attacker.open.reduce((s, c) => s + (c.weaponStrength ?? 0), 0);
        // Fight if likely to win or tie (defender wins ties!) and not near death
        const accept = p.wounds >= def.strength - 1 || myStr + 1 < attStr;
        return { type: 'target_respond', accept };
      }

      if (pend.kind === 'fight_allies') {
        const attChar = state.players[pend.attackerId].character;
        const defChar = state.players[pend.defenderId].character;
        if (p.wounds >= def.strength - 1) return { type: 'fight_ally_choice', side: 'neutral' };
        if (attChar === p.friend || defChar === p.enemy) return { type: 'fight_ally_choice', side: 'attacker' };
        if (defChar === p.friend || attChar === p.enemy) return { type: 'fight_ally_choice', side: 'defender' };
        return { type: 'fight_ally_choice', side: 'neutral' };
      }

      if (pend.kind === 'fight_weapons') {
        const weapons = [...p.open, ...p.hand].filter((c) => c.isWeapon && c.kind !== 'flare_gun');
        const flare = [...p.open, ...p.hand].find((c) => c.kind === 'flare_gun');
        const chosen = weapons.map((c) => c.id);
        if (flare && p.wounds >= def.strength - 1) chosen.push(flare.id);
        return { type: 'fight_choose_weapons', cardIds: chosen };
      }
    }

    // Normal Day Action!
    // 1. Heal self or friend if wounded and have Medkit
    const medkit = [...p.hand, ...p.open].find((c) => c.kind === 'medkit');
    if (medkit) {
      if (p.wounds >= Math.max(1, def.strength - 2)) {
        return { type: 'day_use_medkit', cardId: medkit.id, targetId: playerId };
      }
      const friendPlayer = Object.values(state.players).find(
        (o) => o.character === p.friend && o.id !== playerId && o.status !== 'dead' && o.inBoat && o.wounds > 0,
      );
      if (friendPlayer && friendPlayer.wounds >= CHARACTERS[friendPlayer.character].strength - 1) {
        return { type: 'day_use_medkit', cardId: medkit.id, targetId: friendPlayer.id };
      }
    }

    // 2. Open Parasol if in closed hand!
    const parasol = p.hand.find((c) => c.kind === 'parasol');
    if (parasol) {
      return { type: 'day_open_item', cardId: parasol.id };
    }

    // 3. Fire Flare Gun if we want to rush land!
    const flare = [...p.hand, ...p.open].find((c) => c.kind === 'flare_gun');
    if (flare && (state.seagulls >= 2 || state.day >= 4)) {
      return { type: 'day_fire_flare', cardId: flare.id };
    }

    // 4. Shket pickpocket!
    if (p.character === 'shket') {
      const victim = state.boatOrder.find(
        (id) => id !== playerId && state.players[id].hand.length > 0 && state.players[id].character !== p.friend,
      );
      if (victim) {
        return { type: 'day_rob', targetId: victim, closed: true };
      }
    }

    // 5. Loot unconscious/dead players safely!
    const helpless = state.boatOrder.find(
      (id) =>
        id !== playerId &&
        state.players[id].status !== 'conscious' &&
        (state.players[id].hand.length > 0 || state.players[id].open.length > 0),
    );
    if (helpless) {
      const target = state.players[helpless];
      if (target.open.length > 0) {
        return { type: 'day_rob', targetId: helpless, cardId: target.open[0].id };
      }
      return { type: 'day_rob', targetId: helpless, closed: true };
    }

    // 6. Row (especially if healthy or have oars or low rowStack!)
    const oars = [...p.open, ...p.hand].filter((c) => c.kind === 'oar').map((c) => c.id);
    const hasWaterOrParasol =
      p.hand.some((c) => c.kind === 'water') || p.open.some((c) => c.kind === 'parasol');
    if (state.rowStack.length < 2 || oars.length > 0 || (hasWaterOrParasol && p.wounds < def.strength - 1)) {
      return { type: 'day_row', useOarIds: oars };
    }

    // 7. Try to rob enemy if stronger!
    const enemyPlayer = state.boatOrder
      .map((id) => state.players[id])
      .find((o) => o.id !== playerId && o.character === p.enemy && (o.hand.length > 0 || o.open.length > 0));
    if (enemyPlayer && def.strength > CHARACTERS[enemyPlayer.character].strength && p.wounds < def.strength - 1) {
      if (enemyPlayer.open.length > 0) {
        return { type: 'day_rob', targetId: enemyPlayer.id, cardId: enemyPlayer.open[0].id };
      }
      return { type: 'day_rob', targetId: enemyPlayer.id, closed: true };
    }

    // 8. Pass to stay safe & avoid thirst
    return { type: 'day_pass' };
  }

  if (state.phase === 'evening_pick' && state.eveningPick) {
    if (state.eveningPick.canOpenCompass) {
      const compass = p.hand.find((c) => c.kind === 'compass');
      if (compass) return { type: 'evening_open_compass', cardId: compass.id };
    }
    const best = [...state.eveningPick.cards].sort(
      (a, b) => scoreNavCardForPlayer(state, p, b) - scoreNavCardForPlayer(state, p, a),
    )[0];
    return { type: 'evening_pick_nav', cardId: best.id };
  }

  if (state.phase === 'evening_overboard' && state.eveningOverboard) {
    const ob = state.eveningOverboard;
    if (ob.stage === 'lifebuoy') {
      const cands = ob.lifebuoyCandidateIds ?? [];
      if (cands.includes(playerId)) {
        return { type: 'overboard_lifebuoy', use: true, targetId: playerId };
      }
      const friendCand = cands.find((id) => state.players[id].character === p.friend);
      if (friendCand) {
        return { type: 'overboard_lifebuoy', use: true, targetId: friendCand };
      }
      return { type: 'overboard_lifebuoy', use: false };
    }
    if (ob.stage === 'chum') {
      const enemyInWater = ob.inWater.some((id) => state.players[id].character === p.enemy);
      const friendInWater = ob.inWater.some((id) => state.players[id].character === p.friend);
      const selfInWater = ob.inWater.includes(playerId);
      const shouldThrow =
        !selfInWater &&
        (enemyInWater || (p.enemy === p.character && !friendInWater && ob.inWater.length > 0));
      return { type: 'overboard_chum', use: shouldThrow };
    }
  }

  if (state.phase === 'evening_thirst' && state.eveningThirst) {
    const th = state.eveningThirst;
    const openParasol = !p.parasolUsedTonight ? p.open.find((c) => c.kind === 'parasol') : undefined;
    const water = p.hand.find((c) => c.kind === 'water') ?? p.open.find((c) => c.kind === 'water');

    // Use parasol first (free every evening!)
    if (openParasol) {
      if ((th.thirstRequired[playerId] ?? 0) > 0) {
        return { type: 'thirst_defend', cardId: openParasol.id, targetId: playerId };
      }
      const thirstyFriend = state.boatOrder.find(
        (id) => state.players[id].character === p.friend && (th.thirstRequired[id] ?? 0) > 0,
      );
      if (thirstyFriend) {
        return { type: 'thirst_defend', cardId: openParasol.id, targetId: thirstyFriend };
      }
    }

    if (water) {
      if ((th.thirstRequired[playerId] ?? 0) > 0) {
        return { type: 'thirst_defend', cardId: water.id, targetId: playerId };
      }
      // Save unconscious friend from dying of thirst!
      const dyingFriend = state.boatOrder.find((id) => {
        const o = state.players[id];
        return (
          o.character === p.friend &&
          o.id !== playerId &&
          (th.thirstRequired[id] ?? 0) > 0 &&
          o.wounds + (th.thirstRequired[id] ?? 0) >= CHARACTERS[o.character].strength + 1
        );
      });
      if (dyingFriend) {
        return { type: 'thirst_defend', cardId: water.id, targetId: dyingFriend };
      }
    }

    return { type: 'thirst_done' };
  }

  throw new Error(`Бот не смог подобрать действие для фазы ${state.phase}`);
}

export function stepBot(state: GameState): GameState {
  const waiting = getWaitingFor(state);
  if (waiting.length === 0) return state;
  const actor = waiting[0];
  const action = chooseBotAction(state, actor);
  return apply(state, action, actor);
}

export function autoplayToDay(state: GameState, targetDay: number, maxSteps = 2000): GameState {
  let cur = state;
  let steps = 0;
  while (cur.phase !== 'gameover' && cur.day < targetDay && steps < maxSteps) {
    cur = stepBot(cur);
    steps += 1;
  }
  return cur;
}
