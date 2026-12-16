import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, sep } from 'node:path';
import { validateProfile, type CharacterProfile } from '../core/opponents/profile';
import { gameList, opponentList } from '../core/roster';

export class DuplicateCharacter extends Error {}

export function characterLibrary(root: string, standalone = false) {
  const profiles = join(root, standalone ? 'Characters' : 'src/server/core/opponents');
  const assets = standalone ? profiles : join(root, 'src/client/public/opponents');
  return {
    profiles,
    assets,
    paths(id: string) {
      return {
        media: join(assets, id, standalone ? 'art' : '') + sep,
        profile: join(profiles, id, 'character.json'),
      };
    },
  };
}

export function characterTaken({ id, name }: CharacterProfile) {
  const names = [id.toLowerCase(), name.toLowerCase()];
  return [...opponentList, ...gameList].some(
    (entry) =>
      names.includes(entry.name.toLowerCase()) || names.includes(entry.displayName.toLowerCase())
  );
}

export function createCharacter(input: unknown, root: string, standalone = false) {
  const profile = validateProfile(input);
  const { id, name } = profile;
  const library = characterLibrary(root, standalone);
  const { profiles, assets } = library;
  const { media, profile: file } = library.paths(id);
  const lock = join(profiles, '.creating-character');
  // A CLI import and a browser submission can use the same project.
  mkdirSync(profiles, { recursive: true });
  try {
    mkdirSync(lock);
  } catch (error) {
    if ((error as { code?: string }).code !== 'EEXIST') throw error;
    throw new DuplicateCharacter('Another character is being registered. Try again shortly.');
  }
  try {
    const conflict = 'That character ID or display name is already in use.';
    if (characterTaken(profile)) throw new DuplicateCharacter(conflict);
    // Profiles created since server startup aren't in the imported roster yet.
    const names = [id.toLowerCase(), name.toLowerCase()];
    for (const entry of readdirSync(profiles, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const json = library.paths(entry.name).profile;
      if (standalone && !existsSync(json)) continue; // Art may be in place before creation.
      if (names.includes(entry.name.toLowerCase())) throw new DuplicateCharacter(conflict);
      if (!standalone && existsSync(json)) {
        const other = JSON.parse(readFileSync(json, 'utf8'));
        if (names.includes(other.name.toLowerCase())) throw new DuplicateCharacter(conflict);
      }
    }

    if (existsSync(assets)) {
      const existing = readdirSync(assets).find(
        (folder) => folder.toLowerCase() === id.toLowerCase()
      );
      if (existing && existing !== id) {
        throw new DuplicateCharacter(
          `Use the same capitalization as the media folder ${existing}.`
        );
      }
      if (existing && !lstatSync(join(assets, existing)).isDirectory())
        throw new Error('Choose a regular folder for character art.');
    }
    mkdirSync(media, { recursive: true });
    const contents = JSON.stringify(profile, null, 2) + '\n';
    if (standalone) {
      writeFileSync(file, contents, { flag: 'wx' });
      return profile;
    }

    const registry = join(profiles, 'index.ts');
    const source = readFileSync(registry, 'utf8');
    const folder = join(profiles, id);
    const eol = source.includes('\r\n') ? '\r\n' : '\n';
    const prefix = source && !source.endsWith('\n') ? eol : '';
    const line = `export { default as ${id} } from './${id}/character.json';`;
    mkdirSync(folder);
    let created = false;
    try {
      writeFileSync(file, contents, { flag: 'wx' });
      created = true;
      appendFileSync(registry, prefix + line + eol);
    } catch (error) {
      if (created) unlinkSync(file);
      if (!readdirSync(folder).length) rmdirSync(folder);
      throw error;
    }
    return profile;
  } finally {
    rmdirSync(lock);
  }
}
