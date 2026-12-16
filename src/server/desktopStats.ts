import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GameStage, type GameManager } from './core/gameManager';

const empty = {
  playerName: '',
  handsWon: 0,
  handsLost: 0,
  handsTied: 0,
  matchesWon: 0,
  matchesLost: 0,
};

type Result = {
  id: string;
  hand: number;
  outcome: 'handsWon' | 'handsLost' | 'handsTied';
  match?: 'matchesWon' | 'matchesLost';
};

type RecordFile = {
  totals: typeof empty;
  // Highest counted hand per match, or -1 once the match has ended.
  progress: Record<string, number>;
};

export function desktopStats(directory: string) {
  const path = join(directory, 'desktop_stats.json');
  const pending: Result[] = [];

  function read(): RecordFile {
    try {
      const record: RecordFile = JSON.parse(readFileSync(path, 'utf8'));
      if (
        !record.progress ||
        !record.totals ||
        typeof record.totals.playerName !== 'string' ||
        Object.keys(empty).some(
          (key) =>
            key !== 'playerName' && !Number.isSafeInteger(record.totals[key as keyof typeof empty])
        )
      ) {
        throw new Error('Invalid desktop statistics.');
      }
      return record;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
      return { totals: { ...empty }, progress: {} };
    }
  }

  function flush(playerName?: string) {
    const { totals, progress } = read();
    if (!pending.length && (playerName === undefined || playerName === totals.playerName))
      return totals;
    for (const { id, hand, outcome, match } of pending) {
      const previous = progress[id] ?? 0;
      if (previous === -1) continue;
      if (hand > previous) totals[outcome]++;
      if (match) totals[match]++;
      progress[id] = match ? -1 : Math.max(previous, hand);
    }
    if (playerName !== undefined) totals.playerName = playerName;
    mkdirSync(directory, { recursive: true });
    const temp = path + '.' + process.pid + '.tmp';
    writeFileSync(temp, JSON.stringify({ totals, progress }), 'utf8');
    renameSync(temp, path);
    pending.length = 0;
    return totals;
  }

  function record(id: string, hand: number, game: GameManager) {
    const finished = game.gameStage === GameStage.GAME_OVER;
    if (!finished && game.gameStage !== GameStage.END_ROUND) return;
    const player = game.characters[game.playerVar]!.AI.name;
    const won = game.handWinners.includes(player);
    pending.push({
      id,
      hand,
      outcome: !won ? 'handsLost' : game.handWinners.length > 1 ? 'handsTied' : 'handsWon',
      ...(finished && { match: game.lost.includes(player) ? 'matchesLost' : 'matchesWon' }),
    });
    try {
      flush();
    } catch {
      // A disk error cannot undo a settled pot. Retry at the picker and before quitting.
      console.warn('Desktop statistics are awaiting a successful save.');
    }
  }

  return { record, flush };
}
