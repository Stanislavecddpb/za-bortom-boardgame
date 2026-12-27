import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, type ClientView, type GameAction, type ProvisionCard } from '@zb/engine';
import {
  BACKS,
  charCardImg,
  enemyCardImg,
  friendCardImg,
  portraitImg,
  provisionImg,
  TOKENS,
} from '../assets';
import { isMuted, playTurnBell, setMuted } from '../audio';
import { ActionModals } from './ActionModals';
import { BoatBoard, type BoardMode } from './BoatBoard';
import { CardLightbox, type LightboxItem } from './CardLightbox';
import { CinematicShow } from './CinematicShow';
import { GameOverModal } from './GameOverModal';
import { ManualPanel } from './ManualPanel';
import { MemoModal } from './MemoModal';
import { RulesModal } from './RulesModal';
import { ZoomImg } from './ZoomImg';

interface TableProps {
  view: ClientView;
  canUndo: boolean;
  error: string | null;
  onClearError: () => void;
  onAction: (action: GameAction) => void;
  onUndo: () => void;
  onNewLocal?: () => void;
  topBadge?: string;
}

const PHASE_NAMES: Record<ClientView['phase'], string> = {
  morning: 'Утро · Припасы',
  day: 'День · Действия',
  evening_pick: 'Вечер · Навигация',
  evening_overboard: 'Вечер · За бортом!',
  evening_thirst: 'Вечер · Жажда',
  gameover: 'Финал',
};

export function Table({
  view,
  canUndo,
  error,
  onClearError,
  onAction,
  onUndo,
  onNewLocal,
  topBadge,
}: TableProps) {
  const me = view.viewerId;
  const myPlayer = me ? view.players[me] : null;
  const isSpectator = me === null;

  const [mode, setMode] = useState<BoardMode>({ kind: 'idle' });
  const [hoveredPid, setHoveredPid] = useState<string | null>(null);
  const [eventHighlightIds, setEventHighlightIds] = useState<string[]>([]);
  const [secretsRevealed, setSecretsRevealed] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [gameOverOpen, setGameOverOpen] = useState(false);
  const [cinematicActive, setCinematicActive] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [useOars, setUseOars] = useState<string[]>([]);
  const [waitSec, setWaitSec] = useState(0);
  const prevWaitingKey = useRef('');

  // Reset board interaction mode when phase/turn changes
  const turnKey = `${view.day}-${view.phase}-${view.dayTurnPlayerId ?? ''}-${view.dayPending?.kind ?? ''}-${me ?? 'spec'}`;
  useEffect(() => {
    setMode({ kind: 'idle' });
    setUseOars([]);
  }, [turnKey]);

  // Hide secrets when viewer changes (crucial for local hotseat!)
  useEffect(() => {
    setSecretsRevealed(false);
  }, [me]);

  // Open game-over modal automatically on gameover
  useEffect(() => {
    if (view.phase === 'gameover') {
      setGameOverOpen(true);
    }
  }, [view.phase]);

  // Waiting timer (>30s noticeable banner per Zarya Boardgame Skill §3)
  const waitingKey = `${view.day}-${view.phase}-${view.waitingFor.join(',')}`;
  useEffect(() => {
    if (waitingKey !== prevWaitingKey.current) {
      prevWaitingKey.current = waitingKey;
      setWaitSec(0);
    }
    if (view.phase === 'gameover' || view.waitingFor.length === 0) return;
    const iv = window.setInterval(() => setWaitSec((s) => s + 1), 1000);
    return () => window.clearInterval(iv);
  }, [waitingKey, view.phase, view.waitingFor.length]);

  // Your-turn document title & subtle bell if tab unfocused
  const isMyActionNow = me !== null && view.waitingFor.includes(me) && view.phase !== 'gameover';
  const wasMyTurn = useRef(false);
  useEffect(() => {
    document.title = isMyActionNow ? '● Ваш ход — За бортом!' : 'За бортом! — Настольная игра';
    if (isMyActionNow && !wasMyTurn.current && !document.hasFocus()) {
      playTurnBell();
    }
    wasMyTurn.current = isMyActionNow;
  }, [isMyActionNow]);
  useEffect(
    () => () => {
      document.title = 'За бортом! — Настольная игра';
    },
    [],
  );

  // Can take standard Day action right now?
  const canDayAct =
    view.phase === 'day' && !view.dayPending && me !== null && view.dayTurnPlayerId === me && myPlayer?.status === 'conscious';

  const myHand = myPlayer?.hand ?? [];
  const myAllCards = useMemo(
    () => (myPlayer ? [...myPlayer.open, ...myHand] : []),
    [myPlayer, myHand],
  );
  const myOars = useMemo(() => myAllCards.filter((c) => c.kind === 'oar'), [myAllCards]);

  // Default check all open oars when day turn starts
  useEffect(() => {
    if (canDayAct && myOars.length > 0) {
      setUseOars(myOars.map((o) => o.id));
    }
  }, [canDayAct, myOars.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const anySwappable =
    canDayAct && view.boatOrder.some((id) => id !== me);
  const anyRobbable =
    canDayAct &&
    view.boatOrder.some((id) => id !== me && (view.players[id].handCount > 0 || view.players[id].open.length > 0));

  const toggleMode = (next: BoardMode) => {
    setMode((cur) => (cur.kind === next.kind ? { kind: 'idle' } : next));
  };

  const handleBenchClick = (targetId: string) => {
    if (mode.kind === 'swap') {
      onAction({ type: 'day_swap', targetId });
      setMode({ kind: 'idle' });
      return;
    }
    if (mode.kind === 'rob') {
      const t = view.players[targetId];
      // Single option auto-selects (Zarya skill §2)
      if (t.handCount > 0 && t.open.length === 0) {
        onAction({ type: 'day_rob', targetId, closed: true });
        setMode({ kind: 'idle' });
        return;
      }
      if (t.handCount === 0 && t.open.length === 1) {
        onAction({ type: 'day_rob', targetId, cardId: t.open[0].id });
        setMode({ kind: 'idle' });
        return;
      }
      // If Шкет and closed available, prefer closed pickpocket on bench click, or user can click open cards/closed pill directly!
      if (t.handCount > 0) {
        onAction({ type: 'day_rob', targetId, closed: true });
        setMode({ kind: 'idle' });
      }
      return;
    }
    if (mode.kind === 'medkit') {
      onAction({ type: 'day_use_medkit', cardId: mode.cardId, targetId });
      setMode({ kind: 'idle' });
      return;
    }
    if (mode.kind === 'manual_swap') {
      if (!mode.firstId) {
        setMode({ kind: 'manual_swap', firstId: targetId });
      } else if (mode.firstId !== targetId) {
        onAction({ type: 'manual_edit', edit: { kind: 'swap_seats', aId: mode.firstId, bId: targetId } });
        setMode({ kind: 'idle' });
      }
    }
  };

  const handleOpenCardClick = (ownerId: string, card: ProvisionCard) => {
    if (mode.kind === 'rob' && ownerId !== me) {
      onAction({ type: 'day_rob', targetId: ownerId, cardId: card.id });
      setMode({ kind: 'idle' });
    }
  };

  const handleClosedHandClick = (ownerId: string) => {
    if (mode.kind === 'rob' && ownerId !== me) {
      onAction({ type: 'day_rob', targetId: ownerId, closed: true });
      setMode({ kind: 'idle' });
    }
  };

  const triggerHandCardAction = (card: ProvisionCard) => {
    if (!canDayAct) return;
    if (card.kind === 'medkit') {
      const wounded = view.boatOrder.filter(
        (id) => view.players[id].status !== 'dead' && view.players[id].wounds > 0,
      );
      if (wounded.length === 0) return;
      if (wounded.length === 1) {
        onAction({ type: 'day_use_medkit', cardId: card.id, targetId: wounded[0] });
      } else {
        setMode({ kind: 'medkit', cardId: card.id });
      }
      return;
    }
    if (card.kind === 'flare_gun') {
      onAction({ type: 'day_fire_flare', cardId: card.id });
      return;
    }
    if (
      card.kind === 'parasol' ||
      card.kind === 'compass' ||
      card.kind === 'lifebuoy' ||
      card.isWeapon ||
      card.kind === 'chum'
    ) {
      onAction({ type: 'day_open_item', cardId: card.id });
    }
  };

  const cardActionLabel = (card: ProvisionCard): string | null => {
    if (!canDayAct) return null;
    if (card.kind === 'medkit') {
      const anyWounded = view.boatOrder.some(
        (id) => view.players[id].status !== 'dead' && view.players[id].wounds > 0,
      );
      return anyWounded ? '🩹 Лечить' : null;
    }
    if (card.kind === 'parasol') return '⛱ Зонтик';
    if (card.kind === 'flare_gun') return '🎆 Выстрел!';
    if (card.kind === 'compass' || card.kind === 'lifebuoy' || card.isWeapon) return '⬆ Выложить';
    return null;
  };

  const modeHint =
    mode.kind === 'swap'
      ? 'Нажмите на банку персонажа, с которым хотите поменяться местами (повторный клик по кнопке отменит выбор).'
      : mode.kind === 'rob'
        ? myPlayer?.character === 'shket'
          ? 'Выберите открытую карту или закрытую стопку «Под банкой» (Шкет ворует закрытые без драки!).'
          : 'Выберите открытую карту над банкой или стопку «Под банкой» у цели.'
        : mode.kind === 'medkit'
          ? 'Нажмите на раненого персонажа в лодке, чтобы вылечить 1 рану.'
          : mode.kind === 'manual_swap'
            ? mode.firstId
              ? 'Выберите вторую банку для обмена.'
              : 'Выберите первую банку для ручного обмена местами.'
            : null;

  const myCharDef = myPlayer ? CHARACTERS[myPlayer.character] : null;
  const newestLog = useMemo(() => [...view.log].reverse(), [view.log]);

  return (
    <div className="table-root">
      {/* === MAIN LEFT STAGE (Board + Floating Prompt + Personal Dock) === */}
      <div className="table-stage">
        {/* Top Floating Prompt Bar */}
        <header className={`prompt-bar ${isMyActionNow ? 'my-turn' : ''} ${waitSec >= 30 ? 'long-wait' : ''}`}>
          <div className="prompt-phase-pill">
            <span>День {view.day}</span>
            <span className="dot">·</span>
            <span>{PHASE_NAMES[view.phase]}</span>
            <span className="dot">·</span>
            <span className="pill-gulls" title="Жетонов чаек (4 = суша)">
              <img src={TOKENS.seagull} alt="" /> {view.seagulls}/4
            </span>
          </div>

          <div className="prompt-text">{modeHint ?? view.promptText}</div>

          {waitSec >= 30 && view.phase !== 'gameover' && (
            <span className="wait-badge" title="Время ожидания текущего хода">
              ⏳ {Math.floor(waitSec / 60)}:{String(waitSec % 60).padStart(2, '0')}
            </span>
          )}

          {mode.kind !== 'idle' && (
            <button className="btn small ghost" onClick={() => setMode({ kind: 'idle' })}>
              Отмена
            </button>
          )}

          {view.phase === 'gameover' && (
            <>
              <button className="btn small primary" onClick={() => setGameOverOpen(true)}>
                🏆 Итоги
              </button>
              {onNewLocal && (
                <button className="btn small secondary" onClick={onNewLocal}>
                  🔄 Новая игра
                </button>
              )}
            </>
          )}

          {topBadge && <span className="top-mode-badge">{topBadge}</span>}
        </header>

        {error && (
          <div className="error-toast" role="alert">
            <span>⚠️ {error}</span>
            <button className="btn small ghost" onClick={onClearError}>
              ✕
            </button>
          </div>
        )}

        {/* Interactive Zoom/Pan Lifeboat Canvas */}
        <BoatBoard
          view={view}
          mode={mode}
          hoveredPlayerId={hoveredPid}
          highlightedEventPlayers={eventHighlightIds}
          onBenchClick={handleBenchClick}
          onOpenCardClick={handleOpenCardClick}
          onClosedHandClick={handleClosedHandClick}
          onInspect={setLightbox}
        />

        {/* Bottom Personal Dock (Secrets + Hand + Day Actions — all visible without tabs!) */}
        <section className="my-dock" aria-label="Ваши карты и действия">
          {isSpectator ? (
            <div className="spectator-bar">
              <span>👁 Вы наблюдаете за партией как зритель — тайные руки, друзья и враги скрыты.</span>
              <div className="spectator-btns">
                <button className="btn small ghost" onClick={() => setMemoOpen(true)}>
                  📋 Памятка
                </button>
                <button className="btn small ghost" onClick={() => setRulesOpen(true)}>
                  📖 Правила
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Secret Goals: Friend & Enemy (click to flip/peek safely!) */}
              {myPlayer && myPlayer.friend && myPlayer.enemy && (
                <div className="dock-secrets">
                  <div className="dock-label-row">
                    <span>Тайные цели</span>
                    <button
                      className="link-btn"
                      onClick={() => setSecretsRevealed((v) => !v)}
                      title="Показать или спрятать карты друга и врага"
                    >
                      {secretsRevealed ? '🙈 Скрыть' : '👁 Показать'}
                    </button>
                  </div>
                  <div className="secret-cards-pair">
                    <button
                      className={`secret-mini ${secretsRevealed ? 'shown' : ''}`}
                      onClick={() => {
                        if (!secretsRevealed) {
                          setSecretsRevealed(true);
                        } else {
                          const fd = CHARACTERS[myPlayer.friend!];
                          const isNarc = myPlayer.friend === myPlayer.character;
                          setLightbox({
                            title: `Лучший друг: ${fd.name}${isNarc ? ' (Нарцисс!)' : ''}`,
                            subtitle: isNarc
                              ? `Двойной бонус за ваше выживание: +${fd.survivalBonus * 2} очков`
                              : `+${fd.survivalBonus} очков, если ${fd.name} выживет`,
                            description: isNarc
                              ? 'Вы сами себе лучший друг! Если выживете, ваши очки выживания удваиваются (если вы не психопат).'
                              : `Помогайте ${fd.nameDat} дожить до берега — живой друг принесёт вам +${fd.survivalBonus} очков.`,
                            image: friendCardImg(myPlayer.friend!),
                          });
                        }
                      }}
                      title={
                        secretsRevealed
                          ? `Лучший друг: ${CHARACTERS[myPlayer.friend].name} (нажмите для увеличения)`
                          : 'Нажмите, чтобы посмотреть Лучшего друга'
                      }
                    >
                      <ZoomImg
                        src={secretsRevealed ? friendCardImg(myPlayer.friend) : BACKS.friend}
                        alt="Лучший друг"
                        disabled={!secretsRevealed}
                        caption={
                          secretsRevealed
                            ? {
                                title: `Лучший друг: ${CHARACTERS[myPlayer.friend].name}`,
                                subtitle:
                                  myPlayer.friend === myPlayer.character
                                    ? `Нарцисс! Двойной бонус за выживание (+${CHARACTERS[myPlayer.friend].survivalBonus * 2})`
                                    : `+${CHARACTERS[myPlayer.friend].survivalBonus} очков, если выживет`,
                              }
                            : undefined
                        }
                      />
                    </button>
                    <button
                      className={`secret-mini ${secretsRevealed ? 'shown' : ''}`}
                      onClick={() => {
                        if (!secretsRevealed) {
                          setSecretsRevealed(true);
                        } else {
                          const ed = CHARACTERS[myPlayer.enemy!];
                          const isPsy = myPlayer.enemy === myPlayer.character;
                          setLightbox({
                            title: `Заклятый враг: ${ed.name}${isPsy ? ' (Психопат!)' : ''}`,
                            subtitle: isPsy
                              ? '+3 очка за каждого погибшего в лодке (кроме себя и друга), 0 за своё выживание'
                              : `+${ed.strength} очков, если ${ed.name} погибнет`,
                            description: isPsy
                              ? 'Вы сами себе заклятый враг — Психопат! Вам выгодна гибель других пассажиров в лодке.'
                              : `Если ${ed.name} умрёт до конца игры, вы получите +${ed.strength} очков (его сила).`,
                            image: enemyCardImg(myPlayer.enemy!),
                          });
                        }
                      }}
                      title={
                        secretsRevealed
                          ? `Заклятый враг: ${CHARACTERS[myPlayer.enemy].name} (нажмите для увеличения)`
                          : 'Нажмите, чтобы посмотреть Заклятого врага'
                      }
                    >
                      <ZoomImg
                        src={secretsRevealed ? enemyCardImg(myPlayer.enemy) : BACKS.enemy}
                        alt="Заклятый враг"
                        disabled={!secretsRevealed}
                        caption={
                          secretsRevealed
                            ? {
                                title: `Заклятый враг: ${CHARACTERS[myPlayer.enemy].name}`,
                                subtitle:
                                  myPlayer.enemy === myPlayer.character
                                    ? 'Психопат! +3 за каждого мёртвого в лодке (кроме себя и друга)'
                                    : `+${CHARACTERS[myPlayer.enemy].strength} очков, если погибнет`,
                              }
                            : undefined
                        }
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* My Closed Provision Hand */}
              <div className="dock-hand">
                <div className="dock-label-row">
                  <span>
                    Мои припасы под банкой ({myHand.length})
                    {myCharDef && (
                      <em className="dock-me-char" style={{ color: myCharDef.color }}>
                        {' '}
                        · {myCharDef.name} (Сила {myCharDef.strength}, Выж. {myCharDef.survivalBonus})
                      </em>
                    )}
                  </span>
                </div>
                <div className="hand-strip">
                  {myHand.length === 0 ? (
                    <div className="hand-empty">Под вашей банкой пока нет закрытых припасов.</div>
                  ) : (
                    myHand.map((card) => {
                      const actLabel = cardActionLabel(card);
                      return (
                        <div key={card.id} className="hand-card-wrap">
                          <button
                            className="hand-card-btn"
                            onClick={() =>
                              setLightbox({
                                title: card.name,
                                subtitle: card.isTreasure
                                  ? `Ценность · ${card.points} ${card.points === 1 ? 'очко' : 'очка'}`
                                  : card.isWeapon
                                    ? `Оружие · +${card.weaponStrength} к силе`
                                    : 'Припас',
                                description: card.description,
                                image: provisionImg(card),
                              })
                            }
                            title={`${card.name}: ${card.description}`}
                          >
                            <ZoomImg
                              src={provisionImg(card)}
                              alt={card.name}
                              draggable={false}
                              caption={{
                                title: card.name,
                                subtitle: card.isTreasure
                                  ? `Ценность · ${card.points} ${card.points === 1 ? 'очко' : 'очка'}`
                                  : card.isWeapon
                                    ? `Оружие · +${card.weaponStrength} к силе`
                                    : undefined,
                                text: card.description,
                              }}
                            />
                          </button>
                          {actLabel && (
                            <button
                              className="hand-card-act"
                              onClick={() => triggerHandCardAction(card)}
                            >
                              {actLabel}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Day Action Controls */}
              <div className="dock-actions">
                <div className="dock-label-row">
                  <span>{canDayAct ? 'Ваш ход днём' : 'Действия'}</span>
                </div>
                {canDayAct ? (
                  <div className="day-actions-grid">
                    <div className="row-btn-group">
                      <button
                        className="btn primary small"
                        onClick={() => onAction({ type: 'day_row', useOarIds: useOars })}
                        title="Взять 2 карты навигации (+1 за весло), оставить нужные на корме"
                      >
                        🚣 Погрести{useOars.length > 0 ? ` (+${useOars.length} весло)` : ''}
                      </button>
                      {myOars.length > 0 && (
                        <label className="oar-toggle" title="Использовать весло (+1 карта навигации)">
                          <input
                            type="checkbox"
                            checked={useOars.length > 0}
                            onChange={(e) => setUseOars(e.target.checked ? myOars.map((o) => o.id) : [])}
                          />
                          Весло (+{myOars.length})
                        </label>
                      )}
                    </div>

                    <button
                      className={`btn small ${mode.kind === 'swap' ? 'primary' : 'secondary'}`}
                      disabled={!anySwappable}
                      onClick={() => toggleMode({ kind: 'swap' })}
                      title="Выбрать персонажа и поменяться местами (мирно или через драку)"
                    >
                      🪑 Поменяться
                    </button>

                    <button
                      className={`btn small ${mode.kind === 'rob' ? 'primary' : 'secondary'}`}
                      disabled={!anyRobbable}
                      onClick={() => toggleMode({ kind: 'rob' })}
                      title={
                        myPlayer?.character === 'shket'
                          ? 'Ограбить (закрытую карту Шкет ворует без драки!)'
                          : 'Забрать открытую или закрытую карту у соседа (мирно или через драку)'
                      }
                    >
                      {myPlayer?.character === 'shket' ? '🕵️ Обокрасть' : '💰 Ограбить'}
                    </button>

                    <button
                      className="btn small ghost"
                      onClick={() => onAction({ type: 'day_pass' })}
                      title="Пропустить ход без усталости"
                    >
                      😌 Бездельничать
                    </button>
                  </div>
                ) : (
                  <div className="dock-wait-note">
                    {view.phase === 'gameover'
                      ? 'Партия окончена.'
                      : myPlayer?.status === 'unconscious'
                        ? 'Вы без сознания — ждёте помощи.'
                        : myPlayer?.status === 'dead'
                          ? myPlayer.inBoat
                            ? 'Вы погибли, но сокровища в лодке принесут очки!'
                            : 'Вы утонули за бортом.'
                          : 'Дождитесь своего хода.'}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* === RIGHT PARCHMENT SIDEBAR (Players, Tools, Manual, Log) === */}
      <aside className="table-side">
        <div className="side-tools">
          <button
            className="btn small ghost"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setMutedState(next);
            }}
            title={muted ? 'Включить звук' : 'Выключить звук'}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="btn small ghost" onClick={() => setMemoOpen(true)}>
            📋 Памятка
          </button>
          <button className="btn small primary" onClick={() => setRulesOpen(true)}>
            📖 Правила
          </button>
        </div>

        {/* Players Roster in Boat Order */}
        <div className="roster-section">
          <div className="section-title">Пассажиры (Нос → Корма)</div>
          <div className="roster-list">
            {[
              ...view.boatOrder,
              ...view.playerOrder.filter((id) => !view.boatOrder.includes(id)),
            ].map((pid) => {
              const p = view.players[pid];
              const def = CHARACTERS[p.character];
              const isWaiting = view.waitingFor.includes(pid);
              const isMe = pid === me;
              return (
                <div
                  key={pid}
                  className={[
                    'roster-card',
                    isWaiting ? 'waiting' : '',
                    isMe ? 'me' : '',
                    p.status !== 'conscious' ? p.status : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ borderLeftColor: def.color }}
                  onMouseEnter={() => setHoveredPid(pid)}
                  onMouseLeave={() => setHoveredPid(null)}
                  onClick={() =>
                    setLightbox({
                      title: `${def.name} (${p.name})`,
                      subtitle: `Сила ${def.strength} · Бонус за выживание ${def.survivalBonus} · Ран ${p.wounds}/${def.strength}`,
                      description: `${def.abilityTitle}. ${def.abilityText}`,
                      image: charCardImg(p.character),
                    })
                  }
                >
                  <img className="roster-avatar" src={portraitImg(p.character)} alt={def.name} />
                  <div className="roster-info">
                    <div className="roster-top">
                      <b>
                        {p.name}
                        {isMe ? ' (Вы)' : ''}
                      </b>
                      <span className="roster-char" style={{ color: def.color }}>
                        {def.name}
                      </span>
                    </div>
                    <div className="roster-meta">
                      <span title={`Ранения: ${p.wounds} из ${def.strength}`}>
                        ♥ {Math.max(0, def.strength - p.wounds)}/{def.strength}
                      </span>
                      <span title={`Карт под банкой: ${p.handCount}, открытых: ${p.open.length}`}>
                        🃏 {p.handCount}+{p.open.length}
                      </span>
                      {p.rowedToday && <span title="Грёб сегодня">🚣</span>}
                      {p.foughtToday && <span title="Дрался сегодня">🥊</span>}
                      {p.status === 'unconscious' && <span className="tag-warn">обморок</span>}
                      {p.status === 'dead' && (
                        <span className="tag-dead">{p.inBoat ? 'погиб' : 'утонул'}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Manual Override & Undo */}
        {!isSpectator && (
          <ManualPanel
            view={view}
            canUndo={canUndo}
            onUndo={onUndo}
            onAction={onAction}
            swapMode={mode.kind === 'manual_swap'}
            onToggleSwapMode={() => toggleMode({ kind: 'manual_swap' })}
          />
        )}

        {/* Shared Russian Event Log (newest on top!) */}
        <div className="log-section">
          <div className="section-title">Судовой журнал</div>
          <div className="log-scroll" role="log" aria-live="polite">
            {newestLog.map((line, i) => (
              <div key={newestLog.length - i} className="log-line">
                {line}
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Interrupt Modals (paused cleanly while a cinematic animation plays) */}
      <ActionModals view={view} hidden={cinematicActive} onAction={onAction} />

      {/* Epic Ankh-Morpork-style Cinematic Event Show */}
      <CinematicShow
        view={view}
        onFocusPlayers={setEventHighlightIds}
        onActiveChange={setCinematicActive}
        onLandHoFinished={() => setGameOverOpen(true)}
      />

      {/* Inspection Lightbox, Memo, Rules, GameOver */}
      <CardLightbox item={lightbox} onClose={() => setLightbox(null)} />
      <MemoModal open={memoOpen} onClose={() => setMemoOpen(false)} />
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <GameOverModal
        view={view}
        open={gameOverOpen && !cinematicActive}
        onClose={() => setGameOverOpen(false)}
        onNewLocal={onNewLocal}
      />
    </div>
  );
}
