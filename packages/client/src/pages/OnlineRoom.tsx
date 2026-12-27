import { useEffect, useRef, useState } from 'react';
import { CHARACTER_ORDER, CHARACTERS, type CharacterId, type GameAction } from '@zb/engine';
import { portraitImg } from '../assets';
import { Table } from '../components/Table';
import {
  buildWsUrl,
  getSavedName,
  getSeatKey,
  leaveSeat,
  pickLobbyCharacter,
  saveSeatKey,
  sendHttpAction,
  sendHttpUndo,
  startRoom,
  takeSeat,
  type RoomPayload,
} from '../net';

export function OnlineRoom({
  matchId,
  watch,
  onNavigate,
}: {
  matchId: string;
  watch: boolean;
  onNavigate: (hash: string) => void;
}) {
  const [payload, setPayload] = useState<RoomPayload | null>(null);
  const [key, setKey] = useState<string | null>(() => (watch ? null : getSeatKey(matchId)));
  const [nameInput, setNameInput] = useState(getSavedName());
  const [error, setError] = useState<string | null>(null);
  const [connState, setConnState] = useState<'connecting' | 'open' | 'reconnecting' | 'deleted'>('connecting');
  const [copied, setCopied] = useState<'play' | 'watch' | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const keyRef = useRef(key);
  keyRef.current = key;

  // WebSocket connection with automatic reconnect!
  useEffect(() => {
    let alive = true;
    let retryTimer: number | null = null;
    let retryDelay = 600;

    const connect = () => {
      if (!alive) return;
      const ws = new WebSocket(buildWsUrl(matchId, watch ? null : keyRef.current));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!alive) return;
        retryDelay = 600;
        setConnState('open');
      };

      ws.onmessage = (ev) => {
        if (!alive) return;
        try {
          const msg = JSON.parse(ev.data as string);
          if (msg.type === 'state') {
            setPayload(msg as RoomPayload);
            // If server evicted our seat (e.g., platform/leave), drop local key so seat picker returns!
            if (!watch && keyRef.current && msg.seat === null) {
              saveSeatKey(matchId, null);
              setKey(null);
            }
          } else if (msg.type === 'error') {
            setError(msg.error || 'Ошибка действия');
          } else if (msg.type === 'deleted') {
            setConnState('deleted');
            saveSeatKey(matchId, null);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!alive) return;
        if (wsRef.current === ws) wsRef.current = null;
        setConnState((prev) => (prev === 'deleted' ? 'deleted' : 'reconnecting'));
        retryTimer = window.setTimeout(() => {
          retryDelay = Math.min(5000, retryDelay * 1.5);
          connect();
        }, retryDelay);
      };
    };

    connect();
    return () => {
      alive = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [matchId, watch]);

  // Re-auth on live WS when key changes
  useEffect(() => {
    if (!watch && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth', key }));
    }
  }, [key, watch]);

  const handleAction = async (action: GameAction) => {
    if (!payload || !key) return;
    setError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'action', action, revision: payload.revision }));
    } else {
      try {
        await sendHttpAction(matchId, key, action, payload.revision);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
      }
    }
  };

  const handleUndo = async () => {
    if (!payload || !key) return;
    setError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'undo', revision: payload.revision }));
    } else {
      try {
        await sendHttpUndo(matchId, key, payload.revision);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось отменить ход');
      }
    }
  };

  if (connState === 'deleted') {
    return (
      <div className="lobby-page">
        <div className="parchment-card lobby-card">
          <h2>Комната закрыта</h2>
          <p>Эта партия была удалена.</p>
          <button className="btn primary back-home" onClick={() => onNavigate('#/')}>
            На главную
          </button>
        </div>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="lobby-page">
        <div className="parchment-card lobby-card">
          <h2>Подключаемся к шлюпке…</h2>
          <p>Код комнаты: <code>{matchId}</code></p>
        </div>
      </div>
    );
  }

  // Active game -> Full-screen non-scrolling Table!
  if (payload.game) {
    return (
      <Table
        view={payload.game}
        canUndo={payload.canUndo}
        error={error}
        onClearError={() => setError(null)}
        onAction={handleAction}
        onUndo={handleUndo}
        topBadge={connState === 'reconnecting' ? 'Переподключение…' : watch ? 'Зритель' : undefined}
      />
    );
  }

  // Lobby before game start
  const allSeated = payload.players.every((p) => Boolean(p.name));
  const isHost = payload.seat === 0;
  const takenChars = new Set(
    payload.players
      .filter((p) => p.id !== payload.seat && p.name && p.character)
      .map((p) => p.character!),
  );
  const mySeatObj = payload.seat !== null ? payload.players[payload.seat] : null;
  const playUrl = `${window.location.origin}/#/m/${matchId}`;
  const watchUrl = `${window.location.origin}/#/m/${matchId}/watch`;

  const copyLink = async (kind: 'play' | 'watch', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="lobby-page">
      <div className="lobby-wrap">
        <div className="lobby-top-bar">
          <button className="btn small ghost back-home" onClick={() => onNavigate('#/')}>
            ← На главную
          </button>
          <h1>За бортом! — Комната</h1>
          <span className="lobby-code">Код: {matchId}</span>
        </div>

        <div className="parchment-card lobby-card">
          {!watch && payload.seat === null && (
            <label className="field">
              <span>Ваше имя в шлюпке</span>
              <input
                type="text"
                value={nameInput}
                maxLength={40}
                placeholder="Введите имя, затем займите место"
                onChange={(e) => setNameInput(e.target.value)}
              />
            </label>
          )}

          <div className="seats-list">
            {payload.players.map((s) => {
              const isMe = payload.seat === s.id;
              return (
                <div key={s.id} className={`seat-row ${isMe ? 'me' : ''}`}>
                  <span className="seat-idx">#{s.id + 1}{s.id === 0 ? ' 👑' : ''}</span>
                  <div className="seat-main">
                    <b>{s.name ?? 'Свободное место'}</b>
                    {s.character && (
                      <span className="seat-char-pill" style={{ color: CHARACTERS[s.character].color }}>
                        · {CHARACTERS[s.character].name}
                      </span>
                    )}
                  </div>
                  {!watch && !s.name && payload.seat === null && (
                    <button
                      className="btn small primary"
                      onClick={async () => {
                        setError(null);
                        const trimmed = nameInput.trim();
                        if (!trimmed) {
                          setError('Сначала введите ваше имя.');
                          return;
                        }
                        try {
                          const res = await takeSeat(matchId, s.id, trimmed);
                          setKey(res.key);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Не удалось занять место');
                        }
                      }}
                    >
                      Занять место
                    </button>
                  )}
                  {isMe && key && (
                    <button
                      className="btn small ghost"
                      onClick={async () => {
                        setError(null);
                        try {
                          await leaveSeat(matchId, key);
                          setKey(null);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Ошибка выхода');
                        }
                      }}
                    >
                      Освободить
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Character preference selector (optional — random if unselected) */}
          {!watch && mySeatObj && key && (
            <div className="char-picker-section">
              <div className="field-label">Предпочтительный персонаж (необязательно — иначе случайно):</div>
              <div className="char-picker-grid">
                <button
                  className={`char-pick-btn ${!mySeatObj.character ? 'on' : ''}`}
                  onClick={() => pickLobbyCharacter(matchId, key, null).catch((e) => setError(e.message))}
                >
                  🎲 Случайно
                </button>
                {CHARACTER_ORDER.map((cid: CharacterId) => {
                  const def = CHARACTERS[cid];
                  const occupied = takenChars.has(cid);
                  const selected = mySeatObj.character === cid;
                  return (
                    <button
                      key={cid}
                      disabled={occupied}
                      className={`char-pick-btn ${selected ? 'on' : ''}`}
                      style={{ borderColor: selected ? def.color : undefined }}
                      onClick={() => pickLobbyCharacter(matchId, key, cid).catch((e) => setError(e.message))}
                      title={`${def.name}: Сила ${def.strength}, Выживание ${def.survivalBonus}. ${def.abilityText}`}
                    >
                      <img src={portraitImg(cid)} alt={def.name} />
                      <span>{def.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && <div className="form-err">{error}</div>}

          <div className="lobby-footer">
            {isHost && key ? (
              <button
                className="btn primary"
                disabled={!allSeated}
                onClick={async () => {
                  setError(null);
                  try {
                    await startRoom(matchId, key);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Не удалось начать партию');
                  }
                }}
              >
                {allSeated ? '⚓ Начать партию!' : 'Ждём остальных игроков…'}
              </button>
            ) : (
              <div className="lobby-wait-msg">
                {watch
                  ? 'Вы вошли как зритель. Партия начнётся, когда хозяин нажмёт «Начать».'
                  : allSeated
                    ? 'Все места заняты — ждём, пока хозяин (место #1) начнёт партию.'
                    : 'Займите свободное место и дождитесь остальных игроков.'}
              </div>
            )}
          </div>

          <div className="share-links">
            <div className="share-row">
              <span>Ссылка для игроков:</span>
              <code>{playUrl}</code>
              <button className="btn small ghost" onClick={() => copyLink('play', playUrl)}>
                {copied === 'play' ? '✓ Скопировано' : 'Копировать'}
              </button>
            </div>
            <div className="share-row">
              <span>Ссылка для зрителей:</span>
              <code>{watchUrl}</code>
              <button className="btn small ghost" onClick={() => copyLink('watch', watchUrl)}>
                {copied === 'watch' ? '✓ Скопировано' : 'Копировать'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
