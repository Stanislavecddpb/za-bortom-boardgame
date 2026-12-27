import type { CharacterId, ClientView, GameAction } from '@zb/engine';

export interface LobbySeat {
  id: number;
  name?: string;
  character?: CharacterId | null;
}

export interface RoomPayload {
  type: 'state';
  matchID: string;
  players: LobbySeat[];
  seat: number | null;
  revision: number;
  canUndo: boolean;
  game: ClientView | null;
}

const SEAT_KEY_PREFIX = 'zb:seat:';
const NAME_KEY = 'zb:playerName';

export function getSavedName(): string {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('name')?.trim();
  if (fromUrl) {
    const clipped = fromUrl.slice(0, 40);
    try {
      localStorage.setItem(NAME_KEY, clipped);
    } catch {
      // ignore
    }
    return clipped;
  }
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 40));
  } catch {
    // ignore
  }
}

export function getSeatKey(matchId: string): string | null {
  try {
    return localStorage.getItem(`${SEAT_KEY_PREFIX}${matchId}`);
  } catch {
    return null;
  }
}

export function saveSeatKey(matchId: string, key: string | null): void {
  try {
    if (key) localStorage.setItem(`${SEAT_KEY_PREFIX}${matchId}`, key);
    else localStorage.removeItem(`${SEAT_KEY_PREFIX}${matchId}`);
  } catch {
    // ignore
  }
}

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Ошибка сервера (${res.status})`);
  }
  return data as T;
}

export async function createRoom(numPlayers: number): Promise<string> {
  const data = await jsonReq<{ matchID: string }>('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numPlayers }),
  });
  return data.matchID;
}

export async function takeSeat(
  matchId: string,
  seat: number,
  name: string,
  character?: CharacterId | null,
): Promise<{ key: string; revision: number; seat: number }> {
  const data = await jsonReq<{ key: string; revision: number; seat: number }>(
    `/api/${matchId}/seat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seat, name, character: character ?? null }),
    },
  );
  saveName(name);
  saveSeatKey(matchId, data.key);
  return data;
}

export async function pickLobbyCharacter(
  matchId: string,
  key: string,
  character: CharacterId | null,
): Promise<void> {
  await jsonReq(`/api/${matchId}/character`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ character }),
  });
}

export async function leaveSeat(matchId: string, key: string): Promise<void> {
  await jsonReq(`/api/${matchId}/leave`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({}),
  });
  saveSeatKey(matchId, null);
}

export async function startRoom(matchId: string, key: string): Promise<void> {
  await jsonReq(`/api/${matchId}/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({}),
  });
}

export async function sendHttpAction(
  matchId: string,
  key: string,
  action: GameAction,
  revision: number,
): Promise<void> {
  await jsonReq(`/api/${matchId}/action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ action, revision }),
  });
}

export async function sendHttpUndo(
  matchId: string,
  key: string,
  revision: number,
): Promise<void> {
  await jsonReq(`/api/${matchId}/undo`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ revision }),
  });
}

export function buildWsUrl(matchId: string, key: string | null): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const q = new URLSearchParams({ match: matchId });
  if (key) q.set('key', key);
  return `${proto}//${window.location.host}/ws?${q.toString()}`;
}
