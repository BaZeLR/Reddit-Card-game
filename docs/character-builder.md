# New Character Builder

On **Choose a Table**, select **＋ Add opponent → Open Character Builder**. The builder opens in a second tab. Keep the game tab open. These tools are available in the Windows app and local development game. Reddit has no authoring routes.

## Where the art and lines go

For example, give your opponent the ID `RiverGuest`. Under **Profile → Media** you can copy either full path. The paths change as you type the ID.

| Version | Art folder | Profile and dialogue |
| --- | --- | --- |
| Windows app | `%LOCALAPPDATA%\Poker Lounge\Characters\RiverGuest\art\` | `%LOCALAPPDATA%\Poker Lounge\Characters\RiverGuest\character.json` |
| Development project | `src/client/public/opponents/RiverGuest/` | `src/server/core/opponents/RiverGuest/character.json` |

Enter `portrait.png` for the portrait and `opening.png` for the first scene. In **Wardrobe**, you could give a scarf a value of 75, the line “There goes my lucky scarf!” and the file `scenes/02.png`. In **Dialogue → Bet**, enter `Make it {0}.` and `I’ll put in {0}.` on separate lines. The game picks one and fills in the amount.

Click **Create character** to write the profile and create the art folder. Copy the files into it, putting `02.png` inside a subfolder named `scenes`. In Windows, right-click the poker chip in the tray and choose **Open characters folder**. The entire `RiverGuest` folder stays on your PC across app updates. Copy it as a unit to back it up.

Return to the game tab. The picker selects your opponent and waits for **Start**. If you copied files later, choose **＋ Add opponent → Refresh tables**. Restart the app after editing a profile by hand.

## Make a character

1. Start blank or choose **Open character** to inspect an existing opponent. You can preview referenced images and videos and edit a copy. A copy needs a new ID and display name.
2. In **Profile**, enter the table name and a stable ID, such as `RiverGuest`. The ID starts with an uppercase letter and uses letters and digits only. Set the betting style, currency, optional first-hand greeting, portrait and opening scene. The original Python sample recommends brashness between −3 and +3. The editor accepts −5 to +5.
3. In **Wardrobe**, list items in removal order. Each has its own value, optional line and optional image or MP4. Use the arrows to move the whole row. Add any additional ending scenes below the items. They add no credit.
4. In **Dialogue**, enter one alternative per line. Leave a pool empty for silence. The preview substitutes example values. The normal action still happens if the character has no line.
5. In **Scenarios**, add optional reactions in priority order. A character with no special events uses ordinary table dialogue.
6. **Save draft** downloads a JSON file. **Import JSON** reopens a draft. **Create character** writes a new profile and registers it. The editor refuses to overwrite an existing ID or name. To revise a registered profile in place, edit its `character.json` in VS Code and keep the ID stable.
7. Put the actual media files in the art folder shown under **Profile**. Use relative names such as `portrait.png` or `scenes/02.mp4`. The editor stores filenames. Copying a draft leaves the original files where they are. A blank stage keeps the preceding visual. A blank opening uses the portrait, then the card back if needed.
8. Characters created from the in-game button are available immediately. To work on source profiles separately, run `npm run character:builder` and open [the local editor](http://127.0.0.1:3031/). After using the separate editor or CLI, save any hand and restart the development server with `npm run local`. A new build includes the project profiles.

A [blank JSON template](../tools/character-builder/template.json) is available for text editing. Import a completed draft from the command line with `npm run character:builder -- "path/to/draft.json"`.

## Dialogue and events

| When | Dialogue keys | Values available |
| --- | --- | --- |
| First hand, clip, shuffle | `intro` in Profile, then `deal`, `shuffle` | The introduction plays once. The deal line appears during the clip before the cards land. |
| Betting | `bet`, `raise`, `call`, `stay`, `fold` | Bet and raise use `{0}` for the amount and `{1}` for the currency. |
| Drawing | `newCards`, `holdCards` | `{0}` is the number drawn. |
| Revealing | `reveal` | `{0}` includes the article, `{1}` gives the bare hand name. |
| Hand outcome | `win`, `lose`, `oppFold`, `pot` | The pot line is reserved for no winner. |
| Other player removes an item | `oppStrip` | `{0}` is the item value, `{1}` the currency. |
| Drinks | `tipsy` | The temporary change to brashness clears next hand. |
| Match outcome | `out`, `triumph` | The defeated character's farewell follows the ending scenes. The victor uses a separate pool. |

A scenario watches another player's bet, call, check, fold, draw, decision to keep cards, reveal, item removal or win. Optionally match the other player's exact display name. Conditions refer to the reacting character. Put specific rules above an unconditional rule. The first match replaces the standard reaction and can display media for that line.

For example, add a **Folds** rule with **One item left**. Give it a reaction and a media filename. On a fold with one unpledged item remaining the character uses that reaction. Other folds still use the ordinary fold responses.

## Library duels

These profiles use the illustrations and lines from the matching `opponents/` folders in `Documents/py-poker/pokergame1-71.rar`. The player retains six items. Each opponent's wardrobe follows the visible changes in the artwork. Each item backs 100 units of credit.

| Profile | Currency | Items | Scenes | Dialogue entries |
| --- | --- | ---: | ---: | ---: |
| [Janet](../src/server/core/opponents/Janet/character.json) | Money | 3 | 4 | 28 |
| [Patricia](../src/server/core/opponents/Patricia/character.json) | Money | 6 | 7 | 30 |
| [Kirska](../src/server/core/opponents/Kirska/character.json) | Gold | 10 | 11 | 64 |
| [Imli](../src/server/core/opponents/Imli/character.json) | Money | 6 | 8 | 31 |
| [Koz](../src/server/core/opponents/Koz/character.json) | Money | 5 | 7 | 30 |
| [Lawra](../src/server/core/opponents/Lawra/character.json) | Money | 3 | 4 | 27 |
| [Nessie](../src/server/core/opponents/Nessie/character.json) | Money | 7 | 10 | 211 |
| [Penelope](../src/server/core/opponents/Penelope/character.json) | Money | 8 | 10 | 254 |
| [Bangles](../src/server/core/opponents/Bangles/character.json) | Money | 12 | 14 | 37 |
| [Katrina](../src/server/core/opponents/Katrina/character.json) | Money | 5 | 9 | 32 |
| [Epraim](../src/server/core/opponents/Epraim/character.json) | Money | 6 | 7 | 64 |
| [Maolla](../src/server/core/opponents/Maolla/character.json) | Money | 4 | 9 | 32 |
| [Alice Two](../src/server/core/opponents/AliceTwo/character.json) | Money | 5 | 12 | 37 |
| [Aggeia](../src/server/core/opponents/Aggeia/character.json) | Money | 5 | 9 | 32 |

The original round openers play over the deal clip. Epraim, Kirska, Nessie and Penelope also have separate shuffle lines. Each character's last stage line is the farewell. Janet's extra ending line holds the fourth scene. Bangles, Imli, Koz and Penelope each have one ending illustration. Nessie has two and Katrina has three. These endings add no credit.

Bangles removes the two foot wraps separately and keeps the gold jewelry. Katrina lowers the straps before removing the dress. Epraim saves the helmet for last. Their original color PNGs and all 133 lines come from the three matching library folders.

[Maolla](../src/client/public/opponents/Maolla/) and [Alice Two](../src/client/public/opponents/AliceTwo/) use the HD portraits and scenes from the matching folders in `Documents/py-poker/Enhanced/`. Maolla has four ending illustrations. Alice Two stakes each stocking separately. Her archive goes from `5.png` to `7.png` in the original play order. The last two ending lines and the farewell hold `13.png`.

[Aggeia](../src/client/public/opponents/Aggeia/) stakes her leg gear, skirt, top, underwear and hairband in that order. Scenes 7 through 9 play when Aggeia loses the match and add no betting credit. Her request for a rematch closes the sequence.

The game and builder use separate color versions for [Patricia](../src/client/public/opponents/Patricia/rich/), [Lawra](../src/client/public/opponents/Lawra/rich/) and [Penelope](../src/client/public/opponents/Penelope/rich/). Each set keeps the original dimensions and framing. The original files sit one level above each `rich/` folder. The relative filenames in each profile control which set the game and builder use.

## Janet After Dark

[Janet After Dark](../src/server/core/opponents/JanetAfterDark/character.json) is a separate, illustrated version of Janet’s late-night poker call. Its [portrait and five scenes](../src/client/public/opponents/JanetAfterDark/) use the ID `JanetAfterDark`. The blue overshirt, black tank top and purple bra still provide 100 credit each. Frame 4 plays with the final item. Frame 5 is the farewell after a lost match and adds no credit. Eight rules in **Scenarios** give Janet specific responses when she has one item left, is in debt or has had a drink.

The original [Janet profile](../src/server/core/opponents/Janet/character.json), [illustrations](../src/client/public/opponents/Janet/) and saved-game ID stay separate.

## Neumono

Choose **Neumono** in the game and press **Start**. You play Polo. Select a wallet to view a character and use **Drink for** to choose a recipient. If Polo folds, the other players finish that hand. If Polo has exhausted her cash and clothing credit after the payout, the match ends immediately. If she still has funds, **Proceed** starts the next hand.

In the builder, open each character separately. These three [profiles](../src/server/core/opponents/Neumono/) use the same format as a new character. The [roster](../src/server/core/roster.ts) sets the seating order and the shared media folder. The table starts everyone with 200 ZenY. Each item backs 100 ZenY of credit. The generic duel player keeps six items.

| Character | Seat | Brashness | Wardrobe order | Art sequence |
| --- | --- | ---: | --- | --- |
| [Polo](../src/server/core/opponents/Neumono/Polo.json) | Human | 0 | Shorts, shirt, top, panties | p1-1 to p1-5 |
| [Pilon](../src/server/core/opponents/Neumono/Pilon.json) | Computer | −2 | Shirt, shorts, underwear | p3-1 to p3-4 |
| [Rokoa](../src/server/core/opponents/Neumono/Rokoa.json) | Computer | +3 | Shirt, pants, bra, panties | p2-1 to p2-5 |

The source is `opponents/Neumono/` in the local `Documents/py-poker/pokergame1-71.rar` archive. The archive supplied 220 dialogue entries. Five new lines per character in **Dialogue → Dealing cards** play during the existing clips as the dealer rotates. The original module uses standard poker actions and supplies no extra conditional scenarios. Rokoa's final two item names come from the illustrations. Each ending keeps the last image for the final line and farewell. In the archive, Polo and Pilon each repeated a line in both outcome slots. Polo keeps her original victory line and has a new farewell. Pilon keeps his original farewell and has a new victory line.

The [original PNGs](../src/client/public/opponents/Neumono/) remain unchanged. The game and builder use [separate palette edits](../src/client/public/opponents/Neumono/rich/) at the original dimensions. Each character starts on the first image and advances one image per item. To restore the archive colors, remove the `rich/` prefix from the media paths in the three profiles and restart the servers.

## Ownership and compatibility

- [The registry](../src/server/core/opponents/index.ts) points to each original TypeScript module or new `<ID>/character.json`. [The roster](../src/server/core/roster.ts) supplies the same character constructors to local play, Devvit and the save loader. A save holds the character ID and current game state. Dialogue and scenarios come from the registered source.
- [Victoria](../src/server/core/opponents/Vicki/Opponent.ts) and [Becky](../src/server/core/opponents/Becky/Opponent.ts) retain their original text in TypeScript. Inspecting them creates no extra files. The editor pairs their inventory, lines and media by position. The legacy item names and spoken order sometimes disagree. Review those pairings when making a copy.
- [Profile validation and behavior](../src/server/core/opponents/profile.ts) adapt the structure of `Documents/py-poker/pokergame1-71/opponents/SampleCharacter.py`, `StandardCharacter.py`, `exampleinit.py` and `readme.txt` to the existing web game. The builder edits one profile at a time and reads JSON and ordinary image or MP4 files. It does not import Python modules or archives, edit decks or set up seating arrangements.
- Advanced behaviors can still use native [Character](../src/server/core/StandardCharacter.ts) overrides such as `processCards`, `processResponse` and `respondToMsg`. Drafts contain data only. The scenario editor covers ordered conditional responses. It cannot export arbitrary TypeScript logic.
