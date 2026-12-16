import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  newBettingHistory,
  observeAction,
  type BettingRead,
} from '../src/server/core/bettingHistory';
import type { GameManager } from '../src/server/core/gameManager';
import { createGame } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const empty = { free: 0, opens: 0, facing: 0, raises: 0, folds: 0, sizeTotal: 0 };

// Script only choices. Cards, action validation, public state, saves and settlement are real.
function capture(game: GameManager, bets: Record<number, number> = {}) {
  const seen: BettingRead[] = [];
  game.characters.forEach(({ AI }, seat) => {
    if (seat === game.playerVar) return;
    vi.spyOn(AI, 'processResponse').mockImplementation((...args) => {
      seen.push(args[9]!);
      const amount = bets[seat];
      if (amount) {
        delete bets[seat];
        return AI.handleMsg('bet', [amount, game.currency], [], { betAmt: amount });
      }
      return AI.handleMsg(AI.callOwed ? 'call' : 'stay');
    });
    vi.spyOn(AI, 'processCards').mockReturnValue([]);
  });
  return seen;
}

test('each bot receives the public sequence and only its own strategy across saves and draws', () => {
  const game = createGame({ table: 'Neumono' });
  game.characters[0]!.AI.switchRate = 100;
  game.characters[1]!.AI.switchRate = 100;
  game.characters[2]!.AI.switchRate = 0;
  const first = capture(game, { 2: 10 });
  game.change_mode('start_round');
  expect(first).toEqual([
    { seats: 3, history: '', alternate: true, humanActive: true, human: empty },
    { seats: 3, history: 'x', alternate: false, humanActive: true, human: empty },
  ]);
  const snapshot = serializeGame(game);
  expect(snapshot.state.betting).toEqual({
    seats: 3,
    history: 'xb',
    alternate: [false, true, false],
    human: empty,
  });
  const restored = deserializeGame(JSON.parse(JSON.stringify(snapshot)));
  expect(restored.state()).toEqual(game.state());
  const seen = capture(restored);
  restored.poker_action('raise', 20);
  const raised = { ...empty, facing: 1, raises: 1, sizeTotal: 20 / (25 + 10) };
  expect(seen).toEqual([
    { seats: 3, history: 'xbr', alternate: true, humanActive: true, human: raised },
    { seats: 3, history: 'xbrc', alternate: false, humanActive: true, human: raised },
  ]);
  expect(restored.gameStage).toBe('change_cards');
  const midDraw = serializeGame(restored);
  const final = deserializeGame(midDraw);
  const after = capture(final);
  final.poker_action('change_cards', 0, [0, 2]);
  expect(after).toEqual([
    { seats: 3, history: '', alternate: true, humanActive: true, human: raised },
    { seats: 3, history: 'x', alternate: false, humanActive: true, human: raised },
  ]);
  const visible = final.state();
  expect(visible).not.toHaveProperty('betting');
  expect(JSON.stringify(visible)).not.toMatch(/"(history|alternate|humanActive|sizeTotal)":/);
  expect(visible.characters.slice(1).every((ai) => ai.cards.every((c) => c.value === 0))).toBe(
    true
  );
  final.poker_action('call'); // Nothing owed, so the actual action is a check.
  expect(final.betting.history).toBe('xxx');
  expect(final.betting.human).toEqual({ ...raised, free: 1 });
  expect(after[0]!.human).toEqual(raised);
  expect(midDraw.state.betting?.human).toEqual(raised);
  expect(midDraw.state.betting?.history).toBe('xbrcc');

  final.characters[1]!.AI.switchRate = 0;
  final.characters[2]!.AI.switchRate = 100;
  final.change_mode('start_round');
  expect(final.betting.alternate).toEqual([false, false, true]);
  expect(final.betting.human).toEqual({ ...raised, free: 1 });
  expect(createGame({ table: 'Neumono' }).betting.human).toEqual(empty);
});

test('folding leaves the opening count intact and both surviving bots see the human is out', () => {
  const game = createGame({ table: 'Neumono' });
  const seen = capture(game, { 2: 15 });
  game.change_mode('start_round');
  game.poker_action('fold');
  expect(
    seen.slice(2).map(({ history, seats, humanActive }) => [history, seats, humanActive])
  ).toEqual([
    ['xpf', 3, false],
    ['', 2, false],
    ['x', 2, false],
  ]);
  expect(seen[2]!.human).toEqual({ ...empty, facing: 1, folds: 1 });
  expect(game.gameStage).toBe('end_round');
});

test('only committed wagers and resolved actions count, even with the human in seat two', () => {
  const game = createGame({
    playerVar: 1,
    players: [{ module: 'Maolla' }, { name: 'Second seat' }],
    settings: { maxBet: 7, betCap: 200 },
  });
  const seen = capture(game, { 0: 4 });
  game.change_mode('start_round');
  expect(() => game.poker_action('raise', -10)).toThrow();
  expect(() => game.poker_action('showdown')).toThrow();
  expect(() => game.poker_action('change_cards', 0, [1])).toThrow();
  game.queue_message('Imaginary bet', 'bet', ['bet']);
  game.poker_action('drink', 0, [], 0);
  expect(game.betting).toMatchObject({ human: empty, history: '' });
  game.poker_action('raise', 999); // Opening increment capped at seven into ten.
  expect(seen[0]).toMatchObject({
    history: 'b',
    human: { ...empty, free: 1, opens: 1, sizeTotal: 0.7 },
  });
  expect(game.betting.history).toBe('br');
  game.poker_action('stay'); // Four owed, so this pays a call.
  expect(game.betting.history).toBe('brc');
  expect(game.betting.human).toEqual({ ...empty, free: 1, opens: 1, facing: 1, sizeTotal: 0.7 });
  expect(game.pot).toBe(32);
});

test('losing a seat outside the betting order invalidates only this street', () => {
  const game = createGame({ table: 'Neumono' });
  game.dealer = 2;
  const seen = capture(game);
  game.change_mode('start_round');
  const target = game.characters[1]!.AI;
  target.drinkPolicy = 'always';
  target.drinksTotal = target.consecutiveDrinks = 2;
  game.poker_action('drink', 0, [], 1);
  game.poker_action('stay');
  expect(seen[0]).toMatchObject({ history: '?', seats: 3 });
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  expect(seen[1]).toMatchObject({ history: 'x', seats: 2 });
});

test('saved streets without history stay unsupported until the next betting street', () => {
  const game = createGame({ players: [{ name: 'Player' }, { module: 'Maolla' }] });
  game.dealer = 1;
  game.change_mode('start_round');
  const legacy = serializeGame(game);
  delete legacy.state.betting;
  const loaded = deserializeGame(legacy);
  const seen = capture(loaded);
  loaded.poker_action('stay');
  loaded.poker_action('change_cards', 0, []);
  loaded.poker_action('stay');
  expect(seen.map((s) => s.history)).toEqual(['?', 'x']);
  expect(seen.map((s) => s.human.free)).toEqual([1, 2]);
});

test('the trace fails closed on overflow and observation weights stay bounded', () => {
  const read = newBettingHistory(2);
  observeAction(read, false, 'bet', 0, 15, 20);
  expect(read.history).toBe('b');
  for (let i = 0; i < 32; i++) observeAction(read, true, 'bet', 1, 100, 4);
  expect(read.history).toBe('?');
  expect(read.human).toEqual({ ...empty, facing: 32, raises: 32, sizeTotal: 64 });
  observeAction(read, true, 'fold', 1);
  expect(read.human).toEqual({ ...empty, facing: 17, raises: 16, folds: 1, sizeTotal: 32 });
  expect(read.history).toBe('?');
});
