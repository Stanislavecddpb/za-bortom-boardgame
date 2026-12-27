import { CHARACTERS, type ClientView } from '@zb/engine';
import { enemyCardImg, friendCardImg, portraitImg } from '../assets';
import { ZoomImg } from './ZoomImg';

export function GameOverModal({
  view,
  open,
  onClose,
  onNewLocal,
}: {
  view: ClientView;
  open: boolean;
  onClose: () => void;
  onNewLocal?: () => void;
}) {
  if (!open || !view.result) return null;
  const res = view.result;
  const sorted = [...res.breakdown].sort((a, b) => b.total - a.total);
  const winnerSet = new Set(res.winners);

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Итоги партии">
      <div className="modal-box gameover-modal" onClick={(e) => e.stopPropagation()}>
        <div className="gameover-head">
          <div className="gameover-kicker">
            {res.seaWon ? '🌊 Никто не добрался до берега' : `🏝️ Земля! Шлюпка пристала на ${view.day}-й день`}
          </div>
          <h2>
            {res.seaWon
              ? 'Победило Море!'
              : res.winners.length === 1
                ? `Победитель: ${view.players[res.winners[0]].name} (${CHARACTERS[view.players[res.winners[0]].character].name})!`
                : `Ничья! Победители: ${res.winners.map((id) => view.players[id].name).join(', ')}`}
          </h2>
        </div>

        <div className="gameover-scroll">
          <table className="score-table">
            <thead>
              <tr>
                <th>Игрок</th>
                <th>Тайные цели</th>
                <th>Выж.</th>
                <th>Друг</th>
                <th>Враг</th>
                <th>Ценн.</th>
                <th>Итого</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((b) => {
                const isWin = winnerSet.has(b.playerId);
                const ch = CHARACTERS[b.character];
                return (
                  <tr key={b.playerId} className={isWin ? 'winner-row' : ''}>
                    <td>
                      <div className="score-player">
                        <img src={portraitImg(b.character)} alt={ch.name} />
                        <div>
                          <b>
                            {isWin ? '👑 ' : ''}
                            {b.name}
                          </b>
                          <div className="score-char-sub" style={{ color: ch.color }}>
                            {ch.name} ·{' '}
                            {b.alive
                              ? ch.pronoun === 'она'
                                ? 'выжила'
                                : 'выжил'
                              : b.inBoat
                                ? ch.pronoun === 'она'
                                  ? 'погибла в лодке'
                                  : 'погиб в лодке'
                                : ch.pronoun === 'она'
                                  ? 'утонула'
                                  : 'утонул'}
                          </div>
                          {(b.isNarcissist || b.isPsychopath) && (
                            <div className="score-tags">
                              {b.isNarcissist && <span>Нарцисс</span>}
                              {b.isPsychopath && <span>Психопат</span>}
                            </div>
                          )}
                        </div>
                      </div>
                      <ul className="score-details">
                        {b.details.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </td>
                    <td>
                      <div className="score-secrets">
                        <ZoomImg
                          src={friendCardImg(b.friend)}
                          alt={`Друг: ${CHARACTERS[b.friend].name}`}
                          caption={{
                            title: `Лучший друг: ${CHARACTERS[b.friend].name}`,
                            subtitle: b.isNarcissist ? 'Нарцисс (×2 за выживание)' : `+${CHARACTERS[b.friend].survivalBonus} если выжил`,
                          }}
                        />
                        <ZoomImg
                          src={enemyCardImg(b.enemy)}
                          alt={`Враг: ${CHARACTERS[b.enemy].name}`}
                          caption={{
                            title: `Заклятый враг: ${CHARACTERS[b.enemy].name}`,
                            subtitle: b.isPsychopath ? 'Психопат (+3 за каждого мёртвого в лодке)' : `+${CHARACTERS[b.enemy].strength} если погиб`,
                          }}
                        />
                      </div>
                    </td>
                    <td>{b.survivalPoints}</td>
                    <td>{b.friendPoints}</td>
                    <td>{b.enemyPoints}</td>
                    <td>{b.treasurePoints}</td>
                    <td className="score-total">{b.total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="gameover-actions">
          <button className="btn ghost" onClick={onClose}>
            Осмотреть шлюпку
          </button>
          {onNewLocal && (
            <button className="btn primary" onClick={onNewLocal}>
              Сыграть ещё раз
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
