import { expect, test, vi } from 'vitest';
import { Deck, Message } from '../src/server/core/basicUtils';
import type { GameManager, QueuedMessage } from '../src/server/core/gameManager';
import { createGame, getProfile } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));

function duel() {
  return createGame({ players: [{ name: 'Billy Bones' }, { module: 'JanetAfterDark' }] });
}

function checkReceipts(
  queue: QueuedMessage[],
  tag: 'convert' | 'buyback',
  items: string[],
  prices: number[]
) {
  const receipts = queue.filter((msg) => msg.tags.includes(tag));
  expect(receipts).toHaveLength(items.length);
  for (const [i, item] of items.entries()) {
    expect(receipts[i]!.name).toBe('');
    expect(receipts[i]!.text.toLowerCase()).toContain(item.toLowerCase());
    expect(receipts[i]!.text).toContain(String(prices[i]));
  }
}

function callAndHold(game: GameManager) {
  const janet = game.characters[1]!.AI;
  janet.processResponse = () => janet.handleMsg(janet.callOwed ? 'call' : 'stay');
  janet.processCards = () => [];
}

function showdown(game: GameManager, winner: number, finalBet = 0) {
  const deck = new Deck().deck;
  game.characters[winner]!.AI.cards.cards = deck.filter(
    (c) => c.suit === 'diamonds' && c.value >= 10
  );
  game.characters[1 - winner]!.AI.cards.cards = deck.filter(
    (c) => c.suit === 'clubs' && c.value < 7
  );
  expect(game.gameStage).toBe('change_cards');
  game.poker_action('change_cards', 0, []);
  game.poker_action(finalBet ? 'bet' : 'stay', finalBet);
  expect(game.state().handWinners).toEqual([game.characters[winner]!.AI.name]);
}

test('Janet After Dark: a -243 balance is 57 cash and three worn items, including after reload', () => {
  const game = duel();
  const human = game.characters[0]!.AI;
  const janet = game.characters[1]!.AI;
  const initial = game.state().characters[0]!;
  expect(initial).toMatchObject({ money: 200, onTry: 0, maxTries: 6, bettingFunds: 800 });
  let open = false;
  janet.processResponse = () =>
    janet.callOwed || open
      ? new Message(janet.name, '', ['bet'], { betAmt: 5 }, 'bet', ['bet'])
      : janet.handleMsg('stay');

  const history: QueuedMessage[] = [];
  for (const amount of [90, 90, 90, 90, 53]) {
    game.change_mode('start_round');
    game.poker_action('bet', amount);
    expect(human.callOwed).toBe(5);
    game.poker_action('fold');
    expect(game.gameStage).toBe('end_round');
    history.push(...game.state().messageQueue);
  }
  open = true;
  game.change_mode('start_round');
  if (!human.callOwed) game.poker_action('stay');
  const state = game.state();
  expect([human.money, human.cash, state.pot]).toEqual([-243, 57, 15]);
  expect(state.characters[0]).toMatchObject({
    money: 57,
    onTry: 3,
    bettingFunds: 357,
    wardrobePrices: [100, 100, 100, 100, 100, 100],
  });
  expect(state.characters[1]).toMatchObject({ money: 628, onTry: 0 });
  checkReceipts(
    [...history, ...state.messageQueue],
    'convert',
    initial.wardrobeItems.slice(0, 3),
    [100, 100, 100]
  );

  const saved = JSON.parse(JSON.stringify(serializeGame(game)));
  const restored = deserializeGame(saved);
  expect(restored.state()).toEqual(state);
  callAndHold(restored);
  restored.poker_action('bet', 45);
  expect(restored.state().characters[0]).toMatchObject({ money: 7, onTry: 3, bettingFunds: 307 });
  expect(restored.pot).toBe(110);
  showdown(restored, 0);
  const won = restored.state();
  expect(won.characters[0]).toMatchObject({ money: 17, onTry: 2, bettingFunds: 417 });
  expect(won.pot).toBe(0);
  expect(won.messageQueue.find((m) => m.showdown)?.showdown).toMatchObject({
    balances: [7, 583],
    pot: 110,
  });
  checkReceipts(won.messageQueue, 'convert', [], []);
  checkReceipts(won.messageQueue, 'buyback', [initial.wardrobeItems[2]!], [100]);

  // A v1 save recorded pre-payout signed balances, but the player already bought one item back.
  const legacy = structuredClone(serializeGame(restored));
  legacy.version = 1;
  legacy.state.messageDisplay = legacy.state.messageDisplay.filter(
    (m) => !m.tags.includes('buyback')
  );
  legacy.state.messageDisplay.find((m) => m.showdown)!.showdown!.balances[0] = -293;
  legacy.state.messageDisplay.unshift({
    name: '',
    text: 'Billy Bones is in debt (Money293).',
    tags: ['debt'],
    assoc_action: '',
  });
  const loaded = deserializeGame(legacy).state();
  expect(loaded.messageQueue.find((m) => m.showdown)?.showdown?.balances).toEqual([7, 583]);
  expect(loaded.messageQueue.some((m) => m.tags.includes('debt'))).toBe(false);
  expect(loaded.characters).toEqual(won.characters);
});

test('spending exactly 200 cash leaves all six items worn, spending the last 600 ends the match', () => {
  const game = duel();
  callAndHold(game);
  const history: QueuedMessage[] = [];
  for (const removed of [0, 2, 4, 6]) {
    game.change_mode('start_round');
    if (removed > 0) {
      const ante = game.state().messageQueue.find((m) => m.tags.includes('ante_0'));
      expect(ante?.tags).toEqual(expect.arrayContaining(['cashBefore_0', 'cashAfter_95']));
      expect(game.state().characters[0]).toMatchObject({ money: 95, onTry: removed - 1 });
    }
    game.poker_action('bet', 95);
    showdown(game, 1, 100);
    const state = game.state();
    expect(state.characters[0]).toMatchObject({
      money: 0,
      onTry: removed,
      bettingFunds: (6 - removed) * 100,
      eliminated: removed === 6,
    });
    expect(state.gameStage).toBe(removed === 6 ? 'game_over' : 'end_round');
    history.push(...state.messageQueue);
  }
  const [human, janet] = game.state().characters;
  expect(janet!.money).toBe(1000);
  checkReceipts(history, 'convert', human!.wardrobeItems, [100, 100, 100, 100, 100, 100]);
});

test.each([0, 1])('a last-item call settles only after showdown, winner seat %i', (winner) => {
  const game = duel();
  const human = game.characters[0]!.AI;
  const janet = game.characters[1]!.AI;
  const items = janet.wardrobeItems;
  const prices = [20, 25, 45];
  janet.wardrobePrices = Object.fromEntries(items.map((item, i) => [item, prices[i]!]));
  // Janet opens for 90 and folds to a raise twice, leaving 10 in her wallet.
  janet.processResponse = () =>
    janet.callOwed
      ? janet.handleMsg('fold')
      : new Message(janet.name, '', ['bet'], { betAmt: 90 }, 'bet', ['bet']);
  for (let hand = 0; hand < 2; hand++) {
    game.change_mode('start_round');
    if (!human.callOwed) game.poker_action('stay');
    game.poker_action('raise', 5);
    expect(game.gameStage).toBe('end_round');
  }
  expect(game.state().characters[1]).toMatchObject({ money: 10, onTry: 0, bettingFunds: 100 });
  callAndHold(game);
  game.change_mode('start_round');
  game.poker_action('bet', 95);
  const allIn = game.state();
  expect(allIn.pot).toBe(200);
  expect(allIn.characters[1]).toMatchObject({
    money: 0,
    onTry: 3,
    bettingFunds: 0,
    eliminated: false,
    wardrobePrices: prices,
  });
  checkReceipts(allIn.messageQueue, 'convert', items, prices);
  expect(
    allIn.messageQueue
      .filter((msg) => msg.name === janet.name && msg.stripIndex)
      .map((msg) => msg.text)
  ).toEqual(getProfile('JanetAfterDark')!.wardrobe.map((item) => item.line));

  showdown(game, winner);
  const settled = game.state();
  expect(settled.pot).toBe(0);
  expect(settled.messageQueue.find((m) => m.showdown)?.showdown?.balances).toEqual([290, 0]);
  checkReceipts(settled.messageQueue, 'convert', items, prices);
  if (winner === 1) {
    expect(settled.gameStage).toBe('end_round');
    expect(settled.characters[1]).toMatchObject({
      money: 110,
      onTry: 0,
      bettingFunds: 200,
      eliminated: false,
    });
    expect(settled.stripIndices[janet.name]).toBeUndefined();
    checkReceipts(settled.messageQueue, 'buyback', [...items].reverse(), [...prices].reverse());
  } else {
    expect(settled.gameStage).toBe('game_over');
    expect(settled.characters[1]).toMatchObject({
      money: 0,
      onTry: 3,
      bettingFunds: 0,
      eliminated: true,
    });
    checkReceipts(settled.messageQueue, 'buyback', [], []);
  }
});
