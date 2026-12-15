import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Deck, Message } from '../src/server/core/basicUtils';
import { GameManager, GameStage, Player } from '../src/server/core/gameManager';
import { Character } from '../src/server/core/StandardCharacter';
import { Opponent as Victoria } from '../src/server/core/opponents/Vicki';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function hand(codes: string) {
  const deck = new Deck().deck;
  return codes.split(' ').map((code) => {
    const card = deck.find((c) => '23456789TJQKA'.charAt(c.value - 2) + c.suit.charAt(0) === code);
    if (!card) throw new Error(`Unknown card ${code}`);
    return card;
  });
}

function table() {
  const human = new Character();
  human.name = 'Player';
  const victoria = new Victoria();
  human.money = victoria.money = 200;
  const game = new GameManager({
    characters: [new Player(human, 6), new Player(victoria, 4)],
    settings: { ante: 5 },
  });
  return { game, human, victoria };
}

function openingBet() {
  const { game, victoria } = table();
  vi.spyOn(Victoria.prototype, 'processResponse')
    .mockReturnValueOnce(new Message(victoria.name, 'Bet', ['bet'], { betAmt: 20 }, 'bet'))
    .mockReturnValue(victoria.handleMsg('stay'));
  game.change_mode(GameStage.START_ROUND);
  return game;
}

test.each([
  ['Ah 3d 2c 5s 4h', 6, [5], 'Straight, Five high'],
  ['Qs Jh Qc Jd Qh', 4, [12, 11], 'Full House, Queens over Jacks'],
  ['9s 9c As Qs 5s', 9, [9, 14, 12, 5], 'Pair of Nines'],
  ['2h Kd 7s Kh 7c', 8, [13, 7, 2], 'Two Pair, Kings and Sevens'],
] as const)('ranks and describes %s', (codes, rank, kickers, label) => {
  const actor = new Character();
  const cards = hand(codes);
  const [, actualRank, , , actualKickers] = actor.checkHand(cards);
  expect([actualRank, actualKickers]).toEqual([rank, kickers]);
  expect(actor.describeHand(cards)).toBe(label);
});

test.each([
  ['9s 9c As Qs 5s', [0, 3, 4]],
  ['2h Kd 7s Kh 7c', [0]],
  ['Kh 7s 9c Kd 7c', [2]],
] as const)('AI discards only unpaired cards from %s', (codes, indices) => {
  const ai = new Victoria();
  ai.cards.cards = hand(codes);
  ai.cards.organize();
  expect(ai.processCards()).toEqual(indices);
});

test('all 52 cards are unique and the next draw fails', () => {
  const deck = new Deck();
  const names = Array.from({ length: 52 }, () => deck.pullCard().name);
  expect(new Set(names).size).toBe(52);
  expect(() => deck.pullCard()).toThrow(/empty deck/i);
});

test('a fold pays the full pot once and keeps the uncontested winner’s cards hidden', () => {
  const game = openingBet();
  expect(game.pot).toBe(30);
  game.poker_action('fold');
  expect(game.gameStage).toBe(GameStage.END_ROUND);
  expect(game.pot).toBe(0);
  const state = game.state();
  expect(state.characters.map((c) => c.money)).toEqual([195, 205]);
  expect(state.revealHands).toBe(false);
  expect(state.characters[1]).toMatchObject({
    cards: Array(5).fill({ face: '', name: '', suit: '', value: 0 }),
    handName: '',
  });
  expect(
    state.messageQueue.some((m) => m.tags.includes('showdown') || m.tags.includes('reveal'))
  ).toBe(false);
  const loaded = deserializeGame(JSON.parse(JSON.stringify(serializeGame(game))));
  expect(loaded.state()).toEqual(state);
});

test('a save restores the outstanding call and deducts it exactly once', () => {
  const game = openingBet();
  const loaded = deserializeGame(JSON.parse(JSON.stringify(serializeGame(game))));
  expect(loaded.state()).toEqual(game.state());
  expect(loaded.toPot).toBe(20);
  loaded.poker_action('call');
  expect(loaded.pot).toBe(50);
  expect(loaded.state().characters.map((c) => c.money)).toEqual([175, 175]);
});

test('winning a 250 pot reduces a 450 debt to two outstanding items', () => {
  const { game, human, victoria } = table();
  human.money = -450;
  human.checkDebt();
  human.onTry = 5;
  human.cards.cards = hand('Qs Jh Qc Jd Qh');
  victoria.cards.cards = hand('Ah 3d 2c 5s 4h');
  human.totalBet = victoria.totalBet = 125;
  victoria.money = 75;
  game.pot = 250;
  game.gameStage = GameStage.BET_AND_CALL;
  game.numStayed = 1;
  game.poker_action('stay');
  expect(game.pot).toBe(0);
  expect(human).toMatchObject({ money: -200, owed: -200, onTry: 2 });
});

test('missing dialogue on the human seat adds no blank messages to a showdown', () => {
  const { game, human, victoria } = table();
  human.cards.cards = hand('As Ks Qs Js Ts');
  victoria.cards.cards = hand('6d 5d 4d 3d 2d');
  game.pot = 10;
  game.gameStage = GameStage.BET_AND_CALL;
  game.numStayed = 1;
  game.poker_action('stay');
  const messages = game.state().messageQueue;
  expect(messages.some((m) => m.name === victoria.name && m.tags.includes('reveal'))).toBe(true);
  expect(messages.every((m) => m.text.trim().length > 0)).toBe(true);
});

test('wardrobe prices respect positive overrides and default missing or invalid prices', () => {
  const { human } = table();
  human.wardrobeItems = ['coat', 'belt', 'hat', 'cloak'];
  human.wardrobePrices = { coat: 40, belt: -1, hat: Number.NaN };
  expect(human.getWardrobePrices(100, 4)).toEqual([40, 100, 100, 100]);
});
