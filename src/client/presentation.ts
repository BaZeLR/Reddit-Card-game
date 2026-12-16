import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Both hosts use the same credits, artwork and dialogue styles.
export const ui = fileURLToPath(new URL('./desktop/', import.meta.url));
const fonts = ['alegreya', 'cinzel', 'swash'];
export const presentationFiles = [
  'opening.css',
  'opening.js',
  'kitten.png',
  ...fonts.map((font) => 'fonts/' + font + '.woff2'),
];
export const fontNotices = fonts.map((font) => 'fonts/' + font + '-OFL.txt');

export function gamePage(html: string) {
  return html
    .replace('</head>', '  <link rel="stylesheet" href="./opening.css" />\n</head>')
    .replace('<main>', () => readFileSync(join(ui, 'opening.html'), 'utf8') + '<main>')
    .replace(
      '</body>',
      '  <script src="./opening.js"></script>\n  <script type="module" src="./static/deal.js"></script>\n</body>'
    );
}
