import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url);
const result = await build({
  entryPoints: [fileURLToPath(new URL('review.ts', here))],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false,
  plugins: [
    {
      name: 'omit-filesystem-log',
      setup(builder) {
        builder.onLoad({ filter: /[\\/]core[\\/]logger\.ts$/ }, () => ({
          contents: 'export function logEvent() {}',
        }));
      },
    },
  ],
});

let page = await readFile(new URL('page.html', here), 'utf8');
const fonts = new URL('../../src/client/desktop/fonts/', here);
for (const family of ['cinzel', 'swash', 'alegreya']) {
  const data = await readFile(new URL(family + '.woff2', fonts));
  const license = await readFile(new URL(family + '-OFL.txt', fonts), 'utf8');
  page = page.replace('@' + family + '@', data.toString('base64'));
  page += '\n<!-- ' + family + ' font license\n' + license + '\n-->';
}
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const out = new URL('../../dist/bot-review/', here);
await mkdir(out, { recursive: true });
await writeFile(
  new URL('index.html', out),
  page.replace('/* REVIEW */', () => code)
);
console.log('Updated dist/bot-review/index.html');
