import { useState } from 'react';
import { createRoom, getSavedName, saveName, takeSeat } from '../net';
import { RulesModal } from '../components/RulesModal';
import { TOKENS } from '../assets';

export function Home({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const [numPlayers, setNumPlayers] = useState(5);
  const [name, setName] = useState(getSavedName() || 'Игрок');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const cleanName = name.trim() || 'Игрок';
      saveName(cleanName);
      const id = await createRoom(numPlayers);
      await takeSeat(id, 0, cleanName);
      onNavigate(`#/m/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать игру. Сервер запущен?');
    } finally {
      setBusy(false);
    }
  };

  const startLocal = (bots: boolean) => {
    const cleanName = name.trim();
    if (cleanName) saveName(cleanName);
    const params = new URLSearchParams({ n: String(numPlayers), mode: bots ? 'bots' : 'hotseat' });
    onNavigate(`#/local?${params.toString()}`);
  };

  return (
    <div className="home-page">
      <main className="page-main">
        <header className="page-head">
          <img className="page-emblem" src={TOKENS.seagull} alt="" aria-hidden="true" />
          <h1>За бортом!</h1>
          <p className="page-sub">
            Тайный друг, заклятый враг, жажда, интриги и борьба за место в одной спасательной шлюпке.
          </p>
        </header>

        <section className="parchment-card">
          <h2>Созвать игру</h2>

          <label className="field">
            <span>Ваше имя</span>
            <input
              type="text"
              value={name}
              maxLength={40}
              placeholder="Игрок"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !busy && handleCreate()}
            />
          </label>

          <div className="field">
            <span>Игроков</span>
            <div className="page-count" role="radiogroup" aria-label="Число игроков">
              {[4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={numPlayers === n}
                  className={numPlayers === n ? 'on' : ''}
                  onClick={() => setNumPlayers(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button className="btn primary" disabled={busy} onClick={handleCreate}>
            {busy ? 'Создаём…' : 'Создать игру'}
          </button>
          {error && <div className="form-err">{error}</div>}
        </section>

        <nav className="page-links" aria-label="Локальная игра и правила">
          <button type="button" className="page-link-btn" onClick={() => startLocal(true)}>
            Играть с ботами ({numPlayers} перс.) →
          </button>
          <button type="button" className="page-link-btn" onClick={() => startLocal(false)}>
            Локальная игра за одним компьютером →
          </button>
          <button type="button" className="page-link-btn subtle" onClick={() => setRulesOpen(true)}>
            Правила игры
          </button>
        </nav>
      </main>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
