import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { presentationFiles } from '../src/client/presentation';
import { getProfile, mediaFolder, opponentList } from '../src/server/core/roster';

const sync = process.argv.includes('--sync');
const full = process.argv.includes('--full');
const root = 'src/client/public/';
const icon = 'tools/windows/PokerLounge.ico';

// Use the downloaded Git index as the public asset manifest. checkout-index without
// --force never replaces a working file and never restores a staged deletion.
const tracked = existsSync('.git')
  ? execFileSync('git', ['ls-files', '-z', '--', 'assets', root, 'src/client/desktop', icon], {
      encoding: 'utf8',
    })
      .split('\0')
      .filter((file) => /\.(?:png|jpe?g|svg|webp|avif|gif|ico|dat|mp3|mp4|woff2)$/i.test(file))
  : [];
if (sync && tracked.length) {
  const missing = tracked.filter((file) => !existsSync(file));
  if (missing.length) {
    execFileSync('git', ['checkout-index', '-z', '--stdin'], { input: missing.join('\0') + '\0' });
    console.log('Restored from Git:', missing.length);
  }
}

const required = new Set([
  icon,
  ...tracked,
  ...presentationFiles.map((f) => 'src/client/desktop/' + f),
]);
const scenes = new Set<string>();
for (const seat of opponentList) {
  scenes.add(seat.portrait);
  for (const path of seat.media) scenes.add(path);
  for (const event of getProfile(seat.name)!.scenarios) {
    if (event.media) scenes.add('/opponents/' + mediaFolder(seat.name) + '/' + event.media);
  }
}

// Check case even on Windows, since these names are also served on case-sensitive hosts.
const files = new Set(
  readdirSync(root, { recursive: true, encoding: 'utf8' }).map(
    (f) => root + f.replaceAll('\\', '/')
  )
);
function available(file: string) {
  if (file.startsWith(root) && !files.has(file)) return false;
  const stat = statSync(file, { throwIfNoEntry: false });
  return stat?.isFile() && stat.size > 0;
}

const broken = [...required].filter((file) => !available(file));
const missing = [...scenes].map((url) => root + url.slice(1)).filter((file) => !available(file));
if (broken.length) {
  console.error('Missing or empty project assets:\n' + broken.join('\n'));
  process.exitCode = 1;
}
console.log(
  'Git media:',
  tracked.length,
  '| Seat profiles:',
  opponentList.length,
  '| Roster files:',
  scenes.size - missing.length,
  'of',
  scenes.size
);
if (missing.length) {
  console.warn('Separate opponent media required in ' + root + 'opponents/ for the full roster.');
  if (full) {
    console.error(missing.join('\n'));
    process.exitCode = 1;
  }
}
