import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { GameStage } from '../src/server/core/gameManager';
import { buildAI, createGame } from '../src/server/core/roster';
import { deserializeGame, serializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));

let seed: number;
beforeEach(() => {
  seed = 42;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

const deck = new Deck().deck;
function deal(codes: string, id = 'Rokoa') {
  const ai = buildAI(id);
  ai.money = 180;
  ai.totalBet = 20;
  ai.cards.cards = codes.split(' ').map((code) => {
    const card = deck.find((c) => '23456789TJQKA'.charAt(c.value - 2) + c.suit.charAt(0) === code);
    if (!card) throw new Error('Missing card ' + code);
    return card;
  });
  return ai;
}

test.each([
  ['9s 3s Kh 2s 6s', [2]], // four spades
  ['9c 7h Qd 8d 6s', [2]], // open at both ends
  ['7s 6h 5d 3c 2d', [4]], // equal draws always retain the higher cards
  ['2d 3c 5d 6h 7s', [0]],
  ['Ac 4d 2c 9s 3h', [3]], // ace plays low
  ['5d Qh 2s 3c 4h', [1]], // ace or six
  ['As 9s Qs 9c 5s', [0, 2, 4]], // keep the pair even with a four-flush
  ['Kh 9c 7s Kd 7c', [1]],
  ['8s 2h 8c 8d Qs', [1, 4]],
  ['Ah 3d 2c 5s 4h', []],
  ['Th 4h 9h Ah 7h', []],
  ['Qs Jh Qc Jd Qh', []],
  ['Ah Th Jh Qh Kh', []],
] as const)('draw indices refer to the original order of %s', (codes, indices) => {
  const ai = deal(codes);
  const before = structuredClone(ai.cards.cards);
  expect(ai.processCards()).toEqual(indices);
  expect(ai.cards.cards).toEqual(before);
});

const weak = '9d 7h 5s 4c 2s';
const nuts = 'Th Jh Qh Kh Ah';

test('voice changes the table talk without changing the decisions or random stream', () => {
  const ai = deal('Th Jh Qh Kh Ah', 'JanetAfterDark');
  const sample = () => {
    seed = 112;
    const moves = [];
    let words = 0;
    for (let i = 0; i < 32; i++) {
      const msg = ai.processResponse(50, 'bet_and_call', '$', 200, 200, 0, 2, 0, 0);
      moves.push([msg.assoc_action[0], msg.stored_vars.betAmt]);
      words += msg.text.length;
    }
    return { moves, words, seed };
  };
  ai.verbosity = 'quiet';
  ai.lewdness = 'reserved';
  const quiet = sample();
  ai.verbosity = 'chatty';
  ai.lewdness = 'bold';
  const chatty = sample();
  expect(chatty.moves).toEqual(quiet.moves);
  expect(chatty.seed).toBe(quiet.seed);
  expect(chatty.words).toBeGreaterThan(quiet.words);
});

test('teasing can vary independently of verbosity, leaving required lines intact', () => {
  const ai = buildAI('JanetAfterDark');
  ai.verbosity = 'quiet';
  ai.callMessages = ['Call.', 'Call. I saw you blush.'];
  const sample = () => {
    seed = 607;
    return Array.from({ length: 300 }, () => ai.handleMsg('call').text);
  };
  ai.lewdness = 'reserved';
  const reserved = sample();
  ai.lewdness = 'bold';
  const bold = sample();
  expect(bold.filter(Boolean)).toHaveLength(reserved.filter(Boolean).length);
  const teasing = (line: string) => line.includes('blush');
  expect(bold.filter(teasing).length).toBeGreaterThan(reserved.filter(teasing).length);
  ai.lewdness = 'reserved';
  ai.onTry = ai.wardrobeItems.length - 1;
  expect(ai.respondToMsg('Player', ['fold'], [])[0]?.text).toBe(
    'You folded? I had a finger under the strap.'
  );
  expect(ai.outMessages).toContain(ai.handleMsg('out').text);
});

test('choosing to fold leaves execution to the manager', () => {
  const ai = deal(weak, 'Pilon');
  ai.callOwed = 160;
  const before = structuredClone(ai);
  const actions = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const msg = ai.processResponse(200, 'bet_and_call', 'ZenY', 200, 180, 160, 2, 1, 0);
    actions.add(msg.assoc_action[0]!);
  }
  expect(actions.has('fold')).toBe(true);
  expect(ai).toEqual(before);
});

test('an expensive final call with nine high usually folds, even for Rokoa in debt', () => {
  const ai = deal(weak);
  ai.money = ai.owed = -65;
  ai.callOwed = 160;
  const before = structuredClone(ai);
  let folds = 0;
  for (let i = 0; i < 24; i++) {
    const msg = ai.processResponse(200, 'bet_and_call', '$', 200, 200, 160, 2, 1, 0);
    if (msg.assoc_action[0] === 'fold') {
      folds++;
      expect(ai.foldMessages).toContain(msg.text);
    }
  }
  expect(folds).toBeGreaterThan(12);
  expect(ai).toEqual(before);
});

test('the bot offers legal checks and wagers using the original character lines', () => {
  const actions = new Set<string>();
  for (const [codes, owed, max, cap] of [
    [weak, 0, 200, 200],
    [nuts, 0, 15, 200],
    [nuts, 50, 200, 93],
    [nuts, 50, 200, 70],
    [nuts, 0, 3, 200],
  ] as const) {
    const ai = deal(codes);
    ai.callOwed = owed;
    const before = structuredClone(ai);
    for (let i = 0; i < 8; i++) {
      const msg = ai.processResponse(40 + owed, 'bet_and_call', '$', max, cap, owed, 2, 1, 0);
      const action = msg.assoc_action[0]!;
      expect(msg.name).toBe(ai.name);
      expect(msg.tags).toContain(action);
      expect([owed ? 'call' : 'stay', 'bet']).toContain(action);
      if (action === 'bet') {
        const amount = msg.stored_vars.betAmt;
        expect(Number.isInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThan(0);
        expect(amount).toBeLessThanOrEqual(Math.min(max, cap - ai.totalBet - owed));
        const lines = owed ? ai.raiseMessages : ai.betMessages;
        expect(
          lines.map((line) => line.replaceAll('{0}', String(amount)).replaceAll('{1}', '$'))
        ).toContain(msg.text);
        actions.add(owed ? 'raise' : 'bet');
      } else {
        expect(owed ? ai.callMessages : ai.stayMessages).toContain(msg.text);
        actions.add(action);
      }
    }
    expect(ai).toEqual(before);
  }
  expect(actions).toEqual(new Set(['stay', 'call', 'bet', 'raise']));
});

// Compare tendencies under the same prices, deals and random stream. A particular
// borderline hand can mix actions without changing the intended direction.
const hands = [
  weak,
  'Ah 9d 7c 6s 3d',
  '8h 7h 2h Kh 4d',
  '2s 2c 7h 4d 9s',
  '8c 8s Ad Js 5d',
  'Qs Qc 5h 4c 8d',
  'Kc 4d Kh 4s 2s',
  '3c 3d 3h 6s Th',
  nuts,
];

test('more final hands continue when the price to call is small', () => {
  function continues(owed: number) {
    seed = 73;
    let n = 0;
    for (const cards of hands) {
      const ai = deal(cards, 'Maolla');
      ai.callOwed = owed;
      for (let i = 0; i < 6; i++) {
        const msg = ai.processResponse(
          40 + owed,
          'bet_and_call',
          '$',
          200,
          20 + owed,
          owed,
          2,
          1,
          0
        );
        if (msg.assoc_action[0] !== 'fold') n++;
      }
    }
    return n;
  }
  expect(continues(5)).toBeGreaterThan(continues(160));
});

test('Rokoa opens more frequently than Pilon at the same three-seat table', () => {
  function opens(id: string) {
    seed = 79;
    let n = 0;
    for (const cards of hands) {
      const ai = deal(cards, id);
      for (const stage of ['bet_and_stay', 'bet_and_call']) {
        for (let i = 0; i < 6; i++) {
          const msg = ai.processResponse(60, stage, 'ZenY', 200, 100, 0, 3, 0, 0);
          if (msg.assoc_action[0] === 'bet') n++;
        }
      }
    }
    return n;
  }
  expect(opens('Rokoa')).toBeGreaterThan(opens('Pilon'));
});

test.each(['Maolla', 'Neumono'])(
  'real %s bots settle one saved hand with money conserved',
  (id) => {
    let game = createGame(
      id === 'Neumono' ? { table: id } : { players: [{ name: 'Player' }, { module: id }] }
    );
    const funds = () => game.characters.reduce((sum, p) => sum + p.AI.money, game.pot);
    const initial = funds();
    game.change_mode(GameStage.START_ROUND);
    const first = game.state();
    game = deserializeGame(serializeGame(game));
    expect(game.state()).toEqual(first);
    for (let move = 0; move < 12 && game.gameStage !== GameStage.END_ROUND; move++) {
      const state = game.state();
      expect(funds()).toBe(initial);
      expect(state.currentlyOn).toBe(game.playerVar);
      for (const other of state.characters.slice(1)) {
        expect(other.handName).toBe('');
        expect(other.cards.every((card) => card.value === 0)).toBe(true);
      }
      if (state.gameStage === GameStage.CHANGE_CARDS) game.poker_action('change_cards', 0, [1]);
      else game.poker_action(state.toPot ? 'call' : 'stay');
    }
    expect(game.gameStage).toBe(GameStage.END_ROUND);
    expect(game.handWinners.length).toBeGreaterThan(0);
    expect(game.pot).toBe(0);
    expect(funds()).toBe(initial);
  }
);
