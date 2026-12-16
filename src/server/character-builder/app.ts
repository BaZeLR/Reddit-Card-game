import express, { type ErrorRequestHandler, type Response } from 'express';
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateProfile, type CharacterProfile } from '../core/opponents/profile';
import { getProfile, mediaFolder, opponentList, registerDuel } from '../core/roster';
import { characterLibrary, characterTaken, createCharacter, DuplicateCharacter } from './create';
import type { openMedia } from '../mediaArchive';

const here = dirname(fileURLToPath(import.meta.url));

// Both in-game and preview URLs serve only files listed in the profile.
function sendMedia(
  res: Response,
  profile: CharacterProfile,
  folder: string,
  file: string,
  media?: ReturnType<typeof openMedia>
) {
  const named =
    profile.portrait === file ||
    profile.openingMedia === file ||
    [...profile.wardrobe, ...profile.scenarios, ...profile.ending].some(
      (scene) => scene.media === file
    );
  if (media) {
    const name = '/opponents/' + mediaFolder(profile.id) + '/' + file;
    if (!named || !media(name, res.req, res)) res.sendStatus(404);
    return;
  }
  const path = join(folder, file);
  if (
    !named ||
    !lstatSync(path, { throwIfNoEntry: false })?.isFile() ||
    !realpathSync(path).startsWith(resolve(folder) + sep)
  ) {
    res.sendStatus(404);
    return;
  }
  res.sendFile(path);
}

export function builderApp(
  root: string,
  options: { game?: express.Express; runtime?: string; media?: ReturnType<typeof openMedia> } = {}
) {
  const { game, runtime } = options;
  const standalone = !!runtime;
  const ui = runtime ? join(runtime, 'builder') : resolve(here, '../../../tools/character-builder');
  const assets = join(runtime ?? join(root, 'src'), 'client/public/opponents');
  const library = characterLibrary(root, standalone);
  const app = express();
  const builtins = new Set(opponentList.map(({ name }) => name));

  // Also find drafts registered by the CLI while the project builder is running.
  function newProfiles() {
    const profiles: CharacterProfile[] = [];
    for (const entry of readdirSync(library.profiles, { withFileTypes: true })) {
      if (!entry.isDirectory() || builtins.has(entry.name)) continue;
      const file = library.paths(entry.name).profile;
      try {
        if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
        const profile = validateProfile(JSON.parse(readFileSync(file, 'utf8')));
        if (profile.id === entry.name && !characterTaken(profile)) profiles.push(profile);
      } catch (error) {
        // A malformed hand-edited character should not disable the other tables.
        console.warn('Skipping character ' + entry.name, error);
      }
    }
    return profiles;
  }

  function addToGame(profile: CharacterProfile) {
    if (!game || characterTaken(profile)) return;
    registerDuel(profile);
    if (standalone) {
      const folder = library.paths(profile.id).media;
      game.get<{ file: string[] }>('/opponents/' + profile.id + '/*file', (req, res) => {
        sendMedia(res, profile, folder, req.params.file.join('/'));
      });
    }
  }

  if (standalone) {
    mkdirSync(library.profiles, { recursive: true });
    for (const profile of newProfiles()) addToGame(profile);
  }

  app.use((req, res, next) => {
    const host = req.headers.host;
    const port = req.socket.localPort;
    if (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
    ) {
      res.status(403).json({ error: 'Open the builder on this computer.' });
      return;
    }
    if (req.method === 'POST' && req.headers.origin !== `http://${host}`) {
      res.status(403).json({ error: 'Submit characters from the local builder.' });
      return;
    }
    res.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'");
    res.set('Cache-Control', 'no-store');
    next();
  });

  for (const [url, file] of Object.entries({
    '/': 'index.html',
    '/style.css': 'style.css',
    '/app.js': 'app.js',
    '/template': 'template.json',
  })) {
    app.get(url, (_req, res) => res.sendFile(join(ui, file)));
  }
  app.get('/paths', (_req, res) => {
    res.json({ ...library.paths('{ID}'), standalone });
  });

  const profileFor = (id: string) =>
    getProfile(id) ?? (standalone ? undefined : newProfiles().find((profile) => profile.id === id));
  app.get('/characters', (_req, res) => {
    const roster = opponentList.map(({ name, displayName }) => ({ id: name, name: displayName }));
    if (!standalone) roster.push(...newProfiles().map(({ id, name }) => ({ id, name })));
    res.json(roster);
  });
  app.get('/characters/:id', (req, res) => {
    const profile = profileFor(req.params.id);
    if (profile) res.json(profile);
    else res.status(404).json({ error: 'Unknown character.' });
  });
  app.get<{ id: string; file: string[] }>('/media/:id/*file', (req, res) => {
    const profile = profileFor(req.params.id);
    if (!profile) {
      res.sendStatus(404);
      return;
    }
    const builtin = builtins.has(profile.id);
    const folder = builtin
      ? join(assets, mediaFolder(profile.id))
      : library.paths(profile.id).media;
    sendMedia(res, profile, folder, req.params.file.join('/'), builtin ? options.media : undefined);
  });

  app.post('/characters', express.json({ limit: '1mb' }), (req, res) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Send a JSON character profile.' });
      return;
    }
    const profile = createCharacter(req.body, root, standalone);
    addToGame(profile);
    const next = game
      ? 'Return to Choose a Table to play.'
      : 'Restart the local game server to play.';
    res
      .status(201)
      .json({
        message: `Created ${profile.name}. Copy your files to the art folder shown in Profile. ${next}`,
      });
  });
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = err instanceof DuplicateCharacter ? 409 : (err.status ?? (err.code ? 500 : 400));
    res.status(status).json({ error: err.message });
  };
  app.use(errors);
  return app;
}
