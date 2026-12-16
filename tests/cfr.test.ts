import { expect, test, afterEach, vi } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { newBettingHistory, type BettingRead } from '../src/server/core/bettingHistory';
import {
  bucketCount,
  decide,
  effectiveStrategy,
  handBucket,
  type Policy,
  type Strategy,
} from '../src/server/core/botStrategy';
import policies from '../src/server/core/cfr-policy.json';
import { Character } from '../src/server/core/StandardCharacter';
import { sampleDeals } from '../tools/strategy/deals';
import { bettingGame } from '../tools/strategy/solver';

afterEach(() => vi.restoreAllMocks());

test('best responses respect the hidden deal and regret minimization reduces exploitability', () => {
  // Both outcomes are equally likely but indistinguishable at every decision.
  // Versus uniform play the first seat can check-raise for (1/2+3/4)/3.
  // The other seat gets (1/6+1/2+3/4)/3, giving a joint gain of 8/9.
  const rows = [0, 1].map((winner) => ({
    buckets: [0, 0],
    probability: 0.5,
    shares: Float64Array.of(0, 0, 1, 0, 0, 1, 1 - winner, winner),
  }));
  const game = bettingGame(rows);
  expect(game.nashConv()).toBeCloseTo(8 / 9, 10);
  const trained = game.train(120);
  expect(game.nashConv(trained)).toBeLessThan(0.002);
  expect(game.train(120)).toEqual(trained);
  expect(game.nashConv()).toBeCloseTo(8 / 9, 10);
});

const models: Record<string, Policy> = policies;
test.each([2, 3] as const)(
  'published %i-seat policies work on unseen deals and conserve split pots',
  (seats) => {
    const hands = sampleDeals(seats, 8000, 917304 + seats);
    for (const stage of ['before', 'after']) {
      const model = models[seats + '-' + stage]!;
      const deals = stage === 'before' ? hands.before : hands.after;
      expect(deals.reduce((total, d) => total + d.probability, 0)).toBeCloseTo(1, 10);
      let payoutError = 0;
      for (const deal of deals)
        for (let mask = 1; mask < 1 << seats; mask++) {
          let sum = 0;
          for (let seat = 0; seat < seats; seat++) {
            const share = deal.shares[mask * seats + seat]!;
            if (mask & (1 << seat)) sum += share;
            else if (share) throw new Error('Folded seat won');
          }
          payoutError = Math.max(payoutError, Math.abs(sum - 1));
        }
      expect(payoutError).toBeLessThan(1e-10);
      const game = bettingGame(deals);
      expect(game.nashConv(model)).toBeGreaterThanOrEqual(0);
      expect(game.nashConv(model)).toBeLessThan(0.05);
      expect(game.nashConv(model)).toBeLessThan(game.nashConv() * 0.1);
      for (const { actions, weights } of Object.values(model)) {
        const step = actions.length;
        expect(weights).toHaveLength(step * bucketCount);
        expect(weights.every((w) => Number.isInteger(w) && w >= 0)).toBe(true);
        for (let i = 0; i < weights.length; i += step)
          expect(weights.slice(i, i + step).reduce((a, b) => a + b, 0)).toBe(1000000);
      }
    }
  }
);

const pack = new Deck().deck;
const judge = new Character();
const evaluate = judge.checkHand.bind(judge);
const hand = (codes: string) =>
  codes
    .split(' ')
    .map(
      (code) =>
        pack.find((card) => '23456789TJQKA'.charAt(card.value - 2) + card.suit[0]! === code)!
    );
const nine = hand('9d 7h 5s 4c 2s');
const royal = hand('Th Jh Qh Kh Ah');
const first: BettingRead = {
  seats: 2,
  history: '',
  humanActive: true,
  human: newBettingHistory(2).human,
  alternate: false,
};
const heavy = {
  ...first,
  human: { free: 12, opens: 10, facing: 12, raises: 8, folds: 1, sizeTotal: 17 },
};
const tight = {
  ...first,
  human: { free: 12, opens: 2, facing: 12, raises: 1, folds: 9, sizeTotal: 1 },
};
const sticky = {
  ...first,
  human: { free: 12, opens: 3, facing: 12, raises: 0, folds: 1, sizeTotal: 1.5 },
};
const spot = {
  cards: nine,
  read: first,
  strategy: 'cfr',
  canDraw: false,
  pot: 40,
  call: 0,
  maxRaise: 180,
  rivals: 1,
  cash: 180,
  brashness: 0,
  bluff: 0,
  skill: 'regular',
} as const;

test('a neutral character samples the learned action at each probability boundary', () => {
  const rng = vi.spyOn(Math, 'random');
  for (const seats of [2, 3])
    for (const canDraw of [true, false]) {
      const policy = models[seats + '-' + (canDraw ? 'before' : 'after')]!;
      for (const [history, { actions, weights }] of Object.entries(policy)) {
        const call = actions.includes('f') ? 20 : 0;
        const read = { ...first, seats, history };
        const rivals = seats - 1 - (history.match(/f/g)?.length ?? 0);
        for (const cards of [nine, hand('3s 3h 2c 7d 8c'), hand('Ac Ah 3s 2c 6d')]) {
          const offset = handBucket(cards, evaluate(cards), canDraw) * actions.length;
          let roll = 0;
          Array.from(actions).forEach((a, i) => {
            const weight = weights[offset + i]!;
            if (!weight) return;
            rng.mockReturnValue((roll + weight / 2) / 1000000);
            roll += weight;
            const result = decide({ ...spot, read, canDraw, rivals, cards, call }, evaluate);
            if (a === 'f') expect(result.action).toBe('fold');
            else if (a === 'x') expect(result.action).toBe('stay');
            else if (a === 'c') expect(result.action).toBe('call');
            else
              expect(result).toEqual({
                action: 'bet',
                amount: (40 + call) * (a === 'p' ? 1 : 0.5),
              });
          });
        }
      }
    }
});

test('off-tree and short-history fallbacks respect the actual price and human participation', () => {
  for (const history of ['?', 'brr', 'px', 'xxxx', 'xxb'])
    expect(effectiveStrategy('cfr', { ...first, history }, 60, 20)).toBe('equity');
  for (const call of [1, 160])
    expect(effectiveStrategy('cfr', { ...first, history: 'p' }, 40 + call, call)).toBe('equity');
  for (const tactic of ['mirror', 'counter'] as const) {
    expect(effectiveStrategy(tactic, first, 40, 0)).toBe('equity');
    expect(effectiveStrategy(tactic, { ...heavy, humanActive: false }, 40, 0)).toBe('equity');
    expect(effectiveStrategy(tactic, heavy, 40, 0)).toBe(tactic);
  }
  const rng = vi.spyOn(Math, 'random');
  for (const roll of [0, 0.1, 0.7, 0.999999]) {
    rng.mockReturnValue(roll);
    for (const maxRaise of [0, 3, 7]) {
      const result = decide(
        { ...spot, read: { ...first, history: 'b' }, call: 15, cards: royal, maxRaise },
        evaluate
      );
      if (result.action === 'bet') expect(result.amount).toBe(7);
      else expect(result.action).toBe('call');
    }
  }
});

test('a hand uses the selected tactic, independent of the other strategy and dialogue', () => {
  const ai = new Character();
  ai.cards.cards = nine;
  ai.strategy = 'cfr';
  ai.alternateStrategy = 'mirror';
  ai.money = 180;
  // No betting read, so the mirror hand uses the same policy as equity.
  const play = (alternate: boolean, seed: number) => {
    vi.spyOn(Math, 'random').mockReturnValue(seed);
    return ai.processResponse(40, 'bet_and_call', '$', 200, 200, 0, 2, 0, 0, {
      ...first,
      alternate,
    }).assoc_action[0];
  };
  const rolls = [0.1, 0.3, 0.5, 0.7, 0.9];
  const cfr = rolls.map((i) => play(false, i));
  const mirror = rolls.map((i) => play(true, i));
  expect(cfr).not.toEqual(mirror);
  ai.strategy = 'equity';
  expect(rolls.map((i) => play(false, i))).toEqual(mirror);
});

test('Mirror tracks opening and sizing, Counter bluffs frequent folders and catches aggression', () => {
  const rng = vi.spyOn(Math, 'random');
  function series(strategy: Strategy, read: BettingRead, cards = nine, call = 0, maxRaise = 180) {
    let seed = 701,
      bets = 0,
      chips = 0,
      calls = 0;
    rng.mockImplementation(() => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < 80; i++) {
      const move = decide(
        { ...spot, strategy, cards, read, call, maxRaise, pot: 40 + call, skill: 'casual' },
        evaluate
      );
      if (move.action === 'bet') {
        bets++;
        chips += move.amount;
      }
      if (move.action === 'call') calls++;
    }
    return { bets, size: chips / Math.max(1, bets), calls };
  }
  expect(series('mirror', heavy).bets).toBeGreaterThan(series('mirror', tight).bets + 12);
  expect(series('mirror', heavy, royal).size).toBeGreaterThan(
    series('mirror', tight, royal).size + 3
  );
  expect(series('counter', tight).bets).toBeGreaterThan(series('counter', sticky).bets + 12);
  const pair = hand('3s 3d 2c 9h 5c');
  expect(series('counter', heavy, pair, 25, 0).calls).toBeGreaterThan(
    series('counter', tight, pair, 25, 0).calls
  );
  expect(series('equity', heavy)).toEqual(series('equity', tight));
  expect(series('cfr', heavy)).toEqual(series('cfr', tight));
});
