import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, type ClientView, type GameEvent } from '@zb/engine';
import { portraitImg, provisionImg, TOKENS } from '../assets';
import { playFightClash, playFlare, playLandHo, playNavReveal, playShark, playSplash } from '../audio';
import { NavCardView } from './NavCardView';

const MAJOR_KINDS = new Set<GameEvent['kind']>([
  'nav_reveal',
  'fight_result',
  'overboard',
  'shark_attack',
  'flare_gun',
  'land_ho',
]);

function playerLabel(view: ClientView, pid: string | null): string {
  if (!pid || !view.players[pid]) return 'Судьба';
  const p = view.players[pid];
  const cn = CHARACTERS[p.character].name;
  return p.name === cn ? cn : `${p.name} (${cn})`;
}

const THEME_COLOR: Record<string, string> = {
  nav_reveal: '#1f87a8',
  fight_result: '#c93a2b',
  overboard: '#1b649c',
  shark_attack: '#9e1924',
  flare_gun: '#e66b19',
  land_ho: '#d49a2a',
};

const DURATION_MS: Record<string, number> = {
  nav_reveal: 5200,
  fight_result: 5800,
  overboard: 4600,
  shark_attack: 4800,
  flare_gun: 5800,
  land_ho: 4600,
};

/**
 * Epic Ankh-Morpork-style centerpiece cinematic animations for dramatic events:
 * Navigation card reveals, boat fights, overboard splashes, shark chum attacks,
 * flare gun launches, and landfall — plus floating non-blocking toasts for rival actions.
 */
export function CinematicShow({
  view,
  onFocusPlayers,
  onActiveChange,
  onLandHoFinished,
}: {
  view: ClientView;
  onFocusPlayers?: (ids: string[]) => void;
  onActiveChange?: (active: boolean) => void;
  onLandHoFinished?: () => void;
}) {
  const seenSeq = useRef<number | null>(null);
  const [queue, setQueue] = useState<GameEvent[]>([]);
  const [active, setActive] = useState<GameEvent | null>(null);
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const [hover, setHover] = useState(false);
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null);

  // Detect new events (skip pre-existing events on initial load / reconnect)
  useEffect(() => {
    const latestSeq = view.events.length > 0 ? view.events[view.events.length - 1].seq : 0;
    if (seenSeq.current === null) {
      seenSeq.current = latestSeq;
      return;
    }
    if (latestSeq <= seenSeq.current) return;

    const fresh = view.events.filter((e) => e.seq > seenSeq.current!);
    seenSeq.current = latestSeq;

    const majors = fresh.filter((e) => MAJOR_KINDS.has(e.kind));
    if (majors.length > 0) {
      setQueue((prev) => [...prev, ...majors]);
    }
    const lastToast = [...fresh].reverse().find((e) => e.kind === 'toast');
    if (lastToast && lastToast.kind === 'toast') {
      setToast({ seq: lastToast.seq, text: lastToast.text });
    }
  }, [view.events]);

  // Notify parent whenever a major cinematic is active or queued so modals don't bleed through behind it!
  useEffect(() => {
    onActiveChange?.(Boolean(active || queue.length > 0));
  }, [active, queue.length, onActiveChange]);

  // Auto-dismiss rival toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast?.seq]);

  // Pop next major event from queue
  useEffect(() => {
    if (active || queue.length === 0) return;
    const [next, ...rest] = queue;
    setActive(next);
    setQueue(rest);
    setStage(0);
    setHover(false);

    // Sound effects & board highlights
    if (next.kind === 'nav_reveal') {
      playNavReveal();
      onFocusPlayers?.([]);
    } else if (next.kind === 'fight_result') {
      playFightClash();
      onFocusPlayers?.([...next.attackers, ...next.defenders]);
    } else if (next.kind === 'overboard') {
      playSplash();
      onFocusPlayers?.(next.victims);
    } else if (next.kind === 'shark_attack') {
      playShark();
      onFocusPlayers?.(next.victims);
    } else if (next.kind === 'flare_gun') {
      playFlare();
      onFocusPlayers?.([next.actorId]);
    } else if (next.kind === 'land_ho') {
      playLandHo();
      onFocusPlayers?.([]);
    }
  }, [active, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  // Staged beat progression inside active cinematic
  useEffect(() => {
    if (!active) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setStage(2);
      return;
    }
    const t1 = window.setTimeout(() => setStage(1), 650);
    const t2 = window.setTimeout(() => setStage(2), 1650);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [active?.seq]);

  const dismiss = () => {
    const wasLand = active?.kind === 'land_ho';
    setActive(null);
    onFocusPlayers?.([]);
    if (wasLand) onLandHoFinished?.();
  };

  // Auto-close timer (paused on hover)
  useEffect(() => {
    if (!active || hover) return;
    const ms = DURATION_MS[active.kind] ?? 4800;
    const t = window.setTimeout(dismiss, ms);
    return () => window.clearTimeout(t);
  }, [active?.seq, hover]); // eslint-disable-line react-hooks/exhaustive-deps

  const accent = active ? THEME_COLOR[active.kind] ?? '#c9963b' : '#c9963b';

  return (
    <>
      {toast && !active && (
        <div className="rival-toast" role="status" aria-live="polite">
          <span>⚓</span>
          <span>{toast.text}</span>
        </div>
      )}

      {active && (
        <div
          className={`cine-show cine-${active.kind} stage-${stage}`}
          style={{ ['--ev' as string]: accent }}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="cine-backdrop" onClick={dismiss} />
          <div className="cine-box">
            <div className="cine-rays" />

            {active.kind === 'nav_reveal' && (
              <>
                <div className="cine-visual cine-flip-wrap">
                  <NavCardView card={active.card} size="lg" />
                </div>
                <div className="cine-body">
                  <div className="cine-kicker">
                    🧭 Вечер дня {active.day} · {active.fateRuled ? 'Правит судьба!' : `Выбор: ${playerLabel(view, active.navigatorId)}`}
                  </div>
                  <h2>{active.card.title}</h2>

                  <div className={`cine-pills ${stage >= 1 ? 'in' : ''}`}>
                    {active.card.seagull === 1 && (
                      <span className="cine-pill good">
                        <img src={TOKENS.seagull} alt="" /> +1 Чайка! ({active.seagullsAfter}/4)
                      </span>
                    )}
                    {active.card.seagull === -1 && (
                      <span className="cine-pill bad">
                        ✕ Чайка улетела! ({active.seagullsAfter}/4)
                      </span>
                    )}
                    {active.card.seagull === 0 && (
                      <span className="cine-pill neutral">Без чаек ({active.seagullsAfter}/4)</span>
                    )}
                  </div>

                  <div className={`cine-details ${stage >= 2 ? 'in' : ''}`}>
                    <div className="cine-detail-row">
                      <b>🌊 За бортом:</b>{' '}
                      {active.card.overboard === 'all'
                        ? 'ВСЕ В ЛОДКЕ!'
                        : active.card.overboard.length === 0
                          ? 'Никто'
                          : active.card.overboard.map((c) => CHARACTERS[c].name).join(', ')}
                    </div>
                    <div className="cine-detail-row">
                      <b>☀️ Жажда:</b>{' '}
                      {[
                        active.card.thirst === 'all'
                          ? 'ВСЕ'
                          : active.card.thirst.map((c) => CHARACTERS[c].name).join(', '),
                        active.card.thirstRowers ? 'Гребцы' : '',
                        active.card.thirstFighters ? 'Участники драк' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Никто'}
                    </div>
                  </div>
                  <button className="btn primary cine-btn" onClick={dismiss}>
                    {queue.length > 0 ? 'Дальше →' : 'Понятно'}
                  </button>
                </div>
              </>
            )}

            {active.kind === 'fight_result' && (
              <div className="cine-fight">
                <div className="cine-kicker">
                  ⚔️ Драка в шлюпке ({active.intent === 'swap' ? 'за место' : 'за припасы'})
                </div>
                <h2>{active.attackerWon ? 'Нападение победило!' : 'Защита устояла!'}</h2>

                <div className="cine-vs-grid">
                  <div className={`cine-side ${active.attackerWon ? 'winner' : 'loser'}`}>
                    <div className="cine-side-title">Нападение</div>
                    <div className="cine-fighters">
                      {active.attackers.map((pid) => {
                        const p = view.players[pid];
                        return (
                          <div key={pid} className="cine-fighter">
                            <img src={portraitImg(p.character)} alt={CHARACTERS[p.character].name} />
                            <span>
                              {CHARACTERS[p.character].name} ({CHARACTERS[p.character].strength})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {active.attackerWeapons.length > 0 && (
                      <div className="cine-weapons">
                        {active.attackerWeapons.map((w, i) => (
                          <span key={i} className="cine-weapon-chip">
                            <img src={provisionImg(w.card)} alt="" />
                            +{w.card.weaponStrength}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="cine-score-num">{active.attackForce}</div>
                  </div>

                  <div className="cine-vs-badge">VS</div>

                  <div className={`cine-side ${!active.attackerWon ? 'winner' : 'loser'}`}>
                    <div className="cine-side-title">Защита (побеждает при ничьей)</div>
                    <div className="cine-fighters">
                      {active.defenders.map((pid) => {
                        const p = view.players[pid];
                        return (
                          <div key={pid} className="cine-fighter">
                            <img src={portraitImg(p.character)} alt={CHARACTERS[p.character].name} />
                            <span>
                              {CHARACTERS[p.character].name} ({CHARACTERS[p.character].strength})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {active.defenderWeapons.length > 0 && (
                      <div className="cine-weapons">
                        {active.defenderWeapons.map((w, i) => (
                          <span key={i} className="cine-weapon-chip">
                            <img src={provisionImg(w.card)} alt="" />
                            +{w.card.weaponStrength}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="cine-score-num">{active.defendForce}</div>
                  </div>
                </div>

                <p className={`cine-outcome ${stage >= 1 ? 'in' : ''}`}>{active.outcomeText}</p>
                {active.woundedIds.length > 0 && (
                  <div className={`cine-wounds ${stage >= 2 ? 'in' : ''}`}>
                    {active.woundedIds.map((pid) => (
                      <span key={pid} className="cine-pill bad">
                        <img src={TOKENS.wound} alt="" />
                        {playerLabel(view, pid)} {active.killedIds.includes(pid) ? '— ПОГИБ!' : 'получает рану'}
                      </span>
                    ))}
                  </div>
                )}
                <button className="btn primary cine-btn" onClick={dismiss}>
                  {queue.length > 0 ? 'Дальше →' : 'Продолжить'}
                </button>
              </div>
            )}

            {active.kind === 'overboard' && (
              <div className="cine-centered">
                <div className="cine-wave-anim" />
                <div className="cine-kicker">🌊 Волна захлестнула борт!</div>
                <h2>Человек за бортом!</h2>
                <div className="cine-portraits-row">
                  {active.victims.map((pid) => {
                    const p = view.players[pid];
                    const saved = active.savedByLifebuoy.includes(pid);
                    const swimmer = active.swimmerSavedIds.includes(pid);
                    const drowned = active.drownedIds.includes(pid);
                    return (
                      <div
                        key={pid}
                        className={`cine-victim ${drowned ? 'drowned' : saved || swimmer ? 'saved' : 'wounded'}`}
                      >
                        <img src={portraitImg(p.character)} alt={CHARACTERS[p.character].name} />
                        <b>{CHARACTERS[p.character].name}</b>
                        <span>
                          {saved
                            ? '🛟 Спасён кругом!'
                            : swimmer
                              ? '🏊 Отличный пловец!'
                              : drowned
                                ? '☠ УТОНУЛ!'
                                : '💧 +1 ранение'}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {active.autoChumTriggered && (
                  <div className="cine-pill bad">🦈 Открытая приманка упала в воду вместе с вещами!</div>
                )}
                <button className="btn primary cine-btn" onClick={dismiss}>
                  {queue.length > 0 ? 'Дальше →' : 'Понятно'}
                </button>
              </div>
            )}

            {active.kind === 'shark_attack' && (
              <div className="cine-centered">
                <div className="cine-shark-fin" aria-hidden="true">🦈</div>
                <div className="cine-kicker">
                  🩸 {active.throwerId ? `${playerLabel(view, active.throwerId)} выливает приманку!` : 'Приманка попала в воду!'}
                </div>
                <h2>Акулы у борта!</h2>
                <div className="cine-portraits-row">
                  {active.victims.map((pid) => {
                    const p = view.players[pid];
                    const drowned = active.drownedIds.includes(pid);
                    return (
                      <div key={pid} className={`cine-victim ${drowned ? 'drowned' : 'wounded'}`}>
                        <img src={portraitImg(p.character)} alt={CHARACTERS[p.character].name} />
                        <b>{CHARACTERS[p.character].name}</b>
                        <span>{drowned ? '☠ РАСТЕРЗАН!' : '🩸 Укус акулы (+1 рана)'}</span>
                      </div>
                    );
                  })}
                </div>
                <button className="btn primary cine-btn" onClick={dismiss}>
                  {queue.length > 0 ? 'Дальше →' : 'Понятно'}
                </button>
              </div>
            )}

            {active.kind === 'flare_gun' && (
              <div className="cine-centered">
                <div className="cine-kicker">🎆 {playerLabel(view, active.actorId)} стреляет в небо!</div>
                <h2>Сигнальный пистолет!</h2>
                <div className="cine-flare-cards">
                  {active.cards.map((c, idx) => (
                    <div key={c.id} className="cine-flare-card" style={{ animationDelay: `${idx * 0.22}s` }}>
                      <NavCardView card={c} size="sm" />
                    </div>
                  ))}
                </div>
                <div className="cine-pills in">
                  <span className="cine-pill good">
                    <img src={TOKENS.seagull} alt="" /> Чайки: {active.seagullsBefore} → {active.seagullsAfter}/4
                  </span>
                </div>
                <button className="btn primary cine-btn" onClick={dismiss}>
                  {queue.length > 0 ? 'Дальше →' : 'Понятно'}
                </button>
              </div>
            )}

            {active.kind === 'land_ho' && (
              <div className="cine-centered">
                <div className="cine-kicker">
                  {active.seaWon ? '🌊 День ' + active.day : '🏝️ Четыре чайки на горизонте!'}
                </div>
                <h2>{active.seaWon ? 'Море победило…' : 'Земля! Шлюпка у берега!'}</h2>
                {!active.seaWon && (
                  <div className="cine-gulls-row">
                    {[0, 1, 2, 3].map((i) => (
                      <img key={i} src={TOKENS.seagull} alt="" className="cine-gull-soar" style={{ animationDelay: `${i * 0.14}s` }} />
                    ))}
                  </div>
                )}
                <button className="btn primary cine-btn" onClick={dismiss}>
                  Перейти к итогам
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
