import { Deck, type Card } from './basicUtils';
import type { Character } from './StandardCharacter';
import type { BettingRead } from './bettingHistory';
import trained from './cfr-policy.json';

export type Skill = 'casual' | 'regular' | 'expert';
export const strategies = ['cfr', 'equity', 'mirror', 'counter'] as const;
export type Strategy = (typeof strategies)[number];
type Evaluate = Character['checkHand'];
type Value = ReturnType<Evaluate>;
type Decision = { action: 'fold' | 'stay' | 'call' } | { action: 'bet'; amount: number };

// Only the acting seat's hand and the public price of the decision cross this boundary.
type Situation = {
  cards: Card[];
  canDraw: boolean;
  pot: number;
  call: number;
  maxRaise: number;
  rivals: number;
  cash: number;
  brashness: number;
  bluff: number;
  skill: Skill;
  intoxication?: number;
  strategy: Strategy;
  read: BettingRead | undefined;
};

const fullPack = new Deck().deck;
// Rank bits 2..14, including the low ace in A-2-3-4-5.
const straights = [0b111100 | (1 << 14), ...Array.from({ length: 9 }, (_, i) => 31 << (i + 2))];

export function discards(cards: Card[], [, rank, , , kickers]: Value): number[] {
  if (cards.length !== 5 || rank > 10) return [];
  if (rank === 3 || rank === 7 || rank === 8 || rank === 9) {
    // Kicker positions returned by the evaluator refer to sorted cards. The draw
    // indices must refer to the actual hand, including after restoring a save.
    const keep = kickers.slice(0, rank === 8 ? 2 : 1);
    return cards.flatMap((card, i) => (keep.includes(card.value) ? [] : [i]));
  }
  if (rank !== 10) return [];

  let bestOuts = 0;
  let discard = -1;
  for (let skip = 0; skip < 5; skip++) {
    const four = cards.filter((_, i) => i !== skip);
    const flush = four.every((card) => card.suit === four[0]!.suit);
    const mask = four.reduce((bits, card) => bits | (1 << card.value), 0);
    const runs = straights.filter((run) => (run & mask) === mask).length;
    // A straight flush completion is also one of the nine flush outs.
    const outs = (flush ? 9 : 0) + runs * (flush ? 3 : 4);
    // On a tie keep the higher cards regardless of deal or save order.
    if (
      outs > bestOuts ||
      (outs > 0 && outs === bestOuts && cards[skip]!.value < cards[discard]!.value)
    ) {
      bestOuts = outs;
      discard = skip;
    }
  }
  if (discard !== -1) return [discard];
  return cards.flatMap((card, i) => (card.value < 11 ? [i] : []));
}

// Encode the engine's rank and ordered tie breakers. Every card value fits one base-15 digit.
export function score([, rank, , , kickers]: Value): number {
  let result = 11 - rank;
  for (let i = 0; i < 5; i++) result = result * 15 + (kickers[i] ?? 0);
  return result;
}

const samples = { casual: 24, regular: 64, expert: 128 };

// The trainer and the live table must see the same private information.
export const bucketCount = 8;
export function handBucket(cards: Card[], value: Value, canDraw: boolean): number {
  const [, rank, high] = value;
  if (rank === 10) {
    if (!canDraw) return high === 14 ? 1 : 0;
    return discards(cards, value).length === 1 ? 1 : 0;
  }
  if (rank === 9) return high <= 6 ? 2 : high <= 10 ? 3 : 4;
  if (rank === 8) return 5;
  if (rank === 7) return 6;
  return 7;
}

export type Policy = Record<string, { actions: string; weights: number[] }>;

function showdownShare(spot: Situation, evaluate: Evaluate): number {
  const { cards, canDraw, rivals, skill } = spot;
  const own = evaluate(cards);
  const change = canDraw ? discards(cards, own) : [];
  const held = score(own);
  const pool = fullPack.filter((c) => !cards.some((v) => v.value === c.value && v.suit === c.suit));

  // Simulate from a separate pack. Changing the sample budget consumes no extra
  // numbers from the game's random stream and never inspects the actual deck.
  let seed = Math.floor(Math.random() * 2 ** 32);
  let left = pool.length;
  function take(): Card {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const index = Math.floor((seed / 2 ** 32) * left);
    const card = pool[index]!;
    pool[index] = pool[--left]!;
    pool[left] = card;
    return card;
  }

  let share = 0;
  for (let trial = 0; trial < samples[skill]; trial++) {
    left = pool.length;
    let ourScore = held;
    if (change.length) {
      const drawn = cards.slice();
      for (const i of change) drawn[i] = take();
      ourScore = score(evaluate(drawn));
    }
    let tied = 1;
    for (let seat = 0; seat < rivals; seat++) {
      const other = [take(), take(), take(), take(), take()];
      const initial = evaluate(other);
      const replace = discards(other, initial);
      for (const i of replace) other[i] = take();
      const theirs = score(replace.length ? evaluate(other) : initial);
      if (theirs > ourScore) {
        tied = 0;
        break;
      }
      if (theirs === ourScore) tied++;
    }
    if (tied) share += 1 / tied;
  }
  return share / samples[skill];
}

const policies: Record<string, Policy> = trained;

export function effectiveStrategy(
  strategy: Strategy,
  read: BettingRead | undefined,
  pot: number,
  call: number
): Strategy {
  if (!read) return 'equity';
  if (strategy === 'cfr') {
    // Both streets have the same public action tree. Unusual prices, repeated
    // raises and mid-hand legacy saves need a decision at the actual price.
    const row = policies[read.seats + '-before']?.[read.history];
    const size = call / Math.max(1, pot - call);
    if (
      !row?.actions ||
      row.actions.includes('f') !== Boolean(call) ||
      (call > 0 && (size < 0.15 || size > 1.5))
    )
      return 'equity';
  } else if (!read.humanActive || read.human.free + read.human.facing < 3) {
    return 'equity';
  }
  return strategy;
}

function bet(spot: Situation, fraction: number): { action: 'bet'; amount: number } {
  const amount = Math.round(((spot.pot + spot.call) * fraction) / 5) * 5;
  return { action: 'bet', amount: Math.min(Math.floor(spot.maxRaise), Math.max(5, amount)) };
}

function trainedDecision(spot: Situation, read: BettingRead, value: Value, risk: number): Decision {
  const { cards, canDraw, call, maxRaise, brashness, bluff } = spot;
  const row = policies[read.seats + (canDraw ? '-before' : '-after')]![read.history]!;
  const bucket = handBucket(cards, value, canDraw);
  const offset = bucket * row.actions.length;
  // A neutral profile samples the published mix. Personality tilts the odds of
  // existing bets and bluffs without turning a never-bet into a forced wager.
  const tilt = Math.max(0.5, Math.min(1.7, 1 + brashness * 0.05 + (bucket < 2 ? bluff * 0.15 : 0)));
  const weights = Array.from(
    row.actions,
    (action, i) => row.weights[offset + i]! * ('bpr'.includes(action) ? tilt : 1)
  );
  // The tree orders actions by commitment (check/small/pot or fold/call/raise).
  // Shift just one step per action, never creating a raise outside the tree.
  if (risk) {
    for (let i = weights.length - 1; i > 0; i--) {
      if (maxRaise < 5 && row.actions[i] !== 'c') continue;
      const moved = weights[i - 1]! * risk;
      weights[i - 1] = weights[i - 1]! - moved;
      weights[i] = weights[i]! + moved;
    }
  }
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  const index = weights.findIndex((weight) => (roll -= weight) < 0);
  const action = row.actions[index];
  if (action === 'f' && value[1] > 3) return { action: 'fold' };
  if (action && 'bpr'.includes(action) && maxRaise >= 5) return bet(spot, action === 'p' ? 1 : 0.5);
  return { action: call ? 'call' : 'stay' };
}

export function decide(spot: Situation, evaluate: Evaluate): Decision {
  const { call, pot, maxRaise, brashness, bluff, rivals, skill, canDraw, cash } = spot;
  const drinks = Math.min(3, Math.max(0, spot.intoxication ?? 0));
  const risk = drinks * { casual: 0.08, regular: 0.06, expert: 0.04 }[skill];
  const strategy = effectiveStrategy(spot.strategy, spot.read, pot, call);
  if (strategy === 'cfr') return trainedDecision(spot, spot.read!, evaluate(spot.cards), risk);
  const afterCall = pot + call;
  const price = call / Math.max(1, afterCall);
  const share = showdownShare(spot, evaluate);
  // A larger bet tends to come from a stronger range. Approximate that selection
  // by mixing a random bettor with one holding the better of two possible hands.
  // Affected seats give less credit to a bet and pay less attention to past play.
  const attention = 1 - risk;
  const pressure =
    Math.min(1, price * 2) * { casual: 0, regular: 0.5, expert: 0.9 }[skill] * attention;
  const equity = share * (1 - pressure * (1 - share ** (1 / rivals)));
  let aggression = 0,
    bluffShift = 0,
    catchBluff = 0,
    sizeShift = 0;
  if (strategy === 'mirror' || strategy === 'counter') {
    // Shrink sparse reads toward neutral. An opportunity to check is different
    // from facing a wager, so opens and raises have separate denominators.
    const h = spot.read!.human;
    const opening = ((h.opens - 0.4 * h.free) / (h.free + 6)) * attention;
    const raising = ((h.raises - 0.2 * h.facing) / (h.facing + 6)) * attention;
    const folding = ((h.folds - 0.35 * h.facing) / (h.facing + 6)) * attention;
    const bets = h.opens + h.raises;
    const sizing = ((h.sizeTotal - 0.75 * bets) / (bets + 6)) * attention;
    if (strategy === 'mirror') {
      const activity = call ? raising : opening;
      aggression = activity * 10;
      bluffShift = activity * 5;
      catchBluff = -folding * 0.32;
      sizeShift = sizing * 0.85;
    } else {
      // Bluff players who give up too often. Bet for thinner value against
      // callers, and bluff-catch more often against excessive aggression.
      aggression = -folding * 7;
      bluffShift = folding * 9;
      catchBluff = (opening + raising) * 0.16;
      sizeShift = -folding * 0.7;
    }
  }
  const bold = Math.max(-5, Math.min(7, brashness + aggression + risk * 10));
  const limit = Math.floor(maxRaise);
  if (limit >= 5) {
    // Size value bets and bluffs from the same pot fractions.
    const size = Math.random() + bold * 0.045 + sizeShift;
    const fraction = size < 0.4 ? 0.5 : size < 0.85 ? 0.75 : 1;
    const wager = bet(spot, fraction);
    const valueCutoff = (rivals === 1 ? 0.64 : 0.51) + (call ? 0.1 : 0) - bold * 0.018;
    const valueRate = Math.min(0.97, 0.7 + bold * 0.055);
    if (equity >= valueCutoff && Math.random() < valueRate) return wager;

    // In a polarized heads-up final bet, B/(P+B) bluffs per value bet makes a
    // bluff catcher indifferent. Use that ratio as a starting point, not a solver.
    if (equity < 0.25 && price < 0.3) {
      const amount = wager.amount;
      const ratio = amount / (afterCall + amount);
      const style = Math.max(0, 1 + bluff * 0.28 + bold * 0.11);
      const caution = (canDraw ? 0.55 : 1) * (call ? 0.4 : 1) * (cash < call + amount ? 0.5 : 1);
      const frequency = ((1 - valueCutoff) * valueRate * ratio * style * caution) / (0.25 * rivals);
      // Apply the read after bounding baseline aggression. Even the boldest
      // character should bluff less against a player who almost never folds.
      const adjusted = Math.min(0.7, frequency) * Math.max(0.1, 1 + bluffShift * 0.45);
      if (Math.random() < Math.min(0.75, adjusted)) return wager;
    }
  }
  if (!call) return { action: 'stay' };
  const margin = { casual: 0.15, regular: 0.065, expert: 0.025 }[skill];
  const edge =
    equity - price + bold * 0.01 + catchBluff + risk * 0.2 + (Math.random() - 0.5) * margin;
  return { action: edge >= 0 ? 'call' : 'fold' };
}
