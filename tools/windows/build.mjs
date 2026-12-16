import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { playerNotes } from '../release-notes.mjs';

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Build Poker Lounge using 64-bit Node.js on Windows.');
}

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, '../..');
const share = process.argv.includes('--zip');
const desktop = share || process.argv.includes('--desktop');
const output = path.join(root, share ? 'dist' : desktop ? 'dist/desktop' : 'dist/windows');
const exe = path.join(output, 'Start.exe');
const icon = path.join(tools, 'PokerLounge.ico');
const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');

// The Windows MSI may omit the runtime's license file. Fetch only the matching notice.
async function nodeLicense() {
  const local = path.join(path.dirname(process.execPath), 'LICENSE');
  if (existsSync(local)) return readFileSync(local, 'utf8');
  const response = await fetch(
    'https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE',
    {
      signal: AbortSignal.timeout(20000),
    }
  );
  if (!response.ok) throw new Error('Node.js license download failed: ' + response.status);
  return response.text();
}

async function stageGame(dir) {
  const game = path.join(dir, 'game');
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: ['src/server/local.ts'],
    outfile: path.join(game, 'server/local.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    banner: {
      js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
    metafile: true,
  });
  copyFileSync(process.execPath, path.join(game, 'node.exe'));
  cpSync(path.join(root, 'src/client/public'), path.join(game, 'client/public'), {
    recursive: true,
  });
  const html = path.join(root, 'src/client/index.html');
  const index = path.join(game, 'client/index.html');
  const notices = ['Node.js ' + process.version, await nodeLicense()];
  if (desktop) {
    const { ui, presentationFiles, fontNotices, gamePage } = await import(
      '../../src/client/presentation.ts'
    );
    const assets = path.join(game, 'client/public');
    mkdirSync(path.join(assets, 'fonts'), { recursive: true });
    for (const name of presentationFiles) {
      copyFileSync(path.join(ui, name), path.join(assets, name));
    }
    for (const name of fontNotices) {
      notices.push(name, readFileSync(path.join(ui, name), 'utf8'));
    }
    const deal = await build({
      absWorkingDir: root,
      entryPoints: ['src/client/phaser/deal.ts'],
      outfile: path.join(game, 'client/public/static/deal.js'),
      bundle: true,
      minify: true,
      metafile: true,
    });
    Object.assign(metafile.inputs, deal.metafile.inputs);
    writeFileSync(index, gamePage(readFileSync(html, 'utf8')));
  } else {
    copyFileSync(html, index);
  }
  copyFileSync(icon, path.join(game, 'client/public/favicon.ico'));
  mkdirSync(path.join(game, 'builder'));
  for (const name of ['index.html', 'style.css', 'app.js', 'template.json']) {
    copyFileSync(path.join(tools, '../character-builder', name), path.join(game, 'builder', name));
  }
  copyFileSync(path.join(root, 'LICENSE'), path.join(game, 'LICENSE'));

  const packages = new Set();
  for (const file of Object.keys(metafile.inputs)) {
    const pkg = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/);
    if (pkg) packages.add(pkg[0]);
  }
  for (const pkg of packages) {
    const folder = path.join(root, pkg);
    const name = readdirSync(folder).find((s) => /^licen[cs]e\b/i.test(s));
    if (!name) throw new Error('Missing license for ' + pkg);
    notices.push(pkg, readFileSync(path.join(folder, name), 'utf8'));
  }
  writeFileSync(path.join(game, 'Third-party notices.txt'), notices.join('\n\n'));
}

function packageGame(dir) {
  const options = { cwd: dir, stdio: 'inherit', windowsHide: true };
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
        "[IO.Compression.ZipFile]::CreateFromDirectory('game','game.zip','Optimal',$false)",
    ],
    options
  );
  execFileSync(
    compiler,
    [
      '/nologo',
      '/target:winexe',
      '/platform:x64',
      '/optimize+',
      '/out:Start.exe',
      '/reference:System.IO.Compression.dll',
      '/reference:System.IO.Compression.FileSystem.dll',
      '/reference:System.Windows.Forms.dll',
      '/reference:System.Drawing.dll',
      '/win32icon:' + icon,
      '/resource:game.zip,PokerLounge.zip',
      path.join(tools, 'Launcher.cs'),
    ],
    options
  );
  renameSync(path.join(dir, 'Start.exe'), exe);
  console.log('Built ' + exe + ' (' + (statSync(exe).size / 1048576).toFixed(1) + ' MiB)');
}

async function packageDesktop(temp) {
  // Cargo owns the desktop release number, including the Windows version resource.
  const metadata = JSON.parse(
    execFileSync('cargo', ['metadata', '--locked', '--no-deps', '--format-version', '1'], {
      cwd: path.join(root, 'src-tauri'),
      encoding: 'utf8',
      windowsHide: true,
    })
  );
  const { version } = metadata.packages.find((pkg) => pkg.name === 'poker-lounge');
  const key = randomBytes(32);
  const folder = path.join(temp, 'Poker Lounge v' + version);
  const zip = 'Poker-Lounge-v' + version + '-Windows-x64.zip';
  // Build just the host. Stage this release separately so a running desktop stays untouched.
  const config = { build: { beforeBuildCommand: null }, bundle: { resources: [] } };
  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
      'build',
      '--no-bundle',
      '--config',
      JSON.stringify(config),
    ],
    {
      cwd: root,
      env: { ...process.env, POKER_MEDIA_KEY: key.toString('hex') },
      stdio: 'inherit',
      windowsHide: true,
    }
  );
  await stageGame(folder);
  const { packMedia } = await import('../../src/server/mediaArchive.ts');
  packMedia(path.join(folder, 'game/client/public'), path.join(folder, 'game/data'), key);
  copyFileSync(
    path.join(root, 'src-tauri/target/release/poker-lounge.exe'),
    path.join(folder, 'Poker Lounge.exe')
  );
  const guide = readFileSync(path.join(tools, 'Read me.txt'), 'utf8');
  writeFileSync(path.join(folder, 'Read me.txt'), guide.replace('{version}', version));
  const notes = playerNotes().get('Windows v' + version);
  if (notes) writeFileSync(path.join(folder, "What's new.txt"), notes);
  else console.warn('No Windows release notes for v' + version + ' in CHANGELOG.md');
  execFileSync(
    path.join(process.env.SystemRoot, 'System32/tar.exe'),
    ['-acf', zip, path.basename(folder)],
    {
      cwd: temp,
      stdio: 'inherit',
      windowsHide: true,
    }
  );
  renameSync(path.join(temp, zip), path.join(output, zip));
  console.log('Built ' + path.join(output, zip));
}

mkdirSync(output, { recursive: true });
const temp = mkdtempSync(path.join(output, '.build-'));
try {
  if (share) {
    await packageDesktop(temp);
  } else if (desktop) {
    await stageGame(temp);
    const dest = path.join(output, 'game');
    if (existsSync(dest)) {
      if (realpathSync(dest) !== path.join(realpathSync(output), 'game')) {
        throw new Error('Refusing to replace a redirected desktop build directory.');
      }
      // On Windows this fails before changing any files if the app is still using node.exe.
      renameSync(dest, path.join(temp, 'previous'));
    }
    renameSync(path.join(temp, 'game'), dest);
  } else {
    await stageGame(temp);
    packageGame(temp);
  }
} finally {
  if (path.dirname(realpathSync(temp)) === realpathSync(output)) {
    rmSync(temp, { recursive: true, force: true });
  }
}
