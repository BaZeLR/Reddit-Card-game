import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Export only versioned sections of the player changelog. The local release
// record is deliberately outside this file and the packaging inputs.
export function playerNotes() {
  const source = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const notes = new Map();
  for (const section of source.replaceAll('\r\n', '\n').split(/^## /m).slice(1)) {
    const [heading, ...lines] = section.split('\n');
    if (!/^(Windows|Reddit) v\d+(?:\.\d+){2,3}$/.test(heading)) continue;
    if (notes.has(heading)) throw new Error('Duplicate release in CHANGELOG.md: ' + heading);
    const body = lines.join('\n').trim().replace(/^### /gm, '').replaceAll('**', '');
    if (!body) throw new Error('Empty release notes for ' + heading);
    notes.set(heading, "Poker Lounge · What's new\n" + heading + '\n\n' + body + '\n');
  }
  return notes;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = new URL('../dist/release-notes/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  for (const [heading, text] of playerNotes()) {
    const name = 'Poker-Lounge-' + heading.replace(' ', '-') + '.txt';
    writeFileSync(new URL(name, directory), text);
    console.log('dist/release-notes/' + name);
  }
}
