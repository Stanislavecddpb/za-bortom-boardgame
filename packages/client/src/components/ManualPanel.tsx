import { useState } from 'react';
import { CHARACTERS, type ClientView, type GameAction } from '@zb/engine';

export function ManualPanel({
  view,
  canUndo,
  onUndo,
  onAction,
  swapMode,
  onToggleSwapMode,
}: {
  view: ClientView;
  canUndo: boolean;
  onUndo: () => void;
  onAction: (action: GameAction) => void;
  swapMode: boolean;
  onToggleSwapMode: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState(view.playerOrder[0] ?? '0');

  if (!view.viewerId) return null;

  return (
    <div className={`manual-panel ${open ? 'open' : ''}`}>
      <div className="manual-bar">
        {canUndo && (
          <button className="btn small ghost" onClick={onUndo} title="Отменить последнее действие">
            ↩ Отменить
          </button>
        )}
        <button
          className={`btn small ${open ? 'primary' : 'ghost'}`}
          onClick={() => setOpen((v) => !v)}
          title="Ручное управление (запасной выход для правки состояния)"
        >
          🔧 Ручной режим
        </button>
      </div>

      {open && (
        <div className="manual-body">
          <div className="manual-row">
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} aria-label="Игрок для правки">
              {view.playerOrder.map((pid) => {
                const p = view.players[pid];
                return (
                  <option key={pid} value={pid}>
                    {p.name} ({CHARACTERS[p.character].name})
                  </option>
                );
              })}
            </select>
            <button
              className="btn small ghost"
              onClick={() => onAction({ type: 'manual_edit', edit: { kind: 'set_wounds', targetId, delta: 1 } })}
            >
              +1 рана
            </button>
            <button
              className="btn small ghost"
              onClick={() => onAction({ type: 'manual_edit', edit: { kind: 'set_wounds', targetId, delta: -1 } })}
            >
              −1 рана
            </button>
          </div>

          <div className="manual-row">
            <button
              className="btn small ghost"
              onClick={() => onAction({ type: 'manual_edit', edit: { kind: 'set_seagulls', delta: 1 } })}
            >
              +1 чайка
            </button>
            <button
              className="btn small ghost"
              onClick={() => onAction({ type: 'manual_edit', edit: { kind: 'set_seagulls', delta: -1 } })}
            >
              −1 чайка
            </button>
            <button
              className={`btn small ${swapMode ? 'primary' : 'ghost'}`}
              onClick={onToggleSwapMode}
            >
              Поменять банки
            </button>
            <button
              className="btn small ghost"
              onClick={() => onAction({ type: 'manual_edit', edit: { kind: 'advance_phase' } })}
            >
              Дальше ⏭
            </button>
          </div>
          <small className="manual-note">Все ручные правки записываются в общий журнал партии.</small>
        </div>
      )}
    </div>
  );
}
