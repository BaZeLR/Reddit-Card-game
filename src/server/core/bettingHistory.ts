export type HumanTendencies = {
  free: number;
  opens: number;
  facing: number;
  raises: number;
  folds: number;
  sizeTotal: number;
};

export type BettingRead = {
  seats: number;
  history: string;
  humanActive: boolean;
  human: HumanTendencies;
  alternate: boolean;
};

// A match owns one public betting history. Only the selected seat's style is
// passed to its decision function, never the other bots' private selections.
export type BettingHistory = {
  seats: number;
  history: string;
  human: HumanTendencies;
  alternate: boolean[];
};

export function newBettingHistory(seats: number): BettingHistory {
  return {
    seats,
    history: '',
    human: { free: 0, opens: 0, facing: 0, raises: 0, folds: 0, sizeTotal: 0 },
    alternate: Array(seats).fill(false),
  };
}

export function observeAction(
  read: BettingHistory,
  isHuman: boolean,
  action: 'check' | 'call' | 'fold' | 'bet',
  call = 0,
  increment = 0,
  pot = 0
) {
  // Never truncate to a suffix that looks like a new, valid betting sequence.
  if (read.history.length >= 24) read.history = '?';
  if (read.history !== '?') {
    if (action === 'bet') read.history += call > 0 ? 'r' : increment <= pot * 0.75 ? 'b' : 'p';
    else read.history += action === 'check' ? 'x' : action === 'call' ? 'c' : 'f';
  }
  if (!isHuman) return;

  const stats = read.human;
  // Keep early observations useful without letting them dominate a long match.
  if (stats.free + stats.facing >= 32) {
    stats.free /= 2;
    stats.opens /= 2;
    stats.facing /= 2;
    stats.raises /= 2;
    stats.folds /= 2;
    stats.sizeTotal /= 2;
  }
  if (call > 0) {
    stats.facing++;
    if (action === 'fold') stats.folds++;
    if (action === 'bet') stats.raises++;
  } else {
    stats.free++;
    if (action === 'bet') stats.opens++;
  }
  if (action === 'bet') {
    const base = pot + call;
    stats.sizeTotal += base > 0 ? Math.min(2, Math.max(0, increment / base)) : 2;
  }
}
