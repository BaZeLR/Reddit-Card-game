import { Deck } from '../../src/server/core/basicUtils';
import { Character } from '../../src/server/core/StandardCharacter';
import { bucketCount, discards, handBucket, score } from '../../src/server/core/botStrategy';

// Each row is one tuple of private buckets. Keep the conditional payouts for
// every surviving subset so a folded player's strong hand never wins the pot.
export type Deal = { buckets: number[]; probability: number; shares: Float64Array };

export function sampleDeals(seats: 2 | 3, count: number, seed: number) {
  const deck = new Deck().deck;
  const judge = new Character();
  const orders =
    seats === 2
      ? [
          [0, 1],
          [1, 0],
        ]
      : [
          [0, 1, 2],
          [0, 2, 1],
          [1, 0, 2],
          [1, 2, 0],
          [2, 0, 1],
          [2, 1, 0],
        ];
  const before = new Map<number, Deal>();
  const after = new Map<number, Deal>();
  const rows = seats * (1 << seats);
  function record(table: Map<number, Deal>, buckets: number[], payout: Float64Array) {
    const key = buckets.reduce((sum, b) => sum * bucketCount + b, 0);
    let row = table.get(key);
    if (!row) {
      row = { buckets, probability: 0, shares: new Float64Array(rows) };
      table.set(key, row);
    }
    row.probability++;
    for (let j = 0; j < rows; j++) row.shares[j]! += payout[j]!;
  }

  let left = 52;
  function draw() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const i = Math.floor((seed * left) / 2 ** 32);
    const card = deck[i]!;
    deck[i] = deck[--left]!;
    deck[left] = card;
    return card;
  }

  const payout = new Float64Array(rows);
  for (let sample = 0; sample < count; sample++) {
    left = deck.length;
    const hands = Array.from({ length: seats }, () => [draw(), draw(), draw(), draw(), draw()]);
    const pre: number[] = [],
      post: number[] = [],
      final: number[] = [];
    for (const hand of hands) {
      const initial = judge.checkHand(hand);
      pre.push(handBucket(hand, initial, true));
      const change = discards(hand, initial);
      for (const i of change) hand[i] = draw();
      const result = change.length ? judge.checkHand(hand) : initial;
      post.push(handBucket(hand, result, false));
      final.push(score(result));
    }
    // Remove sampling noise between seats by assigning each deal all ways.
    for (const order of orders) {
      payout.fill(0);
      for (let mask = 1; mask < 1 << seats; mask++) {
        let best = -1,
          winners = 0;
        for (let s = 0; s < seats; s++)
          if (mask & (1 << s)) {
            const strength = final[order[s]!]!;
            if (strength > best) {
              best = strength;
              winners = 1;
            } else if (strength === best) winners++;
          }
        for (let s = 0; s < seats; s++) {
          if (mask & (1 << s) && final[order[s]!] === best) payout[mask * seats + s] = 1 / winners;
        }
      }
      record(
        before,
        order.map((i) => pre[i]!),
        payout
      );
      record(
        after,
        order.map((i) => post[i]!),
        payout
      );
    }
  }
  function finish(table: Map<number, Deal>) {
    for (const row of table.values()) {
      for (let j = 0; j < rows; j++) row.shares[j]! /= row.probability;
      row.probability /= count * orders.length;
    }
    return [...table.values()];
  }
  return { before: finish(before), after: finish(after) };
}
