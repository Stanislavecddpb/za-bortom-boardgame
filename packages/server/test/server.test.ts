import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createGameServer, GAME_ID, type GameServerHandle } from '../src/index.js';

interface WsPayload {
  type: string;
  matchID?: string;
  revision?: number;
  seat?: number | null;
  canUndo?: boolean;
  game?: any;
  error?: string;
}

function connectWs(url: string): Promise<{ ws: WebSocket; next: () => Promise<WsPayload> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue: WsPayload[] = [];
    const waiters: Array<(msg: WsPayload) => void> = [];

    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8')) as WsPayload;
      const w = waiters.shift();
      if (w) w(parsed);
      else queue.push(parsed);
    });

    ws.on('open', () => {
      resolve({
        ws,
        next: () =>
          queue.length > 0
            ? Promise.resolve(queue.shift()!)
            : new Promise<WsPayload>((res) => waiters.push(res)),
      });
    });
    ws.on('error', reject);
  });
}

describe('Сервер партий «За бортом!» (HTTP + WS + Platform)', () => {
  let tmpDir: string | null = null;
  let handle: GameServerHandle | null = null;

  afterEach(async () => {
    if (handle) {
      await handle.close();
      handle = null;
    }
    if (tmpDir) {
      rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  async function startServer(dir: string, secret = 'top-secret') {
    handle = createGameServer({ dir, secret });
    await new Promise<void>((res) => handle!.server.listen(0, '127.0.0.1', res));
    const addr = handle.server.address();
    if (!addr || typeof addr === 'string') throw new Error('bad address');
    return {
      http: `http://127.0.0.1:${addr.port}`,
      ws: `ws://127.0.0.1:${addr.port}`,
      secret,
    };
  }

  it('поддерживает сетевую партию с 4 игроками, зрителем, скрытием рук, переподключением, undo и перезапуском', async () => {
    tmpDir = mkdtempSync(join(tmpdir(), 'zb-srv-'));
    const srv = await startServer(tmpDir);

    // Health check
    const health = await fetch(`${srv.http}/health`);
    expect(health.status).toBe(200);

    // Create 4-player match via platform endpoint
    const createRes = await fetch(`${srv.http}/games/${GAME_ID}/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numPlayers: 4 }),
    });
    expect(createRes.status).toBe(200);
    const { matchID } = (await createRes.json()) as { matchID: string };
    expect(matchID).toMatch(/^[a-f0-9]{16}$/);

    // Seat 4 players
    const names = ['Анна', 'Борис', 'Вера', 'Глеб'];
    const keys: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${srv.http}/api/${matchID}/seat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seat: i, name: names[i] }),
      });
      expect(r.status).toBe(200);
      const data = (await r.json()) as { key: string };
      keys.push(data.key);
    }

    // Connect 2 players + 1 spectator over WebSocket
    const p0 = await connectWs(`${srv.ws}/ws?match=${matchID}&key=${keys[0]}`);
    const p1 = await connectWs(`${srv.ws}/ws?match=${matchID}&key=${keys[1]}`);
    const spec = await connectWs(`${srv.ws}/ws?match=${matchID}`);

    const init0 = await p0.next();
    await p1.next();
    const initSpec = await spec.next();
    expect(init0.seat).toBe(0);
    expect(initSpec.seat).toBeNull();

    // Host starts the match
    const startRes = await fetch(`${srv.http}/api/${matchID}/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys[0]}`,
      },
      body: JSON.stringify({}),
    });
    expect(startRes.status).toBe(200);

    const s0 = await p0.next();
    const s1 = await p1.next();
    const sSpec = await spec.next();

    // Hidden info check over the wire!
    expect(s0.game.players['0'].hand).toHaveLength(1);
    expect(s0.game.players['0'].friend).toBeDefined();
    expect(s0.game.players['1'].hand).toBeUndefined();
    expect(s0.game.players['1'].friend).toBeUndefined();

    expect(s1.game.players['1'].hand).toHaveLength(1);
    expect(s1.game.players['0'].hand).toBeUndefined();

    // Spectator receives ZERO private info!
    for (const pid of ['0', '1', '2', '3']) {
      expect(sSpec.game.players[pid].hand).toBeUndefined();
      expect(sSpec.game.players[pid].friend).toBeUndefined();
      expect(sSpec.game.players[pid].enemy).toBeUndefined();
    }
    expect(sSpec.game.morningDraft.cards).toBeUndefined();

    // Active morning drafter picks a card via HTTP/WS
    const activeId = s0.game.morningDraft.activePlayerId as string;
    const activeSeat = Number(activeId);
    const activeViewRes = await fetch(`${srv.http}/api/${matchID}/view`, {
      headers: { Authorization: `Bearer ${keys[activeSeat]}` },
    });
    const activePayload = (await activeViewRes.json()) as WsPayload;
    const firstCardId = activePayload.game.morningDraft.cards[0].id as string;

    const moveRes = await fetch(`${srv.http}/api/${matchID}/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keys[activeSeat]}`,
      },
      body: JSON.stringify({
        revision: activePayload.revision,
        action: { type: 'morning_pick', cardId: firstCardId },
      }),
    });
    expect(moveRes.status).toBe(200);
    const afterMove0 = await p0.next();
    await p1.next();
    await spec.next();
    expect(afterMove0.canUndo).toBe(true);

    // Undo works via WebSocket!
    p0.ws.send(JSON.stringify({ type: 'undo', revision: afterMove0.revision }));
    const afterUndo0 = await p0.next();
    await p1.next();
    await spec.next();
    expect(afterUndo0.game.morningDraft.activePlayerId).toBe(activeId);
    expect(afterUndo0.canUndo).toBe(false);

    // Disconnect & restart server -> match survives on disk!
    p0.ws.close();
    p1.ws.close();
    spec.ws.close();
    await handle!.close();
    handle = null;

    const srv2 = await startServer(tmpDir);
    const reconnected = await connectWs(`${srv2.ws}/ws?match=${matchID}&key=${keys[0]}`);
    const reconState = await reconnected.next();
    expect(reconState.seat).toBe(0);
    expect(reconState.game.day).toBe(1);
    expect(reconState.game.players['0'].hand).toHaveLength(1);
    reconnected.ws.close();

    // Platform routes: 403 without secret, 200 with secret!
    const badLeave = await fetch(`${srv2.http}/platform/matches/${matchID}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: 'Анна' }),
    });
    expect(badLeave.status).toBe(403);

    const goodLeave = await fetch(`${srv2.http}/platform/matches/${matchID}/leave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-platform-secret': srv2.secret,
      },
      body: JSON.stringify({ playerName: 'анна' }), // case-insensitive!
    });
    expect(goodLeave.status).toBe(200);
    expect(await goodLeave.json()).toEqual({ left: 1 });

    const meta = await (await fetch(`${srv2.http}/games/${GAME_ID}/${matchID}`)).json();
    expect(meta.players[0].name).toBeUndefined();
    expect(meta.players[1].name).toBe('Борис');
    expect(meta.gameover).toBeNull();

    const badDel = await fetch(`${srv2.http}/platform/matches/${matchID}`, { method: 'DELETE' });
    expect(badDel.status).toBe(403);

    const goodDel = await fetch(`${srv2.http}/platform/matches/${matchID}`, {
      method: 'DELETE',
      headers: { 'x-platform-secret': srv2.secret },
    });
    expect(goodDel.status).toBe(200);

    const gone = await fetch(`${srv2.http}/games/${GAME_ID}/${matchID}`);
    expect(gone.status).toBe(404);
  });
});
