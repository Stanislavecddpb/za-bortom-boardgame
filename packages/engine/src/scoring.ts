import { CHARACTERS } from './cards.js';
import type { CharacterId, GameResult, GameState, PlayerState, ScoreBreakdown } from './types.js';

export function findPlayerByCharacter(state: GameState, char: CharacterId): PlayerState | undefined {
  return Object.values(state.players).find((p) => p.character === char);
}

/**
 * Exact scoring rules from za_bortom_2_rulebook.pdf (pp. 20–21):
 * - If nobody survived: the Sea wins (seaWon = true, winners = [], all scores = 0).
 * - Own survival:
 *   - Normal: +survivalBonus if alive
 *   - Narcissist (friend === self, enemy !== self): +survivalBonus * 2 if alive
 *   - Psychopath (enemy === self, friend !== self): 0 for own survival
 *   - Both Narcissist & Psychopath (friend === self && enemy === self): +survivalBonus * 1 if alive
 * - Best Friend (if friend !== self): +friend.survivalBonus if friend is alive
 * - Sworn Enemy:
 *   - Normal (enemy !== self): +enemy.strength if enemy is dead (in boat or drowned)
 *   - Psychopath (enemy === self): +3 for each dead character in the boat except self and friend
 * - Treasures (cash, jewels, paintings):
 *   - Scored if character is still IN THE BOAT (alive OR dead body!).
 *   - Captain doubles cash; Lady Lauren (Миледи) doubles jewels; Sir Stephen (Сноб) doubles paintings.
 */
export function computeResult(state: GameState): GameResult {
  const allPlayers = state.playerOrder.map((id) => state.players[id]);
  const anyAlive = allPlayers.some((p) => p.status !== 'dead');

  if (!anyAlive) {
    const scores: Record<string, number> = {};
    const breakdown: ScoreBreakdown[] = allPlayers.map((p) => {
      scores[p.id] = 0;
      return {
        playerId: p.id,
        name: p.name,
        character: p.character,
        friend: p.friend,
        enemy: p.enemy,
        isNarcissist: p.friend === p.character,
        isPsychopath: p.enemy === p.character,
        alive: false,
        inBoat: p.inBoat,
        survivalPoints: 0,
        friendPoints: 0,
        enemyPoints: 0,
        treasurePoints: 0,
        total: 0,
        details: ['Никто не выжил — море победило.'],
      };
    });
    return { winners: [], scores, seaWon: true, breakdown };
  }

  const breakdown: ScoreBreakdown[] = [];
  const scores: Record<string, number> = {};

  for (const p of allPlayers) {
    const charDef = CHARACTERS[p.character];
    const alive = p.status !== 'dead';
    const isNarcissist = p.friend === p.character;
    const isPsychopath = p.enemy === p.character;
    const details: string[] = [];

    const aliveWord = charDef.pronoun === 'она' ? 'выжила' : 'выжил';
    const deadWord = charDef.pronoun === 'она' ? 'Погибла' : 'Погиб';
    const drownedWord = charDef.pronoun === 'она' ? 'Утонула' : 'Утонул';

    // 1. Own survival
    let survivalPoints = 0;
    if (alive) {
      if (isNarcissist && isPsychopath) {
        survivalPoints = charDef.survivalBonus;
        details.push(`Нарцисс и психопат (${aliveWord}): +${survivalPoints}`);
      } else if (isNarcissist) {
        survivalPoints = charDef.survivalBonus * 2;
        details.push(`Нарцисс (двойной бонус за выживание): +${survivalPoints}`);
      } else if (isPsychopath) {
        survivalPoints = 0;
        details.push('Психопат (нет бонуса за собственное выживание): 0');
      } else {
        survivalPoints = charDef.survivalBonus;
        details.push(`${charDef.name} (${aliveWord}): +${survivalPoints}`);
      }
    } else {
      details.push(p.inBoat ? `${deadWord} в лодке: 0 за выживание` : `${drownedWord} за бортом: 0 за выживание`);
    }

    // 2. Best Friend
    let friendPoints = 0;
    if (!isNarcissist) {
      const friendPlayer = findPlayerByCharacter(state, p.friend);
      const friendDef = CHARACTERS[p.friend];
      const fAlive = friendDef.pronoun === 'она' ? 'выжила' : 'выжил';
      const fDead = friendDef.pronoun === 'она' ? 'погибла' : 'погиб';
      if (friendPlayer && friendPlayer.status !== 'dead') {
        friendPoints = friendDef.survivalBonus;
        details.push(`Лучший друг (${friendDef.name}) ${fAlive}: +${friendPoints}`);
      } else {
        details.push(`Лучший друг (${friendDef.name}) ${fDead}: 0`);
      }
    }

    // 3. Sworn Enemy
    let enemyPoints = 0;
    if (isPsychopath) {
      const deadInBoat = allPlayers.filter(
        (other) =>
          other.status === 'dead' &&
          other.inBoat &&
          other.character !== p.character &&
          other.character !== p.friend,
      );
      enemyPoints = deadInBoat.length * 3;
      if (deadInBoat.length > 0) {
        const names = deadInBoat.map((o) => CHARACTERS[o.character].name).join(', ');
        details.push(`Психопат (мёртвые в лодке: ${names}): +${enemyPoints}`);
      } else {
        details.push('Психопат (подходящих погибших в лодке нет): 0');
      }
    } else {
      const enemyPlayer = findPlayerByCharacter(state, p.enemy);
      const enemyDef = CHARACTERS[p.enemy];
      const eAlive = enemyDef.pronoun === 'она' ? 'выжила' : 'выжил';
      const eDead = enemyDef.pronoun === 'она' ? 'погибла' : 'погиб';
      if (enemyPlayer && enemyPlayer.status === 'dead') {
        enemyPoints = enemyDef.strength;
        details.push(`Заклятый враг (${enemyDef.name}) ${eDead}: +${enemyPoints}`);
      } else {
        details.push(`Заклятый враг (${enemyDef.name}) ${eAlive}: 0`);
      }
    }

    // 4. Treasures (scored whenever character is still in the boat, alive OR dead!)
    let treasurePoints = 0;
    if (p.inBoat) {
      const allCards = [...p.open, ...p.hand];
      let cashRaw = 0;
      let jewelsRaw = 0;
      let paintRaw = 0;
      for (const c of allCards) {
        if (!c.isTreasure || !c.points) continue;
        if (c.kind === 'cash') cashRaw += c.points;
        else if (c.kind === 'jewels') jewelsRaw += c.points;
        else if (c.kind === 'painting') paintRaw += c.points;
      }
      const cashPts = charDef.doubleTreasure === 'cash' ? cashRaw * 2 : cashRaw;
      const jewelsPts = charDef.doubleTreasure === 'jewels' ? jewelsRaw * 2 : jewelsRaw;
      const paintPts = charDef.doubleTreasure === 'painting' ? paintRaw * 2 : paintRaw;
      treasurePoints = cashPts + jewelsPts + paintPts;
      if (cashPts > 0) {
        details.push(
          charDef.doubleTreasure === 'cash'
            ? `Деньги (${cashRaw} × 2 Капитан): +${cashPts}`
            : `Деньги: +${cashPts}`,
        );
      }
      if (jewelsPts > 0) {
        details.push(
          charDef.doubleTreasure === 'jewels'
            ? `Украшения (${jewelsRaw} × 2 Миледи): +${jewelsPts}`
            : `Украшения: +${jewelsPts}`,
        );
      }
      if (paintPts > 0) {
        details.push(
          charDef.doubleTreasure === 'painting'
            ? `Картины (${paintRaw} × 2 Сноб): +${paintPts}`
            : `Картины: +${paintPts}`,
        );
      }
    } else {
      details.push('Ценности утонули вместе с персонажем: 0');
    }

    const total = survivalPoints + friendPoints + enemyPoints + treasurePoints;
    scores[p.id] = total;
    breakdown.push({
      playerId: p.id,
      name: p.name,
      character: p.character,
      friend: p.friend,
      enemy: p.enemy,
      isNarcissist,
      isPsychopath,
      alive,
      inBoat: p.inBoat,
      survivalPoints,
      friendPoints,
      enemyPoints,
      treasurePoints,
      total,
      details,
    });
  }

  const bestScore = Math.max(...breakdown.map((b) => b.total));
  const winners = breakdown.filter((b) => b.total === bestScore).map((b) => b.playerId);

  return { winners, scores, seaWon: false, breakdown };
}

export function result(state: GameState): GameResult | null {
  return state.result;
}
