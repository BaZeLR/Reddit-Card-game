import { once } from 'node:events';
import type { Server } from 'node:http';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { GameStage } from '../src/server/core/gameManager';
import type { createGame } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

const { apps, db, boards, context, redis } = vi.hoisted(() => {
  const db = new Map<string, string>();
  const boards = new Map<string, Map<string, number>>();
  const context = {
    postId: 'post',
    userId: null as string | null,
    username: null as string | null,
  };
  const redis = {
    get: async (key: string) => db.get(key),
    set: vi.fn(async (key: string, value: string) => {
      db.set(key, value);
      return 'OK';
    }),
    async watch(...keys: string[]) {
      const before = keys.map((key) => db.get(key));
      const pending: Array<() => void> = [];
      return {
        async multi() {},
        async set(key: string, value: string) {
          pending.push(() => db.set(key, value));
        },
        async zAdd(key: string, { member, score }: { member: string; score: number }) {
          pending.push(() => {
            if (!boards.has(key)) boards.set(key, new Map());
            boards.get(key)!.set(member, score);
          });
        },
        async zRem(key: string, members: string[]) {
          pending.push(() => members.forEach((member) => boards.get(key)?.delete(member)));
        },
        async exec() {
          if (keys.some((key, i) => db.get(key) !== before[i])) return [];
          return pending.map((write) => {
            write();
            return 'OK';
          });
        },
        async discard() {
          pending.length = 0;
        },
      };
    },
    async zRange(
      key: string,
      start: number,
      stop: number,
      options: { by: string; reverse: boolean }
    ) {
      const entries = Array.from(boards.get(key) ?? [], ([member, score]) => ({ member, score }));
      entries.sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
      if (options.reverse) entries.reverse();
      return entries.slice(start, stop === -1 ? undefined : stop + 1);
    },
  };
  return { apps: [] as Express[], db, boards, context, redis };
});

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));
vi.mock('@devvit/web/server', () => ({
  context,
  redis,
  createServer(app: Express) {
    apps.push(app);
    return { on: vi.fn(), listen: vi.fn() };
  },
}));

const servers: Server[] = [];
const urls: string[] = [];
beforeAll(async () => {
  // Two independent Devvit workers, sharing only the Redis records.
  for (let i = 0; i < 2; i++) {
    vi.resetModules();
    await import('../src/server/index');
    const server = apps[i]!.listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing port');
    urls.push('http://127.0.0.1:' + address.port + '/api');
  }
});

afterAll(() => {
  for (const server of servers) server.close();
});

beforeEach(() => {
  db.clear();
  boards.clear();
  context.userId = 'player';
  context.username = 'CardFan';
});

function post(worker: number, path: string, data: unknown) {
  return fetch(urls[worker] + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('a second worker sees each deal, action and manual restore', async () => {
  const { id } = await (await post(0, '/games', { table: 'Neumono' })).json();
  const game = '/games/' + id;
  const round = await (await post(1, game + '/mode', { mode: 'start_round' })).json();
  expect(round.state.characters).toHaveLength(3);
  expect(await (await fetch(urls[0] + game)).json()).toEqual(round);
  expect((await post(0, '/save', { gameId: id })).ok).toBe(true);
  expect(db.has('poker_save:post:player')).toBe(true);
  const folded = await (await post(1, game + '/action', { action: 'fold' })).json();
  expect(folded.state.gameStage).toBe('end_round');
  expect(await (await fetch(urls[0] + game)).json()).toEqual(folded);
  expect(await (await post(0, '/load', {})).json()).toEqual({ status: 'ok', ...round });
  expect(await (await fetch(urls[1] + game)).json()).toEqual(round);
});

test('a failed Redis write cannot advance the hand on one worker', async () => {
  const table = { players: [{ name: 'Player' }, { module: 'Maolla' }] };
  const original = await (await post(0, '/games', table)).json();
  const game = '/games/' + original.id;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    redis.set.mockRejectedValueOnce(new Error('Redis unavailable'));
    const response = await post(0, game + '/mode', { mode: 'start_round' });
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ status: 'error' });
    expect(await (await fetch(urls[0] + game)).json()).toEqual(original);
    expect(await (await fetch(urls[1] + game)).json()).toEqual(original);
  } finally {
    log.mockRestore();
  }
});

function duel(id: string) {
  return { players: [{ name: 'Player' }, { module: id }], settings: {} };
}

// Keep the actual registered seats and the server's ownership metadata. Deal fixed
// straight flushes with one check left before showdown, then use the real action route.
async function lastCheck(
  table: string | Parameters<typeof createGame>[0],
  result: 'win' | 'loss' | 'hand' = 'win'
) {
  const body = typeof table !== 'string' ? table : table === 'Neumono' ? { table } : duel(table);
  const { id } = await (await post(0, '/games', body)).json();
  const key = 'poker_game:' + id;
  const record = JSON.parse(db.get(key)!);
  const game = deserializeGame(record);
  game.gameStage = GameStage.BET_AND_CALL;
  game.currentlyOn = game.playerVar;
  game.numStayed = game.characters.length - 1;
  game.pot = game.ante * game.characters.length;
  game.deck = new Deck();
  const winner = result === 'loss' ? 1 : game.playerVar;
  const suits = ['diamonds', 'spades', 'hearts'];
  for (const [seat, { AI, maxTries }] of game.characters.entries()) {
    const high = seat === winner ? 14 : 8 + seat;
    AI.cards.cards = game.deck.deck.filter(
      (c) => c.suit === suits[seat] && c.value > high - 5 && c.value <= high
    );
    game.deck.deck = game.deck.deck.filter((c) => !AI.cards.cards.includes(c));
    AI.totalBet = game.ante;
    AI.money -= game.ante;
    const eliminated =
      result === 'win' ? seat !== winner : result === 'loss' && seat === game.playerVar;
    if (eliminated) {
      const credit = AI.getWardrobeMaxDebt(100, maxTries);
      game.characters[winner]!.AI.money += AI.money + credit;
      AI.money = -credit;
      AI.checkDebt();
      AI.onTry = maxTries;
    }
  }
  db.set(key, JSON.stringify({ ...record, ...serializeGame(game) }));
  return id as string;
}

async function settle(id: string, worker = 1) {
  const response = await post(worker, '/games/' + id + '/action', { action: 'stay' });
  expect(response.status).toBe(200);
  return (await response.json()).state;
}

async function hall() {
  const response = await fetch(urls[0] + '/hall');
  expect(response.status).toBe(200);
  return response.json();
}

test('only completed wins count, once per canonical table across saves and rematches', async () => {
  expect(await settle(await lastCheck('Maolla', 'hand'))).toMatchObject({
    gameStage: 'end_round',
    handWinners: ['Player'],
  });
  expect(await settle(await lastCheck('Neumono', 'loss'))).toMatchObject({
    gameStage: 'game_over',
    winnerName: '',
  });
  expect((await hall()).me.beaten).toEqual([]);

  const id = await lastCheck('AliceTwo');
  expect((await post(0, '/save', { gameId: id })).ok).toBe(true);
  expect(await settle(id)).toMatchObject({ gameStage: 'game_over', winnerName: 'Player' });
  const first = await hall();
  expect(first.me).toEqual({ name: 'CardFan', beaten: ['AliceTwo'], listed: false });
  expect(first.tables).toContainEqual({ id: 'AliceTwo', name: 'Alice Two' });
  expect(first.leaders).toEqual([]);
  const listing = await post(0, '/hall', { listed: true });
  expect((await listing.json()).leaders).toEqual([
    { name: 'CardFan', rank: 1, score: 1, me: true },
  ]);

  expect((await (await post(1, '/load', {})).json()).id).toBe(id);
  await settle(id);
  await settle(await lastCheck('AliceTwo'));
  expect((await hall()).leaders[0].score).toBe(1);
  expect(await settle(await lastCheck('Neumono'))).toMatchObject({
    gameStage: 'game_over',
    winnerName: 'Polo',
  });
  const both = await hall();
  expect(both.me.beaten.sort()).toEqual(['AliceTwo', 'Neumono']);
  expect(both.leaders[0].score).toBe(2);
  expect((await post(1, '/hall', { listed: false })).ok).toBe(true);
  const hidden = await hall();
  expect(hidden.leaders).toEqual([]);
  expect(hidden.me.listed).toBe(false);
  expect(hidden.me.beaten.sort()).toEqual(['AliceTwo', 'Neumono']);
});

test('guests can read the board but cannot enroll or collect scores', async () => {
  await settle(await lastCheck('Janet'));
  expect((await post(0, '/hall', { listed: true })).ok).toBe(true);
  context.userId = context.username = null;
  const guest = await hall();
  expect(guest.me).toBeNull();
  expect(guest.leaders).toEqual([{ name: 'CardFan', rank: 1, score: 1, me: false }]);
  expect((await post(1, '/hall', { listed: true })).ok).toBe(false);
  expect(await settle(await lastCheck('Maolla'))).toMatchObject({ gameStage: 'game_over' });
  expect(await hall()).toEqual(guest);
});

test('the client cannot nominate a different account, score or defeated tables', async () => {
  await settle(await lastCheck('Maolla'));
  const forged = await post(1, '/hall', {
    listed: true,
    name: 'Other',
    beaten: ['Janet', 'Neumono'],
    score: 999,
  });
  expect(forged.status).toBe(400);
  const view = await hall();
  expect(view.me).toEqual({ name: 'CardFan', beaten: ['Maolla'], listed: false });
  expect(view.leaders).toEqual([]);
});

test('nonstandard settings, switched seats and unofficial opponents do not count', async () => {
  const valid = duel('Maolla');
  for (const request of [
    { ...valid, settings: { startMoney: 50 } },
    { ...valid, settings: { maxBet: 20 } },
    { ...valid, settings: { betCap: 25 } },
    { ...valid, settings: { ante: 10 } },
    { ...valid, rules: 1 },
    { ...valid, playerVar: 1 },
    { players: [{ name: 'Player' }, { name: 'Maolla', module: 'Standard' }] },
  ]) {
    const state = await settle(await lastCheck(request));
    expect(state.gameStage).toBe('game_over');
    expect(state.winnerName).toBe(state.characters[request.playerVar ?? 0].name);
    expect((await hall()).me.beaten).toEqual([]);
  }
});

test('a win retries after another worker wins a different table and withdraws the listing', async () => {
  await settle(await lastCheck('Janet'));
  expect((await post(0, '/hall', { listed: true })).ok).toBe(true);
  const first = await lastCheck('Maolla');
  const second = await lastCheck('Neumono');
  // Commit both concurrent requests after the first worker reads the old profile,
  // before its EXEC checks whether that profile has changed.
  const watch = redis.watch;
  const watched = vi.spyOn(redis, 'watch').mockImplementationOnce(async (...keys) => {
    const tx = await watch(...keys);
    return {
      ...tx,
      async exec() {
        expect((await settle(second, 0)).gameStage).toBe('game_over');
        expect((await post(0, '/hall', { listed: false })).ok).toBe(true);
        return tx.exec();
      },
    };
  });
  try {
    expect((await settle(first)).gameStage).toBe('game_over');
    expect(watched).toHaveBeenCalledTimes(4);
  } finally {
    watched.mockRestore();
  }
  const view = await hall();
  expect(view.me.beaten.sort()).toEqual(['Janet', 'Maolla', 'Neumono']);
  expect(view.me.listed).toBe(false);
  expect(view.leaders).toEqual([]);
  for (const id of [first, second]) {
    expect((await (await fetch(urls[0] + '/games/' + id)).json()).state.gameStage).toBe(
      'game_over'
    );
  }
});

test('the live match belongs to its Reddit user id, independent of display name', async () => {
  const id = await lastCheck('Maolla');
  const game = '/games/' + id;
  const before = db.get('poker_game:' + id);
  context.userId = 'someoneElse';
  for (const response of [
    await fetch(urls[1] + game),
    await post(1, game + '/action', { action: 'stay' }),
    await post(1, '/save', { gameId: id }),
  ]) {
    expect([403, 404]).toContain(response.status);
  }
  expect(db.get('poker_game:' + id)).toBe(before);
  expect(db.has('poker_save:post:someoneElse')).toBe(false);
  expect((await hall()).me.beaten).toEqual([]);
});

test('the top ten share equal ranks for equal scores', async () => {
  for (let i = 0; i < 11; i++) {
    context.userId = 'id' + i;
    context.username = 'Guest' + i;
    await settle(await lastCheck('Maolla'));
    if (i < 2) await settle(await lastCheck('Janet'));
    expect((await post(1, '/hall', { listed: true })).ok).toBe(true);
  }
  const { leaders } = await hall();
  expect(leaders).toHaveLength(10);
  expect(
    leaders
      .slice(0, 2)
      .map((row: { name: string }) => row.name)
      .sort()
  ).toEqual(['Guest0', 'Guest1']);
  for (const [i, leader] of leaders.entries()) {
    expect(leader.score).toBe(i < 2 ? 2 : 1);
    expect(leader.rank).toBe(i < 2 ? 1 : 3);
    expect(leader.me).toBe(leader.name === context.username);
  }
});
