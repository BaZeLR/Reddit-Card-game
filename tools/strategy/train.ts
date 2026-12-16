import { writeFileSync } from 'node:fs';
import { sampleDeals } from './deals';
import { bettingGame } from './solver';
import type { Policy } from '../../src/server/core/botStrategy';

const samples = 150000;
const models: Record<string, Policy> = {};
for (const seats of [2, 3] as const) {
  const iterations = seats === 2 ? 2500 : 500;
  const seed = 34156 + seats;
  console.time('train ' + seats);
  const tables = sampleDeals(seats, samples, seed);
  const heldOut = sampleDeals(seats, samples, seed + 15000);
  for (const street of ['before', 'after'] as const) {
    const rows = tables[street];
    const game = bettingGame(rows);
    const policy = game.train(iterations);
    const trained = game.nashConv(policy);
    const validation = bettingGame(heldOut[street]);
    const uniform = validation.nashConv();
    const fresh = validation.nashConv(policy);
    const model = seats + '-' + street;
    if (!(trained >= -1e-9 && fresh >= -1e-9 && fresh < uniform && trained < uniform))
      throw new Error('Failed best response check for ' + model);
    console.log({
      model,
      samples,
      seed,
      iterations,
      tuples: rows.length,
      histories: Object.keys(policy).length,
      uniform,
      trained,
      fresh,
    });
    models[model] = policy;
  }
  console.timeEnd('train ' + seats);
}
writeFileSync(
  new URL('../../src/server/core/cfr-policy.json', import.meta.url),
  JSON.stringify(models) + '\n'
);
