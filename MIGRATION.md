# Devvit Web Migration

Local play and Devvit use the same game page and static files.

## Structure
- `src/client/index.html` is the game page for both environments.
- `src/client/preview.html` and `preview.ts` present the 18+ launch card. A tap opens the `game` entry point, which shows the credits and handles age confirmation.
- `src/client/presentation.ts` assembles the Windows and Reddit game pages using the same opening, fonts, artwork and Phaser deal. The Reddit page uses `/api` for game requests. The local Character Builder stays hidden on Reddit.
- `src/client/public/` contains the scripts, styles, cards and media.
- `src/server/local.ts` serves the game locally. `src/server/index.ts` runs the Devvit endpoints.

## Saved games
The shared client uses Save game and Load game in Settings. Local saves go to `local_saves/poker_save.json`. Devvit stores the active game under `poker_game:{gameId}` and a manual save under `poker_save:{postId}:{userId}` in Redis. The current client does not call the separate `/state` endpoints for automatic resume.

## Run / playtest
With dependencies installed, use the project CLI to update the development subreddit.
```bash
npm run build
npx devvit playtest poker_nights_dev
```

Run locally without Devvit
```bash
npm run local
```

## Add assets
Place game assets in `src/client/public/` under `assets`, `cards`, `opponents` or `static`. Match filename case exactly. Vite copies these files into `dist/client/` on each build. The top-level `assets/` directory holds Devvit post media.

## Debugging
- Check server logs for Redis state errors.
- If the UI fails to load, confirm `dist/client/index.html` exists after build.
- For save failures, inspect the responses from the save and load endpoints.

## Smoke test checklist
1. Launch a game from the Reddit preview and start a round.
2. Confirm that both opponents load their media.
3. Save from Settings, change the game state and load the saved game.
4. Confirm that the saved hand and balances return.
