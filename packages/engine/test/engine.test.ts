import { describe, expect, it } from 'vitest';
import {
  apply,
  buildProvisionsDeck,
  CHARACTERS,
  computeResult,
  NAVIGATION_CARDS,
  result,
  setup,
  stepBot,
  view,
  type GameState,
} from '../src/index.js';

function finishMorning(state: GameState): GameState {
  let s = state;
  while (s.phase === 'morning' && s.morningDraft) {
    s = apply(s, { type: 'morning_pick', cardId: s.morningDraft.cards[0].id }, s.morningDraft.activePlayerId);
  }
  return s;
}

describe('Колоды и компоненты «За бортом!»', () => {
  it('содержит ровно 42 карты припасов и 24 карты навигации', () => {
    const prov = buildProvisionsDeck();
    expect(prov).toHaveLength(42);
    const byKind = prov.reduce<Record<string, number>>((acc, c) => {
      acc[c.kind] = (acc[c.kind] ?? 0) + 1;
      return acc;
    }, {});
    expect(byKind).toEqual({
      water: 16,
      cash: 6,
      jewels: 3,
      painting: 3,
      medkit: 3,
      oar: 2,
      chum: 2,
      gaff: 1,
      knife: 1,
      blackjack: 1,
      flare_gun: 1,
      parasol: 1,
      compass: 1,
      lifebuoy: 1,
    });

    expect(NAVIGATION_CARDS).toHaveLength(24);
    expect(NAVIGATION_CARDS.filter((c) => c.seagull === 1)).toHaveLength(8);
    expect(NAVIGATION_CARDS.filter((c) => c.seagull === -1)).toHaveLength(4);
    expect(NAVIGATION_CARDS.filter((c) => c.seagull === 0)).toHaveLength(12);
  });

  it('раскладывает партии на 4, 5 и 6 игроков детерминированно по seed', () => {
    for (const n of [4, 5, 6]) {
      const s1 = setup(n, `seed-${n}`);
      const s2 = setup(n, `seed-${n}`);
      expect(s1).toEqual(s2);
      expect(s1.playerOrder).toHaveLength(n);
      expect(s1.boatOrder).toHaveLength(n);

      // Seating must be strictly ordered bow -> stern
      const orders = s1.boatOrder.map((id) => CHARACTERS[s1.players[id].character].seatOrder);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));

      // Secret friends & enemies must belong only to characters in this match
      const activeChars = new Set(s1.playerOrder.map((id) => s1.players[id].character));
      for (const id of s1.playerOrder) {
        expect(activeChars.has(s1.players[id].friend)).toBe(true);
        expect(activeChars.has(s1.players[id].enemy)).toBe(true);
        expect(s1.players[id].hand).toHaveLength(1);
      }
      // 42 total = n starter + n morning draft + remaining in deck
      expect(s1.provisionsDeck.length + n + (s1.morningDraft?.cards.length ?? 0)).toBe(42);
    }
  });
});

describe('Скрытая информация в view()', () => {
  it('не раскрывает чужие руки, друзей, врагов и закрытые выборы ни игрокам, ни зрителю', () => {
    const s = setup(6, 'secret-audit');
    const active = s.morningDraft!.activePlayerId;
    const other = s.playerOrder.find((id) => id !== active)!;

    const viewerSelf = view(s, active);
    const viewerOther = view(s, other);
    const spectator = view(s, null);

    // Active player sees own hand/friend/enemy & morning draft cards, NOT other players'
    expect(viewerSelf.players[active].hand).toBeDefined();
    expect(viewerSelf.players[active].friend).toBeDefined();
    expect(viewerSelf.players[active].enemy).toBeDefined();
    expect(viewerSelf.morningDraft?.cards).toHaveLength(6);

    expect(viewerSelf.players[other].hand).toBeUndefined();
    expect(viewerSelf.players[other].friend).toBeUndefined();
    expect(viewerSelf.players[other].enemy).toBeUndefined();
    expect(viewerSelf.players[other].handCount).toBe(1);

    // Other player does NOT see morning draft cards or active's secrets
    expect(viewerOther.morningDraft?.cards).toBeUndefined();
    expect(viewerOther.morningDraft?.cardCount).toBe(6);
    expect(viewerOther.players[active].hand).toBeUndefined();
    expect(viewerOther.players[active].friend).toBeUndefined();

    // Spectator sees ZERO private data
    expect(spectator.morningDraft?.cards).toBeUndefined();
    for (const pid of spectator.playerOrder) {
      expect(spectator.players[pid].hand).toBeUndefined();
      expect(spectator.players[pid].friend).toBeUndefined();
      expect(spectator.players[pid].enemy).toBeUndefined();
    }

    // Also verify row_pick hides drawn navigation cards from non-rowers!
    let dayState = finishMorning(s);
    const rower = dayState.dayTurnPlayerId!;
    const bystander = dayState.playerOrder.find((id) => id !== rower)!;
    dayState = apply(dayState, { type: 'day_row' }, rower);

    expect(view(dayState, rower).dayPending?.kind).toBe('row_pick');
    const rowerPending = view(dayState, rower).dayPending;
    const bystanderPending = view(dayState, bystander).dayPending;
    const specPending = view(dayState, null).dayPending;
    if (rowerPending?.kind === 'row_pick' && bystanderPending?.kind === 'row_pick' && specPending?.kind === 'row_pick') {
      expect(rowerPending.drawn).toHaveLength(2);
      expect(bystanderPending.drawn).toBeUndefined();
      expect(specPending.drawn).toBeUndefined();
    }
  });
});

describe('Ключевые правила и особые случаи', () => {
  it('Шкет (Карманник) ворует закрытую карту без разрешения и без драки', () => {
    let s = finishMorning(setup(6, 'shket-test'));
    const shketId = s.playerOrder.find((id) => s.players[id].character === 'shket')!;
    const victimId = s.playerOrder.find((id) => id !== shketId)!;
    s.dayTurnPlayerId = shketId;
    const shketBefore = s.players[shketId].hand.length;
    const victimBefore = s.players[victimId].hand.length;

    const after = apply(s, { type: 'day_rob', targetId: victimId, closed: true }, shketId);
    expect(after.dayPending).toBeNull();
    expect(after.players[shketId].hand.length).toBe(shketBefore + 1);
    expect(after.players[victimId].hand.length).toBe(victimBefore - 1);
    expect(after.players[shketId].foughtToday).toBe(false);
  });

  it('Драка: при равенстве сил побеждает защищающийся, проигравший получает рану, оба устают', () => {
    let s = finishMorning(setup(6, 'fight-tie'));
    // Botsman (8) attacks Kapitan (7) + Oar (+1) = 8 vs 8 -> defender wins!
    const botsmanId = s.playerOrder.find((id) => s.players[id].character === 'botsman')!;
    const kapitanId = s.playerOrder.find((id) => s.players[id].character === 'kapitan')!;
    s.dayTurnPlayerId = botsmanId;
    // Clear all weapons from everyone, give Kapitan an Oar (+1)
    for (const pid of s.playerOrder) {
      s.players[pid].hand = s.players[pid].hand.filter((c) => !c.isWeapon);
      s.players[pid].open = [];
    }
    const oar = buildProvisionsDeck().find((c) => c.kind === 'oar')!;
    s.players[kapitanId].open.push(oar);

    s = apply(s, { type: 'day_swap', targetId: kapitanId }, botsmanId);
    expect(s.dayPending?.kind).toBe('target_response');
    s = apply(s, { type: 'target_respond', accept: false }, kapitanId);
    while (s.dayPending?.kind === 'fight_allies') {
      s = apply(s, { type: 'fight_ally_choice', side: 'neutral' }, s.dayPending.pendingAllies[0]);
    }
    expect(s.dayPending?.kind).toBe('fight_weapons');
    s = apply(s, { type: 'fight_choose_weapons', cardIds: [oar.id] }, kapitanId);

    // 8 vs 8 -> Defender (Kapitan) wins! Botsman takes 1 wound, seats unchanged!
    expect(s.players[botsmanId].wounds).toBe(1);
    expect(s.players[kapitanId].wounds).toBe(0);
    expect(s.players[botsmanId].foughtToday).toBe(true);
    expect(s.players[kapitanId].foughtToday).toBe(true);
    const ev = s.events.find((e) => e.kind === 'fight_result');
    expect(ev && ev.kind === 'fight_result' && ev.attackerWon).toBe(false);
  });

  it('FAQ #4: падение за борт с 1 раной до обморока без круга топит насмерть, а закрытый круг спасает в полёте', () => {
    const deck = buildProvisionsDeck();
    const buoy = deck.find((c) => c.kind === 'lifebuoy')!;
    const navShketOverboard = NAVIGATION_CARDS.find(
      (c) => Array.isArray(c.overboard) && c.overboard.includes('shket') && c.overboard.length === 1,
    )!;

    // Case 1: WITHOUT Lifebuoy -> Shket (strength 3, 2 wounds) drowns immediately!
    let s1 = finishMorning(setup(6, 'drown-no-buoy'));
    const shketId = s1.playerOrder.find((id) => s1.players[id].character === 'shket')!;
    for (const pid of s1.playerOrder) {
      s1.players[pid].hand = [];
      s1.players[pid].open = [];
    }
    s1.players[shketId].wounds = 2; // 1 wound away from unconscious (strength 3)
    s1.phase = 'evening_pick';
    s1.eveningPick = {
      navigatorId: shketId,
      cards: [navShketOverboard],
      compassBonusAdded: false,
      canOpenCompass: false,
      fateRuled: false,
    };
    const after1 = apply(s1, { type: 'evening_pick_nav', cardId: navShketOverboard.id }, shketId);
    expect(after1.players[shketId].status).toBe('dead');
    expect(after1.players[shketId].inBoat).toBe(false);
    expect(after1.boatOrder).not.toContain(shketId);

    // Case 2: WITH CLOSED Lifebuoy in hand -> Shket opens it mid-air and survives with 2 wounds!
    let s2 = finishMorning(setup(6, 'save-with-buoy'));
    const shket2 = s2.playerOrder.find((id) => s2.players[id].character === 'shket')!;
    for (const pid of s2.playerOrder) {
      s2.players[pid].hand = [];
      s2.players[pid].open = [];
    }
    s2.players[shket2].wounds = 2;
    s2.players[shket2].hand.push(buoy);
    s2.phase = 'evening_pick';
    s2.eveningPick = {
      navigatorId: shket2,
      cards: [navShketOverboard],
      compassBonusAdded: false,
      canOpenCompass: false,
      fateRuled: false,
    };
    let after2 = apply(s2, { type: 'evening_pick_nav', cardId: navShketOverboard.id }, shket2);
    expect(after2.phase).toBe('evening_overboard');
    expect(after2.eveningOverboard?.lifebuoyPromptPlayerId).toBe(shket2);
    after2 = apply(after2, { type: 'overboard_lifebuoy', use: true, targetId: shket2 }, shket2);
    expect(after2.players[shket2].inBoat).toBe(true);
    expect(after2.players[shket2].status).toBe('conscious');
    expect(after2.players[shket2].wounds).toBe(2);
    expect(after2.players[shket2].open.some((c) => c.kind === 'lifebuoy')).toBe(true);
  });

  it('Подсчёт очков: Нарцисс, Психопат, двойные сокровища и победа Моря (примеры со стр. 21)', () => {
    const s = setup(6, 'scoring-book-examples');
    const deck = buildProvisionsDeck();
    const byChar = (ch: string) => s.playerOrder.find((id) => s.players[id].character === ch)!;

    const miledi = s.players[byChar('miledi')];
    const snob = s.players[byChar('snob')];
    const kapitan = s.players[byChar('kapitan')];
    const botsman = s.players[byChar('botsman')];
    const cherpak = s.players[byChar('cherpak')];
    const shket = s.players[byChar('shket')];

    for (const p of Object.values(s.players)) {
      p.hand = [];
      p.open = [];
      p.status = 'conscious';
      p.inBoat = true;
    }

    // Example 1 (p.21): Miledi alive (8) + friend & enemy both Botsman (alive -> +4) + 1 Cash (+1) + 2 Jewels 3+3 (6*2 = +12) = 25!
    miledi.friend = 'botsman';
    miledi.enemy = 'botsman';
    miledi.hand.push(
      deck.find((c) => c.kind === 'cash')!,
      deck.find((c) => c.artKey === 'jewels_3_ring')!,
      deck.find((c) => c.artKey === 'jewels_3_necklace')!,
    );

    // Example 2 (p.21): Snob is Psychopath (enemy = snob), friend = miledi (alive -> +8), Kapitan & Shket dead in boat (+6), 1 painting 3pt (*2 = +6) -> 0 + 8 + 6 + 6 = 20!
    snob.enemy = 'snob';
    snob.friend = 'miledi';
    kapitan.status = 'dead';
    shket.status = 'dead';
    snob.hand.push(deck.find((c) => c.artKey === 'painting_3')!);

    // Example 3 (p.21): Cherpak is Narcissist (friend = cherpak -> 6*2 = 12) + enemy = kapitan (dead -> +7) = 19!
    cherpak.friend = 'cherpak';
    cherpak.enemy = 'kapitan';

    const res = computeResult(s);
    expect(res.seaWon).toBe(false);
    expect(res.scores[miledi.id]).toBe(25);
    expect(res.scores[snob.id]).toBe(20);
    expect(res.scores[cherpak.id]).toBe(19);
    expect(res.winners).toEqual([miledi.id]);

    // Everyone dead -> Sea Wins!
    for (const p of Object.values(s.players)) p.status = 'dead';
    const seaRes = computeResult(s);
    expect(seaRes.seaWon).toBe(true);
    expect(seaRes.winners).toEqual([]);
  });

  it('Сигнальный пистолет днём открывает 3 карты навигации и при 4-й чайке немедленно заканчивает партию', () => {
    let s = finishMorning(setup(4, 'flare-end'));
    const actor = s.dayTurnPlayerId!;
    const flare = buildProvisionsDeck().find((c) => c.kind === 'flare_gun')!;
    s.players[actor].hand.push(flare);
    s.seagulls = 3;
    // Put a +1 seagull card on top of navigation deck
    const plusCard = NAVIGATION_CARDS.find((c) => c.seagull === 1)!;
    const zeroCards = NAVIGATION_CARDS.filter((c) => c.seagull === 0).slice(0, 2);
    s.navigationDeck = [plusCard, ...zeroCards, ...s.navigationDeck.filter((c) => c.id !== plusCard.id)];

    const after = apply(s, { type: 'day_fire_flare', cardId: flare.id }, actor);
    expect(after.seagulls).toBe(4);
    expect(after.phase).toBe('gameover');
    expect(after.events.some((e) => e.kind === 'flare_gun')).toBe(true);
    expect(after.events.some((e) => e.kind === 'land_ho')).toBe(true);
  });

  it('Аптечка выводит персонажа из обморока, а открытая Приманка при падении за борт вызывает акул', () => {
    const deck = buildProvisionsDeck();
    const medkit = deck.find((c) => c.kind === 'medkit')!;
    const chum = deck.find((c) => c.kind === 'chum')!;

    // Medkit revives unconscious ally
    let s = finishMorning(setup(4, 'medkit-revive'));
    const healer = s.dayTurnPlayerId!;
    const patient = s.boatOrder.find((id) => id !== healer)!;
    const pStr = CHARACTERS[s.players[patient].character].strength;
    s.players[patient].wounds = pStr;
    s.players[patient].status = 'unconscious';
    s.players[healer].hand.push(medkit);
    const healed = apply(s, { type: 'day_use_medkit', cardId: medkit.id, targetId: patient }, healer);
    expect(healed.players[patient].wounds).toBe(pStr - 1);
    expect(healed.players[patient].status).toBe('conscious');

    // Open chum falling overboard triggers automatic shark bite even on Cherpak!
    let s2 = finishMorning(setup(6, 'auto-chum'));
    const cherpakId = s2.playerOrder.find((id) => s2.players[id].character === 'cherpak')!;
    for (const pid of s2.playerOrder) {
      s2.players[pid].hand = [];
      s2.players[pid].open = [];
    }
    s2.players[cherpakId].open.push(chum);
    const navAllOb = NAVIGATION_CARDS.find((c) => c.overboard === 'all')!;
    s2.phase = 'evening_pick';
    s2.eveningPick = {
      navigatorId: cherpakId,
      cards: [navAllOb],
      compassBonusAdded: false,
      canOpenCompass: false,
      fateRuled: false,
    };
    const afterShark = apply(s2, { type: 'evening_pick_nav', cardId: navAllOb.id }, cherpakId);
    // Cherpak avoided overboard wound (0) but took 1 wound from auto-chum sharks!
    expect(afterShark.players[cherpakId].wounds).toBe(1);
    expect(afterShark.events.some((e) => e.kind === 'shark_attack')).toBe(true);
  });
});

describe('Полные партии ботами на каждый допустимый состав (4, 5, 6 игроков)', () => {
  for (const numPlayers of [4, 5, 6]) {
    it(`доигрывает 5 полных партий ботами на ${numPlayers} игроков без ошибок и зависаний`, () => {
      for (let g = 0; g < 5; g++) {
        let s = setup(numPlayers, `bot-stress-${numPlayers}-${g}`);
        let steps = 0;
        while (s.phase !== 'gameover' && steps < 2500) {
          s = stepBot(s);
          steps += 1;
        }
        expect(s.phase).toBe('gameover');
        const res = result(s);
        expect(res).not.toBeNull();
        expect(Object.keys(res!.scores)).toHaveLength(numPlayers);
        if (!res!.seaWon) {
          expect(res!.winners.length).toBeGreaterThanOrEqual(1);
        }
      }
    });
  }
});
