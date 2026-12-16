// Launch the project's local server with a separate working folder for trial saves.
import './build.mjs';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
const session = new URL('../../dist/bot-review/session/', import.meta.url);
const folder = fileURLToPath(session);
mkdirSync(folder, { recursive: true });
process.chdir(folder);
process.env.LOCAL_PORT = '3178';
process.env.POKER_STANDALONE = '0';
process.env.POKER_LOG_FILE = fileURLToPath(new URL('play.log', session));
process.env.POKER_BOT_TRIAL = '1';
await import('../../src/server/local.ts');
