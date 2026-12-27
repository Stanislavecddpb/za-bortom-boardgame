import { useState } from 'react';
import { BOAT_ART } from '../assets';
import { createRoom, getSavedName, saveName } from '../net';
import { RulesModal } from '../components/RulesModal';

export function Home({ onNavigate }: { onNavigate: (hash: string) => void }) {
  const [numPlayers, setNumPlayers] = useState(5);
  const [name, setName] = useState(getSavedName());
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      if (name.trim()) saveName(name);
      const id = await createRoom(numPlayers);
      onNavigate(`#/m/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать комнату');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = () => {
    const clean = joinCode.trim().replace(/^.*#\/m\//, '').replace(/\/watch.*$/, '');
    if (!/^[a-f0-9]{16}$/.test(clean)) {
      setError('Введите корректный код комнаты (16 символов) или ссылку.');
      return;
    }
    if (name.trim()) saveName(name);
    onNavigate(`#/m/${clean}`);
  };

  const startLocal = (bots: boolean) => {
    if (name.trim()) saveName(name);
    const params = new URLSearchParams({ n: String(numPlayers), mode: bots ? 'bots' : 'hotseat' });
    onNavigate(`#/local?${params.toString()}`);
  };

  return (
    <div className="home-page">
      <div className="home-wrap">
        <div className="home-hero">
          <img className="home-cover" src={BOAT_ART.cover} alt="Обложка «За бортом!»" />
          <div className="home-intro">
            <div className="home-kicker">Настольная игра Джеффа Сиадека · 4–6 игроков</div>
            <h1>За бортом!</h1>
            <p className="home-lead">
              Шестеро выживших в одной спасательной шлюпке. У каждого — тайный друг, заклятый враг,
              жажда, интриги и мечты добраться до берега с полными карманами сокровищ.
            </p>
            <button className="btn ghost small" onClick={() => setRulesOpen(true)}>
              📖 Прочитать правила
            </button>
          </div>
        </div>

        <div className="home-grid">
          <div className="parchment-card">
            <h2>Сетевая комната</h2>
            <label className="field">
              <span>Ваше имя</span>
              <input
                type="text"
                value={name}
                maxLength={40}
                placeholder="Например, Капитан Анна"
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <div className="field">
              <span>Число игроков в шлюпке</span>
              <div className="count-picker">
                {[4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn small ${numPlayers === n ? 'primary' : 'ghost'}`}
                    onClick={() => setNumPlayers(n)}
                  >
                    {n} {n === 4 ? 'игрока' : 'игроков'}
                  </button>
                ))}
              </div>
            </div>

            <button className="btn primary" disabled={busy} onClick={handleCreate}>
              {busy ? 'Спускаем шлюпку…' : '⚓ Создать сетевую комнату'}
            </button>

            <div className="divider">или войдите по коду комнаты</div>
            <div className="join-row">
              <input
                type="text"
                value={joinCode}
                placeholder="Код комнаты или ссылка"
                onChange={(e) => setJoinCode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
              />
              <button className="btn secondary small" onClick={handleJoin}>
                Войти
              </button>
            </div>
            {error && <div className="form-err">{error}</div>}
          </div>

          <div className="parchment-card">
            <h2>Локальная партия</h2>
            <p className="card-desc">
              Сыграйте за одним экраном с друзьями (со шторкой передачи хода) или потренируйтесь
              в одиночку против умных ботов.
            </p>
            <div className="local-btns">
              <button className="btn primary" onClick={() => startLocal(true)}>
                🤖 Играть с ботами ({numPlayers} перс.)
              </button>
              <button className="btn secondary" onClick={() => startLocal(false)}>
                👥 За одним устройством ({numPlayers} игр.)
              </button>
            </div>
            <div className="home-footnote">
              Полные правила 2-го издания «Магеллан»: 42 карты припасов, 24 карты навигации, драки,
              акулы, спасательный круг, сигнальный пистолет, Нарцисс и Психопат.
            </div>
          </div>
        </div>
      </div>
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
