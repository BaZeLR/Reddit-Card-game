import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { builderApp } from '../../src/server/character-builder/app';
import { createCharacter } from '../../src/server/character-builder/create';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (file) {
    try {
      const { id, name } = createCharacter(JSON.parse(readFileSync(file, 'utf8')), project);
      console.log(
        `Created ${name}. Place media in src/client/public/opponents/${id}/. Restart the local game server to see the new opponent.`
      );
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  } else {
    const port = Number(process.env.BUILDER_PORT ?? 3031);
    const server = builderApp(project).listen(port, '127.0.0.1', (error?: Error) => {
      if (error) {
        console.error(error.message);
        process.exitCode = 1;
        return;
      }
      const address = server.address();
      if (address && typeof address !== 'string') {
        console.log(`New Character Builder at http://127.0.0.1:${address.port}/`);
      }
    });
  }
}
