import { context, redis } from '@devvit/web/server';
import type { Hall } from '../shared/types/api';
import { DEFAULT_ANTE, DEFAULT_START_MONEY, GameStage, type GameManager } from './core/gameManager';
import { detectModule, gameList } from './core/roster';

const PREFIX = 'poker:hall:v1:';
const BOARD = PREFIX + 'leaders';
const tables = gameList.map(({ name, displayName }) => ({ id: name, name: displayName }));
type Progress = { beaten: string[]; listedName: string | null };

// Match the actual seats, never a player-entered name or a client claim of victory.
export function wonTable(game: GameManager): string | undefined {
  if (
    game.gameStage !== GameStage.GAME_OVER ||
    game.playerVar !== 0 ||
    game.debug ||
    game.rules !== 0 ||
    game.setMoney !== DEFAULT_START_MONEY ||
    game.setMax !== DEFAULT_START_MONEY ||
    game.baseBetCap !== DEFAULT_START_MONEY ||
    game.ante !== DEFAULT_ANTE
  )
    return;
  const winner = game.state().winnerName;
  if (!winner || winner !== game.characters[0]?.AI.name) return;
  const seats = game.characters.map(({ AI }) => detectModule(AI));
  return gameList.find((entry) =>
    'seats' in entry
      ? entry.name === game.table &&
        seats.length === entry.seats.length &&
        entry.seats.every((seat, i) => seat.name === seats[i])
      : game.table === null &&
        seats.length === 2 &&
        seats[0] === 'Standard' &&
        seats[1] === entry.name
  )?.name;
}

async function progress(key: string): Promise<Progress> {
  const raw = await redis.get(key);
  return raw ? JSON.parse(raw) : { beaten: [], listedName: null };
}

export async function readHall(): Promise<Hall> {
  const { userId, username } = context;
  const [profile, rows] = await Promise.all([
    userId ? progress(PREFIX + userId) : null,
    redis.zRange(BOARD, 0, 9, { by: 'rank', reverse: true }),
  ]);
  let rank = 0;
  const leaders = rows.map(({ member, score }, index) => {
    if (score !== rows[index - 1]?.score) rank = index + 1;
    return { name: member, score, rank, me: member === profile?.listedName };
  });
  return {
    leaders,
    tables,
    me: profile && {
      name: username ?? null,
      beaten: profile.beaten,
      listed: profile.listedName !== null,
    },
  };
}

type Change = { listed: boolean } | { won: string; gameKey: string; game: string };

export async function updateHall(userId: string, change: Change): Promise<void> {
  const key = PREFIX + userId;
  // A concurrent match or privacy change must not overwrite another session's progress.
  for (let attempt = 0; attempt < 3; attempt++) {
    const tx = await redis.watch(key);
    const profile = await progress(key);
    const previous = profile.listedName;
    if ('listed' in change) {
      profile.listedName = change.listed ? (context.username ?? null) : null;
    } else if (!profile.beaten.includes(change.won)) {
      profile.beaten.push(change.won);
    }
    await tx.multi();
    await tx.set(key, JSON.stringify(profile));
    if ('game' in change) await tx.set(change.gameKey, change.game);
    if (previous && previous !== profile.listedName) await tx.zRem(BOARD, [previous]);
    if (profile.listedName && profile.beaten.length) {
      await tx.zAdd(BOARD, { member: profile.listedName, score: profile.beaten.length });
    }
    if ((await tx.exec()).length) return;
  }
  throw new Error('Concurrent updates to Hall of Fame progress. Please retry.');
}
