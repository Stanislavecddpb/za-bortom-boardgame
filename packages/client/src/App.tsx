import { useEffect, useState } from 'react';
import { Home } from './pages/Home';
import { LocalGame } from './pages/LocalGame';
import { OnlineRoom } from './pages/OnlineRoom';

function parseHash(rawHash: string): {
  route: 'home' | 'room' | 'local';
  matchId?: string;
  watch?: boolean;
  query: URLSearchParams;
} {
  const cleaned = rawHash.replace(/^#/, '') || '/';
  const [path, qs = ''] = cleaned.split('?');
  const query = new URLSearchParams(qs);

  const m = /^\/m\/([a-f0-9]{16})(\/watch)?\/?$/.exec(path);
  if (m) {
    return { route: 'room', matchId: m[1], watch: Boolean(m[2]), query };
  }
  if (path === '/local' || path === '/local/') {
    return { route: 'local', query };
  }
  return { route: 'home', query };
}

export function App() {
  const [hash, setHash] = useState(() => window.location.hash || '#/');

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (nextHash: string) => {
    window.location.hash = nextHash;
    setHash(nextHash);
  };

  // Support global ?autoplay=N on #/local as well as query in hash
  const parsed = parseHash(hash);
  const globalParams = new URLSearchParams(window.location.search);
  for (const [k, v] of globalParams.entries()) {
    if (!parsed.query.has(k)) parsed.query.set(k, v);
  }

  if (parsed.route === 'room' && parsed.matchId) {
    return <OnlineRoom matchId={parsed.matchId} watch={Boolean(parsed.watch)} onNavigate={navigate} />;
  }
  if (parsed.route === 'local') {
    return <LocalGame query={parsed.query} onNavigate={navigate} />;
  }
  return <Home onNavigate={navigate} />;
}
