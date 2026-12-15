import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import express from 'express';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { openMedia, packMedia } from '../src/server/mediaArchive';

const portrait = '/opponents/Probe/scenes/table guest.png';
const video = '/opponents/Probe/clips/deal.mp4';
const audio = '/assets/SFX/chips.mp3';
const font = '/fonts/alegreya.woff2';
const samples = new Map(
  [portrait, '/cards/backred.png', '/assets/table only.png', '/kitten.png', video, audio, font].map(
    (file) => [file, randomBytes(64)] as const
  )
);
const key = randomBytes(32);
let root: string;
let staged: string;
let data: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'poker-media-'));
  staged = join(root, 'public');
  data = join(root, 'data');
  for (const [file, bytes] of samples) {
    const target = join(staged, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
  writeFileSync(join(staged, 'app.js'), 'game');
  writeFileSync(join(staged, 'styles.css'), 'styles');
  packMedia(staged, data, key);
});

afterEach(() => {
  if (dirname(resolve(root)) === resolve(tmpdir()) && basename(root).startsWith('poker-media-')) {
    rmSync(root, { recursive: true, force: true });
  }
});

test('moves only media into encrypted archives without plaintext names or content', () => {
  const archives = readdirSync(data).sort();
  expect(archives).toEqual(['audio.dat', 'characters.dat', 'images.dat', 'videos.dat']);
  const packed = Buffer.concat(archives.map((name) => readFileSync(join(data, name))));
  for (const [file, bytes] of samples) {
    expect(existsSync(join(staged, file))).toBe(false);
    expect(packed.includes(basename(file))).toBe(false);
    expect(packed.includes(bytes)).toBe(false);
  }
  expect(readFileSync(join(staged, 'app.js'), 'utf8')).toBe('game');
  expect(readFileSync(join(staged, 'styles.css'), 'utf8')).toBe('styles');
});

test('rejects a wrong key and a one-byte modification of the encrypted index', () => {
  expect(() => openMedia(data, randomBytes(32))).toThrow();
  const name = join(data, 'characters.dat');
  const bytes = readFileSync(name);
  bytes[32] = bytes[32]! ^ 1;
  writeFileSync(name, bytes);
  expect(() => openMedia(data, key)).toThrow();
});

async function withServer(run: (url: string) => Promise<void>) {
  const serve = openMedia(data, key);
  const app = express();
  app.use((req, res, next) => {
    if (!serve(decodeURIComponent(req.path), req, res)) next();
  });
  app.get('/opponents', (_req, res) => res.json(['Probe']));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test port');
    await run('http://127.0.0.1:' + address.port);
  } finally {
    server.close();
  }
}

test('serves exact bytes at existing URLs and lets other routes handle misses', async () => {
  await withServer(async (url) => {
    for (const [file, bytes] of samples) {
      const response = await fetch(url + file);
      expect(response.status).toBe(200);
      if (file === font) expect(response.headers.get('content-type')).toContain('font/woff2');
      expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    }
    const head = await fetch(url + video, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toContain('video/mp4');
    expect(head.headers.get('content-length')).toBe('64');
    expect(head.headers.get('accept-ranges')).toBe('bytes');
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    expect(await (await fetch(url + '/opponents')).json()).toEqual(['Probe']);
    expect((await fetch(url + '/opponents/Unknown/missing.png')).status).toBe(404);
    expect((await fetch(url + '/data/characters.dat')).status).toBe(404);
  });
});

test('supports video seeks, audio suffix ranges and unsatisfiable requests', async () => {
  await withServer(async (url) => {
    const range = (file: string, bytes: string) =>
      fetch(url + file, { headers: { Range: 'bytes=' + bytes } });
    const middle = await range(video, '7-22');
    expect(middle.status).toBe(206);
    expect(middle.headers.get('content-range')).toBe('bytes 7-22/64');
    expect(Buffer.from(await middle.arrayBuffer())).toEqual(samples.get(video)!.subarray(7, 23));
    const tail = await range(audio, '-8');
    expect(tail.status).toBe(206);
    expect(tail.headers.get('content-range')).toBe('bytes 56-63/64');
    expect(Buffer.from(await tail.arrayBuffer())).toEqual(samples.get(audio)!.subarray(-8));
    const beyond = await range(video, '64-');
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get('content-range')).toBe('bytes */64');
  });
});

test('rejects a modified payload before sending even a partial response', async () => {
  const name = join(data, 'videos.dat');
  const bytes = readFileSync(name);
  bytes[bytes.length - 1] = bytes.at(-1)! ^ 1;
  writeFileSync(name, bytes);
  await withServer(async (url) => {
    const response = await fetch(url + video, { headers: { Range: 'bytes=0-7' } });
    expect(response.status).toBe(500);
    expect((await fetch(url + portrait)).status).toBe(200);
  });
});
