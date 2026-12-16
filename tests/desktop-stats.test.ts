import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';
import { GameStage } from '../src/server/core/gameManager';

const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
const server = resolve('src/server/local.ts');
const duel = { players: [{ name: 'Guest' }, { module: 'Maolla' }] };
const empty = {
  playerName: '',
  handsWon: 0,
  handsLost: 0,
  handsTied: 0,
  matchesWon: 0,
  matchesLost: 0,
};
let root: string;
let slot: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'poker-stats-'));
  slot = join(root, 'local_saves', 'poker_save.json');
});

afterEach(() => {
  if (dirname(resolve(root)) === resolve(tmpdir()) && basename(root).startsWith('poker-stats-')) {
    rmSync(root, { recursive: true, force: true });
  }
});

// Match the native launcher's private data directory, stdout port and stdin shutdown.
async function runGame(check: (origin: string) => Promise<void>, standalone = true) {
  let port = 0;
  if (!standalone) {
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const address = probe.address();
    probe.close();
    if (!address || typeof address === 'string') throw new Error('Missing test port');
    port = address.port;
  }
  const child = spawn(process.execPath, ['--import', loader, server], {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      POKER_LOG_FILE: join(root, 'test.log'),
      POKER_STANDALONE: standalone ? '1' : '0',
      POKER_PACKED: '0',
      POKER_BOT_TRIAL: standalone ? '0' : '1',
      LOCAL_PORT: String(port),
    },
  });
  const stopped = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  let errors = '';
  child.stderr.on('data', (chunk) => {
    errors += chunk;
  });
  try {
    const { value } = await lines[Symbol.asyncIterator]().next();
    if (!value) throw new Error(errors || 'No startup address');
    const origin = 'http://127.0.0.1:' + (standalone ? Number(value) : port);
    await check(origin);
  } finally {
    lines.close();
    if (standalone) child.stdin.end();
    else child.kill();
    const [code] = await stopped;
    if (standalone) expect(code, errors).toBe(0);
  }
}

async function post(origin: string, path: string, body: unknown = {}) {
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(response.status, path).toBe(200);
  return response.json();
}

async function stats(origin: string) {
  const response = await fetch(origin + '/desktop/stats');
  expect(response.status).toBe(200);
  return response.json();
}

test('desktop quit preserves name, settled hands and the separate manual slot across launches', async () => {
  const expected = { ...empty, playerName: 'Billy Bones', handsLost: 1 };
  await runGame(async (origin) => {
    expect(await stats(origin)).toEqual(empty);
    const { id } = await post(origin, '/games', duel);
    await post(origin, '/games/' + id + '/mode', { mode: 'start_round' });
    await post(origin, '/save', { gameId: id });
    const saved = readFileSync(slot, 'utf8');
    expect(await stats(origin)).toEqual(empty);
    await post(origin, '/games/' + id + '/action', { action: 'fold' });
    await post(origin, '/desktop/stats', { playerName: expected.playerName, handsWon: 77 });
    expect(readFileSync(slot, 'utf8')).toBe(saved);
    expect(await stats(origin)).toEqual(expected);
  });
  await runGame(async (origin) => {
    expect(await stats(origin)).toEqual(expected);
    const { id } = await post(origin, '/load');
    const key = '/games/' + id;
    await post(origin, key + '/action', { action: 'fold' });
    expect(await stats(origin)).toEqual(expected);
    await post(origin, key + '/mode', { mode: 'start_round' });
    await post(origin, key + '/action', { action: 'fold' });
    expect(await stats(origin)).toEqual({ ...expected, handsLost: 2 });
  });
}, 15000);

// Set up one last check. The actual action still settles the pot and records the result.
async function showdown(origin: string, outcome: 'tie' | 'win' | 'loss') {
  const { id } = await post(origin, '/games', outcome === 'loss' ? { table: 'Neumono' } : duel);
  await post(origin, '/games/' + id + '/mode', { mode: 'start_round' });
  await post(origin, '/save', { gameId: id });
  const record = JSON.parse(readFileSync(slot, 'utf8'));
  const game = deserializeGame(record.payload);
  game.gameStage = GameStage.BET_AND_CALL;
  game.currentlyOn = game.playerVar;
  game.out = [];
  game.numStayed = game.characters.length - 1;
  game.pot = game.ante * game.characters.length;
  game.toPot = 0;
  game.deck = new Deck();
  const winner = outcome === 'loss' ? 1 : 0;
  for (const [seat, { AI }] of game.characters.entries()) {
    const high = seat === winner || outcome === 'tie' ? 14 : 9;
    const suit = ['spades', 'hearts', 'clubs'][seat];
    AI.cards.cards = game.deck.deck.filter(
      (c) => c.suit === suit && c.value <= high && c.value > high - 5
    );
    game.deck.deck = game.deck.deck.filter((c) => !AI.cards.cards.includes(c));
    AI.callOwed = 0;
    AI.totalBet = game.ante;
    AI.money = game.setMoney - game.ante;
    AI.folded = false;
  }
  if (outcome !== 'tie') {
    const { AI, maxTries } = game.characters[1 - winner]!;
    const credit = AI.getWardrobeMaxDebt(100, maxTries);
    game.characters[winner]!.AI.money += AI.money + credit;
    AI.money = -credit;
    AI.checkDebt();
    AI.onTry = maxTries;
  }
  writeFileSync(slot, JSON.stringify({ ...record, payload: serializeGame(game) }));
  await post(origin, '/load');
  return (await post(origin, '/games/' + id + '/action', { action: 'stay' })).state;
}

test('splits, final duel wins and three-seat human eliminations are counted once', async () => {
  const result = {
    ...empty,
    handsTied: 1,
    handsWon: 1,
    handsLost: 1,
    matchesWon: 1,
    matchesLost: 1,
  };
  await runGame(async (origin) => {
    expect(await showdown(origin, 'tie')).toMatchObject({ gameStage: 'end_round' });
    expect(await stats(origin)).toEqual({ ...empty, handsTied: 1 });
    expect(await showdown(origin, 'win')).toMatchObject({
      gameStage: 'game_over',
      winnerName: 'Guest',
    });
    expect(await showdown(origin, 'loss')).toMatchObject({
      gameStage: 'game_over',
      winnerName: '',
    });
    expect(await stats(origin)).toEqual(result);
  });
  await runGame(async (origin) => {
    expect(await stats(origin)).toEqual(result);
    const { id } = await post(origin, '/load');
    await post(origin, '/games/' + id + '/action', { action: 'stay' });
    expect(await stats(origin)).toEqual(result);
  });
}, 15000);

test('browser play cannot read or change local desktop standings', async () => {
  await runGame(async (origin) => {
    const path = origin + '/desktop/stats';
    expect((await fetch(path)).status).toBe(404);
    expect(
      (
        await fetch(path, {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: '{}',
        })
      ).status
    ).toBe(404);
  }, false);
}, 15000);
