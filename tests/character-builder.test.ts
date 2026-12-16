import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import express from 'express';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createCharacter, DuplicateCharacter } from '../src/server/character-builder/create';
import { builderApp } from '../src/server/character-builder/app';
import template from '../tools/character-builder/template.json';

const draft = {
  ...template,
  id: 'Probe',
  name: 'Table Guest',
  wardrobe: [{ ...template.wardrobe[0], item: 'hat' }],
};
const original = "export * as Vicki from './Vicki';\r\nexport * as Becky from './Becky';";
let root: string;
let opponents: string;
let registry: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'poker-builder-'));
  opponents = join(root, 'src/server/core/opponents');
  registry = join(opponents, 'index.ts');
  mkdirSync(opponents, { recursive: true });
  writeFileSync(registry, original);
});

afterEach(() => {
  if (dirname(resolve(root)) === resolve(tmpdir()) && basename(root).startsWith('poker-builder-')) {
    rmSync(root, { recursive: true, force: true });
  }
});

test('registers a complete profile once, retaining existing media and registry text', () => {
  const assets = join(root, 'src/client/public/opponents/Probe');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, 'existing.txt'), 'original');
  const result = createCharacter(draft, root);
  const file = join(opponents, 'Probe/character.json');
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(result);
  expect(result).toMatchObject(draft);
  expect(() => createCharacter({ ...draft, name: 'Replacement' }, root)).toThrow(
    DuplicateCharacter
  );
  expect(() => createCharacter({ ...draft, id: 'PROBE', name: 'Guest' }, root)).toThrow(
    DuplicateCharacter
  );
  expect(() => createCharacter({ ...draft, id: 'Another', name: 'table guest' }, root)).toThrow(
    DuplicateCharacter
  );
  expect(JSON.parse(readFileSync(file, 'utf8')).name).toBe(draft.name);
  expect(readFileSync(join(assets, 'existing.txt'), 'utf8')).toBe('original');
  expect(readFileSync(registry, 'utf8')).toBe(
    original + "\r\nexport { default as Probe } from './Probe/character.json';\r\n"
  );
});

test('invalid or conflicting input makes no project changes', () => {
  for (const id of [
    '../Away',
    'Other/Name',
    'CON',
    'Lpt1',
    'Vicki',
    'BECKY',
    'Standard',
    'Neumono',
  ]) {
    expect(() => createCharacter({ ...draft, id }, root)).toThrow();
  }
  expect(() => createCharacter({ ...draft, name: 'Victoria' }, root)).toThrow();
  expect(() => createCharacter({ ...draft, wardrobe: [] }, root)).toThrow();
  expect(readdirSync(opponents)).toEqual(['index.ts']);
  expect(readFileSync(registry, 'utf8')).toBe(original);
});

async function withBuilder(run: (url: string) => Promise<void>, app = builderApp(root)) {
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test port');
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

test('authoring app accepts only same-origin JSON and returns readable failures', async () => {
  await withBuilder(async (url) => {
    const post = (origin: string, type = 'application/json', body = JSON.stringify(draft)) =>
      fetch(url + '/characters', {
        method: 'POST',
        headers: { origin, 'content-type': type },
        body,
      });
    expect(await (await fetch(url + '/template')).json()).toEqual(template);
    expect((await fetch(url + '/server.ts')).status).toBe(404);
    expect((await post('https://example.org')).status).toBe(403);
    expect((await post(url, 'text/plain')).status).toBe(415);
    expect((await post(url, 'application/json', '{')).status).toBe(400);
    const invalid = await post(url, 'application/json', JSON.stringify(template));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toHaveProperty('error');
    const success = await post(url);
    expect(success.status).toBe(201);
    expect(await success.json()).toHaveProperty('message');
    expect(await (await fetch(url + '/characters/Probe')).json()).toEqual(draft);
    expect(readdirSync(join(root, 'src/client/public/opponents/Probe'))).toEqual([]);
    const duplicate = await post(url);
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toHaveProperty('error');
  });
});

test('opens existing and newly imported profiles and serves only named media', async () => {
  await withBuilder(async (url) => {
    const get = (path: string) => fetch(url + path);
    const names = await (await get('/characters')).json();
    expect(names).toContainEqual({ id: 'Vicki', name: 'Victoria' });
    expect(names).toContainEqual({ id: 'Becky', name: 'Becky' });
    expect(await (await get('/characters/Vicki')).json()).toMatchObject({
      id: 'Vicki',
      name: 'Victoria',
      brashness: -1,
      portrait: 'Vportrait.png',
    });
    expect((await get('/characters/Probe')).status).toBe(404);
    const saved = createCharacter(
      {
        ...draft,
        portrait: 'face.png',
        openingMedia: 'first.png',
        wardrobe: [{ ...draft.wardrobe[0], media: 'steps/hat off.png' }],
        scenarios: [{ trigger: 'fold', condition: 'always', line: 'fold', media: 'reaction.mp4' }],
        ending: [{ line: 'end', media: 'exit.png' }],
      },
      root
    );
    expect(await (await get('/characters')).json()).toContainEqual({
      id: draft.id,
      name: draft.name,
    });
    expect(await (await get('/characters/Probe')).json()).toEqual(saved);
    const assets = join(root, 'src/client/public/opponents/Probe');
    mkdirSync(join(assets, 'steps'));
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xfe]);
    for (const file of ['face.png', 'first.png', 'steps/hat off.png', 'reaction.mp4', 'exit.png']) {
      writeFileSync(join(assets, file), bytes);
      const response = await get('/media/Probe/' + file);
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    }
    writeFileSync(join(assets, 'other.png'), 'unlisted');
    for (const path of [
      '/media/Probe/other.png',
      '/media/Probe/steps',
      '/media/Unknown/face.png',
      '/media/Vicki/face.png',
      '/characters/..%2FProbe',
      '/media/Probe/..%2FProbe%2Fface.png',
    ]) {
      expect((await get(path)).status).toBe(404);
    }
  });
});

test.each([false, true])(
  'in-game authoring registers a playable duel (standalone %s)',
  async (standalone) => {
    // Each server starts with the shipped roster, like a fresh launcher process.
    async function start() {
      vi.resetModules();
      const { builderApp: mount } = await import('../src/server/character-builder/app');
      const roster = await import('../src/server/core/roster');
      const game = express();
      game.use('/builder', mount(root, { game, ...(standalone ? { runtime: root } : {}) }));
      return { game, ...roster };
    }

    const custom = {
      ...draft,
      strategy: 'counter',
      alternateStrategy: 'mirror',
      switchRate: 43,
      drinkPolicy: 'later',
      portrait: 'portrait.png',
      wardrobe: [
        { item: 'jacket', value: 75, line: 'I liked that jacket.', media: 'scenes/02.png' },
      ],
      dialogue: {
        ...template.dialogue,
        bet: ['Make it {0}.'],
        flirt: ['flirt one', 'flirt two'],
        turnedOn: ['admit'],
        drunk: ['another drink'],
        refuse: ['decline'],
      },
      scenarios: [
        { trigger: 'fold', condition: 'always', speaker: '', line: 'Again?', media: 'fold.mp4' },
      ],
    };
    const folder = standalone ? join(root, 'Characters/Probe') : join(opponents, 'Probe');
    const media = standalone
      ? join(folder, 'art')
      : join(root, 'src/client/public/opponents/Probe');
    const first = await start();
    await withBuilder(async (url) => {
      const paths = await (await fetch(url + '/builder/paths')).json();
      expect(paths.profile.replace('{ID}', draft.id)).toBe(join(folder, 'character.json'));
      expect(resolve(paths.media.replace('{ID}', draft.id))).toBe(media);
      expect(paths.standalone).toBe(standalone);
      mkdirSync(join(media, 'scenes'), { recursive: true });
      writeFileSync(join(media, 'portrait.png'), 'portrait');
      const post = () =>
        fetch(url + '/builder/characters', {
          method: 'POST',
          headers: { origin: url, 'content-type': 'application/json' },
          body: JSON.stringify(custom),
        });
      expect((await post()).status).toBe(201);
      expect((await post()).status).toBe(409);
      expect(await (await fetch(url + '/builder/media/Probe/portrait.png')).text()).toBe(
        'portrait'
      );
      expect(await (await fetch(url + '/builder/characters/Probe')).json()).toEqual(custom);
      expect(first.gameList.filter((seat) => seat.name === 'Probe')).toHaveLength(1);
      expect(first.detectModule(first.buildAI('Probe'))).toBe('Probe');
      expect(first.buildAI('Probe').betMessages).toEqual(custom.dialogue.bet);
      expect(first.buildAI('Probe')).toMatchObject({
        strategy: 'counter',
        alternateStrategy: 'mirror',
        switchRate: 43,
        drinkPolicy: 'later',
        flirtMessages: custom.dialogue.flirt,
        turnedOnMessages: custom.dialogue.turnedOn,
        drunkMessages: custom.dialogue.drunk,
        refuseMessages: custom.dialogue.refuse,
      });
      expect(JSON.parse(readFileSync(join(folder, 'character.json'), 'utf8'))).toEqual(custom);
    }, first.game);

    if (!standalone) {
      expect(readFileSync(registry, 'utf8')).toContain('export { default as Probe }');
      return;
    }
    expect(readFileSync(registry, 'utf8')).toBe(original);
    writeFileSync(join(media, 'scenes/02.png'), 'stage');
    writeFileSync(join(media, 'other.png'), 'private');
    const second = await start();
    expect(second.getProfile('Probe')).toEqual(custom);
    expect(second.gameList.find((seat) => seat.name === 'Probe')?.media).toEqual([
      '/opponents/Probe/portrait.png',
      '/opponents/Probe/scenes/02.png',
    ]);
    await withBuilder(async (url) => {
      expect(await (await fetch(url + '/opponents/Probe/scenes/02.png')).text()).toBe('stage');
      for (const file of ['other.png', 'character.json', '..%2Fcharacter.json']) {
        expect((await fetch(url + '/opponents/Probe/' + file)).status).toBe(404);
      }
    }, second.game);
  }
);
