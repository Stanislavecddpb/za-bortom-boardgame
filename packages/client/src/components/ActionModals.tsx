import { useEffect, useState } from 'react';
import { CHARACTERS, type ClientView, type GameAction, type ProvisionCard, type PublicPlayerView } from '@zb/engine';
import { portraitImg, provisionImg, TOKENS } from '../assets';
import { NavCardView } from './NavCardView';
import { ZoomImg } from './ZoomImg';

interface ActionModalsProps {
  view: ClientView;
  hidden?: boolean;
  onAction: (action: GameAction) => void;
}

function labelOf(view: ClientView, pid: string): string {
  const p = view.players[pid];
  if (!p) return 'Игрок';
  const cn = CHARACTERS[p.character].name;
  return p.name === cn ? cn : `${p.name} (${cn})`;
}

function openWeaponsOf(p: PublicPlayerView): ProvisionCard[] {
  return p.open.filter((c) => c.isWeapon);
}

function visibleStrength(p: PublicPlayerView): { base: number; bonus: number; weapons: ProvisionCard[] } {
  const base = CHARACTERS[p.character].strength;
  const weapons = openWeaponsOf(p);
  const bonus = weapons.reduce((s, c) => s + (c.weaponStrength ?? 0), 0);
  return { base, bonus, weapons };
}

function ActorBanner({ player }: { player: PublicPlayerView }) {
  const def = CHARACTERS[player.character];
  return (
    <div className="modal-actor-banner" style={{ borderLeftColor: def.color }}>
      <img src={portraitImg(player.character)} alt={def.name} />
      <div>
        <span className="modal-actor-label">Сейчас решает:</span>
        <b>
          {player.name} <span style={{ color: def.color }}>({def.name})</span>
        </b>
      </div>
      <span className="modal-actor-hp">
        ♥ {Math.max(0, def.strength - player.wounds)}/{def.strength}
      </span>
    </div>
  );
}

/**
 * Interrupt modals strictly for choices that pause the flow:
 * Morning draft, Row card selection, Fight response/allies/weapons,
 * Evening navigation pick, Overboard Lifebuoy/Chum, and Evening Thirst.
 */
export function ActionModals({ view, hidden, onAction }: ActionModalsProps) {
  const me = view.viewerId;
  const myPlayer = me ? view.players[me] : null;
  const [minimized, setMinimized] = useState(false);

  const [keepIds, setKeepIds] = useState<string[]>([]);
  const [weaponIds, setWeaponIds] = useState<string[]>([]);
  const [selectedThirstCard, setSelectedThirstCard] = useState<string | null>(null);

  const weaponTurnActor =
    view.dayPending?.kind === 'fight_weapons' ? view.dayPending.pendingWeapons[0] ?? '' : '';
  const promptKey = `${view.day}-${view.phase}-${view.dayPending?.kind ?? ''}-${weaponTurnActor}-${view.eveningOverboard?.stage ?? ''}-${view.waitingFor.join(',')}-${me ?? ''}`;

  useEffect(() => {
    setMinimized(false);
    setSelectedThirstCard(null);
    if (view.dayPending?.kind === 'row_pick' && view.dayPending.drawn) {
      setKeepIds(view.dayPending.drawn.slice(0, 1).map((c) => c.id));
    } else {
      setKeepIds([]);
    }
    if (view.dayPending?.kind === 'fight_weapons' && me && view.dayPending.pendingWeapons[0] === me && myPlayer) {
      // Pre-select open non-flare weapons cleanly!
      setWeaponIds(myPlayer.open.filter((c) => c.isWeapon && c.kind !== 'flare_gun').map((c) => c.id));
    } else {
      setWeaponIds([]);
    }
  }, [promptKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (hidden || !me || !myPlayer || view.phase === 'gameover') return null;

  const isMorningMe = view.phase === 'morning' && view.morningDraft?.activePlayerId === me && !!view.morningDraft.cards;
  const isRowPickMe = view.phase === 'day' && view.dayPending?.kind === 'row_pick' && view.dayPending.actorId === me && !!view.dayPending.drawn;
  const isTargetRespMe = view.phase === 'day' && view.dayPending?.kind === 'target_response' && view.dayPending.targetId === me;
  const isAllyMe = view.phase === 'day' && view.dayPending?.kind === 'fight_allies' && view.dayPending.pendingAllies[0] === me;
  const isWeaponMe = view.phase === 'day' && view.dayPending?.kind === 'fight_weapons' && view.dayPending.pendingWeapons[0] === me;
  const isEveningPickMe = view.phase === 'evening_pick' && view.eveningPick?.navigatorId === me && !!view.eveningPick.cards;
  const isLifebuoyMe = view.phase === 'evening_overboard' && view.eveningOverboard?.stage === 'lifebuoy' && view.eveningOverboard.lifebuoyPromptPlayerId === me;
  const isChumMe = view.phase === 'evening_overboard' && view.eveningOverboard?.stage === 'chum' && view.eveningOverboard.chumPromptOrder[0] === me;
  const isThirstMe = view.phase === 'evening_thirst' && view.waitingFor.includes(me);

  const hasPrompt =
    isMorningMe ||
    isRowPickMe ||
    isTargetRespMe ||
    isAllyMe ||
    isWeaponMe ||
    isEveningPickMe ||
    isLifebuoyMe ||
    isChumMe ||
    isThirstMe;

  if (!hasPrompt) return null;

  if (minimized) {
    return (
      <button className="btn primary restore-modal-btn" onClick={() => setMinimized(false)}>
        ⚓ Вернуться к выбору ({myPlayer.name}: {view.promptText.slice(0, 42)}…)
      </button>
    );
  }

  return (
    <div className="modal-backdrop interrupt-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box interrupt-box">
        <div className="interrupt-top-row">
          <ActorBanner player={myPlayer} />
          <button
            className="btn small ghost"
            onClick={() => setMinimized(true)}
            title="Свернуть окно, чтобы осмотреть шлюпку"
          >
            👁 Осмотреть шлюпку
          </button>
        </div>

        <div className="interrupt-scroll">
          {/* === 1. MORNING DRAFT === */}
          {isMorningMe && view.morningDraft?.cards && (
            <div className="interrupt-content">
              <div className="interrupt-kicker">🌅 Утро дня {view.day} · Раздача припасов</div>
              <h3>Выберите 1 карту припасов себе</h3>
              <p className="interrupt-sub">
                Оставшиеся карты перейдут следующему игроку к корме.
              </p>
              <div className="card-pick-row">
                {view.morningDraft.cards.map((c) => (
                  <button
                    key={c.id}
                    className="pick-card-btn"
                    onClick={() => onAction({ type: 'morning_pick', cardId: c.id })}
                  >
                    <ZoomImg
                      src={provisionImg(c)}
                      alt={c.name}
                      caption={{ title: c.name, text: c.description }}
                    />
                    <b>{c.name}</b>
                    <small>{c.description}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* === 2. ROW PICK === */}
          {isRowPickMe && view.dayPending?.kind === 'row_pick' && view.dayPending.drawn && (
            <div className="interrupt-content">
              <div className="interrupt-kicker">🚣 Гребля · Взято карт: {view.dayPending.drawn.length}</div>
              <h3>Какие карты оставить лицом вниз на корме?</h3>
              <p className="interrupt-sub">
                Отмеченные карты лягут на корму для выбора вечером. Неотмеченные уйдут под низ колоды навигации.
              </p>
              <div className={`nav-pick-row ${view.dayPending.drawn.length >= 3 ? 'compact' : ''}`}>
                {view.dayPending.drawn.map((card) => {
                  const on = keepIds.includes(card.id);
                  return (
                    <div key={card.id} className="nav-pick-item">
                      <NavCardView
                        card={card}
                        size={view.dayPending!.kind === 'row_pick' && (view.dayPending!.drawn?.length ?? 0) >= 3 ? 'sm' : 'md'}
                        hoverZoom
                        selected={on}
                        onClick={() =>
                          setKeepIds((prev) =>
                            prev.includes(card.id) ? prev.filter((x) => x !== card.id) : [...prev, card.id],
                          )
                        }
                      />
                      <span className={`nav-pick-tag ${on ? 'keep' : 'drop'}`}>
                        {on ? '✓ На корму' : '↓ Под колоду'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="interrupt-actions">
                <button
                  className="btn primary"
                  onClick={() => onAction({ type: 'row_resolve', keepCardIds: keepIds })}
                >
                  {keepIds.length === 0
                    ? 'Убрать все под колоду'
                    : `Оставить на корме (${keepIds.length})`}
                </button>
              </div>
            </div>
          )}

          {/* === 3. TARGET RESPONSE (SWAP / ROB) === */}
          {isTargetRespMe && view.dayPending?.kind === 'target_response' && (() => {
            const pend = view.dayPending;
            const attacker = view.players[pend.actorId];
            const attForce = visibleStrength(attacker);
            const defForce = visibleStrength(myPlayer);
            const robName = pend.robCardId
              ? myPlayer.open.find((c) => c.id === pend.robCardId)?.name ?? 'припас'
              : 'припас';
            return (
              <div className="interrupt-content">
                <div className="interrupt-kicker">⚔️ Вызов в шлюпке!</div>
                <h3>
                  {labelOf(view, pend.actorId)}{' '}
                  {pend.intent === 'swap'
                    ? 'требует поменяться с вами местами!'
                    : pend.robClosed
                      ? 'хочет забрать вашу закрытую карту!'
                      : `хочет забрать вашу карту «${robName}»!`}
                </h3>
                <div className="vs-preview">
                  <div>
                    <img src={portraitImg(attacker.character)} alt="" />
                    <b>{labelOf(view, pend.actorId)}</b>
                    <span>
                      Сила: {attForce.base}
                      {attForce.bonus > 0 ? ` + оружие ${attForce.bonus} = ${attForce.base + attForce.bonus}` : ''}
                    </span>
                    {attForce.weapons.length > 0 && (
                      <div className="vs-open-weapons">
                        {attForce.weapons.map((w) => (
                          <span key={w.id} className="weapon-mini-tag">
                            🗡 {w.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="vs-sep">VS</span>
                  <div>
                    <img src={portraitImg(myPlayer.character)} alt="" />
                    <b>{labelOf(view, me)} (Вы)</b>
                    <span>
                      Сила: {defForce.base}
                      {defForce.bonus > 0 ? ` + оружие ${defForce.bonus} = ${defForce.base + defForce.bonus}` : ''}
                    </span>
                    {defForce.weapons.length > 0 && (
                      <div className="vs-open-weapons">
                        {defForce.weapons.map((w) => (
                          <span key={w.id} className="weapon-mini-tag">
                            🗡 {w.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <p className="interrupt-sub">
                  В драке можно позвать союзников и достать оружие из закрытой руки.{' '}
                  <b>При равенстве сил побеждаете вы!</b> Все участники драки получат усталость (силач),
                  а проигравшие — по ранению.
                </p>
                <div className="interrupt-actions">
                  <button className="btn ghost" onClick={() => onAction({ type: 'target_respond', accept: true })}>
                    🤝 Уступить мирно
                  </button>
                  <button className="btn danger" onClick={() => onAction({ type: 'target_respond', accept: false })}>
                    🥊 Отказаться — ДРАКА!
                  </button>
                </div>
              </div>
            );
          })()}

          {/* === 4. FIGHT ALLIES === */}
          {isAllyMe && view.dayPending?.kind === 'fight_allies' && (() => {
            const pend = view.dayPending;
            const sideForce = (ids: string[]) =>
              ids.reduce((acc, id) => {
                const f = visibleStrength(view.players[id]);
                return acc + f.base + f.bonus;
              }, 0);
            const sideOpenWeapons = (ids: string[]) =>
              ids.flatMap((id) => openWeaponsOf(view.players[id]).map((w) => w.name));
            const attW = sideOpenWeapons(pend.attackers);
            const defW = sideOpenWeapons(pend.defenders);
            return (
              <div className="interrupt-content">
                <div className="interrupt-kicker">⚔️ Драка в шлюпке! Чью сторону примете?</div>
                <h3>
                  Нападение: {labelOf(view, pend.attackerId)} vs Защита: {labelOf(view, pend.defenderId)}
                </h3>
                <p className="interrupt-sub">
                  Вмешавшись, вы добавите свою силу ({CHARACTERS[myPlayer.character].strength}) и сможете
                  применить оружие, но получите усталость (силач), а при поражении — ранение.
                </p>
                <div className="ally-roster">
                  <div>
                    <b>За нападение (видно сил: {sideForce(pend.attackers)}):</b>{' '}
                    {pend.attackers.map((id) => labelOf(view, id)).join(', ')}
                    {attW.length > 0 && <span className="ally-weapons"> · 🗡 {attW.join(', ')}</span>}
                  </div>
                  <div>
                    <b>За защиту (видно сил: {sideForce(pend.defenders)}, ничья в их пользу):</b>{' '}
                    {pend.defenders.map((id) => labelOf(view, id)).join(', ')}
                    {defW.length > 0 && <span className="ally-weapons"> · 🗡 {defW.join(', ')}</span>}
                  </div>
                </div>
                <div className="interrupt-actions">
                  <button
                    className="btn danger"
                    onClick={() => onAction({ type: 'fight_ally_choice', side: 'attacker' })}
                  >
                    🥊 За {CHARACTERS[view.players[pend.attackerId].character].name}
                  </button>
                  <button
                    className="btn primary"
                    onClick={() => onAction({ type: 'fight_ally_choice', side: 'defender' })}
                  >
                    🛡️ За {CHARACTERS[view.players[pend.defenderId].character].name}
                  </button>
                  <button
                    className="btn ghost"
                    onClick={() => onAction({ type: 'fight_ally_choice', side: 'neutral' })}
                  >
                    👀 Остаться в стороне
                  </button>
                </div>
              </div>
            );
          })()}

          {/* === 5. FIGHT WEAPONS === */}
          {isWeaponMe && view.dayPending?.kind === 'fight_weapons' && (() => {
            const allWeapons = [...myPlayer.open, ...(myPlayer.hand ?? [])].filter((c) => c.isWeapon);
            const selectedBonus = allWeapons
              .filter((w) => weaponIds.includes(w.id))
              .reduce((s, w) => s + (w.weaponStrength ?? 0), 0);
            const baseStr = CHARACTERS[myPlayer.character].strength;
            return (
              <div className="interrupt-content">
                <div className="interrupt-kicker">🗡️ Вооружение перед схваткой</div>
                <h3>
                  Выберите оружие (ваш вклад: {baseStr}
                  {selectedBonus > 0 ? ` + ${selectedBonus} = ${baseStr + selectedBonus}` : ''})
                </h3>
                <p className="interrupt-sub">
                  Оружие из закрытой руки откроется перед всеми. Сигнальный пистолет (+8) — одноразовый!
                </p>
                <div className="card-pick-row">
                  {allWeapons.map((w) => {
                    const on = weaponIds.includes(w.id);
                    const isOpen = myPlayer.open.some((c) => c.id === w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        className={`pick-card-btn weapon-pick ${on ? 'selected' : ''}`}
                        onClick={() =>
                          setWeaponIds((prev) =>
                            prev.includes(w.id) ? prev.filter((x) => x !== w.id) : [...prev, w.id],
                          )
                        }
                      >
                        <ZoomImg
                          src={provisionImg(w)}
                          alt={w.name}
                          caption={{ title: w.name, text: w.description }}
                        />
                        <b>{w.name}</b>
                        <span className={`weapon-pick-badge ${on ? 'on' : ''}`}>
                          {on ? '✓ В бою' : isOpen ? 'Открыто (не брать)' : 'Взять из руки'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="interrupt-actions">
                  <button
                    className="btn danger"
                    onClick={() => onAction({ type: 'fight_choose_weapons', cardIds: weaponIds })}
                  >
                    🥊 В бой! (оружия: {weaponIds.length}, сила: {baseStr + selectedBonus})
                  </button>
                </div>
              </div>
            );
          })()}

          {/* === 6. EVENING PICK NAVIGATION === */}
          {isEveningPickMe && view.eveningPick?.cards && (
            <div className="interrupt-content">
              <div className="interrupt-kicker">🌆 Вечер дня {view.day} · Навигация на корме</div>
              <h3>Выберите карту навигации на этот вечер</h3>
              <p className="interrupt-sub">
                Выбранная карта разыграется сразу (Чайки → За бортом → Жажда). Остальные уйдут под колоду.
              </p>
              {view.eveningPick.canOpenCompass && (
                <div className="compass-banner">
                  <span>🧭 У вас в закрытой руке есть Компас! Откройте его, чтобы добавить +1 карту на выбор:</span>
                  <button
                    className="btn small primary"
                    onClick={() => {
                      const comp = myPlayer.hand?.find((c) => c.kind === 'compass');
                      if (comp) onAction({ type: 'evening_open_compass', cardId: comp.id });
                    }}
                  >
                    🧭 Открыть Компас (+1 карта)
                  </button>
                </div>
              )}
              <div className={`nav-pick-row ${view.eveningPick.cards.length >= 3 ? 'compact' : ''}`}>
                {view.eveningPick.cards.map((card) => (
                  <div key={card.id} className="nav-pick-item">
                    <NavCardView
                      card={card}
                      size={view.eveningPick!.cards!.length >= 3 ? 'sm' : 'md'}
                      hoverZoom
                      onClick={() => onAction({ type: 'evening_pick_nav', cardId: card.id })}
                    />
                    <button
                      className="btn small primary"
                      onClick={() => onAction({ type: 'evening_pick_nav', cardId: card.id })}
                    >
                      Разыграть эту
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* === 7. OVERBOARD LIFEBUOY === */}
          {isLifebuoyMe && view.eveningOverboard && (
            <div className="interrupt-content">
              <div className="interrupt-kicker">🛟 Человек за бортом!</div>
              <h3>Использовать Спасательный круг?</h3>
              <p className="interrupt-sub">
                Круг защитит от ранения, потери открытых вещей и утопления! Если бросите другому — круг перейдёт к нему в открытую.
              </p>
              <div className="interrupt-actions wrap">
                {(view.eveningOverboard.lifebuoyCandidateIds ?? []).map((cid) => {
                  const cand = view.players[cid];
                  const isCherpak = cand?.character === 'cherpak' && cand.status === 'conscious';
                  return (
                    <button
                      key={cid}
                      className={`btn ${isCherpak ? 'ghost' : 'primary'}`}
                      onClick={() => onAction({ type: 'overboard_lifebuoy', use: true, targetId: cid })}
                    >
                      🛟 {cid === me ? 'Спасти себя!' : `Спасти: ${labelOf(view, cid)}`}
                      {isCherpak && ' (🏊 от воды не ранится)'}
                    </button>
                  );
                })}
                <button
                  className="btn ghost"
                  onClick={() => onAction({ type: 'overboard_lifebuoy', use: false })}
                >
                  Не использовать круг
                </button>
              </div>
            </div>
          )}

          {/* === 8. OVERBOARD CHUM (SHARKS) === */}
          {isChumMe && view.eveningOverboard && (
            <div className="interrupt-content">
              <div className="interrupt-kicker">🦈 Люди в воде!</div>
              <h3>Вылить Приманку для акул?</h3>
              <p className="interrupt-sub">
                Сейчас за бортом:{' '}
                <b>{view.eveningOverboard.inWater.map((id) => labelOf(view, id)).join(', ')}</b>.
                Каждый в воде (включая Черпака!) получит +1 ранение от акул!
              </p>
              <div className="interrupt-actions">
                <button
                  className="btn danger"
                  onClick={() => onAction({ type: 'overboard_chum', use: true })}
                >
                  🦈 Вылить приманку!
                </button>
                <button
                  className="btn ghost"
                  onClick={() => onAction({ type: 'overboard_chum', use: false })}
                >
                  Поберечь приманку
                </button>
              </div>
            </div>
          )}

          {/* === 9. EVENING THIRST === */}
          {isThirstMe && view.eveningThirst && (
            <ThirstPrompt
              view={view}
              me={me}
              myCards={[...myPlayer.open, ...(myPlayer.hand ?? [])]}
              parasolUsed={myPlayer.parasolUsedTonight}
              selectedCardId={selectedThirstCard}
              onSelectCard={setSelectedThirstCard}
              onAction={onAction}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ThirstPrompt({
  view,
  me,
  myCards,
  parasolUsed,
  selectedCardId,
  onSelectCard,
  onAction,
}: {
  view: ClientView;
  me: string;
  myCards: ProvisionCard[];
  parasolUsed: boolean;
  selectedCardId: string | null;
  onSelectCard: (id: string | null) => void;
  onAction: (a: GameAction) => void;
}) {
  const th = view.eveningThirst!;
  const myOpenIds = new Set(view.players[me].open.map((c) => c.id));
  const defenseCards = myCards.filter(
    (c) => c.kind === 'water' || (c.kind === 'parasol' && myOpenIds.has(c.id) && !parasolUsed),
  );
  const thirstyIds = view.boatOrder.filter((id) => (th.thirstRequired[id] ?? 0) > 0);
  const activeCardId =
    selectedCardId && defenseCards.some((c) => c.id === selectedCardId)
      ? selectedCardId
      : defenseCards[0]?.id ?? null;
  const activeIsParasol = defenseCards.find((c) => c.id === activeCardId)?.kind === 'parasol';

  return (
    <div className="interrupt-content">
      <div className="interrupt-kicker">☀️ Вечер дня {view.day} · Жажда</div>
      <h3>Утолите жажду или помогите другому игроку</h3>
      <p className="interrupt-sub">
        За каждую непогашенную единицу жажды персонаж получит ранение. Вы можете напоить или прикрыть
        зонтиком даже персонажа без сознания!
      </p>

      <div className="thirst-victims">
        {thirstyIds.map((pid) => {
          const p = view.players[pid];
          const def = CHARACTERS[p.character];
          const rem = th.thirstRequired[pid];
          const fatal = p.wounds + rem >= def.strength + 1;
          return (
            <div key={pid} className={`thirst-row ${fatal ? 'fatal' : ''}`}>
              <img src={portraitImg(p.character)} alt={def.name} />
              <div className="thirst-row-info">
                <b>
                  {p.name} ({def.name}) {pid === me ? '— ВЫ' : ''}
                </b>
                <span>
                  Жажда: <b>×{rem}</b> · Ран сейчас: {p.wounds}/{def.strength}
                  {p.status === 'unconscious' && ' (БЕЗ СОЗНАНИЯ!)'}
                  {fatal && ' ☠ Смертельно!'}
                </span>
              </div>
              {activeCardId && (
                <button
                  className="btn small primary"
                  onClick={() => onAction({ type: 'thirst_defend', cardId: activeCardId, targetId: pid })}
                >
                  {activeIsParasol ? '⛱ Укрыть зонтиком' : '💧 Дать воду'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {defenseCards.length > 0 && (
        <div className="thirst-cards-strip">
          <span>Чем защититься:</span>
          {defenseCards.map((c) => (
            <button
              key={c.id}
              className={`btn small ${activeCardId === c.id ? 'primary' : 'ghost'}`}
              onClick={() => onSelectCard(c.id)}
            >
              {c.kind === 'parasol' ? '⛱ Зонтик (1/вечер)' : '💧 Вода'}
            </button>
          ))}
        </div>
      )}

      <div className="interrupt-actions">
        <button className="btn ghost" onClick={() => onAction({ type: 'thirst_done' })}>
          <img src={TOKENS.wound} alt="" className="inline-tok" /> Готово (принять оставшиеся раны)
        </button>
      </div>
    </div>
  );
}
