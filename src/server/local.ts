import express from 'express';
import { randomUUID } from 'crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { openMedia } from './mediaArchive';
import { desktopStats } from './desktopStats';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import type { GameManager } from './core/gameManager';
import { createGame, gameList, opponentList } from './core/roster';
import { builderApp } from './character-builder/app';
import { deserializeGame, serializeGame, type SerializedGame } from './reddit_game_store';

type ChangeModeRequest = {
  mode: string;
  tie?: boolean;
};

type ActionRequest = {
  action: string;
  amount?: number;
  indices?: number[];
  target?: number;
};

type LocalGame = { manager: GameManager; hand: number };
const games = new Map<string, LocalGame>();
const saveDir = path.resolve(process.cwd(), 'local_saves');
const saveFile = path.join(saveDir, 'poker_save.json');

type LocalSaveFile = {
  id: string;
  hand: number;
  payload: SerializedGame;
  savedAt: string;
};

async function writeSaveFile(gameId: string, { manager, hand }: LocalGame): Promise<void> {
  const payload = serializeGame(manager);
  const record: LocalSaveFile = {
    id: gameId,
    hand,
    payload,
    savedAt: new Date().toISOString(),
  };
  await fs.mkdir(saveDir, { recursive: true });
  await fs.writeFile(saveFile, JSON.stringify(record, null, 2), 'utf8');
}

async function readSaveFile(): Promise<LocalSaveFile | null> {
  try {
    const raw = await fs.readFile(saveFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalSaveFile>;
    if (!parsed || !parsed.payload) {
      return null;
    }
    return {
      id: parsed.id ?? randomUUID(),
      hand: parsed.hand ?? 1,
      payload: parsed.payload,
      savedAt: parsed.savedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

const app = express();
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(serverDir, '../client');
const standalone = process.env.POKER_STANDALONE === '1';
const project = standalone ? process.cwd() : path.resolve(serverDir, '../..');
let media: ReturnType<typeof openMedia> | undefined;
if (standalone && process.env.POKER_PACKED === '1') {
  const input = createInterface({ input: process.stdin });
  const [line] = await once(input, 'line');
  input.close();
  media = openMedia(path.resolve(serverDir, '../data'), Buffer.from(line, 'hex'));
}
app.get(/^\/builder$/, (_req, res) => res.redirect('/builder/'));
app.use(
  '/builder',
  builderApp(project, {
    game: app,
    ...(media ? { media } : {}),
    ...(standalone ? { runtime: path.dirname(serverDir) } : {}),
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.text());

const stats = standalone ? desktopStats(saveDir) : null;
if (stats) {
  app.get('/desktop/stats', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(stats.flush());
  });
  app.post('/desktop/stats', (req, res) => {
    const name = req.body?.playerName;
    if (!req.is('application/json') || typeof name !== 'string' || name.length > 24) {
      res.status(400).json({ message: 'Invalid player name.' });
      return;
    }
    res.json(stats.flush(name.trim()));
  });
}

app.get(['/opponents', '/api/opponents'], (_req, res) => {
  res.json(gameList);
});

app.post(['/games', '/api/games'], (req, res) => {
  let manager: GameManager;
  try {
    manager = createGame(req.body);
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : 'Invalid table.' });
    return;
  }
  const gameId = randomUUID();
  games.set(gameId, { manager, hand: 0 });
  res.json({ id: gameId, state: manager.state() });
});

app.post('/save', async (req, res) => {
  const body = req.body as { gameId?: string };
  const gameId = body?.gameId ?? '';
  if (!gameId) {
    res.status(400).json({ status: 'error', message: 'gameId is required' });
    return;
  }
  const game = games.get(gameId);
  if (!game) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  await writeSaveFile(gameId, game);
  res.json({ status: 'ok', id: gameId });
});

app.post('/load', async (_req, res) => {
  const saved = await readSaveFile();
  if (!saved) {
    res.status(404).json({ status: 'error', message: 'No saved game found' });
    return;
  }
  const missing = saved.payload.players?.find(
    ({ ai }) =>
      ai.module &&
      ai.module !== 'Standard' &&
      !opponentList.some((entry) => entry.name === ai.module)
  );
  if (missing) {
    res
      .status(409)
      .json({
        status: 'error',
        message: 'Restore the character ' + missing.ai.module + ' before loading this save.',
      });
    return;
  }
  const manager = deserializeGame(saved.payload);
  const gameId = saved.id ?? randomUUID();
  games.set(gameId, { manager, hand: saved.hand });
  res.json({ status: 'ok', id: gameId, state: manager.state() });
});

app.get(['/games/:gameId', '/api/games/:gameId'], (req, res) => {
  const manager = games.get(req.params.gameId ?? '')?.manager;
  if (!manager) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  res.json({ id: req.params.gameId, state: manager.state() });
});

app.post(['/games/:gameId/mode', '/api/games/:gameId/mode'], (req, res) => {
  const gameId = req.params.gameId ?? '';
  const game = games.get(gameId);
  if (!game) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  const { manager } = game;
  const body = req.body as ChangeModeRequest;
  try {
    if (body?.mode !== 'start_round') {
      throw new Error('Unknown table command.');
    }
    manager.change_mode(body.mode);
    game.hand++;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid table command.';
    res.status(400).json({ status: 'error', message });
    return;
  }
  stats?.record(gameId, game.hand, manager);
  res.json({ id: gameId, state: manager.state() });
});

app.post(['/games/:gameId/action', '/api/games/:gameId/action'], (req, res) => {
  const gameId = req.params.gameId ?? '';
  const game = games.get(gameId);
  if (!game) {
    res.status(404).json({ status: 'error', message: 'Game not found' });
    return;
  }
  const { manager } = game;
  const body = req.body as ActionRequest;
  try {
    manager.poker_action(body.action, body.amount, body.indices, body.target);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown action error';
    res.status(400).json({ status: 'error', message });
    return;
  }
  stats?.record(gameId, game.hand, manager);
  res.json({ id: gameId, state: manager.state() });
});

app.post(['/games/:gameId/messages', '/api/games/:gameId/messages'], (req, res) => {
  const manager = games.get(req.params.gameId ?? '')?.manager;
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
  res.json(drained);
});

const publicDir = path.resolve(clientDir, 'public');
const gameHtml = path.resolve(clientDir, 'index.html');

app.get('/', (_req, res) => {
  res.sendFile(gameHtml);
});

if (media) {
  const serve = media;
  app.use((req, res, next) => {
    let name: string;
    try {
      name = decodeURIComponent(req.path);
    } catch {
      res.sendStatus(400);
      return;
    }
    if (!serve(name, req, res)) next();
  });
}

app.use(
  express.static(publicDir, {
    // Allow revalidation of editable files. Keep common table assets warm across games.
    setHeaders(res, file) {
      const folder = path.relative(publicDir, file).split(path.sep)[0];
      if (folder === 'cards' || folder === 'assets') {
        res.setHeader('Cache-Control', 'private, max-age=300');
      }
    },
  })
);

if (standalone) {
  // Let Windows choose an unused port. Only report it once the game can accept requests.
  const server = app.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address !== 'string') process.stdout.write(String(address.port) + '\n');
  });

  // The launcher owns this pipe. Closing it also stops the server if the launcher is killed.
  process.stdin.on('end', () => server.close());
  process.stdin.resume();
} else if (process.env.POKER_BOT_TRIAL === '1') {
  app.get('/trial', (_request, response) => {
    response.set('Cache-Control', 'no-store').sendFile(path.join(project, 'dist/bot-review/index.html'));
  });
  const port = Number(process.env.LOCAL_PORT ?? 3178);
  app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/trial'));
} else {
  app.listen(Number(process.env.LOCAL_PORT ?? 3000));
}
