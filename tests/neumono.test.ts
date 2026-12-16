import { existsSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Deck, Message } from '../src/server/core/basicUtils';
import type { GameManager } from '../src/server/core/gameManager';
import { createGame, gameList } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

// Keep the real characters, messages, dealing and settlement. Script only AI decisions.
function checkAndCall(game: GameManager) {
  const turns: string[] = [];
  for (const { AI } of game.characters.slice(1)) {
    vi.spyOn(AI, 'processResponse').mockImplementation(() => {
      const action = AI.callOwed ? 'call' : 'stay';
      turns.push(AI.name + ' ' + action);
      return AI.handleMsg(action);
    });
    vi.spyOn(AI, 'processCards').mockImplementation(() => {
      turns.push(AI.name + ' draw');
      return [];
    });
  }
  return turns;
}

function table(dealer = 0) {
  const game = createGame({ table: 'Neumono' });
  game.dealer = dealer;
  const turns = checkAndCall(game);
  return { game, turns };
}

function balances(game: GameManager) {
  return game.characters.map(({ AI }) => AI.money);
}

const hiddenHand = {
  cards: Array(5).fill({ face: '', name: '', suit: '', value: 0 }),
  handName: '',
};

function visibleCards(game: GameManager, seat: number) {
  return game.characters[seat]!.AI.cards.cards.map(({ face, name, suit, value }) => ({
    face,
    name,
    suit,
    value,
  }));
}

function expectPrivateHands(game: GameManager) {
  const state = game.state();
  expect(state.revealHands).toBe(false);
  expect(state.characters[0]!.cards).toEqual(visibleCards(game, 0));
  for (const opponent of state.characters.slice(1)) {
    expect(opponent.cards).toEqual(hiddenHand.cards);
    expect(opponent.handName).toBe('');
  }
  expect(
    state.messageQueue.some((m) => m.tags.includes('showdown') || m.tags.includes('reveal'))
  ).toBe(false);
}

// All three stand pat in the controlled showdowns. Each suit is used by one seat.
function straightFlushes(game: GameManager, high: [number, number, number]) {
  const deck = new Deck().deck;
  const suits = ['diamonds', 'spades', 'hearts'];
  high.forEach((top, i) => {
    game.characters[i]!.AI.cards.cards = deck.filter(
      (c) => c.suit === suits[i] && c.value <= top && c.value > top - 5
    );
  });
  game.deck!.deck = deck.filter(
    (c) => !game.characters.some(({ AI }) => AI.cards.cards.includes(c))
  );
}

test('Neumono is offered as one table with the three distinct character sequences', () => {
  const choice = gameList.find((item) => item.name === 'Neumono');
  if (!choice || !('seats' in choice)) throw new Error('Missing Neumono table');
  expect(choice.seats.map((seat) => seat.name)).toEqual(['Polo', 'Pilon', 'Rokoa']);
  expect(choice.seats.map((seat) => seat.media[0])).toEqual([
    '/opponents/Neumono/rich/p1-1.png',
    '/opponents/Neumono/rich/p3-1.png',
    '/opponents/Neumono/rich/p2-1.png',
  ]);
  const art = new Set(choice.seats.flatMap((seat) => [seat.portrait, ...seat.media]));
  expect(art.size).toBe(15);
  for (const file of art) {
    expect(file).toMatch(/^\/opponents\/Neumono\/rich\//);
    expect(existsSync('src/client/public' + file), file).toBe(true);
  }
  const game = createGame({ table: 'Neumono' });
  expect(game.characters.map(({ maxTries }) => maxTries)).toEqual([4, 3, 4]);
  for (const { AI } of game.characters) {
    expect(AI.betMessages.length).toBeGreaterThan(0);
    expect(AI.imageMessages.length).toBeGreaterThanOrEqual(AI.wardrobeItems.length);
    expect(AI.outMessages).toHaveLength(1);
  }
});

test('each dealer speaks once over the transition before the one card deal', () => {
  const { game } = table();
  for (const { AI } of game.characters) {
    game.change_mode('start_round');
    const queue = game.state().messageQueue;
    const transitions = queue.filter((m) => m.assoc_action === 'start_round');
    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({ name: AI.name, tags: ['deal_line'] });
    expect(AI.dealMessages).toContain(transitions[0]!.text);
    const deals = queue.filter((m) => m.tags.includes('deal'));
    expect(deals).toHaveLength(1);
    expect(queue.indexOf(transitions[0]!)).toBeLessThan(queue.indexOf(deals[0]!));
    game.poker_action('fold');
  }
});

test('Polo plays Pilon and Rokoa with equal cash, separate personalities and one pot', () => {
  const { game, turns } = table();
  expect(game.state()).toMatchObject({ table: 'Neumono', currency: 'ZenY' });
  expect(game.playerVar).toBe(0);
  expect(game.isChar).toBe(true);
  expect(balances(game)).toEqual([200, 200, 200]);
  game.change_mode('start_round');
  expect(game.characters.map(({ AI }) => [AI.name, AI.brashness])).toEqual([
    ['Polo', 0],
    ['Pilon', -2],
    ['Rokoa', 3],
  ]);
  expect(game.characters.map(({ AI }) => AI.cards.cards.length)).toEqual([5, 5, 5]);
  expectPrivateHands(game);
  expect(game.deck!.deck).toHaveLength(37);
  expect(turns).toEqual(['Pilon stay', 'Rokoa stay']);
  expect(game.currentlyOn).toBe(0);
  expect(game.pot).toBe(15);
  straightFlushes(game, [14, 9, 7]);
  game.poker_action('bet', 20);
  const polo = game.characters[0]!.AI;
  const lines = polo.betMessages.map((line) =>
    line.replaceAll('{0}', '20').replaceAll('{1}', game.currency)
  );
  expect(
    game.messageDisplay.some((msg) => msg.name === polo.name && lines.includes(msg.text))
  ).toBe(true);
  expect(game.pot).toBe(75);
  expect(balances(game)).toEqual([175, 175, 175]);
  expect(game.gameStage).toBe('change_cards');
  expect(game.drawOrder).toEqual([0]);
  expect(turns.slice(2)).toEqual(['Pilon call', 'Rokoa call', 'Pilon draw', 'Rokoa draw']);
  game.poker_action('change_cards', 0, []);
  expect(game.gameStage).toBe('bet_and_call');
  expect(turns.slice(6)).toEqual(['Pilon stay', 'Rokoa stay']);
  expect(game.currentlyOn).toBe(0);
  game.poker_action('stay');
  expect(game.state()).toMatchObject({ gameStage: 'end_round', handWinners: ['Polo'], pot: 0 });
  expect(balances(game)).toEqual([250, 175, 175]);
});

test('Polo raising Rokoa’s opening bet reopens the call for both other seats', () => {
  const { game, turns } = table();
  const rokoa = game.characters[2]!.AI;
  vi.mocked(rokoa.processResponse).mockReturnValueOnce(
    new Message(rokoa.name, 'Bet', ['bet'], { betAmt: 10 }, 'bet', ['bet'])
  );
  game.change_mode('start_round');
  expect(game.state()).toMatchObject({ currentlyOn: 0, toPot: 10, pot: 25 });
  expectPrivateHands(game);
  game.poker_action('raise', 15);
  expect(turns).toEqual(['Pilon stay', 'Pilon call', 'Rokoa call', 'Pilon draw', 'Rokoa draw']);
  expect(game.state()).toMatchObject({ gameStage: 'change_cards', pot: 90, toPot: 0 });
  expect(balances(game)).toEqual([170, 170, 170]);
});

test.each(['showdown', 'end_round'])(
  '%s cannot bypass an opening bet or the final call',
  (mode) => {
    const { game } = table();
    const pilon = game.characters[1]!.AI;
    vi.mocked(pilon.processResponse).mockReturnValue(
      new Message(pilon.name, 'Bet', ['bet'], { betAmt: 10 }, 'bet', ['bet'])
    );
    game.change_mode('start_round');
    for (const round of ['opening', 'final']) {
      if (round === 'final') {
        expect(game.gameStage).toBe('change_cards');
        game.poker_action('change_cards', 0, []);
        expect(game.gameStage).toBe('bet_and_call');
      }
      expect(game.state()).toMatchObject({ currentlyOn: 0, toPot: 10 });
      expect(game.state().characters.map((p) => p.owed)).toEqual([10, 0, 0]);
      const before = structuredClone(serializeGame(game));
      expect(() => game.change_mode(mode)).toThrow();
      expect(serializeGame(game)).toEqual(before);
      expectPrivateHands(game);
      game.poker_action('call');
    }
    expect(game.state()).toMatchObject({ gameStage: 'end_round', revealHands: true, pot: 0 });
  }
);

test('only the one card shown by the recipient stays visible through a save and a standing draw', () => {
  const { game } = table(2);
  game.change_mode('start_round');
  game.poker_action('drink', undefined, [], 2);
  expect(balances(game)).toEqual([145, 195, 195]);
  expect(game.pot).toBe(15);
  expect(game.state().characters.map((p) => p.drinksTotal)).toEqual([0, 0, 1]);
  const peek = visibleCards(game, 2)[2]!;
  function expectOnePeek(g: GameManager) {
    const state = g.state();
    expect(state.peeksLeft).toBe(1);
    expect(state.revealHands).toBe(false);
    expect(state.characters[1]).toMatchObject(hiddenHand);
    expect(state.characters[2]!.handName).toBe('');
    expect(state.characters[2]!.cards).toEqual(visibleCards(g, 2).map((card) =>
      card.name === peek.name ? peek : hiddenHand.cards[0]
    ));
    expect(state.characters[2]!.cards.filter(c => c.value)).toEqual([peek]);
  }
  expectOnePeek(game);
  for (const seat of game.state().characters) expect(seat).not.toHaveProperty('revealedIndices');
  expect(game.characters.map(({ AI }) => AI.brashness)).toEqual([0, -2, 5]);
  game.poker_action('stay');
  expect(game.drawOrder).toEqual([0, 1, 2]);
  expectOnePeek(game);
  const save = serializeGame(game);
  for (const { ai } of save.players) expect(ai).not.toHaveProperty('revealedIndices');
  // A save from the old drink mechanic must not restore its card peek.
  Object.assign(save.players[2]!.ai, { revealedIndices: [0, 2, 4] });
  const loaded = deserializeGame(JSON.parse(JSON.stringify(save)));
  expect(loaded.state()).toEqual(game.state());
  expect(loaded.drawOrder).toEqual([0, 1, 2]);
  expectOnePeek(loaded);
  expect(serializeGame(loaded).players[2]!.ai).not.toHaveProperty('revealedIndices');
  const turns = checkAndCall(loaded);
  loaded.poker_action('change_cards', 0, [1]);
  expect(loaded.deck!.deck).toHaveLength(36);
  expect(turns).toEqual(['Pilon draw', 'Rokoa draw']);
  expect(loaded.currentlyOn).toBe(0);
  expectOnePeek(loaded);
  loaded.poker_action('stay');
  expect(turns.slice(2)).toEqual(['Pilon stay', 'Rokoa stay']);
  expect(loaded.gameStage).toBe('end_round');
  expect(loaded.pot).toBe(0);
  expect(balances(loaded).reduce((sum, amount) => sum + amount, 0)).toBe(550);
  const state = loaded.state();
  expect(state.revealHands).toBe(true);
  for (const seat of [1, 2]) {
    const { AI } = loaded.characters[seat]!;
    expect(state.characters[seat]!.cards).toEqual(visibleCards(loaded, seat));
    expect(state.characters[seat]!.handName).toBe(AI.describeHand(AI.cards.cards));
  }
  const queue = state.messageQueue;
  const markers = queue.filter((m) => m.tags.includes('showdown'));
  expect(markers).toHaveLength(1);
  expect(markers[0]!.showdown).toEqual({ dealer: 2, pot: 15, balances: [145, 195, 195] });
  expect(queue.indexOf(markers[0]!)).toBeLessThan(
    queue.findIndex((m) => m.tags.includes('reveal'))
  );
  loaded.change_mode('start_round');
  expectPrivateHands(loaded);
});

test('a folded opponent stays hidden when the other two seats reach showdown', () => {
  const { game } = table(2);
  const pilon = game.characters[1]!.AI;
  vi.mocked(pilon.processResponse).mockReturnValueOnce(pilon.handleMsg('fold'));
  game.change_mode('start_round');
  straightFlushes(game, [10, 14, 9]);
  game.poker_action('bet', 10);
  expectPrivateHands(game);
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  const state = game.state();
  expect(state).toMatchObject({ revealHands: true, handWinners: ['Polo'] });
  expect(state.characters[1]).toMatchObject({ ...hiddenHand, folded: true, eliminated: false });
  expect(state.characters[2]!.cards).toEqual(visibleCards(game, 2));
  expect(state.messageQueue.some((m) => m.name === pilon.name && m.tags.includes('reveal'))).toBe(
    false
  );
});

test('a third consecutive drink takes the recipient out without exposing their hand at showdown', () => {
  const { game } = table();
  const target = game.characters[1]!.AI;
  target.drinkPolicy = 'always';
  target.drankThisRound = true;
  target.consecutiveDrinks = target.drinksTotal = 2;
  game.change_mode('start_round');
  straightFlushes(game, [10, 14, 9]);
  game.poker_action('drink', undefined, [], 1);
  game.poker_action('stay');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  const state = game.state();
  expect(state).toMatchObject({ gameStage: 'end_round', handWinners: ['Polo'], pot: 0 });
  expect(state.characters[1]).toMatchObject({ ...hiddenHand, eliminated: true });
  expect(balances(game)).toEqual([160, 195, 195]);
});

test('folded Polo sits out while tied AIs split the pot, odd chip left of the dealer', () => {
  const { game, turns } = table(1);
  game.change_mode('start_round');
  straightFlushes(game, [14, 10, 10]);
  game.poker_action('fold');
  expect(turns).toEqual([
    'Rokoa stay',
    'Pilon stay',
    'Rokoa draw',
    'Pilon draw',
    'Rokoa stay',
    'Pilon stay',
  ]);
  expect(game.gameStage).toBe('end_round');
  expect(game.state().characters[0]).toMatchObject({ folded: true, eliminated: false });
  expect([...game.state().handWinners].sort()).toEqual(['Pilon', 'Rokoa']);
  expect(game.pot).toBe(0);
  expect(balances(game)).toEqual([195, 202, 203]);
  game.change_mode('start_round');
  expect(game.state().characters[0]).toMatchObject({ folded: false, eliminated: false });
  expect(game.currentlyOn).toBe(0);
});

function setRemainingCredit(game: GameManager, index: number, remaining: number) {
  const seat = game.characters[index]!;
  const credit = seat.AI.getWardrobeMaxDebt(100, seat.maxTries);
  seat.AI.money = remaining - credit;
  seat.AI.checkDebt();
  return credit;
}

function expectEliminationLines(game: GameManager, index: number) {
  const { AI } = game.characters[index]!;
  const transitions = game.messageDisplay.filter(
    (m) => m.name === AI.name && (m.stripIndex || m.tags.includes('out'))
  );
  expect(transitions.map((m) => m.text)).toEqual([...AI.imageMessages, ...AI.outMessages]);
}

test.each(['fold', 'showdown'])(
  'losing Polo’s final ante by %s ends the match after payout',
  (result) => {
    const { game } = table();
    const credit = setRemainingCredit(game, 0, game.ante);
    game.change_mode('start_round');
    expect(game.state()).toMatchObject({ gameStage: 'bet_and_stay', availableRaise: 0 });
    expect(game.state().characters[0]).toMatchObject({ eliminated: false, money: 0 });
    straightFlushes(game, [8, 9, 14]);
    if (result === 'fold') {
      game.poker_action('fold');
    } else {
      game.poker_action('stay');
      game.poker_action('change_cards', 0, []);
      game.poker_action('stay');
    }
    const state = game.state();
    expect(state).toMatchObject({
      gameStage: 'game_over',
      handWinners: ['Rokoa'],
      winnerName: '',
      pot: 0,
    });
    expect(state.characters.map((p) => p.eliminated)).toEqual([true, false, false]);
    expect(state.characters[0]!.bettingFunds).toBe(0);
    expect(balances(game)).toEqual([-credit, 195, 210]);
    expectEliminationLines(game, 0);
    expect(
      state.messageQueue.filter((m) => m.tags.includes('game_over')).map((m) => m.text)
    ).toContainEqual(expect.stringContaining('You lost.'));
    const ended = serializeGame(game);
    expect(() => game.change_mode('start_round')).toThrow();
    expect(() => game.change_mode('finish_match')).toThrow();
    expect(serializeGame(game)).toEqual(ended);
  }
);

test('an older end_round save with Polo already eliminated loads at game over without another payout', () => {
  const { game } = table();
  setRemainingCredit(game, 0, game.ante);
  game.change_mode('start_round');
  straightFlushes(game, [14, 10, 8]);
  game.poker_action('fold');
  const legacy = serializeGame(game);
  legacy.state.gameStage = 'end_round';
  legacy.state.messageDisplay = legacy.state.messageDisplay.filter(
    (m) => !m.tags.includes('game_over')
  );
  const restored = deserializeGame(JSON.parse(JSON.stringify(legacy)));
  expect(restored.state()).toMatchObject({
    gameStage: 'game_over',
    winnerName: '',
    handWinners: ['Pilon'],
    pot: 0,
  });
  expect(balances(restored)).toEqual(balances(game));
  expect(() => restored.change_mode('start_round')).toThrow();
});

test.each([0, 45])('Polo can play on after winning back the last ante and a bet of %i', (bet) => {
  const { game } = table();
  const polo = game.characters[0]!;
  const credit = setRemainingCredit(game, 0, game.ante + bet);
  game.change_mode('start_round');
  straightFlushes(game, [14, 9, 8]);
  game.poker_action(bet ? 'bet' : 'stay', bet);
  expect(polo.AI.money).toBe(-credit);
  expect(polo.AI.onTry).toBe(polo.maxTries);
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  const payout = 3 * (game.ante + bet);
  const state = game.state();
  expect(state).toMatchObject({
    gameStage: 'end_round',
    handWinners: ['Polo'],
    winnerName: '',
    pot: 0,
  });
  expect(state.characters[0]).toMatchObject({
    eliminated: false,
    money: bet ? payout - 100 : payout,
    bettingFunds: payout,
    onTry: bet ? polo.maxTries - 1 : polo.maxTries,
  });
  game.change_mode('start_round');
  expect(game.state()).toMatchObject({ currentlyOn: 0, availableRaise: payout - game.ante });
});

test('Pilon loses the final ante and is skipped for the next deal, ante and turns', () => {
  const { game, turns } = table();
  setRemainingCredit(game, 1, game.ante);
  game.change_mode('start_round');
  straightFlushes(game, [8, 9, 14]);
  game.poker_action('stay');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  expect(game.state()).toMatchObject({
    gameStage: 'end_round',
    handWinners: ['Rokoa'],
    winnerName: '',
  });
  expect(game.state().characters[1]).toMatchObject({ eliminated: true, money: 0 });
  expectEliminationLines(game, 1);
  expect(game.dealer).toBe(2);
  turns.length = 0;
  game.change_mode('start_round');
  expect(game.deck!.deck).toHaveLength(42);
  expect(game.state().characters[1]).toMatchObject({
    cards: [],
    eliminated: true,
    money: 0,
  });
  expect(game.messageDisplay.filter((m) => m.tags.includes('ante'))).toHaveLength(2);
  expect(game.pot).toBe(10);
  expect(game.currentlyOn).toBe(0);
  game.poker_action('stay');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  expect(turns).toEqual(['Rokoa stay', 'Rokoa draw', 'Rokoa stay']);
  expect(game.gameStage).toBe('end_round');
});

test.each([
  { seat: 0, name: 'Polo', result: 'You won!' },
  { seat: 2, name: 'Rokoa', result: 'You lost.' },
])('one showdown can eliminate both losing seats and pay $name once', ({ seat, name, result }) => {
  const { game } = table();
  for (const index of [0, 1, 2]) {
    if (index !== seat) setRemainingCredit(game, index, game.ante);
  }
  game.change_mode('start_round');
  straightFlushes(game, seat === 0 ? [14, 9, 8] : [8, 9, 14]);
  game.poker_action('stay');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  expect(game.state()).toMatchObject({
    gameStage: 'game_over',
    winnerName: name,
    handWinners: [name],
    pot: 0,
  });
  expect(
    game
      .state()
      .characters.filter((p) => !p.eliminated)
      .map((p) => p.name)
  ).toEqual([name]);
  expect(game.characters[seat]!.AI.money).toBe(210);
  expect(
    game.messageDisplay.filter((m) => m.tags.includes('game_over')).map((m) => m.text)
  ).toContainEqual(expect.stringContaining(result));
});
