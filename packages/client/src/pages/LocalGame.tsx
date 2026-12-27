import { useEffect, useMemo, useRef, useState } from 'react';
import {
  apply,
  autoplayToDay,
  CHARACTERS,
  chooseBotAction,
  getWaitingFor,
  setup,
  view as projectView,
  type GameAction,
  type GameState,
} from '@zb/engine';
import { Table } from '../components/Table';
import { getSavedName } from '../net';

const STORAGE_KEY = 'zb:localMatch:v1';

interface LocalSaved {
  mode: 'bots' | 'hotseat';
  numPlayers: number;
  state: GameState;
  prevState: GameState | null;
}

const BOT_NAMES = ['Анна', 'Борис', 'Вера', 'Глеб', 'Дарья', 'Егор'];

function createFreshLocal(numPlayers: number, mode: 'bots' | 'hotseat', autoplayDay: number): LocalSaved {
  const savedName = getSavedName() || 'Вы';
  const names = Array.from({ length: numPlayers }, (_, i) =>
    mode === 'bots' && i === 0 ? savedName : mode === 'bots' ? `Бот ${BOT_NAMES[i]}` : BOT_NAMES[i],
  );
  const seed = `local-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  let state = setup(numPlayers, seed, { names });
  if (autoplayDay > 1) {
    state = autoplayToDay(state, autoplayDay);
  }
  return { mode, numPlayers, state, prevState: null };
}

export function LocalGame({
  query,
  onNavigate,
}: {
  query: URLSearchParams;
  onNavigate: (hash: string) => void;
}) {
  const numPlayersParam = Math.min(6, Math.max(4, Number(query.get('n')) || 5));
  const modeParam: 'bots' | 'hotseat' = query.get('mode') === 'hotseat' ? 'hotseat' : 'bots';
  const autoplayDay = Number(query.get('autoplay') || 0);
  const noCurtain = query.has('nocurtain') || new URLSearchParams(window.location.search).has('nocurtain');
  const spectatorDev = query.has('watch');

  const [session, setSession] = useState<LocalSaved>(() => {
    // If ?autoplay=N was explicitly given in dev, always build a fresh game at day N
    if (autoplayDay > 0) {
      return createFreshLocal(numPlayersParam, modeParam, autoplayDay);
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalSaved;
        if (parsed.state && parsed.mode === modeParam && parsed.numPlayers === numPlayersParam) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return createFreshLocal(numPlayersParam, modeParam, 0);
  });

  const [error, setError] = useState<string | null>(null);
  const [activeSeat, setActiveSeat] = useState<string>('0');
  const [curtainFor, setCurtainFor] = useState<string | null>(null);

  // If hash parameters (n / mode / autoplay) change while already mounted, start fresh!
  const routeKey = `${numPlayersParam}-${modeParam}-${autoplayDay}`;
  const prevRouteKeyRef = useRef(routeKey);
  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      setSession(createFreshLocal(numPlayersParam, modeParam, autoplayDay));
      setActiveSeat('0');
      setCurtainFor(null);
      setError(null);
    }
  }, [routeKey, numPlayersParam, modeParam, autoplayDay]);

  // Persist local game automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  // Expose dev console helper per Zarya Boardgame Skill §9
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__zb = {
      getState: () => session.state,
      autoplayTo: (day: number) =>
        setSession((cur) => ({ ...cur, prevState: cur.state, state: autoplayToDay(cur.state, day) })),
      stepBot: () =>
        setSession((cur) => {
          const w = getWaitingFor(cur.state);
          if (!w.length) return cur;
          return { ...cur, prevState: cur.state, state: apply(cur.state, chooseBotAction(cur.state, w[0]), w[0]) };
        }),
    };
  }, [session.state]);

  const waiting = useMemo(() => getWaitingFor(session.state), [session.state]);

  // Hotseat turn switching with privacy curtain
  useEffect(() => {
    if (session.mode !== 'hotseat' || session.state.phase === 'gameover') return;
    if (waiting.length === 0) return;
    if (!waiting.includes(activeSeat)) {
      const nextSeat = waiting[0];
      if (noCurtain) {
        setActiveSeat(nextSeat);
      } else {
        setCurtainFor(nextSeat);
      }
    }
  }, [session.mode, session.state.phase, waiting, activeSeat, noCurtain]);

  // Bots mode: automatically play non-seat-0 turns with smooth readable pacing!
  const botTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (session.mode !== 'bots' || session.state.phase === 'gameover') return;
    const botId = waiting.find((id) => id !== '0');
    if (!botId) return;

    botTimerRef.current = window.setTimeout(() => {
      setSession((cur) => {
        const w = getWaitingFor(cur.state);
        const actor = w.find((id) => id !== '0');
        if (!actor || cur.state.phase === 'gameover') return cur;
        try {
          const act = chooseBotAction(cur.state, actor);
          const nextState = apply(cur.state, act, actor);
          return { ...cur, state: nextState };
        } catch {
          return cur;
        }
      });
    }, 520);

    return () => {
      if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
    };
  }, [session.mode, session.state, waiting]);

  const viewerSeat: string | null = spectatorDev
    ? null
    : session.mode === 'bots'
      ? '0'
      : activeSeat;

  const clientView = useMemo(
    () => projectView(session.state, viewerSeat),
    [session.state, viewerSeat],
  );

  const handleAction = (action: GameAction) => {
    if (!viewerSeat) return;
    setError(null);
    try {
      const nextState = apply(session.state, action, viewerSeat);
      setSession((cur) => ({ ...cur, prevState: cur.state, state: nextState }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Недопустимое действие');
    }
  };

  const handleUndo = () => {
    if (!session.prevState) return;
    setSession((cur) => ({ ...cur, state: cur.prevState!, prevState: null }));
  };

  const handleNewLocal = () => {
    const fresh = createFreshLocal(session.numPlayers, session.mode, 0);
    setSession(fresh);
    setActiveSeat('0');
    setCurtainFor(null);
  };

  return (
    <>
      <Table
        view={clientView}
        canUndo={Boolean(session.prevState)}
        error={error}
        onClearError={() => setError(null)}
        onAction={handleAction}
        onUndo={handleUndo}
        onNewLocal={handleNewLocal}
        topBadge={
          spectatorDev
            ? 'Зритель (локально)'
            : session.mode === 'bots'
              ? 'С ботами'
              : 'За одним экраном'
        }
      />

      {/* Quick Back-to-Home floating button in local mode */}
      <button
        className="btn small ghost local-home-btn back-home"
        onClick={() => onNavigate('#/')}
        title="Вернуться на главную"
      >
        ← Меню
      </button>

      {/* Hotseat Privacy Curtain */}
      {curtainFor !== null && session.state.players[curtainFor] && (
        <div className="modal-backdrop curtain-backdrop" role="dialog" aria-modal="true">
          <div className="modal-box curtain-box">
            <div className="curtain-kicker">🔒 Смена игрока</div>
            <h2>
              Передайте устройство игроку{' '}
              <span>{session.state.players[curtainFor].name}</span>
            </h2>
            <p>
              Персонаж:{' '}
              <b>{CHARACTERS[session.state.players[curtainFor].character].name}</b>
            </p>
            <button
              className="btn primary"
              onClick={() => {
                setActiveSeat(curtainFor);
                setCurtainFor(null);
              }}
            >
              Я готов, показать мои карты
            </button>
          </div>
        </div>
      )}
    </>
  );
}
