import { createHash } from 'node:crypto';
import { context, redis } from '@devvit/web/server';
import type { Statistics } from '../shared/types/api';
import { gameList } from './core/roster';

// Pinned to the owner returned by devvit view poker-nights --json.
// Ownership is independent of the subreddit moderators and the in-game player name.
export const APP_OWNER_ID = 't2_bwuf7y5i';
const PREFIX = 'poker:usage:v1:';
const TOTALS = PREFIX + 'totals';
const DAY = 86_400_000;
const MAX_GAP = 300_000;

type Visitor = { day: number; returned: boolean };
type Match = { last: number; active: number };

// Only committed deals and player decisions reach this function. A completion marker
// lives outside the save slot so that loading an earlier hand cannot undo it.
export async function recordPlay(gameId: string, table: string, result: 'wins' | 'losses' | null) {
  const { userId, subredditId } = context;
  if (!userId || userId === APP_OWNER_ID) return;
  const player = createHash('sha256').update([subredditId, userId].join(':')).digest('hex');
  const personKey = PREFIX + 'player:' + player;
  const matchKey = PREFIX + 'match:' + gameId;
  const now = Date.now();
  const day = Math.floor(now / DAY);

  for (let attempt = 0; attempt < 3; attempt++) {
    const tx = await redis.watch(personKey, matchKey);
    try {
      const [personData, matchData] = await redis.mGet([personKey, matchKey]);
      if (matchData === 'done') {
        await tx.unwatch();
        return;
      }
      const person: Visitor | null = personData ? JSON.parse(personData) : null;
      const match: Match = matchData ? JSON.parse(matchData) : { last: now, active: 0 };
      const gap = now - match.last;
      if (gap > 0 && gap <= MAX_GAP) match.active += gap;
      match.last = Math.max(match.last, now);

      await tx.multi();
      // One bucket per last active UTC day. Summing seven buckets counts each
      // account once, even if it played every day of the week.
      if (!person || day > person.day) {
        if (person) {
          await tx.hIncrBy(TOTALS, 'day:' + person.day, -1);
          if (!person.returned) await tx.hIncrBy(TOTALS, 'returning', 1);
        } else {
          await tx.hIncrBy(TOTALS, 'players', 1);
        }
        await tx.hIncrBy(TOTALS, 'day:' + day, 1);
        await tx.set(personKey, JSON.stringify({ day, returned: !!person }));
      }
      if (!matchData) {
        await tx.hIncrBy(TOTALS, 'started', 1);
        await tx.hIncrBy(TOTALS, 'table:' + table, 1);
      }
      if (result) {
        await tx.hIncrBy(TOTALS, result, 1);
        await tx.hIncrBy(TOTALS, 'activeMs', match.active);
      }
      await tx.set(matchKey, result ? 'done' : JSON.stringify(match));
      if ((await tx.exec()).length) return;
    } catch (error) {
      await tx.discard().catch(() => {});
      throw error;
    }
  }
  throw new Error('Conflicting game activity updates.');
}

export async function readStatistics(): Promise<Statistics> {
  const day = Math.floor(Date.now() / DAY);
  const days = Array.from({ length: 7 }, (_, i) => 'day:' + (day - i));
  const fields = [
    'players',
    'returning',
    'started',
    'wins',
    'losses',
    'activeMs',
    ...days,
    ...gameList.map((table) => 'table:' + table.name),
  ];
  const values = await redis.hMGet(TOTALS, fields);
  const totals = new Map(fields.map((field, i) => [field, Number(values[i] ?? 0)]));
  const count = (field: string) => totals.get(field) ?? 0;
  const wins = count('wins');
  const losses = count('losses');
  const completed = wins + losses;
  return {
    community: context.subredditName ?? '',
    players: count('players'),
    today: count('day:' + day),
    week: days.reduce((sum, key) => sum + count(key), 0),
    returning: count('returning'),
    started: count('started'),
    completed,
    wins,
    losses,
    averageSeconds: completed ? Math.round(count('activeMs') / completed / 1000) : null,
    popular: gameList
      .map((table) => ({ name: table.displayName, starts: count('table:' + table.name) }))
      .filter(({ starts }) => starts > 0)
      .sort((a, b) => b.starts - a.starts || a.name.localeCompare(b.name)),
  };
}
