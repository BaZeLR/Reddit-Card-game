# Poker flow and accounting audit

## Current wallet and wardrobe

The [wallet regressions](../tests/wardrobe-wallet.test.ts) reproduce the Janet After Dark hand through legal bets. Both seats start with 200. The human has six items worth 100 each, Janet has three. Their combined starting value is 1,300. With 15 in the pot, the human has 57 cash and 300 worn. Janet has 628 cash and 300 worn. Together with the pot that still totals 1,300. The old display showed −243 because it left out the full value of the three items already converted.

The same tests cover a 110 payout, uneven item prices, saved hands, restored artwork and final elimination. The [wallet rules](game-flow.md#7-wallet-wardrobe-and-buybacks) describe the current state and player display. The earlier audits below record how previous versions worked.

## Three-seat checks

The [live game flow](game-flow.md) describes both duels and the Neumono table. The [design notes](../src/Dev%20doc%20reddit%20poker.txt) specify full-pot payouts, splits on exact ties, ace-low straights and 100 credit per standard item. The [rules panel](../src/client/public/assets/rules.jpg) illustrates rankings only.

The [Neumono tests](../tests/neumono.test.ts) cover these accounting examples.

- Each seat starts with 200 ZenY. Three antes of 5 put 15 in the pot. If Polo bets 20 and both rivals call, the pot reaches 75. A win for Polo leaves balances of 250, 175 and 175.
- After Rokoa opens for 10, Polo raises by 15. Polo pays 25. Pilon owes 25 and Rokoa owes 15. With antes, all three have contributed 30 each when the draw starts.
- With Pilon dealing, Polo folds and both rivals tie for the 15-chip pot. Rokoa sits to the dealer's left and gets 8. Pilon gets 7. The resulting balances are 195, 202 and 203.
- Rokoa accepts a drink for 50 outside the pot. The first two accepted drinks in a match each expose one card from the recipient. The total after settlement with one purchase is 550. Pilon declines for free. The [reaction tests](../tests/table-reactions.test.ts) verify refusal, reconsideration, save and draw behavior, replacement privacy and the shared limit.
- Eliminated opponents skip later deals and antes. A human loss after the final payout ends the game even when both rivals remain. Tests cover folds, showdowns, partial redemption of the last item, old saves and rejection of further deals.

The local and Devvit routes reject direct showdown commands. Starting another hand during betting is also rejected. The betting cap includes the ante and prior contributions. The [character runtime tests](../tests/character-runtime.test.ts) cover wardrobe credit and reactions. The [save format](../src/server/reddit_game_store.ts) preserves the remaining draw order in new saves. Older saves lack enough information to recover every pending seat.

The result panel names the winning hand without explaining a deciding kicker. The [Reddit Hall of Fame](../src/server/hall.ts) records completed wins when the server saves the decisive action or deal. Its distinct table IDs are independent of the legacy totals below.

## Historical audit of the 13 December 2026 build

The remaining sections preserve the original reproductions, the TypeScript cleanup and the later builder follow-up. They describe the builds tested at those points.

### Flow and money before the TypeScript cleanup

1. The [client](../src/client/public/static/app.js) sends a game request to [local Express](../src/server/local.ts) or [Devvit](../src/server/index.ts). Both construct a [GameManager](../src/server/core/gameManager.ts). In the current heads-up setup the human occupies seat 0 and the first dealer is seat 0. Each player receives five cards. The non-dealer acts first, so the first response can already include an AI bet.
2. The default ante is $5 per seat. A bet adds the outstanding call plus the raise. A call adds the difference between the largest active contribution and the caller's contribution. The API exposes this as `owed`; `debt` is the separate negative balance. Staying with money due calls. Two checks in the first betting round lead to the draw.
3. The draw consumes `drawOrder` and replacement cards, then opens the second betting round. The default cap changes from $100 to $200. A fold can end either betting round. Showdown reveals hands and waits for Proceed. The client automatically advances after a fold.
4. A normal win credits the **whole pot** once. Net gain equals the pot minus the winner's contributions. Two $200 wallets become $195 each with a $10 pot. An additional $20 bet followed by the other player folding gives the bettor $205 and the other player $195, with $0 left in the pot.
5. For each accepted wager, the sum of signed wallets plus pot should stay constant. A valid drink costs $50 outside the pot. Refused actions should change nothing. A payout from −$450 of $250 left −$200 and two pledged items in the tested case.

### Character builder follow-up before Neumono

The [builder and game](character-builder.md) began sharing a roster. New duels used the table's starting cash, all six human items and each opponent's own wardrobe. Prices and betting personality survived a save. The game tested the full value of the last item after payout. Reactions used the first authored line, and separate ending scenes and farewells played before the game-over dialog. Showdown sent one loss reaction. Validation rejected repeat drinks before debiting and non-finite bets before changing the wallet.

### Reproduced failures in the earlier build

These are observations and proposed acceptance criteria. The TypeScript pass does not change these rules.

| Priority | Reproduction and observed result | Expected behavior and code to inspect |
| --- | --- | --- |
| High | Two royal flushes, hearts versus spades, $190 each and $20 pot. The final wallets are $210 for hearts and $190 for spades. Swapping suits flips the winner. | $200 each. For a synthetic $21 pot with dealer 0, $200 and $201 per the documented odd-chip rule. `_hand_score_from_checkhand` ranks suits, `_pick_winners` drops equals and `_handle_showdown` pays only the first winner. |
| High | After $5 antes and an AI bet of $20, Showdown settles a $30 pot with $20 still due. Calling start_round instead erases $30 and drops the combined balance from $400 to $370. A second showdown rotates the dealer again. | Reject out-of-phase commands before changing the stage, dealer or pot. `change_mode`, `poker_action`, `start_round` and the client Showdown control need the same legal action set. |
| High | Human opens $10, AI calls. Contributions are $15 each but the original bettor gets another move. With Victoria and random fixed to 0.5, her $90 opening bet and a human call led to another $90 bet. She had $185 committed against the $100 cap. | Count the aggressor when closing action. Define cap scope explicitly across antes and streets. `_action_bet`, `_maybe_advance_after_resolution`, `Character.processResponse` and client `maxAllowedBet` currently reuse the previous bet as room under the cap. |
| High | A second drink request in the same round throws yet debits $145 to $95. A nonnumeric amount passed to the bet action produced non-finite balances and pot. | Check eligibility and finite amounts before debiting. Review `_action_drink` and `_action_bet`. |
| High | After check/check with pending draw seats [0, 1], [save and restore](../src/server/reddit_game_store.ts) produced an empty queue. Standing pat skipped the AI draw and its next move. With Victoria and random fixed to 0 the deck had 42 cards instead of 41. | Persist the remaining order and handle older snapshots. Ordinary betting balances and outstanding calls survived a JSON round trip. |
| High | Raw player limits for local /games, local /api/games and Devvit were 5/6/6 versus Victoria and 4/5/6 versus Becky. The six-item human could continue below −$600. Both four-item opponents lost immediately on reaching −$301 in an ante test. | Reconcile route setup and [Character](../src/server/core/StandardCharacter.ts) credit checks. The design specifies $100 per item and also mentions the final image. Confirm whether reaching the last image or exhausting the last credit is terminal. The code adds one extra credit and has separate post-round elimination checks. |
| Medium | The response includes all opponent card identities even while `revealHands` is false. | Only return visible cards and explicitly revealed indices to the client. Preserve private hands for server play and saves. |
| Medium | A human win in a two-player showdown queues two opponent loss responses. Identical pair labels can say “Pair of Nines beats Pair of Nines” despite a deciding kicker. | Send one loss response. Show the deciding kicker when captions coincide. See `_handle_showdown`, `respondToMsg` and the client showdown reason. |
| Medium | [Legacy totals](../src/server/index.ts) depend on the messages endpoint. The browser reads the embedded queue. | These totals cannot establish which tables were beaten. The [Hall tests](../tests/reddit-games.test.ts) verify scoring without draining messages. |

### Starting cash and individual wardrobes in the earlier build

Both seats should start with the same cash. Each character has an individual wardrobe. Preserve each opponent's own items, betting behavior, lines and visual progression. The six items belong to the human in all three creation routes, regardless of the opponent.

| Character | Existing inventory in source order | Full value at the documented $100 per item |
| --- | --- | ---: |
| [Human](../src/server/core/StandardCharacter.ts#L78) | boxers, socks, sleepers, tee, shorts, hoodie | $600 |
| [Victoria](../src/server/core/opponents/Vicki/Opponent.ts#L8) | pink panties, pink bra, tee, yoga pants | $400 |
| [Becky](../src/server/core/opponents/Becky/Opponent.ts#L8) | heels, skirt, blouse, bra | $400 |

These values show what the current inventories are worth at the documented price. Equal total clothing credit across different inventory sizes would require a pricing decision. Neither opponent currently overrides the $100 price.

A wager draws credit only for the amount actually spent. Crossing from $0 to −$5 on an ante adds $5 to the pot and uses $5 of the first item's value. At −$400 the human has two items left and each current opponent has used four. The human's sixth item covers debt from $501 through $600. The chosen opponent's media count must never reduce the human's credit.

The authored sequences also differ. Victoria has six strip lines and six images. Becky has five strip lines and five videos. Testing `handleDebt` at −$1, −$101, −$201 and −$301 showed that both skip their first authored line and emit the fourth step's line twice, once for stripping and once for game over. Victoria begins by talking about pants and Becky begins with the skirt. Their opening lines refer to a shirt and a blouse respectively. Inventory order, dialogue order and media index need separate verification for each character.

The local game used these values before the builder change.

| Seat in a new local game | Cash | Listed items | Usable steps in `/games` | Debt limit returned by `getWardrobeMaxDebt` |
| --- | ---: | ---: | ---: | ---: |
| Human against Victoria | $200 | 6 | 5 | $700 |
| Human against Becky | $200 | 6 | 4 | $700 |
| Victoria | $200 | 4 | 4 | $500 |
| Becky | $350 | 4 | 4 | $500 |

[Local](../src/server/local.ts) and [Devvit](../src/server/index.ts) override the starting amount for Becky, even with a custom shared starting amount. [Character](../src/server/core/StandardCharacter.ts) uses item prices for strip thresholds, but the debt limit adds an extra $100 and ignores those prices. Custom prices also disappear after a [save and restore](../src/server/reddit_game_store.ts).

In isolated local matches, each completed $100 loss included a $5 ante and a $95 wager. The human lost the game with one item left against Victoria and two against Becky. Victoria lost on the next ante at −$305. Becky lost at −$350. Signed wallets plus the pot stayed constant on every tested action.

For a direct comparison, start the stronger hand at −$201 with three items already pledged. Give it a royal flush against a nine-high straight flush. After both sides put in $100, the stronger hand has −$301 and the pot holds $200. The human reached showdown, won the pot, and recovered to −$101 with two items pledged. In the same position both opponents lost the pot before showdown. [GameManager](../src/server/core/gameManager.ts) acts immediately on the opponent's `game_over` message in `_handle_debt_strip`. It checks the human's item count after the round.

The [client](../src/client/public/static/app.js) uses the number of removed items as a media index. With four items Victoria reaches `V5.png` and cannot reach her fully undressed stage in `V6.png`. Becky reaches `becky_04.mp4` in the same update that opens the game-over dialog. The final presentation needs to follow the actual wardrobe state for each opponent.

### Verification basis

- Independent enumeration of all 2,598,960 five-card deals matched the ten categories, kicker ordering and display categories in [Character](../src/server/core/StandardCharacter.ts). This checks the evaluator independently of the manager's suit tiebreak, payout and display wording.
- Fixed hands, scripted opponent actions, deterministic random values, in-memory route callbacks and JSON snapshots isolated the cases above from the running Chrome game. The $21 pot is a constructed test, not a claim that normal equal heads-up bets yield an odd pot.
- Baseline `npm run type-check` produced 139 server errors. The compiler options include strict null checks, unchecked array access and required override annotations.

### After the TypeScript cleanup

- `npm run type-check` and a forced TypeScript build both passed with the existing strict settings. The 139 diagnostics are resolved.
- The two opponents inherit their behavior from `Character`. The 20 forwarding overrides are gone. Hand descriptions read the same evaluation used by the manager. Missing player dialogue no longer requires a thrown exception and does not add empty lines.
- `npx vitest run` passed all 13 [regression tests](../tests/poker.test.ts). The suite covers correct behavior. The open defects above have separate reproduction steps.
- Exhaustive category and kicker checks passed again. Across 200 seeded hands, 905 before/after comparisons matched on state, messages, pending draws, serialized snapshots and loaded state. An existing defect can be present on both sides of that comparison.
- The production build passed. Vite still warns about the static script, stylesheet and a dependency's use of eval. All 26 checked HTTP assets matched the output. Both opponents started a hand in a separate Chrome session.
- The current [rules image](../src/client/public/assets/rules.jpg) stayed fully visible with its Close button at 1366×768, 1920×1080, 390×844, 320×568, 844×390 and 568×320. The dialog had zero internal overflow. Wheel input left page position unchanged and closing restored normal scrolling.
