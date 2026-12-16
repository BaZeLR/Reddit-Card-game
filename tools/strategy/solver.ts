import { bucketCount, type Policy } from '../../src/server/core/botStrategy';
import type { Deal } from './deals';

// One public history per node. Acting seats see their own bucket only.
// Arrays indexed by deal are scratch space, never part of the published policy.
type Node = {
  actor: number;
  actions: string;
  children: Node[];
  payoff: Float64Array[];
  reach: Float64Array;
  own: Float64Array;
  utility: Float64Array;
  mix: Float64Array;
  regret: Float64Array;
  average: Float64Array;
};

export function bettingGame(deals: Deal[]) {
  const seats = deals[0]!.buckets.length;
  const players = Array.from({ length: seats }, (_, i) => i);
  const buckets = players.map((i) => Uint8Array.from(deals, (d) => d.buckets[i]!));
  const nodes = new Map<string, Node>();
  const count = deals.length;
  function build(history: string, paid: number[], active: number, queue: number[]): Node {
    const pot = paid.reduce((a, b) => a + b, 0);
    const actor = (active & (active - 1)) === 0 ? -1 : (queue[0] ?? -1);
    const price = Math.max(...paid);
    const actions =
      actor < 0 ? '' : paid[actor] === price ? 'xbp' : history.includes('r') ? 'fc' : 'fcr';
    const width = actions.length * bucketCount;
    const node: Node = {
      actor,
      actions,
      children: [],
      payoff: [],
      reach: new Float64Array(count),
      own: new Float64Array(bucketCount),
      utility: new Float64Array(count),
      mix: new Float64Array(width),
      regret: new Float64Array(width),
      average: new Float64Array(width),
    };
    if (actor < 0) {
      node.payoff = players.map((t) =>
        Float64Array.from(deals, (d) => pot * d.shares[active * seats + t]! - paid[t]!)
      );
      return node;
    }
    nodes.set(history, node);
    for (const action of actions) {
      const next = paid.slice();
      let rest = queue.slice(1);
      let mask = active;
      if (action === 'f') mask &= ~(1 << actor);
      else if (action === 'c') next[actor] = price;
      else if (action !== 'x') {
        // A raise is half the pot after matching. All active rivals act again.
        next[actor] = price + (pot + price - paid[actor]!) * (action === 'p' ? 1 : 0.5);
        rest = players
          .slice(1)
          .map((i) => (actor + i) % seats)
          .filter((i) => mask & (1 << i));
      }
      node.children.push(build(history + action, next, mask, rest));
    }
    return node;
  }
  const root = build(
    '',
    players.map(() => 1 / seats),
    (1 << seats) - 1,
    players
  );
  root.reach.set(deals.map((d) => d.probability));
  root.own.fill(1);

  // A pass updates just one player. Their reach is tracked separately for
  // averaging. Counterfactual values include chance and opponents' reach only.
  function walk(
    node: Node,
    target: number,
    iteration: number,
    reach: Float64Array,
    own: Float64Array
  ) {
    const { actor, utility, children, mix, average, regret } = node;
    if (actor < 0) {
      const payoff = node.payoff[target]!;
      for (let d = 0; d < count; d++) utility[d] = reach[d]! * payoff[d]!;
      return;
    }
    const cards = buckets[actor]!;
    const k = children.length;
    utility.fill(0);
    if (actor !== target) {
      for (let a = 0; a < k; a++) {
        const child = children[a]!;
        for (let d = 0; d < count; d++) child.reach[d] = reach[d]! * mix[cards[d]! * k + a]!;
        walk(child, target, iteration, child.reach, own);
        for (let d = 0; d < count; d++) utility[d]! += child.utility[d]!;
      }
      return;
    }
    for (let a = 0; a < k; a++) {
      const child = children[a]!;
      for (let b = 0; b < bucketCount; b++) {
        const i = b * k + a;
        child.own[b] = own[b]! * mix[i]!;
        average[i]! += iteration * child.own[b]!;
      }
      walk(child, target, iteration, reach, child.own);
      for (let d = 0; d < count; d++) utility[d]! += mix[cards[d]! * k + a]! * child.utility[d]!;
    }

    if (!iteration) {
      // Best response chooses ONE action across all unseen deals in each
      // information set. Maximizing separately per deal would give it X-ray vision.
      const totals = new Float64Array(k * bucketCount);
      const best = new Uint8Array(bucketCount);
      for (let a = 0; a < k; a++) {
        const values = children[a]!.utility;
        for (let d = 0; d < count; d++) totals[cards[d]! * k + a]! += values[d]!;
      }
      for (let b = 0; b < bucketCount; b++)
        for (let a = 1; a < k; a++) {
          if (totals[b * k + a]! > totals[b * k + best[b]!]!) best[b] = a;
        }
      for (let d = 0; d < count; d++) utility[d] = children[best[cards[d]!]!]!.utility[d]!;
      return;
    }

    // All occurrences of an information set are here. Clip only after adding
    // regret across *all* chance outcomes. Parents consume the old utility.
    for (let a = 0; a < k; a++) {
      const values = children[a]!.utility;
      for (let d = 0; d < count; d++) regret[cards[d]! * k + a]! += values[d]! - utility[d]!;
    }
    for (let offset = 0; offset < mix.length; offset += k) {
      let sum = 0;
      for (let i = offset; i < offset + k; i++) sum += regret[i] = Math.max(0, regret[i]!);
      for (let i = offset; i < offset + k; i++) mix[i] = sum ? regret[i]! / sum : 1 / k;
    }
  }

  // Every terminal is zero-sum, so expected on-policy payoffs cancel in the
  // sum of unilateral improvements. Works as a diagnostic also for 3 seats.
  function nashConv(policy?: Policy) {
    for (const [history, { actions, mix }] of nodes) {
      if (!policy) mix.fill(1 / actions.length);
      else {
        const row = policy[history];
        if (row?.actions !== actions || row.weights.length !== mix.length)
          throw new Error('Invalid policy for betting history ' + history);
        for (let i = 0; i < mix.length; i++) mix[i] = row.weights[i]! / 1000000;
      }
    }
    let gain = 0;
    for (const t of players) {
      walk(root, t, 0, root.reach, root.own);
      gain += root.utility.reduce((a, b) => a + b, 0);
    }
    return gain;
  }

  function train(iterations: number) {
    for (const { mix, actions, average, regret } of nodes.values()) {
      mix.fill(1 / actions.length);
      average.fill(0);
      regret.fill(0);
    }
    for (let i = 1; i <= iterations; i++)
      for (const t of players) walk(root, t, i, root.reach, root.own);
    const policy: Policy = {};
    for (const [history, { actions, mix, average }] of nodes) {
      const k = actions.length;
      const weights: number[] = [];
      for (let offset = 0; offset < mix.length; offset += k) {
        let sum = 0;
        for (let i = offset; i < offset + k; i++) sum += average[i]!;
        let total = 0,
          last = 0;
        for (let i = offset; i < offset + k; i++) {
          total += sum ? average[i]! / sum : 1 / k;
          const rounded = Math.round(total * 1000000);
          weights.push(rounded - last);
          last = rounded;
        }
      }
      policy[history] = { actions, weights };
    }
    return policy;
  }
  return { train, nashConv };
}
