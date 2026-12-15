# Reddit Poker Game 🃏

A complete 5-card draw poker game with strip poker mechanics, built for Reddit using Devvit.

## 🎮 Features

- **Full Poker Logic**: 5-card draw poker with betting rounds, drawing phase, and showdown
- **Choose a table**. Pick one of seventeen duels, including Aggeia, Maolla and Alice Two, or play Polo against Pilon and Rokoa in [Neumono](docs/character-builder.md#neumono).
- **Strip Poker Mechanics**: Each character has a wardrobe with individually priced items
- **Shared HTML interface** with a mobile action drawer for local play and Devvit
- **Rich Audio/Visual**: Sound effects, animations, and custom artwork
- **Local Testing**: Complete local development server

## 🚀 Quick Start

### Development checkout

The public development branch contains the code, character profiles, tests and licensed fonts. Keep the separately supplied media in its original layout. For a fresh checkout, restore the following from the matching development workspace before building or testing the full roster.

- `src/client/public/opponents/` contains each table's artwork and clips. Merge the complete folder with the two original opponents already in Git. The three Neumono seats share one folder.
- `src/client/desktop/kitten.png` is the opening and Reddit preview emblem.
- `tools/windows/PokerLounge.ico` is the Windows application icon.

After restoring media, run `npm ci`, `npm run type-check`, `npm run lint`, `npx vitest run tests` and `npm run build`. The Windows distribution archives are runtime assets. A source build uses the original media paths above.

### Poker Lounge desktop on Windows

For the packaged release, extract [Poker-Lounge-Windows-x64.zip](dist/Poker-Lounge-Windows-x64.zip) and open **Poker Lounge.exe** in the extracted **Poker Lounge** folder. Press **Esc** to skip the opening credits or choose **Replay intro** on the age screen to hear the soundtrack. Click **Aa** at the table to cycle through dialogue fonts.

The local development build lives in [dist/desktop](dist/desktop/Poker%20Lounge.exe). Keep the adjacent `game` folder with the executable. Both builds include the local Node runtime and use Windows WebView2. Players do not need Rust, npm or a separate Node installation.

The desktop app stores saves under `%LOCALAPPDATA%\poker.lounge.desktop\local_saves` and custom opponents under `%LOCALAPPDATA%\poker.lounge.desktop\Characters`. It leaves the browser launcher's data in place. Use **Add opponent → Open Character Builder** to see the current paths.

### Building the desktop app

Use 64-bit Windows, Node.js 20+, WebView2, MSVC C++ Build Tools, the Windows SDK and stable Rust with the minimal MSVC profile. Run commands from the folder containing `package.json`. Open a new terminal after installing Rust.

| Command | Result |
| --- | --- |
| `npm ci` | Installs the locked dependencies on a fresh checkout, including Phaser and the Tauri CLI. |
| `npm run desktop` | Builds and launches a Tauri development window. Restart it after editing the game. |
| `npm run build:desktop` | Rebuilds the portable Windows folder in `dist/desktop`. Close the app first. |
| `npm run package:desktop` | Builds [Poker-Lounge-Windows-x64.zip](dist/Poker-Lounge-Windows-x64.zip) from source with encrypted media. |
| `npm run local` | Serves the shared game in a browser for web development. |

### Sharing the Windows game

Share the ZIP from `npm run package:desktop`. Extract it completely, then open **Poker Lounge.exe** inside **Poker Lounge**. Keep the executable and its `game` folder together. Close both the table and the character builder to exit. The recipient needs Windows x64 and WebView2.

This command builds in a separate temporary directory. It leaves `dist/desktop` and your editable art in `src/client/public` alone. It includes the built-in roster and excludes saves, logs and player-created characters.

The four archives in `game/data` contain opponent artwork (`characters.dat`), interface artwork and cards (`images.dat`), movies (`videos.dat`) and sounds (`audio.dat`). The runtime decrypts the requested file in memory and checks its integrity before serving it. The character profiles and dialogue remain part of the bundled game code.

Each release uses a new AES-256-GCM key embedded in its Windows executable. Keep files from the same build together. There is no ZIP password. The protection discourages casual copying. Someone with the working app can still recover the media.

### Windows browser launcher

Double-click **[Start.exe](dist/windows/Start.exe)** on 64-bit Windows. You can move just this file to another folder. It opens Poker Lounge in Chrome or your default browser and runs offline. The game listens only on this computer.

- Use **Settings → Save game** before closing the tab. **Settings → Load game** restores the last saved hand. The app keeps its own save in `%LOCALAPPDATA%\Poker Lounge\local_saves`, separate from development saves.
- Double-click the poker chip in the Windows tray to reopen the game. Right-click it to open the saves folder or **Exit Poker Lounge**. Closing a browser tab leaves the local server running.
- To rebuild, exit Poker Lounge first. With 64-bit Node.js 20+, project dependencies, Windows PowerShell and the .NET Framework 4.8 compiler installed, run `npm run build:windows`. The build uses the installed Node runtime and downloads its license if missing. The finished app needs no Node installation.

### Janet After Dark

Choose **Janet** for the original illustrations and dialogue. **Janet After Dark** has its own portrait, five night-time scenes and new dialogue for the same three-item wager. Both versions keep separate IDs for saved games.

### Add your own opponent

On **Choose a Table**, click **＋ Add opponent → Open Character Builder**. The [illustration and dialogue guide](docs/character-builder.md) walks through the fields and file locations. In the Windows app, right-click the tray chip and choose **Open characters folder** to find your creations.

### Development prerequisites
- Node.js 20+
- npm or yarn

### Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start local server:**
   ```bash
   npm run local
   ```

3. **Open browser:**
   - Navigate to `http://localhost:3000`
   - Use **Next** and **Previous** to browse the roster. Pick **Neumono** for three players or choose any **Duel**. A direct link such as `/?duel=Patricia` starts that duel after age confirmation using the default player name.
   - Test mobile drawer and strip mechanics

### Reddit playtest

The project pins the Devvit CLI and web SDK together. Run `npm ci` on a fresh checkout. Check the active account with `npx devvit whoami` and use `npx devvit login` if needed.

```bash
npm run build
npx devvit playtest poker_nights_dev
```

Open [r/poker_nights_dev](https://www.reddit.com/r/poker_nights_dev/?playtest=poker-nights) and choose **Open game**. After the credits, confirm your age to see the tables. Use **Settings → Save game** and **Load game** on the same post and account. Character creation stays in the local and Windows editions.

Stop the watcher with Ctrl+C. The test build stays installed on the development subreddit. See the [Devvit playtest guide](https://developers.reddit.com/docs/guides/tools/playtest).

### Reddit Hall of Fame

Open **Hall of Fame** beside the table selection controls, or from the match result. **Achievements** shows your table checklist and milestones for your first win, five, ten, all tables and Neumono.

Beat a different table in a standard match to gain a point. All opponents must be eliminated. Neumono counts as one table. Replaying a win, loading a save or winning an individual hand adds no extra points. Counting starts with this update because old totals lack table IDs.

Progress belongs to your signed-in Reddit account within that subreddit. It starts private. **Join board** lets the community see your Reddit username and score if you place in the top ten. **Leave board** removes the listing and keeps your progress. Equal scores share a rank. Reverse username order breaks ties for the ten displayed places. Guests can read the board.

The [server](src/server/hall.ts) records victories directly from the game engine. Run `npx vitest run tests/reddit-games.test.ts` for the HTTP tests. See [sharing the Reddit game](docs/reddit-posting.md) for posting rules and a draft announcement.

### Owner statistics on Reddit

Open the game in the community you want to check. Choose **Hall of Fame → Private stats** and press **Refresh** to read the latest figures. The [server](src/server/statistics.ts) checks the Reddit account ID against the app owner on every request. Subreddit moderators and other players have no access. Each installation keeps its own totals.

- **Players** counts other signed-in accounts after a successful deal or move at a standard table. Opening the post, viewing the roster and loading saves do not count. Guests and the app owner's games are excluded.
- **Today** follows UTC. **Last 7 days** includes today and the six preceding UTC dates. **Returning** counts accounts that played on at least two distinct UTC dates.
- **Started** counts a match at its first observed deal or move. A match resumed from before the update can enter the totals this way. **Completed** counts the first game-over result for each match. Win and loss percentages use completed matches. A replay of a completed save cannot add another result.
- **Active time** estimates the average across completed matches, omitting gaps longer than five minutes between deals or moves. Popular tables are sorted by starts. A three-seat game counts as one match.

Tracking starts with the statistics update. The dashboard returns aggregates only. Redis stores a community-specific hash of each participating account ID as a key for the last active date and return status. A separate match record tracks elapsed activity until it is replaced by a completion marker. If recording fails after a game action commits, gameplay continues and that activity may be missing from the totals.

After an app ownership transfer, check the owner ID with `npx devvit view poker-nights --json` and update `APP_OWNER_ID` in the server before deploying.

## 🎯 Game Features

### Poker Mechanics
- **Betting Rounds**: First round betting, draw phase, second round betting
- **Hand Evaluation**: Full poker hand ranking (Royal Flush → High Card)
- **AI strategy** uses each character’s betting style and current hand.
- **Debt System**: Go into debt and strip clothes to continue playing

### Strip Poker
- **Individual stages** follow the chosen character’s wardrobe and ending scenes.
- **Visual Feedback**: Custom artwork for each strip stage
- **Strategic Gameplay**: Risk losing clothes vs folding/calling

### UI/UX
- **Mobile Responsive**: Touch-friendly interface with action drawer
- **Audio Effects**: Sound feedback for actions and results
- **Smooth Animations**: Card dealing, betting, and transitions
- **Accessibility**: Screen reader support and keyboard navigation

## 🏗️ Architecture

```
src/
├── client/          # Local and Devvit client
│   ├── index.html   # Game page
│   ├── desktop/     # Opening credits, tavern, frame, dialogue styles and licensed fonts
│   ├── presentation.ts # Shared Windows and Reddit page assembly
│   ├── phaser/      # Windows and Reddit card-back animation
│   ├── preview.html # Reddit post preview
│   └── public/      # Game scripts, styles and media
├── server/          # Game logic and API
│   ├── core/        # Poker engine, AI, cards
│   ├── local.ts     # Local server for browser and desktop play
│   └── index.ts     # Devvit server
└── shared/          # Shared API types
src-tauri/           # Windows host, window settings and Cargo lockfile
tools/windows/       # Shared packaging for both Windows launchers
tools/character-builder/ # Character editor and template
```

### Key Components

- **GameManager**: Core poker logic and state management
- **StandardCharacter**: AI opponent behavior and dialogue
- **Victoria**: Custom AI with personality and strip messages
- **Becky**: Brash, bluff-heavy AI with video-based strip stages
- [**Library opponents**](docs/character-builder.md#library-duels) use their original py-poker dialogue and individual wardrobes.
- Edit `src/client/index.html` and `src/client/public/static/` for the shared game. Phaser draws the moving card back on Windows and Reddit. The existing client controls dealing and reveals.
- **Desktop host**: Rust starts the same local server on an available loopback port and opens a Tauri window. Closing the app ends its server. Edit the sources above. The build regenerates `dist/` and `src-tauri/target/`.

## 📋 Game Flow

1. **Start Round**: Deal 5 cards, post antes
2. **First Betting**: Bet/raise/stay/call/fold
3. **Draw Phase**: Discard and draw new cards
4. **Second Betting**: Final betting round
5. **Showdown**. Reveal active hands and split the pot on exact ties.
6. **Settlement**. Apply the payout, recalculate the items backing each debt and eliminate seats with exhausted credit.

## 🎨 Customization

### New Character Builder

Run `npm run character:builder` and open [the local builder](http://127.0.0.1:3031/). Start with the [blank template](tools/character-builder/template.json) or inspect an existing character. The [authoring guide](docs/character-builder.md) covers original dialogue, media paths, item prices, conditional events and playing the finished character.

### Modifying Game Rules
- Edit betting limits in `GameManager`
- Adjust AI behavior in `StandardCharacter`
- Modify hand evaluation in `StandardCharacter.ts`

## 🐛 Troubleshooting

### Common Issues

**Mobile drawer doesn't close:**
- Check that `setControlsOpen(false)` is called in all action handlers
- Verify `src/client/public/static/app.js` has the latest changes

**Missing character stages**

Check the wardrobe order, item values, ending scenes and media paths in [the builder](docs/character-builder.md). Restart the game server after registering a new profile.

**Devvit deployment fails:**
- Run `npm run build` first
- Ensure you're logged in with `npx devvit login`
- Check that your subreddit exists and you have permissions

### Development Commands

```bash
# Full rebuild
npm run build

# Type checking
npm run type-check

# Local testing
npm run local

# Reddit testing
npm run dev:devvit
```

## 📖 Documentation

- [Poker audit](docs/poker-audit.md) covers tested rules, pot accounting, known defects and reproduction steps.
- [Game flow](docs/game-flow.md) maps the game stages and code.
- `docs/ui-dev.md`: UI implementation details
- `MIGRATION.md`: Local and Devvit entrypoints, assets and persistence

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test locally with `npm run local`
5. Submit a pull request

## 📄 License

BSD-3-Clause License

## 🎮 Play Now

Ready to lose your shirt? Start a game at `http://localhost:3000` or deploy to your Reddit community!
