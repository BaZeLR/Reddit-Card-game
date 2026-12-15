import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'crypto';
import { InitResponse, IncrementResponse, DecrementResponse } from '../shared/types/api';
import { redis, createServer, context } from '@devvit/web/server';
import { createPost } from './core/post';
import { GameStage, type GameManager } from './core/gameManager';
import { createGame, gameList } from './core/roster';
import { readHall, standardTable, updateHall } from './hall';
import { APP_OWNER_ID, readStatistics, recordPlay } from './statistics';
import { deserializeGame, serializeGame, type SerializedGame } from './reddit_game_store';

const app = express();

// Middleware for JSON body parsing
app.use(express.json());
// Middleware for URL-encoded body parsing
app.use(express.urlencoded({ extended: true }));
// Middleware for plain text body parsing
app.use(express.text());

const router = express.Router();

type ChangeModeRequest = {
  mode: GameStage | string;
  tie?: boolean;
};

type ActionRequest = {
  action: string;
  amount?: number;
  indices?: number[];
  target?: number;
};

type StoredClientState = {
  version: number;
  gameId?: string | null;
  selectedOpponent?: string | null;
  playerName?: string | null;
  ageGateAccepted?: boolean;
  disclaimerAccepted?: boolean;
  introWordAccepted?: boolean;
  introSequenceSeen?: boolean;
};

type StoredStats = {
  wins: number;
  losses: number;
  handWins: number;
  handLosses: number;
  gameWins: number;
  gameLosses: number;
  trophies: string[];
};

const STATS_PREFIX = 'poker:stats:';

function gameKey(gameId: string): string {
  return `poker_game:${gameId}`;
}

function clientStateKey(postId: string, userId: string): string {
  return `poker_state:${postId}:${userId}`;
}

function saveSlotKey(postId: string, userId: string): string {
  return `poker_save:${postId}:${userId}`;
}

function statsKey(): string {
  const identity = context.userId ?? context.username ?? 'anonymous';
  return `${STATS_PREFIX}${identity}`;
}

async function loadStats(): Promise<StoredStats> {
  try {
    const raw = await redis.get(statsKey());
    if (raw) {
      const stored = JSON.parse(raw) as Partial<StoredStats>;
      return {
        wins: stored.wins ?? 0,
        losses: stored.losses ?? 0,
        handWins: stored.handWins ?? 0,
        handLosses: stored.handLosses ?? 0,
        gameWins: stored.gameWins ?? stored.wins ?? 0,
        gameLosses: stored.gameLosses ?? stored.losses ?? 0,
        trophies: Array.isArray(stored.trophies) ? stored.trophies : [],
      };
    }
  } catch (error) {
    console.error('Failed to load stats:', error);
  }
  return {
    wins: 0,
    losses: 0,
    handWins: 0,
    handLosses: 0,
    gameWins: 0,
    gameLosses: 0,
    trophies: [],
  };
}

async function saveStats(stats: StoredStats): Promise<void> {
  try {
    await redis.set(statsKey(), JSON.stringify(stats));
  } catch (error) {
    console.error('Failed to save stats:', error);
  }
}

function mergeTrophies(existing: string[], additions: string[]): string[] {
  const next = new Set(existing);
  for (const item of additions) {
    if (typeof item === 'string' && item.trim()) {
      next.add(item);
    }
  }
  return Array.from(next);
}

async function recordHandResult(isWin: boolean): Promise<void> {
  const stats = await loadStats();
  if (isWin) {
    stats.handWins += 1;
  } else {
    stats.handLosses += 1;
  }
  await saveStats(stats);
}

async function recordGameResult(isWin: boolean, trophies: string[] = []): Promise<void> {
  const stats = await loadStats();
  if (isWin) {
    stats.gameWins += 1;
    stats.wins += 1;
    if (trophies.length) {
      stats.trophies = mergeTrophies(stats.trophies, trophies);
    }
  } else {
    stats.gameLosses += 1;
    stats.losses += 1;
  }
  await saveStats(stats);
}

// Consecutive actions can run on different Devvit workers. Read the last committed hand.
async function saveGame(gameId: string, manager: GameManager, playedTable?: string): Promise<void> {
  const ownerId = context.userId ?? null;
  const key = gameKey(gameId);
  const game = JSON.stringify({ ...serializeGame(manager), ownerId });
  const finished = manager.gameStage === GameStage.GAME_OVER;
  const winner = finished && manager.state().winnerName;
  const won = winner && winner === manager.characters[manager.playerVar]?.AI.name;
  if (playedTable && won && ownerId) {
    await updateHall(ownerId, { won: playedTable, gameKey: key, game });
  } else {
    await redis.set(key, game);
  }
  if (playedTable) {
    try {
      await recordPlay(gameId, playedTable, finished ? (won ? 'wins' : 'losses') : null);
    } catch {
      // The game already committed. Never invite the client to repeat a bet.
      console.error('Private statistics update failed.');
    }
  }
}

async function loadGame(gameId: string): Promise<GameManager | null> {
  const raw = await redis.get(gameKey(gameId));
  if (raw == null) return null;
  const saved = JSON.parse(raw) as SerializedGame & { ownerId?: string | null };
  // UUIDs issued before owner metadata was added remain playable.
  if (saved.ownerId !== undefined && saved.ownerId !== (context.userId ?? null)) return null;
  return deserializeGame(saved);
}

router.get<{ postId: string }, InitResponse | { status: string; message: string }>(
  '/api/init',
  async (_req, res): Promise<void> => {
    const { postId } = context;

    if (!postId) {
      console.error('API Init Error: postId not found in devvit context');
      res.status(400).json({
        status: 'error',
        message: 'postId is required but missing from context',
      });
      return;
    }

    try {
      const count = await redis.get('count');
      res.json({
        type: 'init',
        postId: postId,
        count: count ? parseInt(count) : 0,
      });
    } catch (error) {
      console.error(`API Init Error for post ${postId}:`, error);
      let errorMessage = 'Unknown error during initialization';
      if (error instanceof Error) {
        errorMessage = `Initialization failed: ${error.message}`;
      }
      res.status(400).json({ status: 'error', message: errorMessage });
    }
  }
);

router.post<{ postId: string }, IncrementResponse | { status: string; message: string }, unknown>(
  '/api/increment',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    res.json({
      count: await redis.incrBy('count', 1),
      postId,
      type: 'increment',
    });
  }
);

router.post<{ postId: string }, DecrementResponse | { status: string; message: string }, unknown>(
  '/api/decrement',
  async (_req, res): Promise<void> => {
    const { postId } = context;
    if (!postId) {
      res.status(400).json({
        status: 'error',
        message: 'postId is required',
      });
      return;
    }

    res.json({
      count: await redis.incrBy('count', -1),
      postId,
      type: 'decrement',
    });
  }
);

router.post('/internal/on-app-install', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      status: 'success',
      message: `Post created in subreddit ${context.subredditName} with id ${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

router.post('/internal/menu/post-create', async (_req, res): Promise<void> => {
  try {
    const post = await createPost();

    res.json({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    res.status(400).json({
      status: 'error',
      message: 'Failed to create post',
    });
  }
});

router.get('/state', async (_req, res): Promise<void> => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    res.status(400).json({ status: 'error', message: 'postId and userId are required' });
    return;
  }
  try {
    const raw = await redis.get(clientStateKey(postId, userId));
    if (!raw) {
      res.json({ status: 'empty' });
      return;
    }
    const stored = JSON.parse(raw) as StoredClientState;
    const gameId = stored?.gameId ?? null;
    let gameState: { id: string; state: ReturnType<GameManager['state']> } | null = null;
    if (gameId) {
      const manager = await loadGame(gameId);
      if (manager) {
        gameState = { id: gameId, state: manager.state() };
      }
    }
    res.json({ status: 'ok', client: stored, game: gameState });
  } catch (error) {
    console.error('Failed to load client state:', error);
    res.status(500).json({ status: 'error', message: 'Failed to load state' });
  }
});

router.post('/state', async (req, res): Promise<void> => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    res.status(400).json({ status: 'error', message: 'postId and userId are required' });
    return;
  }
  const body = req.body as StoredClientState;
  const payload: StoredClientState = {
    version: Number(body?.version ?? 1),
    gameId: body?.gameId ?? null,
    selectedOpponent: body?.selectedOpponent ?? null,
    playerName: body?.playerName ?? null,
    ageGateAccepted: Boolean(body?.ageGateAccepted),
    disclaimerAccepted: Boolean(body?.disclaimerAccepted),
    introWordAccepted: Boolean(body?.introWordAccepted),
    introSequenceSeen: Boolean(body?.introSequenceSeen),
  };
  try {
    await redis.set(clientStateKey(postId, userId), JSON.stringify(payload));
    res.json({ status: 'ok' });
  } catch (error) {
    console.error('Failed to save client state:', error);
    res.status(500).json({ status: 'error', message: 'Failed to save state' });
  }
});

router.post('/state/reset', async (_req, res): Promise<void> => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    res.status(400).json({ status: 'error', message: 'postId and userId are required' });
    return;
  }
  try {
    await redis.del(clientStateKey(postId, userId));
    res.json({ status: 'ok' });
  } catch (error) {
    console.error('Failed to reset client state:', error);
    res.status(500).json({ status: 'error', message: 'Failed to reset state' });
  }
});

router.post('/save', async (req, res): Promise<void> => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    res.status(400).json({ status: 'error', message: 'postId and userId are required' });
    return;
  }
  const body = req.body as { gameId?: string };
  const gameId = body?.gameId ?? '';
  if (!gameId) {
    res.status(400).json({ status: 'error', message: 'gameId is required' });
    return;
  }
  const manager = await loadGame(gameId);
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  try {
    const payload = serializeGame(manager);
    const record = { id: gameId, payload, savedAt: new Date().toISOString() };
    await redis.set(saveSlotKey(postId, userId), JSON.stringify(record));
    res.json({ status: 'ok', id: gameId });
  } catch (error) {
    console.error('Failed to save game snapshot:', error);
    res.status(500).json({ status: 'error', message: 'Failed to save game' });
  }
});

router.post('/load', async (_req, res): Promise<void> => {
  const { postId, userId } = context;
  if (!postId || !userId) {
    res.status(400).json({ status: 'error', message: 'postId and userId are required' });
    return;
  }
  try {
    const raw = await redis.get(saveSlotKey(postId, userId));
    if (!raw) {
      res.status(404).json({ status: 'error', message: 'No saved game found' });
      return;
    }
    const parsed = JSON.parse(raw) as { id?: string; payload?: unknown };
    if (!parsed?.payload) {
      res.status(400).json({ status: 'error', message: 'Saved game is invalid' });
      return;
    }
    const manager = deserializeGame(parsed.payload as SerializedGame);
    const gameId = parsed.id ?? randomUUID();
    await saveGame(gameId, manager);
    res.json({ status: 'ok', id: gameId, state: manager.state() });
  } catch (error) {
    console.error('Failed to load game snapshot:', error);
    res.status(500).json({ status: 'error', message: 'Failed to load game' });
  }
});

router.get('/opponents', (_req, res) => {
  res.json(gameList);
});

router.get('/hall', async (_req, res): Promise<void> => {
  res.set('Cache-Control', 'private, no-store').json(await readHall());
});

router.get('/statistics', async (_req, res): Promise<void> => {
  res.set('Cache-Control', 'private, no-store');
  if (context.userId !== APP_OWNER_ID) {
    res.status(403).json({ message: 'Owner access required.' });
    return;
  }
  res.json(await readStatistics());
});

router.post('/hall', async (req, res): Promise<void> => {
  const { userId, username } = context;
  if (!userId) {
    res.status(401).json({ message: 'Sign in to Reddit to manage your listing.' });
    return;
  }
  if (typeof req.body?.listed !== 'boolean' || Object.keys(req.body).length !== 1) {
    res.status(400).json({ message: 'Expected a listing preference.' });
    return;
  }
  if (req.body.listed && !username) {
    res.status(403).json({ message: 'Reddit username unavailable.' });
    return;
  }
  await updateHall(userId, { listed: req.body.listed });
  res.set('Cache-Control', 'private, no-store').json(await readHall());
});

router.post('/games', async (req, res): Promise<void> => {
  let manager: GameManager;
  try {
    manager = createGame(req.body);
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : 'Invalid table.' });
    return;
  }
  const gameId = randomUUID();
  await saveGame(gameId, manager);
  res.json({ id: gameId, state: manager.state() });
});

router.get('/games/:gameId', async (req, res): Promise<void> => {
  const manager = await loadGame(req.params.gameId);
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  res.json({ id: req.params.gameId, state: manager.state() });
});

router.post('/games/:gameId/mode', async (req, res): Promise<void> => {
  const manager = await loadGame(req.params.gameId);
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  const body = req.body as ChangeModeRequest;
  try {
    if (body?.mode !== 'start_round') {
      throw new Error('Unknown table command.');
    }
    manager.change_mode(body.mode);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid table command.';
    res.status(400).json({ status: 'error', message });
    return;
  }
  await saveGame(req.params.gameId, manager, standardTable(manager));
  res.json({ id: req.params.gameId, state: manager.state() });
});

router.post('/games/:gameId/action', async (req, res): Promise<void> => {
  const manager = await loadGame(req.params.gameId);
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  const body = req.body as ActionRequest;
  try {
    manager.poker_action(body.action, body.amount, body.indices, body.target);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown action error';
    res.status(400).json({ status: 'error', message });
    return;
  }
  await saveGame(req.params.gameId, manager, standardTable(manager));
  res.json({ id: req.params.gameId, state: manager.state() });
});

router.post('/games/:gameId/messages', async (req, res): Promise<void> => {
  const manager = await loadGame(req.params.gameId);
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  const drained = [];
  let msg = manager.next_message();
  while (msg) {
    drained.push(msg);
    msg = manager.next_message();
  }
  const playerName = manager.characters[manager.playerVar]?.AI.name ?? '';
  if (drained.some((entry) => entry.assoc_action === 'end_round' && entry.tags.includes('win'))) {
    await recordHandResult(manager.handWinners.includes(playerName));
  }
  if (drained.some((entry) => entry.tags.includes('game_over')) && manager.gameStage === GameStage.GAME_OVER) {
    const isWin = manager.state().winnerName === playerName && Boolean(playerName);
    const trophies = isWin ? manager.characters.flatMap(
      ({ AI }, idx) => idx === manager.playerVar ? [] : AI.wardrobeItems
    ) : [];
    await recordGameResult(isWin, trophies);
  }
  await saveGame(req.params.gameId, manager);
  res.json(drained);
});

const gameStorageError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error('Failed to read or persist game:', error);
  res.status(500).json({ status: 'error', message: 'Could not access the game. Please try again.' });
};
router.use(['/games', '/save', '/hall', '/statistics'], gameStorageError);

// Use router middleware
app.use(router);
// Devvit webview expects API routes under /api
app.use('/api', router);

// Get port from environment variable with fallback
const port = process.env.WEBBIT_PORT || 3000;

const server = createServer(app);
server.on('error', (err) => console.error(`server error; ${err.stack}`));
server.listen(port);
