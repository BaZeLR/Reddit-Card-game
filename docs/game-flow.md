# Poker Game Flow and Code Map

See the [poker audit](poker-audit.md) for worked examples, regression tests and findings from the earlier build.

Files covered:
- `src/server/core/gameManager.ts`
- `src/server/core/StandardCharacter.ts`
- `src/server/core/basicUtils.ts`
- `src/server/core/roster.ts`
- `src/server/reddit_game_store.ts`
- `src/server/index.ts`
- `src/server/local.ts`
- `src/client/public/static/app.js`
- `src/server/core/logger.ts`

## Core classes and data model

### GameStage enum (game state machine)
Defined in `src/server/core/gameManager.ts`:
- `NOT_STARTED`
- `START_ROUND`
- `BET_AND_STAY` (first betting round)
- `RAISE_AND_CALL` (first round variant when `rules === 1`)
- `BET_AND_CALL` (second betting round)
- `CHANGE_CARDS` (draw phase)
- `ROUND_TWO` (transitional stage to second round)
- `SHOWDOWN`
- `END_ROUND`
- `GAME_OVER`

### GameManager
Defined in `src/server/core/gameManager.ts`.
Holds all game state and executes game logic.

Key fields:
- `setMoney`: starting money per player (default 200).
- `setMax`: max bet allowed in a single action (defaults to `setMoney`).
- `currency`: currency string (default `$`).
- `rules`: poker rule variant (0 or 1).
- `ante`: ante per round (default 5).
- `characters`: array of `Player` objects.
- `playerVar`: index of the human player in `characters` (default 0).
- `isChar` enables authored action and wardrobe lines for the human seat.
- `table` identifies a fixed cast such as Neumono.
- `pot`: total pot for the current hand.
- `toPot` is the current call amount. Settlement clears it.
- `lastPot` holds the settled amount until the next deal.
- `handWinners` lists every seat name sharing the pot.
- `drawOrder` holds remaining seat indices during the draw.
- `baseBetCap`: bet cap computed from settings.
- `betCap`: current bet cap (half at round start, doubled in round two).
- `numStayed` counts seats out of the hand plus resolved actions since the last raise, including the raiser.
- `allStay`: tracks if all actions are stays/calls (no bets/raises).
- `calls`: list of players who called (tracks "call" actions).
- `out` includes folded seats and eliminated seats for this hand.
- `lost` tracks eliminations across hands.
- `dealer`: dealer index.
- `currentlyOn`: active player index.
- `gameStage`: current stage (`GameStage`).
- `messageDisplay`: message queue (system + AI dialog).
- `deck`: current `Deck` instance (or null).
- `stripImages`: map of player name -> message image text.
- `stripIndices`: map of player name -> 1-based strip step.
- `cardFolder`, `debug`: misc flags.

### Player
Defined in `src/server/core/gameManager.ts`.
- `AI`: an instance of `Character` (or subclass).
- `maxTries` counts priced wardrobe items. Ending scenes add no credit.

### Character
Defined in `src/server/core/StandardCharacter.ts`.
This holds AI behavior, messages, and game decision logic.

Key fields:
- `name`, `portrait`, `images`, message arrays (bet/call/fold/etc).
- `cards`: `Hand`.
- `lastBet`, `money`, `owed`, `totalBet`, `onTry`, `folded`.

### Message
Defined in `src/server/core/basicUtils.ts`.
Used for AI dialog and system actions:
- `name`, `text`
- `assoc_action`: action list (e.g. `["bet"]`, `["stay"]`).
- `stored_vars`: additional data (e.g. `betAmt`, `stripIndex`).
- `type`, `tags` (used by `respondToMsg`).

### Deck / Hand / Card
Defined in `src/server/core/basicUtils.ts`.
- `Deck.pullCard()` draws a random card and removes it.
- `Hand.addCard()`, `Hand.flipCard()`, `Hand.organize()`.

## Game flow: step-by-step

### 1) Game creation
Code path:
- Local: `src/server/local.ts` -> `POST /games`
- Devvit: `src/server/index.ts` -> `POST /games`
- Builds AI players, resolves `maxTries`, and constructs `GameManager`.

Local play and Devvit use [the same roster](../src/server/core/roster.ts). Every seat receives the same starting cash, 200 by default. In a duel the player enters a name and has six items. Selecting Neumono sends `{"table":"Neumono"}`. The human plays Polo against Pilon and Rokoa for ZenY. Their [individual profiles](../src/server/core/opponents/Neumono/) provide four, three and four priced items respectively, plus each character's dialogue and media. See the [character builder](character-builder.md) for profile editing.

### 2) Start round
Entry points:
- `GameManager.change_mode("start_round")` -> `start_round()`

Key actions in `start_round()`:
- Reset pot and per-round counters (`pot`, `toPot`, `lastPot`, `calls`, `out`, `numStayed`, `allStay`).
- Start to the left of the dealer, skipping eliminated seats. Seat 0 deals first.
- Reset each player for the round (`Player.reset_for_round()`).
- Shuffle deck: `_deal_new_deck()`.
- Deal five cards to each remaining player. Eliminated seats receive no cards and pay no ante.
- Charge the same ante to every remaining seat, limited by the smallest available balance including credit.
- Set stage to `BET_AND_STAY`.
- Queue one `start_round` message. The named dealer in Neumono or the opponent in a duel supplies a random `deal` line over the clip. An empty pool leaves the neutral new-round announcement. The separate `deal` event animates the cards once.
- Auto-act AI if AI is first (`_auto_act_if_ai()`).

### 3) First betting round (BET_AND_STAY)

`poker_action()` accepts moves only on the active human's turn. The server runs AI turns automatically.

- `bet` or `raise` pays any call plus the increment. The increment is limited by `setMax`, the remaining cap after matching and the smallest available credit among active seats. Contributions include the ante. With the default first cap of 100, a seat that posted 5 can open for at most 95.
- `stay` or `call` pays the difference from the highest active contribution. With nothing due either checks.
- A raise reopens action for every other active seat. When all have checked, or everyone else has called or folded, the draw begins. The raiser gets no extra turn.
- A fold leaves the player's chips in the pot. One remaining seat wins immediately. If Polo folds while both rivals are active, Pilon and Rokoa play out the hand.
- Offer a drink on your betting turn. Choose an active opponent if there are two. Some wait for higher stakes or more clothing losses. Some decline or request something unavailable. A refusal costs nothing and keeps the turn with the buyer. A hesitant opponent can reconsider as the game heats up.
- An accepted drink costs 50 outside the pot and preserves the buyer's turn and outstanding call. The first two paid drinks across the match each flip one of the recipient's cards. A drink can change the recipient's table talk and appetite for risk for this hand. Each opponent can drink once per hand and three times per match. Three consecutive hands with drinks eliminate that opponent.
- A human clothing loss can prompt a flirt, joke, physical observation or admission of attraction. Authored scenarios take priority. The other opponents use their own lines for the player character at the Neumono table.

### 4) Draw phase (CHANGE_CARDS)
Entry point:
- `change_mode("change_cards")` -> `_handle_draw_phase()`. `drawOrder` lists eligible seats clockwise from the dealer's left. It skips folded and eliminated seats.

AI behavior:
- AI calls `processCards()` to pick indices to swap.
- Cards are flipped via `Hand.flipCard()`.
- AI message emitted via `handleMsg("new_cards")` or `handleMsg("hold_cards")`.

Player behavior:
- UI enables selection of cards and sends `action: "change_cards"`.
- Server handles via `_action_change_cards()`.

An empty selection keeps the hand. Any remaining AI seats draw before `_complete_draw_phase()` opens the second betting round.

### 5) Second betting round (BET_AND_CALL)

The first active seat left of the dealer acts again. The cap doubles up to `baseBetCap`. The default cap is now 200 per seat across the entire hand, including earlier contributions. Once betting closes, the server runs showdown automatically.

### 6) Showdown and settlement

- `_handle_showdown()` evaluates only active hands. `_pick_winners()` compares rank and kickers. Equal scores share the pot regardless of suit.
- `_finish_hand()` pays each share exactly once. Extra chips go to tied winners clockwise from the dealer's left. Net gain is the award minus that seat's total contribution.
- Settlement clears the pot and calls, checks each seat's remaining credit and advances the dealer to the next surviving seat if play continues. An uncontested pot follows the same path without a showdown.
- Through betting and draws, opponent cards stay hidden except for a card flipped by a paid drink. That exact card stays visible if kept through a draw or restored from a save. Exchanging it hides the replacement. The next deal clears the flip. Older saved lists of revealed positions are ignored.
- The server queues one `showdown` message after the final bets are settled, even for characters with no reveal dialogue. At that message the other active cards turn face up and hand names appear. The result panel follows the dialogue. Folded hands stay hidden and an uncontested pot has no showdown.

### 7) Wallet, wardrobe and buybacks

- [Character](../src/server/core/StandardCharacter.ts) saves signed `money` and the count of removed items in `onTry`. The first `onTry` items in the ordered wardrobe have been converted. Cash equals signed money plus the sum of their full prices. Each item defaults to 100 unless the character sets a different price.
- [GameManager](../src/server/core/gameManager.ts) sends cash as `characters[].money`, the outstanding call as `owed`, and a price for each item in `wardrobePrices`. The betting limit uses `Player.bettingFunds`, which equals cash plus the value still worn. The amount already converted counts only once. A raise must leave each active seat enough to call.
- Antes, bets, calls and accepted drinks can trigger conversions. Only the wager goes into the pot. A paid drink goes to the bar. Each conversion names the item and its value, with the character’s authored reaction and media step kept separate.
- A payout buys back whole items in reverse removal order while affordable. Each purchase restores one wardrobe step and leaves the remaining cash spendable. For example, a signed balance of −243 with three 100 items converted means 57 cash. Spend another 50, win 110, and one buyback leaves 17 cash and four of six items worn. See the [Janet regression](../tests/wardrobe-wallet.test.ts).
- Ante messages carry the cash before and after posting. Showdown balances capture cash before the award. [Save loading](../src/server/reddit_game_store.ts) converts older negative showdown snapshots using the prices at that seat, independently of any later buybacks.
- `_handle_debt_strip()` checks for exhausted credit after payout. The last item can still finance a winning hand. Optional ending scenes add no value and play before the farewell.

### 8) Elimination and game over

After paying the pot, the game checks whether the human has any betting funds left. A human loss ends the match even when multiple opponents remain. A fold with credit left only ends the human's participation in the current hand. If an opponent is eliminated and the human and one rival remain, they play on.

The last hand's winners stay in `handWinners`. Only a sole survivor has a `winnerName`. If both opponents remain after the human loses, the screen says **Game Over · You lost**. The only options are **Choose Table** and **Quit**. Loading an older post-hand save with an eliminated human ends the game without another payout.

### 9) Save and resume

Both servers use [the same serializer](../src/server/reddit_game_store.ts). It preserves the table, character modules, private hands and deck, balances, wardrobe prices, drink state, draw queue and winners. Older saves without `drawOrder` can recover only the current draw seat. Local saves use `local_saves/poker_save.json`. Devvit saves use Redis per post and user.

## UI behavior (client)
File: `src/client/public/static/app.js`

Key functions:
- `createAndStartGame()`: POST `/games`, then `changeMode("start_round")`.
- `renderState(state)`: updates UI, hands, labels, media, and messages.
- `sendAction(action)`: POST `/games/:id/action`.
- `sendAction("change_cards")` includes the selected indices. A drink includes the target seat.
- `changeMode(mode)`: POST `/games/:id/mode`.
- `playNewRoundVideo()` plays one of seven existing clips before each deal on every table. It avoids repeating the previous clip and allows play to continue if the video fails.
- `setControlsOpen(open)`: toggles the mobile action drawer and scrim.
- `openRulesModal()` / `closeRulesModal()`: show or hide the rules image overlay.

Each wallet shows cash and the seat’s name and status. **Settings → Player inventory** shows any seat’s cash, worn value, total funds and a priced list of worn and removed items. The inventory waits for ante and showdown playback to finish so a payout stays private until settlement.

Draw phase UI:
- The engine enters `CHANGE_CARDS` when betting closes. The Draw button opens the hand selection dialog on the player’s turn.
- Cards can be clicked to toggle selection (shift right).
- "Done" sends `change_cards`.

Rules UI:
- A red "rules" button opens a modal with `/assets/rules.jpg`.
- Click close or outside the modal to dismiss.

Mobile controls drawer:
- On small screens (`max-width: 720px`), the action buttons drawer is hidden.
- A turquoise button appears between wallets; it pulses until pressed.
- Pressing it slides the action buttons panel in from the right and shows a scrim.

End-of-round pacing:
- After dialogue, **Proceed** starts the next hand from the result panel. Neumono shows results for showdowns and uncontested pots. Duels advance automatically after an uncontested pot.
- A seat's `stripIndices` entry selects its media stage. An empty stage keeps the previous visual.

## Logging
File: `src/server/core/logger.ts`
- Logs JSON lines to `logs/game.log`.
- `GameManager._log()` adds snapshot context.
- Logged events include: `game_init`, `start_round`, `bet`, `call`, `stay`,
  `fold`, `win`, `strip_*`, `shuffle_deck`, `deal_cards`,
  `round_two`, `showdown`, `end_round`, `game_over`, `ai_decision`.

## Function map (game logic)

### `src/server/core/gameManager.ts`
- `constructor(...)`: initializes settings and state.
- `_snapshot()`: returns current state snapshot for logging.
- `_log(event, data)`: writes to log with snapshot data.
- `queue_message(text, assoc_action, tags, name)`: queue system message.
- `_queue_ai_message(msg)`: queue AI message.
- `_queue_responses(speaker, tags)`: ask other AI to respond to tags.
- `_record_strip_image(player, stripIndex)`: store strip message/index.
- `_apply_game_over(player)` records elimination and queues any ending and farewell.
- `next_message()`: pop next queued message.
- `_advance_player()`: rotate `currentlyOn`.
- `_active_players()`: active (not folded or lost).
- `_recalculate_call_owed()`: updates `callOwed` for all players.
- `_deal_new_deck()`: new deck.
- `_deal_cards()`: 5-card deal.
- `state()`: returns `GameState` payload for UI/API.
- `start_round()`: resets round and deals.
- `change_mode(mode)`: stage transitions.
- `poker_action(action, amount, indices, target)` handles human moves.
- `_action_bet(player, amount)`: bet logic.
- `_action_call(player)`: call logic.
- `_action_stay(player)`: stay/call logic.
- `_action_fold(player)`: fold logic and immediate win if only one remains.
- `_handle_debt_strip(player)` advances the wardrobe at each payment and checks elimination after settlement.
- `_wardrobe_receipt` announces each conversion and buyback by name and price.
- `_maybe_advance_after_resolution()`: stage transitions after actions.
- `_handle_draw_phase()`: AI draw phase.
- `_action_change_cards(player, indices)`: player draw phase.
- `_action_drink(player, targetIndex)` checks eligibility and applies the drink.
- `_handle_showdown()` queues reveals and settles the active hands.
- `_pick_winners()` uses `_compare_scores()` to return all tied best seats in payout order.
- `_finish_hand(winners, showdown)` settles the pot, checks eliminations and rotates the dealer if play continues.
- `_apply_payout(player, potAward)` credits an award and restores affordable items and their artwork.
- `_auto_act_if_ai()` runs consecutive AI turns until a human decision or a stage transition.

### `src/server/core/StandardCharacter.ts`
- `bet(betAmt, toPot)`: apply bet and debt check.
- `checkDebt()`: convert negative money into `owed`.
- `processCards()`: AI draw strategy.
- `processResponse(...)`: AI decision logic (bet/stay/call/fold).
- `showdown()`: AI reveal message.
- `checkImage(isChar, tries, winner, playerName, loanAmount)`: post-round strip logic.
- `handleDebt(isChar, tries, playerName, loanAmount)`: immediate strip/loan logic.
- `respondToMsg(name, tags, lost)`: AI reactions to tags.
- `handleMsg(type, format, extraTags, s_vars)`: build `Message`.
- `cleanCards()`: reset hand.
- `checkHand(cards)`: evaluate hand rank (used in AI decision logic).
- `describeHand(cards)`: human-readable hand label used in the showdown UI.

### `src/server/core/basicUtils.ts`
- `Message`: AI/system message object.
- `debug(log, reason)`: debug logger.
- `aan(word)`: "a/an" helper.
- `Card`, `Deck`, `Hand`: card model and helpers.

### `src/server/local.ts` and `src/server/index.ts`
Endpoints:
- `GET /opponents`
- `POST /games`
- `GET /games/:id`
- `POST /games/:id/mode` accepts only `start_round`. A new hand requires `NOT_STARTED` or `END_ROUND`.
- `POST /games/:id/action`
- `POST /games/:id/messages` drains the message queue.
- `POST /save` and `POST /load`

### `src/server/core/opponents/Vicki/Opponent.ts`
Overrides `Character` to set name, messages, and image list.

### `src/server/core/opponents/Becky/Opponent.ts`
Overrides `Character` to set name, messages, and media list (videos).

### `src/server/core/opponents/Neumono/`
Each JSON profile defines one seat. [The roster](../src/server/core/roster.ts) groups the three seats into one table in the game picker.

## Spec notes (current gaps)
- There is no explicit limit of three bets per player per round. The game limits amounts through the contribution cap and remaining credit.
