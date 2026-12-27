import { useCallback, useEffect, useRef, useState } from 'react';
import { CHARACTERS, type ClientView, type ProvisionCard } from '@zb/engine';
import { BACKS, BOAT_ART, charCardImg, provisionImg, TOKENS } from '../assets';
import type { LightboxItem } from './CardLightbox';
import { ZoomImg } from './ZoomImg';

export type BoardMode =
  | { kind: 'idle' }
  | { kind: 'swap' }
  | { kind: 'rob' }
  | { kind: 'medkit'; cardId: string }
  | { kind: 'thirst'; cardId: string }
  | { kind: 'manual_swap'; firstId?: string };

interface BoatBoardProps {
  view: ClientView;
  mode: BoardMode;
  hoveredPlayerId: string | null;
  highlightedEventPlayers: string[];
  onBenchClick: (targetId: string) => void;
  onOpenCardClick: (ownerId: string, card: ProvisionCard) => void;
  onClosedHandClick: (ownerId: string) => void;
  onInspect: (item: LightboxItem) => void;
}

const WORLD_W = 1480;
const WORLD_H = 660;
const MIN_SCALE = 0.24;
const MAX_SCALE = 2.6;

/**
 * Interactive zoomable & pannable Ocean + Lifeboat board:
 * - Wheel zooms smoothly toward cursor (passive: false, preventDefault)
 * - Drag pans without selecting text or triggering seat clicks (6px drag threshold)
 * - Double-click fits entire lifeboat; zoom & pan never reset on turn changes
 * - Authentic wooden boat benches, character cards, blood-drop wounds, fatigue tokens,
 *   bow Provisions stack, stern Navigation + Row stack, and 4 Seagull slots!
 */
export function BoatBoard({
  view,
  mode,
  hoveredPlayerId,
  highlightedEventPlayers,
  onBenchClick,
  onOpenCardClick,
  onClosedHandClick,
  onInspect,
}: BoatBoardProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [cam, setCam] = useState({ x: 0, y: 0, scale: 1 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const userMovedRef = useRef(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const inspectTimerRef = useRef<number | null>(null);

  const fitBoard = useCallback((resetUser = false) => {
    if (resetUser) userMovedRef.current = false;
    if (inspectTimerRef.current !== null) {
      window.clearTimeout(inspectTimerRef.current);
      inspectTimerRef.current = null;
    }
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const padX = 24;
    const padY = 20;
    const s = Math.min((rect.width - padX) / WORLD_W, (rect.height - padY) / WORLD_H, 1.35);
    const scale = Math.max(MIN_SCALE, s);
    const x = (rect.width - WORLD_W * scale) / 2;
    const y = (rect.height - WORLD_H * scale) / 2;
    setCam({ x, y, scale });
  }, []);

  useEffect(() => {
    fitBoard();
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!userMovedRef.current) fitBoard();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitBoard]);

  // Wheel-to-cursor zoom with passive: false!
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userMovedRef.current = true;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const cur = camRef.current;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cur.scale * factor));
      const worldX = (mx - cur.x) / cur.scale;
      const worldY = (my - cur.y) / cur.scale;
      setCam({
        scale: nextScale,
        x: mx - worldX * nextScale,
        y: my - worldY * nextScale,
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    const el = wrapRef.current;
    if (!el) return;
    userMovedRef.current = true;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const cur = camRef.current;
    const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cur.scale * factor));
    const wx = (cx - cur.x) / cur.scale;
    const wy = (cy - cur.y) / cur.scale;
    setCam({ scale: nextScale, x: cx - wx * nextScale, y: cy - wy * nextScale });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.board-zoom-bar')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: camRef.current.x,
      origY: camRef.current.y,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 6) {
      d.moved = true;
      userMovedRef.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (d.moved) {
      setCam({ ...camRef.current, x: d.origX + dx, y: d.origY + dy });
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (d.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 40);
    }
    dragRef.current = null;
  };

  const boatIds = view.boatOrder;
  const drownedIds = view.playerOrder.filter((id) => !view.players[id].inBoat);
  const benchCount = Math.max(4, boatIds.length);
  const benchGap = 12;
  const benchesStartX = 278;
  const benchesTotalW = 860;
  const benchW = Math.floor((benchesTotalW - benchGap * (benchCount - 1)) / benchCount);

  const isTargetableBench = (pid: string): boolean => {
    const p = view.players[pid];
    if (!p || !p.inBoat) return false;
    if (mode.kind === 'swap') return pid !== view.viewerId;
    if (mode.kind === 'rob') return pid !== view.viewerId && (p.handCount > 0 || p.open.length > 0);
    if (mode.kind === 'medkit') return p.status !== 'dead' && p.wounds > 0;
    if (mode.kind === 'thirst') return (view.eveningThirst?.thirstRequired[pid] ?? 0) > 0;
    if (mode.kind === 'manual_swap') return pid !== mode.firstId;
    return false;
  };

  const handleBenchActivate = (pid: string) => {
    if (suppressClickRef.current) return;
    if (mode.kind !== 'idle' && isTargetableBench(pid)) {
      onBenchClick(pid);
      return;
    }
    if (inspectTimerRef.current !== null) {
      window.clearTimeout(inspectTimerRef.current);
      inspectTimerRef.current = null;
      return;
    }
    const p = view.players[pid];
    const def = CHARACTERS[p.character];
    inspectTimerRef.current = window.setTimeout(() => {
      inspectTimerRef.current = null;
      onInspect({
        title: `${def.name} (${p.name})`,
        subtitle: `Сила ${def.strength} · Бонус за выживание ${def.survivalBonus} · Ран ${p.wounds}/${def.strength}`,
        description: `${def.abilityTitle}. ${def.abilityText}`,
        image: charCardImg(p.character),
      });
    }, 230);
  };

  const pct = Math.round(cam.scale * 100);

  return (
    <div
      ref={wrapRef}
      className="board-wrap"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        fitBoard(true);
      }}
    >
      {/* Animated ocean background layer */}
      <div className="ocean-waves" aria-hidden="true" />

      {/* Zoom toolbar (per Zarya Boardgame Skill §2) */}
      <div className="board-zoom-bar" aria-label="Управление масштабом поля">
        <button className="btn small ghost" onClick={() => zoomBy(1 / 1.18)} title="Уменьшить">
          −
        </button>
        <span className="zoom-pct">{pct}%</span>
        <button className="btn small ghost" onClick={() => zoomBy(1.18)} title="Увеличить">
          +
        </button>
        <button className="btn small ghost" onClick={() => fitBoard(true)} title="Показать всю шлюпку">
          Всё поле
        </button>
      </div>

      {/* Transformed world canvas */}
      <div
        className="board-world"
        style={{
          width: WORLD_W,
          height: WORLD_H,
          transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`,
        }}
      >
        {/* SVG Hull, Sea Ripples, Compass Rose, Bow & Stern */}
        <svg
          className="boat-svg"
          viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
          width={WORLD_W}
          height={WORLD_H}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="hullWood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6a4526" />
              <stop offset="50%" stopColor="#4c2e16" />
              <stop offset="100%" stopColor="#351e0e" />
            </linearGradient>
            <linearGradient id="hullInner" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2a190d" />
              <stop offset="50%" stopColor="#3c2514" />
              <stop offset="100%" stopColor="#221308" />
            </linearGradient>
            <linearGradient id="brassRim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e8c376" />
              <stop offset="50%" stopColor="#9c722a" />
              <stop offset="100%" stopColor="#d9b25f" />
            </linearGradient>
            <filter id="hullShadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="14" stdDeviation="16" floodColor="#04151f" floodOpacity="0.65" />
            </filter>
          </defs>

          {/* Subtle nautical compass rose in background sea */}
          <g opacity="0.14" stroke="#b9e2ec" fill="none" transform="translate(1355, 115)">
            <circle r="76" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle r="54" strokeWidth="1" />
            <path d="M0,-86 L12,-14 L86,0 L12,14 L0,86 L-12,14 L-86,0 L-12,-14 Z" fill="#b9e2ec" opacity="0.35" />
          </g>

          {/* White water foam aura around boat hull */}
          <path
            d="M 42,350 C 90,225 220,175 330,175 L 1190,175 C 1278,175 1332,202 1362,238 L 1362,462 C 1332,498 1278,525 1190,525 L 330,525 C 220,525 90,475 42,350 Z"
            fill="none"
            stroke="#9ee3f0"
            strokeOpacity="0.28"
            strokeWidth="18"
            strokeDasharray="24 14"
            className="hull-foam"
          />

          {/* Outer wooden lifeboat hull */}
          <path
            d="M 52,350 C 98,236 220,186 330,186 L 1196,186 C 1280,186 1326,214 1352,248 L 1352,452 C 1326,486 1280,514 1196,514 L 330,514 C 220,514 98,464 52,350 Z"
            fill="url(#hullWood)"
            stroke="url(#brassRim)"
            strokeWidth="6"
            filter="url(#hullShadow)"
          />

          {/* Inner hull planks */}
          <path
            d="M 88,350 C 126,254 234,206 334,206 L 1192,206 C 1266,206 1308,230 1332,260 L 1332,440 C 1308,470 1266,494 1192,494 L 334,494 C 234,494 126,446 88,350 Z"
            fill="url(#hullInner)"
            stroke="#7f5732"
            strokeWidth="3"
          />

          {/* Horizontal deck plank seams */}
          {[240, 276, 314, 350, 386, 424, 460].map((y) => (
            <line
              key={y}
              x1="120"
              y1={y}
              x2="1320"
              y2={y}
              stroke="#190e06"
              strokeWidth="1.5"
              opacity="0.55"
            />
          ))}

          {/* Bow brass nose plate & label */}
          <text x="150" y="248" fill="#e9cf96" fontSize="15" fontWeight="700" letterSpacing="3" opacity="0.82">
            НОС
          </text>
          <text x="1220" y="220" fill="#e9cf96" fontSize="15" fontWeight="700" letterSpacing="3" opacity="0.82">
            КОРМА
          </text>

          {/* Rudder at stern */}
          <rect x="1352" y="340" width="38" height="20" rx="4" fill="#593518" stroke="#c9963b" strokeWidth="2" />
        </svg>

        {/* === BOW: Provisions Deck === */}
        <div
          className="boat-deck-zone boat-bow-deck"
          style={{ left: 136, top: 274 }}
          title={`Колода припасов на носу: осталось ${view.provisionsDeckCount} карт (в сбросе ${view.provisionsDiscardCount})`}
        >
          <div className={`deck-stack ${view.provisionsDeckCount > 0 ? 'has-cards' : 'empty'}`}>
            {view.provisionsDeckCount > 0 ? (
              <img src={BACKS.provisions} alt="Колода припасов" draggable={false} />
            ) : (
              <div className="deck-empty-box">Пусто</div>
            )}
            <span className="deck-badge">{view.provisionsDeckCount}</span>
          </div>
          <div className="deck-caption">
            Припасы
            {view.provisionsDiscardCount > 0 && <small>Сброс: {view.provisionsDiscardCount}</small>}
          </div>
        </div>

        {/* === BENCHES (Банки с персонажами от носа к корме) === */}
        {boatIds.map((pid, index) => {
          const p = view.players[pid];
          const def = CHARACTERS[p.character];
          const left = benchesStartX + index * (benchW + benchGap);
          const isTurn = view.waitingFor.includes(pid);
          const isTarget = isTargetableBench(pid);
          const isHovered = hoveredPlayerId === pid || highlightedEventPlayers.includes(pid);
          const isMe = view.viewerId === pid;
          const benchTex = BOAT_ART.benches[index % BOAT_ART.benches.length];
          const thirstLeft = view.eveningThirst?.thirstRequired[pid] ?? 0;

          return (
            <div
              key={pid}
              className={[
                'bench-slot',
                isTurn ? 'is-turn' : '',
                isTarget ? 'is-target' : '',
                isHovered ? 'is-hovered' : '',
                isMe ? 'is-me' : '',
                p.status === 'unconscious' ? 'is-unconscious' : '',
                p.status === 'dead' ? 'is-dead' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                left,
                top: 198,
                width: benchW,
                ['--char-color' as string]: def.color,
              }}
            >
              {/* Open face-up provisions fanned ABOVE the bench */}
              <div className="bench-open-cards" aria-label={`Открытые припасы ${def.name}`}>
                {p.open.map((card) => {
                  const robSelectable = mode.kind === 'rob' && pid !== view.viewerId;
                  return (
                    <button
                      key={card.id}
                      className={`mini-open-card ${robSelectable ? 'rob-hl' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressClickRef.current) return;
                        if (robSelectable) {
                          onOpenCardClick(pid, card);
                        } else {
                          onInspect({
                            title: card.name,
                            subtitle: `Открытый припас (${p.name} · ${def.name})`,
                            description: card.description,
                            image: provisionImg(card),
                          });
                        }
                      }}
                      title={`${card.name} — ${card.description}`}
                    >
                      <ZoomImg
                        src={provisionImg(card)}
                        alt={card.name}
                        draggable={false}
                        caption={{
                          title: card.name,
                          subtitle: `Открытый припас (${p.name} · ${def.name})`,
                          text: card.description,
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Wooden bench plank + Character card */}
              <div
                className="bench-plank"
                style={{ backgroundImage: `url(${benchTex})` }}
                onClick={() => handleBenchActivate(pid)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleBenchActivate(pid);
                  }
                }}
                aria-label={`${p.name} (${def.name}), ранений ${p.wounds} из ${def.strength}`}
              >
                <div className="bench-seat-num" title={`Место ${index + 1} от носа`}>
                  #{index + 1}
                </div>

                {isMe && <div className="bench-me-tag">ВЫ</div>}
                {thirstLeft > 0 && (
                  <div className="bench-thirst-badge" title={`Нужно утолить жажду: ${thirstLeft}`}>
                    ☀️ ×{thirstLeft}
                  </div>
                )}

                <div className="bench-card-frame">
                  <ZoomImg
                    className="bench-char-img"
                    src={charCardImg(p.character)}
                    alt={def.name}
                    draggable={false}
                    caption={{
                      title: `${def.name} (${p.name})`,
                      subtitle: `Сила ${def.strength} · Выживание ${def.survivalBonus} · Ран ${p.wounds}/${def.strength}`,
                      text: `${def.abilityTitle}. ${def.abilityText}`,
                    }}
                  />
                  {p.status === 'unconscious' && (
                    <div className="bench-status-overlay unconscious">
                      <span>БЕЗ СОЗНАНИЯ</span>
                    </div>
                  )}
                  {p.status === 'dead' && (
                    <div className="bench-status-overlay dead">
                      <svg viewBox="0 0 100 140" className="dead-x" aria-hidden="true">
                        <line x1="12" y1="12" x2="88" y2="128" />
                        <line x1="88" y1="12" x2="12" y2="128" />
                      </svg>
                      <span>ПОГИБ</span>
                    </div>
                  )}
                </div>

                {/* Blood-drop Wound Tokens */}
                {p.wounds > 0 && (
                  <div
                    className="bench-wounds"
                    title={`Ранений: ${p.wounds} из ${def.strength} (${def.strength} = обморок, ${def.strength + 1} = смерть)`}
                  >
                    {Array.from({ length: Math.min(p.wounds, 5) }).map((_, i) => (
                      <img key={i} src={TOKENS.wound} alt="Рана" className="token-wound" draggable={false} />
                    ))}
                    <span className="wound-counter">
                      {p.wounds}/{def.strength}
                    </span>
                  </div>
                )}

                {/* Fatigue Tokens (Row / Fight) */}
                {(p.rowedToday || p.foughtToday) && (
                  <div className="bench-fatigue">
                    {p.rowedToday && (
                      <img
                        src={TOKENS.fatigueRow}
                        alt="Усталость: гребля"
                        title="Грёб сегодня (усталость от гребли)"
                        className="token-fatigue"
                        draggable={false}
                      />
                    )}
                    {p.foughtToday && (
                      <img
                        src={TOKENS.fatigueFight}
                        alt="Усталость: драка"
                        title="Дрался сегодня (усталость от драки)"
                        className="token-fatigue"
                        draggable={false}
                      />
                    )}
                  </div>
                )}

                <div className="bench-player-plate" style={{ borderColor: def.color }}>
                  <span className="bench-player-name">{p.name}</span>
                  <span className="bench-player-hp">
                    ♥ {Math.max(0, def.strength - p.wounds)}/{def.strength}
                  </span>
                </div>
              </div>

              {/* Closed hand cards tucked BELOW the bench */}
              <div className="bench-closed-zone">
                {p.handCount > 0 ? (
                  <button
                    className={`closed-hand-pill ${mode.kind === 'rob' && pid !== view.viewerId ? 'rob-hl' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (suppressClickRef.current) return;
                      if (mode.kind === 'rob' && pid !== view.viewerId) {
                        onClosedHandClick(pid);
                      }
                    }}
                    disabled={!(mode.kind === 'rob' && pid !== view.viewerId)}
                    title={
                      mode.kind === 'rob' && pid !== view.viewerId
                        ? `Забрать случайную закрытую карту у ${p.name}`
                        : `Закрытых карт под банкой: ${p.handCount}`
                    }
                  >
                    <div className="closed-fan">
                      {Array.from({ length: Math.min(p.handCount, 4) }).map((_, i) => (
                        <img key={i} src={BACKS.provisions} alt="" draggable={false} />
                      ))}
                    </div>
                    <span>Под банкой: {p.handCount}</span>
                  </button>
                ) : (
                  <span className="closed-empty">Пусто под банкой</span>
                )}
              </div>
            </div>
          );
        })}

        {/* === STERN: Navigation Deck, Row Stack & 4 Seagull Slots === */}
        <div className="boat-deck-zone boat-stern-deck" style={{ left: 1164, top: 230 }}>
          <div className="stern-decks-pair">
            <div className="deck-col">
              <div className="deck-stack has-cards" title={`Колода навигации: ${view.navigationDeckCount} карт`}>
                <img src={BACKS.navigation} alt="Колода навигации" draggable={false} />
                <span className="deck-badge">{view.navigationDeckCount}</span>
              </div>
              <div className="deck-caption">Навигация</div>
            </div>
            <div className="deck-col">
              <div
                className={`row-stack-box ${view.rowStackCount > 0 ? 'active' : ''}`}
                title={`Отложено гребцами на вечер: ${view.rowStackCount} карт`}
              >
                {view.rowStackCount > 0 ? (
                  <>
                    <img src={BACKS.navigation} alt="Отложенные карты" draggable={false} />
                    <span className="deck-badge accent">{view.rowStackCount}</span>
                  </>
                ) : (
                  <div className="row-stack-empty">0 карт</div>
                )}
              </div>
              <div className="deck-caption"><small>На выбор</small></div>
            </div>
          </div>

          {/* 4 Seagull Slots at Stern */}
          <div
            className={`seagull-track ${view.seagulls >= 3 ? 'near-land' : ''}`}
            title={`Жетоны чаек: ${view.seagulls} из 4 (4 чайки — шлюпка достигает суши!)`}
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < view.seagulls;
              return (
                <div key={idx} className={`seagull-slot ${filled ? 'filled' : ''}`}>
                  <img src={TOKENS.seagull} alt={filled ? 'Чайка' : 'Пустой слот чайки'} draggable={false} />
                </div>
              );
            })}
          </div>
          <div className="seagull-caption">Чайки: {view.seagulls} / 4</div>
        </div>

        {/* === DROWNED CHARACTERS IN THE SEA BELOW === */}
        {drownedIds.length > 0 && (
          <div className="drowned-sea-bar">
            <span className="drowned-heading">🌊 Утонули за бортом:</span>
            {drownedIds.map((pid) => {
              const p = view.players[pid];
              const def = CHARACTERS[p.character];
              return (
                <span key={pid} className="drowned-chip">
                  ☠ {p.name} ({def.name})
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
