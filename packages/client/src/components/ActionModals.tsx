import { useEffect, useState } from 'react';
import { CHARACTERS, type ClientView, type GameAction, type ProvisionCard } from '@zb/engine';
import { portraitImg, provisionImg, TOKENS } from '../assets';
import { NavCardView } from './NavCardView';

interface ActionModalsProps {
  view: ClientView;
  onAction: (action: GameAction) => void;
}

function labelOf(view: ClientView, pid: string): string {
  const p = view.players[pid];
  if (!p) return 'Игрок';
  const cn = CHARACTERS[p.character].name;
  return p.name === cn ? cn : `${p.name} (${cn})`;
}

/**
 * Interrupt modals strictly for choices that pause the flow:
 * Morning draft, Row card selection, Fight response/allies/weapons,
 * Evening navigation pick, Overboard Lifebuoy/Chum, and Evening Thirst.
 */
export function ActionModals({ view, onAction }: ActionModalsProps) {
  const me = view.viewerId;
  const myPlayer = me ? view.players[me] : null;
  const [minimized, setMinimized] = useState(false);

  // Row selection local state
  const [keepIds, setKeepIds] = useState<string[]>([]);
  // Fight weapons local state
  const [weaponIds, setWeaponIds] = useState<string[]>([]);
  // Thirst selected card local state
  const [selectedThirstCard, setSelectedThirstCard] = useState<string | null>(null);

  // Reset local picker state when prompt changes
  const promptKey = `${view.day}-${view.phase}-${view.dayPending?.kind ?? ''}-${view.eveningOverboard?.stage ?? ''}-${view.waitingFor.join(',')}`;
  useEffect(() => {
    setMinimized(false);
    setSelectedThirstCard(null);
    if (view.dayPending?.kind === 'row_pick' && view.dayPending.drawn) {
      setKeepIds(view.dayPending.drawn.slice(0, 1).map((c) => c.id));
    } else {
      setKeepIds([]);
    }
    if (view.dayPending?.kind === 'fight_weapons' && me && view.dayPending.pendingWeapons[0] === me && myPlayer) {
      // Pre-select open non-flare weapons
      setWeaponIds(myPlayer.open.filter((c) => c.isWeapon && c.kind !== 'flare_gun').map((c) => c.id));
    } else {
      setWeaponIds([]);
    }
  }, [promptKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me || !myPlayer || view.phase === 'gameover') return null;

  // Determine if viewer currently has an interrupting decision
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
        ⚓ Вернуться к выбору ({view.promptText.slice(0, 48)}…)
      </button>
    );
  }

  return (
    <div className="modal-backdrop interrupt-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box interrupt-box">
        <button
          className="btn small ghost modal-minimize"
          onClick={() => setMinimized(true)}
          title="Свернуть окно, чтобы осмотреть лодку"
        >
          👁 Осмотреть шлюпку
        </button>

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
                  <img src={provisionImg(c)} alt={c.name} />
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
            <div className="nav-pick-row">
              {view.dayPending.drawn.map((card) => {
                const on = keepIds.includes(card.id);
                return (
                  <div key={card.id} className="nav-pick-item">
                    <NavCardView
                      card={card}
                      size="md"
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
        {isTargetRespMe && view.dayPending?.kind === 'target_response' && (
          <div className="interrupt-content">
            <div className="interrupt-kicker">⚔️ Вызов в шлюпке!</div>
            <h3>
              {labelOf(view, view.dayPending.actorId)}{' '}
              {view.dayPending.intent === 'swap'
                ? 'требует поменяться с вами местами!'
                : view.dayPending.robClosed
                  ? 'хочет забрать вашу закрытую карту!'
                  : `хочет забрать вашу карту «${
                      myPlayer.open.find((c) => c.id === view.dayPending?.kind && false)?.name ??
                      myPlayer.open.find((c) => c.id === (view.dayPending as any).robCardId)?.name ??
                      'припас'
                    }»!`}
            </h3>
            <div className="vs-preview">
              <div>
                <img src={portraitImg(view.players[view.dayPending.actorId].character)} alt="" />
                <b>{CHARACTERS[view.players[view.dayPending.actorId].character].name}</b>
                <span>Базовая сила: {CHARACTERS[view.players[view.dayPending.actorId].character].strength}</span>
              </div>
              <span className="vs-sep">VS</span>
              <div>
                <img src={portraitImg(myPlayer.character)} alt="" />
                <b>{CHARACTERS[myPlayer.character].name} (Вы)</b>
                <span>Базовая сила: {CHARACTERS[myPlayer.character].strength}</span>
              </div>
            </div>
            <p className="interrupt-sub">
              В драке можно позвать союзников и достать оружие. <b>При равенстве сил побеждаете вы!</b>{' '}
              Но все участники драки получат усталость (силач), а проигравшие — по ранению.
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
        )}

        {/* === 4. FIGHT ALLIES === */}
        {isAllyMe && view.dayPending?.kind === 'fight_allies' && (
          <div className="interrupt-content">
            <div className="interrupt-kicker">⚔️ Драка в шлюпке! Чью сторону примете?</div>
            <h3>
              {labelOf(view, view.dayPending.attackerId)} нападает на {labelOf(view, view.dayPending.defenderId)}
            </h3>
            <p className="interrupt-sub">
              Если вмешаетесь — добавите свою силу ({CHARACTERS[myPlayer.character].strength}) и сможете
              применить оружие, но получите усталость (силач), а при поражении — ранение.
            </p>
            <div className="ally-roster">
              <div>
                <b>За нападение:</b>{' '}
                {view.dayPending.attackers.map((id) => labelOf(view, id)).join(', ')}
              </div>
              <div>
                <b>За защиту:</b>{' '}
                {view.dayPending.defenders.map((id) => labelOf(view, id)).join(', ')}
              </div>
            </div>
            <div className="interrupt-actions">
              <button
                className="btn danger"
                onClick={() => onAction({ type: 'fight_ally_choice', side: 'attacker' })}
              >
                🥊 За {CHARACTERS[view.players[view.dayPending.attackerId].character].name}
              </button>
              <button
                className="btn primary"
                onClick={() => onAction({ type: 'fight_ally_choice', side: 'defender' })}
              >
                🛡️ За {CHARACTERS[view.players[view.dayPending.defenderId].character].name}
              </button>
              <button
                className="btn ghost"
                onClick={() => onAction({ type: 'fight_ally_choice', side: 'neutral' })}
              >
                👀 Остаться в стороне
              </button>
            </div>
          </div>
        )}

        {/* === 5. FIGHT WEAPONS === */}
        {isWeaponMe && view.dayPending?.kind === 'fight_weapons' && (
          <div className="interrupt-content">
            <div className="interrupt-kicker">🗡️ Вооружение перед схваткой</div>
            <h3>Выберите оружие для этой драки</h3>
            <p className="interrupt-sub">
              Оружие из закрытой руки откроется перед всеми. Сигнальный пистолет (+8) одноразовый!
            </p>
            <div className="card-pick-row">
              {[...myPlayer.open, ...(myPlayer.hand ?? [])]
                .filter((c) => c.isWeapon)
                .map((w) => {
                  const on = weaponIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      className={`pick-card-btn ${on ? 'selected' : ''}`}
                      onClick={() =>
                        setWeaponIds((prev) =>
                          prev.includes(w.id) ? prev.filter((x) => x !== w.id) : [...prev, w.id],
                        )
                      }
                    >
                      <img src={provisionImg(w)} alt={w.name} />
                      <b>{w.name}</b>
                      <small>{on ? '✓ Будет применено' : 'Нажмите, чтобы взять'}</small>
                    </button>
                  );
                })}
            </div>
            <div className="interrupt-actions">
              <button
                className="btn danger"
                onClick={() => onAction({ type: 'fight_choose_weapons', cardIds: weaponIds })}
              >
                🥊 В бой! (оружия: {weaponIds.length})
              </button>
            </div>
          </div>
        )}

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
            <div className="nav-pick-row">
              {view.eveningPick.cards.map((card) => (
                <div key={card.id} className="nav-pick-item">
                  <NavCardView
                    card={card}
                    size="md"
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
              {(view.eveningOverboard.lifebuoyCandidateIds ?? []).map((cid) => (
                <button
                  key={cid}
                  className="btn primary"
                  onClick={() => onAction({ type: 'overboard_lifebuoy', use: true, targetId: cid })}
                >
                  🛟 Спасти {cid === me ? 'себя!' : labelOf(view, cid)}
                </button>
              ))}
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

  return (
    <div className="interrupt-content">
      <div className="interrupt-kicker">☀️ Вечер дня {view.day} · Жажда</div>
      <h3>Утолите жажду или помогите другому игроку</h3>
      <p className="interrupt-sub">
        За каждую непогашенную единицу жажды персонаж получит ранение. Вы можете напоить даже персонажа без сознания!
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
                  {defenseCards.find((c) => c.id === activeCardId)?.kind === 'parasol'
                    ? '☂️ Укрыть зонтиком'
                    : '💧 Дать воду'}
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
              {c.kind === 'parasol' ? '☂️ Зонтик (1/вечер)' : '💧 Вода'}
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
