import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameManager } from '../src/server/core/gameManager';
import { buildAI, createGame, opponentList } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => vi.restoreAllMocks());

function scripted(game: GameManager) {
  for (const { AI } of game.characters.slice(1)) {
    vi.spyOn(AI, 'processCards').mockReturnValue([]);
    vi.spyOn(AI, 'processResponse').mockImplementation(() =>
      AI.handleMsg(AI.callOwed ? 'call' : 'stay')
    );
  }
  return game;
}
function start(id = 'Becky') {
  const game = scripted(
    createGame(id === 'Neumono' ? { table: id } : { players: [{ name: 'Player' }, { module: id }] })
  );
  game.dealer = game.characters.length - 1;
  game.change_mode('start_round');
  return game;
}
function reload(game: GameManager) {
  return scripted(deserializeGame(JSON.parse(JSON.stringify(serializeGame(game)))));
}
function visible(game: GameManager) {
  return game
    .state()
    .characters.slice(1)
    .map((s) => s.cards.filter((c) => c.value).map((c) => c.name));
}

test('all 19 bots have their own voice, with original actions separate from toasts', () => {
  const voices = new Set<string>();
  for (const entry of opponentList.filter((entry) => entry.name !== 'Polo')) {
    const ai = buildAI(entry.name);
    for (const lines of [
      ai.flirtMessages,
      ai.mockMessages,
      ai.arousedMessages,
      ai.turnedOnMessages,
      ai.physicalMessages,
      ai.tipsyMessages,
      ai.drunkMessages,
      ai.refuseMessages,
    ]) {
      expect(lines.length).toBeGreaterThanOrEqual(2);
      voices.add(lines.join('|'));
    }
    ai.drankThisRound = true;
    ai.drinksTotal = 1;
    expect(ai.tipsyMessages).toContain(ai.handleMsg('tipsy').text);
    ai.drinksTotal = 2;
    expect(ai.drunkMessages).toContain(ai.handleMsg('tipsy').text);
    expect(ai.drunkMessages).not.toContain(ai.handleMsg('call').text);
  }
  expect(voices.size).toBe(19 * 8);
});

test.each(['AliceTwo', 'Aggeia', 'Kirska'])(
  '%s can decline without buying or exposing anything',
  (id) => {
    const game = start(id);
    const before = game.state();
    const bot = game.characters[1]!.AI;
    game.poker_action('drink');
    const after = game.state();
    expect(after).toMatchObject({ currentlyOn: 0, pot: before.pot, peeksLeft: 2 });
    expect(after.characters[0]).toEqual(before.characters[0]);
    expect(after.characters[1]).toEqual({ ...before.characters[1], declinedDrink: true });
    expect(after.messageQueue.at(-2)?.text).toBe(bot.refuseMessages[0]);
    expect(after.messageQueue.at(-1)?.text).toContain('No charge');
    const restored = reload(game);
    expect(() => restored.poker_action('drink')).toThrow(/declined/);
    expect(restored.state()).toEqual(after);
  }
);

test('a reluctant guest reconsiders an earlier refusal after real betting in the same hand', () => {
  const game = start('Maolla');
  game.poker_action('drink');
  expect(game.state().characters[1]!.declinedDrink).toBe(true);
  game.poker_action('bet', 80);
  game.poker_action('change_cards', 0, []);
  expect(game.state().characters[1]!.declinedDrink).toBe(false);
  const { pot, characters } = game.state();
  game.poker_action('drink');
  expect(game.pot).toBe(pot);
  expect(game.state().characters[0]!.money).toBe(characters[0]!.money - 50);
  expect(visible(game)[0]).toHaveLength(1);
  expect(game.currentlyOn).toBe(0);
  expect(() => game.poker_action('drink')).toThrow(/one drink/);
});

test('exchanging a flipped card never reveals a replacement and cannot refund a flip', () => {
  const game = start();
  const ai = game.characters[1]!.AI;
  game.poker_action('drink');
  expect(visible(game)).toEqual([[ai.cards.cards[0]!.name]]);
  vi.mocked(ai.processCards).mockReturnValue([0]);
  game.poker_action('stay');
  game.poker_action('change_cards', 0, []);
  const loaded = reload(game);
  expect(visible(loaded)).toEqual([[]]);
  expect(loaded.state().characters[1]!.handName).toBe('');
  expect(loaded.state().peeksLeft).toBe(1);
  expect(loaded.characters[1]!.AI.intoxication).toBe(1);
  loaded.poker_action('fold');
  loaded.change_mode('start_round');
  expect(loaded.characters[1]!.AI.intoxication).toBe(0);
  expect(visible(loaded)).toEqual([[]]);
  loaded.poker_action('drink');
  expect(loaded.characters[1]!.AI.intoxication).toBe(2);
  expect(loaded.messageDisplay.at(-1)?.text).toBe(ai.drunkMessages[0]);
  expect(visible(loaded)[0]).toHaveLength(1);
  expect(loaded.state().peeksLeft).toBe(0);
});

test('the two paid flips belong to the match, even across seats, saves and hands', () => {
  const game = start('Neumono');
  game.poker_action('drink', 0, [], 1);
  expect(visible(game)).toEqual([[], []]); // Pilon declines.
  game.poker_action('drink', 0, [], 2);
  expect(visible(game).map((v) => v.length)).toEqual([0, 1]);
  game.poker_action('fold');
  const next = reload(game);
  next.change_mode('start_round');
  next.characters[1]!.AI.drinkPolicy = 'always'; // Simulate a second willing recipient.
  next.poker_action('drink', 0, [], 1);
  expect(visible(next).map((v) => v.length)).toEqual([1, 0]);
  const last = reload(next);
  const before = last.state().characters[0]!.money;
  last.poker_action('drink', 0, [], 2);
  expect(last.state().characters[0]!.money).toBe(before - 50);
  expect(last.state().peeksLeft).toBe(0);
  expect(visible(last).map((v) => v.length)).toEqual([1, 0]);
  expect(
    last
      .state()
      .characters.slice(1)
      .every((seat) => seat.handName === '')
  ).toBe(true);
  expect(start().state().peeksLeft).toBe(2);
});

test('real clothing losses elicit visible-state and escalating first-person reactions once each', () => {
  const game = start();
  const bot = game.characters[1]!.AI;
  game.characters[0]!.AI.money = 0;
  game.poker_action('bet', 80);
  const replies = () =>
    game.messageDisplay.filter((m) => m.tags.includes('gloat')).map((m) => m.text);
  expect(replies()).toEqual([bot.physicalMessages[0]]);
  game.poker_action('change_cards', 0, []);
  game.poker_action('bet', 80);
  expect(replies()).toEqual([bot.physicalMessages[0], bot.turnedOnMessages[0]]);
  expect(game.messageDisplay.filter((m) => m.tags.includes('strip'))).toHaveLength(2);
  // The two losses are real even when payout redeems both items at showdown.
  expect(game.characters[0]!.AI.onTry).toBe(0);
});

test('Polo gets individual reactions to her own authored loss from both seats', () => {
  const game = start('Neumono');
  game.characters[0]!.AI.money = 0;
  game.poker_action('bet', 60);
  const queue = game.messageDisplay;
  const line = queue.findIndex((m) => m.name === 'Polo' && m.stripIndex === 1);
  expect(line).toBeGreaterThan(-1);
  expect(queue.slice(line + 1, line + 3).map((m) => m.text)).toEqual(
    game.characters.slice(1).map((p) => p.AI.physicalMessages[0])
  );
});

test('a player loss, a rival loss and an eliminated speaker are distinct events', () => {
  const ai = buildAI('Becky');
  const exposure = { step: 4, total: 6, physical: false };
  const reply = () => ai.respondToMsg('Player', ['strip'], [], [], exposure)[0]!.text;
  expect(ai.turnedOnMessages).toContain(reply());
  expect(ai.turnedOnMessages).toContain(reply());
  expect(ai.lastTease).toBe(ai.turnedOnMessages[1]);
  expect(ai.respondToMsg('Player', ['strip'], [ai.name], [], exposure)).toEqual([]);
  expect(ai.oppLoseMessages).toContain(ai.respondToMsg('Rival', ['strip'], [])[0]!.text);
});

test('voice and excitement affect which remarks are possible with the same wardrobe', () => {
  function sample(id: string, step: number, drinks: number) {
    const ai = buildAI(id);
    ai.drinksTotal = drinks;
    ai.drankThisRound = drinks > 0;
    const lines = new Set<string>();
    for (let i = 0; i < 100; i++) {
      vi.mocked(Math.random).mockReturnValue(i / 100);
      ai.lastTease = '';
      lines.add(
        ai.respondToMsg('Player', ['strip'], [], [], { step, total: 6, physical: false })[0]!.text
      );
    }
    return {
      flirt: ai.flirtMessages.some((s) => lines.has(s)),
      tease: ai.mockMessages.some((s) => lines.has(s)),
      attracted: ai.arousedMessages.some((s) => lines.has(s)),
      direct: ai.turnedOnMessages.some((s) => lines.has(s)),
      quiet: lines.has(''),
    };
  }
  expect(sample('AliceTwo', 2, 0)).toEqual({
    flirt: true,
    tease: true,
    attracted: false,
    direct: false,
    quiet: true,
  });
  expect(sample('Rokoa', 2, 0)).toEqual({
    flirt: true,
    tease: true,
    attracted: true,
    direct: true,
    quiet: false,
  });
  expect(sample('Janet', 2, 0).direct).toBe(false);
  expect(sample('Janet', 2, 2).direct).toBe(true);
  expect(sample('Janet', 5, 0).direct).toBe(true);
});
