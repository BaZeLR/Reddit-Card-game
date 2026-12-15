import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import type { Request, Response } from 'express';

const packs = ['characters', 'images', 'audio', 'videos'] as const;
type Entry = [path: string, size: number];
const overhead = 12 + 16; // nonce followed by authentication tag

function seal(key: Buffer, name: string, bytes: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(name));
  const encrypted = cipher.update(bytes);
  cipher.final();
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

function unseal(key: Buffer, name: string, bytes: Buffer) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(name));
  cipher.setAuthTag(bytes.subarray(12, overhead));
  const plain = cipher.update(bytes.subarray(overhead));
  cipher.final();
  return plain;
}

// Called only on the private staging copy. Each pack contains a length-prefixed,
// encrypted index followed by independently authenticated files in index order.
export function packMedia(staged: string, dataDir: string, key: Buffer) {
  mkdirSync(dataDir, { recursive: true });
  const groups: Record<(typeof packs)[number], string[]> = {
    characters: [],
    images: [],
    audio: [],
    videos: [],
  };
  const paths = readdirSync(staged, { recursive: true, withFileTypes: true });
  for (const item of paths) {
    if (!item.isFile()) continue;
    const file = '/' + relative(staged, join(item.parentPath, item.name)).split(sep).join('/');
    const ext = extname(file).toLowerCase();
    if (ext === '.js' || ext === '.css') continue;
    if (ext === '.mp4' || ext === '.webm') groups.videos.push(file);
    else if (ext === '.mp3' || ext === '.ogg' || ext === '.wav') groups.audio.push(file);
    else if (file.startsWith('/opponents/')) groups.characters.push(file);
    else groups.images.push(file);
  }

  for (const pack of packs) {
    const index: Entry[] = [];
    const blocks = groups[pack].map((name) => {
      const bytes = readFileSync(join(staged, name));
      index.push([name, bytes.length]);
      return seal(key, name, bytes);
    });
    const directory = seal(key, pack, Buffer.from(JSON.stringify(index)));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(directory.length);
    writeFileSync(join(dataDir, pack + '.dat'), Buffer.concat([length, directory, ...blocks]));
    for (const name of groups[pack]) unlinkSync(join(staged, name));
  }
  for (const entry of paths.reverse()) {
    if (!entry.isDirectory()) continue;
    const dir = join(entry.parentPath, entry.name);
    if (!readdirSync(dir).length) rmdirSync(dir);
  }
}

function read(fd: number, offset: number, size: number) {
  const bytes = Buffer.alloc(size);
  if (readSync(fd, bytes, 0, size, offset) !== size) throw new Error('Truncated media archive');
  return bytes;
}

export function openMedia(dataDir: string, key: Buffer) {
  const files = new Map<string, { archive: string; offset: number; size: number }>();
  for (const pack of packs) {
    const archive = join(dataDir, pack + '.dat');
    const fd = openSync(archive, 'r');
    try {
      const length = read(fd, 0, 4).readUInt32BE();
      const total = fstatSync(fd).size;
      if (length > total - 4 || length > 16 * 1024 * 1024) throw new Error('Invalid media index');
      const index: Entry[] = JSON.parse(unseal(key, pack, read(fd, 4, length)).toString());
      let offset = 4 + length;
      for (const [name, size] of index) {
        files.set(name, { archive, offset, size });
        offset += size + overhead;
      }
      if (offset !== total) throw new Error('Invalid archive length');
    } finally {
      closeSync(fd);
    }
  }

  return (name: string, req: Request, res: Response) => {
    const entry = files.get(name);
    if (!entry || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    const { archive, offset, size } = entry;
    let bytes: Buffer;
    try {
      const fd = openSync(archive, 'r');
      try {
        bytes = unseal(key, name, read(fd, offset, size + overhead));
      } finally {
        closeSync(fd);
      }
    } catch {
      res.sendStatus(500);
      return true;
    }

    res.set({ 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' });
    const ranges = req.range(size);
    if (ranges === -1) {
      res
        .status(416)
        .set('Content-Range', 'bytes */' + size)
        .end();
      return true;
    }
    if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) {
      const { start, end } = ranges[0]!;
      res.status(206).set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
      bytes = bytes.subarray(start, end + 1);
    }
    res.type(extname(name)).set('Content-Length', String(bytes.length));
    res.end(req.method === 'HEAD' ? undefined : bytes);
    return true;
  };
}
