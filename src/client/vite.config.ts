import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { fontNotices, gamePage, presentationFiles, ui } from './presentation';

export default defineConfig(({ mode }) => {
  return {
    base: './',
    logLevel: 'warn',
    plugins: [
      {
        name: 'reddit-hall',
        transformIndexHtml: {
          order: 'pre',
          handler(html, { path }) {
            return path === '/index.html'
              ? html.replace('</body>', '<script type="module" src="./hall.ts"></script>\n</body>')
              : html;
          },
        },
      },
      {
        name: 'poker-presentation',
        apply: 'build',
        buildStart() {
          this.addWatchFile(join(ui, 'opening.html'));
          for (const fileName of [...presentationFiles, ...fontNotices]) {
            const file = join(ui, fileName);
            this.addWatchFile(file);
            this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
          }
          this.emitFile({
            type: 'asset',
            fileName: 'phaser-license.txt',
            source: readFileSync('../../node_modules/phaser/LICENSE.md'),
          });
        },
        transformIndexHtml(html, { path }) {
          if (path === '/preview.html') {
            return html.replace('</head>', '<link rel="stylesheet" href="./opening.css" /></head>');
          }
          return gamePage(html).replace(
            '<html lang="en">',
            '<html lang="en" data-platform="reddit">'
          );
        },
      },
    ],
    build: {
      outDir: '../../dist/client',
      emptyOutDir: true,
      sourcemap: false,
      rollupOptions: {
        input: {
          index: 'index.html',
          preview: 'preview.html',
          'static/deal': './phaser/deal.ts',
        },
        output: {
          entryFileNames: '[name].js',
          chunkFileNames: '[name].js',
          assetFileNames: '[name][extname]',
          sourcemapFileNames: '[name].js.map',
        },
      },
      ...(mode === 'production' && {
        minify: 'terser',
        terserOptions: {
          compress: {
            passes: 2,
          },
          mangle: true,
          format: {
            comments: false,
          },
        },
      }),
    },
  };
});
