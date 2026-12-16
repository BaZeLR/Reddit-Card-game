import { afterEach, expect, test, vi } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { decide, strategies, type Skill, type Strategy } from '../src/server/core/botStrategy';
import { Character } from '../src/server/core/StandardCharacter';

afterEach(() => vi.restoreAllMocks());

const deck = new Deck().deck;
const judge = new Character();
const evaluate = judge.checkHand.bind(judge);
const hand = (codes: string) =>
  codes
    .split(' ')
    .map(
      (code) =>
        deck.find((card) => '23456789TJQKA'.charAt(card.value - 2) + card.suit[0]! === code)!
    );
const nineHigh = hand('9d 7h 5s 4c 2s');
const lowPair = hand('3s 3h 2c 7d 8c');
const read = {
  seats: 2,
  history: '',
  humanActive: true,
  alternate: false,
  human: { free: 8, opens: 3, facing: 8, raises: 1, folds: 3, sizeTotal: 3 },
};
const spot = {
  cards: nineHigh,
  read,
  canDraw: false,
  pot: 40,
  call: 0,
  maxRaise: 180,
  rivals: 1,
  cash: 180,
  brashness: 0,
  bluff: 0,
  skill: 'casual',
} as const;

// Paired trials hold brashness and the first random draw fixed across all four
// levels. This isolates the drink effect from the manager's +2 brashness.
function counts(strategy: Strategy, facing: boolean, skill: Skill = 'casual') {
  const situation = {
    ...spot,
    strategy,
    skill,
    ...(facing && {
      cards: lowPair,
      pot: 60,
      call: 20,
      maxRaise: 0,
      read: { ...read, history: 'b' },
    }),
  };
  let seed = 0;
  vi.spyOn(Math, 'random').mockImplementation(
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  );
  return [0, 1, 2, 3].map((intoxication) => {
    let count = 0;
    for (let i = 0; i < 100; i++) {
      seed = i * 1234567;
      const move = decide({ ...situation, intoxication }, evaluate);
      if (move.action === (facing ? 'call' : 'bet')) count++;
    }
    return count;
  });
}

test.each(strategies)('%s takes more risks as drinks accumulate', (strategy) => {
  for (const facing of [false, true]) {
    const results = counts(strategy, facing);
    for (let i = 1; i < results.length; i++) expect(results[i]).toBeGreaterThan(results[i - 1]!);
  }
});

test('an expert is less likely to chase the same weak hand after a drink', () => {
  const casual = counts('cfr', true);
  const expert = counts('cfr', true, 'expert');
  expect(expert[0]).toBe(casual[0]);
  expect(expert[2]).toBeLessThan(casual[2]!);
});

test.each(strategies)(
  '%s respects checks, call prices and short raise caps after drinking',
  (strategy) => {
    const rng = vi.spyOn(Math, 'random');
    for (const call of [0, 20]) {
      for (const maxRaise of [0, 3, 7]) {
        for (const roll of [0, 0.5, 0.999999]) {
          rng.mockReturnValue(roll);
          const move = decide(
            {
              ...spot,
              strategy,
              read: { ...read, history: call ? 'b' : '' },
              pot: 40 + call,
              call,
              maxRaise,
              intoxication: 3,
            },
            evaluate
          );
          if (move.action === 'bet') {
            expect(maxRaise).toBe(7);
            expect(move.amount).toBe(7);
          } else if (call) expect(['fold', 'call']).toContain(move.action);
          else expect(move.action).toBe('stay');
        }
      }
    }
  }
);
