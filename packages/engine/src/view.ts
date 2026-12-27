import { thirstEligibleResponders } from './apply.js';
import { CHARACTERS } from './cards.js';
import type { ClientView, GameState, PublicPlayerView } from './types.js';

function labelOf(state: GameState, pid: string): string {
  const p = state.players[pid];
  if (!p) return 'Игрок';
  const c = CHARACTERS[p.character].name;
  return p.name === c ? c : `${p.name} (${c})`;
}

export function getWaitingFor(state: GameState): string[] {
  if (state.phase === 'gameover') return [];
  if (state.phase === 'morning' && state.morningDraft) {
    return [state.morningDraft.activePlayerId];
  }
  if (state.phase === 'day') {
    const pend = state.dayPending;
    if (pend) {
      if (pend.kind === 'row_pick') return [pend.actorId];
      if (pend.kind === 'target_response') return [pend.targetId];
      if (pend.kind === 'fight_allies') return pend.pendingAllies.length ? [pend.pendingAllies[0]] : [];
      if (pend.kind === 'fight_weapons') return pend.pendingWeapons.length ? [pend.pendingWeapons[0]] : [];
    }
    return state.dayTurnPlayerId ? [state.dayTurnPlayerId] : [];
  }
  if (state.phase === 'evening_pick' && state.eveningPick) {
    return [state.eveningPick.navigatorId];
  }
  if (state.phase === 'evening_overboard' && state.eveningOverboard) {
    if (state.eveningOverboard.stage === 'lifebuoy' && state.eveningOverboard.lifebuoyPromptPlayerId) {
      return [state.eveningOverboard.lifebuoyPromptPlayerId];
    }
    if (state.eveningOverboard.stage === 'chum' && state.eveningOverboard.chumPromptOrder.length > 0) {
      return [state.eveningOverboard.chumPromptOrder[0]];
    }
  }
  if (state.phase === 'evening_thirst') {
    return thirstEligibleResponders(state);
  }
  return [];
}

function buildPromptText(state: GameState, viewerId: string | null, waitingFor: string[]): string {
  if (state.phase === 'gameover') {
    if (state.result?.seaWon) return 'Никто не выжил — победило Море.';
    const winners = (state.result?.winners ?? []).map((id) => labelOf(state, id)).join(', ');
    return `Земля! Партия завершена. Победитель: ${winners}.`;
  }

  const isMe = viewerId !== null && waitingFor.includes(viewerId);

  if (state.phase === 'morning' && state.morningDraft) {
    const active = state.morningDraft.activePlayerId;
    if (isMe) {
      return `Утро дня ${state.day}: выберите 1 карту припасов себе (остальные пойдут дальше к корме).`;
    }
    return `Утро дня ${state.day}: ждём, пока ${labelOf(state, active)} выберет припасы.`;
  }

  if (state.phase === 'day') {
    const pend = state.dayPending;
    if (pend) {
      if (pend.kind === 'row_pick') {
        if (isMe) {
          return 'Вы гребли: выберите, какие карты навигации оставить лицом вниз на корме (остальные уйдут под колоду).';
        }
        return `${labelOf(state, pend.actorId)} гребёт и изучает карты навигации…`;
      }
      if (pend.kind === 'target_response') {
        const intentDesc = pend.intent === 'swap' ? 'поменяться местами' : 'забрать ваши припасы';
        if (isMe) {
          return `${labelOf(state, pend.actorId)} хочет ${intentDesc}! Уступите мирно или начните драку.`;
        }
        return `Ждём ответа ${labelOf(state, pend.targetId)} на требование ${labelOf(state, pend.actorId)}…`;
      }
      if (pend.kind === 'fight_allies') {
        const cur = pend.pendingAllies[0];
        if (isMe) {
          return `Драка между ${labelOf(state, pend.attackerId)} и ${labelOf(state, pend.defenderId)}! Поддержите сторону или останьтесь в стороне.`;
        }
        return `Драка! Ждём, чью сторону примет ${labelOf(state, cur)}…`;
      }
      if (pend.kind === 'fight_weapons') {
        const cur = pend.pendingWeapons[0];
        if (isMe) {
          return 'Драка! Выберите оружие, которое хотите применить, и подтвердите готовность.';
        }
        return `Драка! Ждём, пока ${labelOf(state, cur)} выберет оружие…`;
      }
    }

    if (state.dayTurnPlayerId) {
      if (isMe) {
        return `Ваш ход (День ${state.day}): погребите, поменяйтесь местами, ограбьте соседа, примените предмет или пропустите ход.`;
      }
      return `День ${state.day}: ходит ${labelOf(state, state.dayTurnPlayerId)}.`;
    }
  }

  if (state.phase === 'evening_pick' && state.eveningPick) {
    const navId = state.eveningPick.navigatorId;
    if (isMe) {
      return state.eveningPick.fateRuled
        ? 'Вечер: гребцы не оставили карт. Откройте Компас для выбора из двух карт или примите верхнюю карту.'
        : 'Вечер: выберите 1 карту навигации, которая разыграется сегодня.';
    }
    return `Вечер дня ${state.day}: ${labelOf(state, navId)} выбирает карту навигации на корме.`;
  }

  if (state.phase === 'evening_overboard' && state.eveningOverboard) {
    const ob = state.eveningOverboard;
    if (ob.stage === 'lifebuoy' && ob.lifebuoyPromptPlayerId) {
      if (isMe) {
        return 'Человек за бортом! Использовать Спасательный круг (раскрыть или бросить другому)?';
      }
      return `Человек за бортом! Ждём решения ${labelOf(state, ob.lifebuoyPromptPlayerId)} о Спасательном круге…`;
    }
    if (ob.stage === 'chum' && ob.chumPromptOrder.length > 0) {
      const cur = ob.chumPromptOrder[0];
      if (isMe) {
        return 'Люди в воде! Вылить Приманку для акул, чтобы каждый за бортом получил +1 ранение?';
      }
      return `Люди в воде! Ждём решения ${labelOf(state, cur)} о Приманке для акул…`;
    }
  }

  if (state.phase === 'evening_thirst' && state.eveningThirst) {
    if (isMe) {
      return 'Вечер — Жажда! Потратьте Воду или укройтесь открытым Зонтиком (за себя или другого игрока), либо нажмите «Готово».';
    }
    const names = waitingFor.map((id) => labelOf(state, id)).join(', ');
    return `Вечер — Жажда! Ждём решения по воде: ${names}.`;
  }

  return `День ${state.day}.`;
}

/**
 * Single authoritative projection for hidden information.
 * Strips all private hands, secret friend/enemy cards, deck contents,
 * and private card choices of other players before sending to any client or spectator.
 */
export function view(state: GameState, playerId: string | null): ClientView {
  const revealAll = state.phase === 'gameover';
  const waitingFor = getWaitingFor(state);

  const players: Record<string, PublicPlayerView> = {};
  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    const isSelf = playerId !== null && pid === playerId;
    const pub: PublicPlayerView = {
      id: p.id,
      name: p.name,
      character: p.character,
      wounds: p.wounds,
      status: p.status,
      inBoat: p.inBoat,
      rowedToday: p.rowedToday,
      foughtToday: p.foughtToday,
      actedToday: p.actedToday,
      parasolUsedTonight: p.parasolUsedTonight,
      handCount: p.hand.length,
      open: p.open.map((c) => ({ ...c })),
    };
    if (isSelf || revealAll) {
      pub.hand = p.hand.map((c) => ({ ...c }));
      pub.friend = p.friend;
      pub.enemy = p.enemy;
    }
    players[pid] = pub;
  }

  const morningDraft = state.morningDraft
    ? {
        activePlayerId: state.morningDraft.activePlayerId,
        cardCount: state.morningDraft.cards.length,
        ...(playerId === state.morningDraft.activePlayerId
          ? { cards: state.morningDraft.cards.map((c) => ({ ...c })) }
          : {}),
      }
    : null;

  let dayPending: ClientView['dayPending'] = null;
  if (state.dayPending) {
    if (state.dayPending.kind === 'row_pick') {
      dayPending = {
        kind: 'row_pick',
        actorId: state.dayPending.actorId,
        drawnCount: state.dayPending.drawn.length,
        usedOars: state.dayPending.usedOars,
        ...(playerId === state.dayPending.actorId
          ? { drawn: state.dayPending.drawn.map((c) => ({ ...c })) }
          : {}),
      };
    } else {
      dayPending = structuredClone(state.dayPending);
    }
  }

  const eveningPick = state.eveningPick
    ? {
        navigatorId: state.eveningPick.navigatorId,
        cardCount: state.eveningPick.cards.length,
        compassBonusAdded: state.eveningPick.compassBonusAdded,
        canOpenCompass: state.eveningPick.canOpenCompass,
        fateRuled: state.eveningPick.fateRuled,
        ...(playerId === state.eveningPick.navigatorId
          ? { cards: state.eveningPick.cards.map((c) => ({ ...c })) }
          : {}),
      }
    : null;

  return {
    day: state.day,
    phase: state.phase,
    seagulls: state.seagulls,
    boatOrder: [...state.boatOrder],
    playerOrder: [...state.playerOrder],
    players,
    viewerId: playerId,
    provisionsDeckCount: state.provisionsDeck.length,
    provisionsDiscardCount: state.provisionsDiscard.length,
    navigationDeckCount: state.navigationDeck.length,
    rowStackCount: state.rowStack.length,
    currentNavCard: state.currentNavCard ? { ...state.currentNavCard } : null,
    morningDraft,
    dayTurnPlayerId: state.dayTurnPlayerId,
    dayPending,
    eveningPick,
    eveningOverboard: state.eveningOverboard ? structuredClone(state.eveningOverboard) : null,
    eveningThirst: state.eveningThirst ? structuredClone(state.eveningThirst) : null,
    waitingFor,
    promptText: buildPromptText(state, playerId, waitingFor),
    events: state.events.map((e) => structuredClone(e)),
    log: [...state.log],
    result: state.result ? structuredClone(state.result) : null,
  };
}
