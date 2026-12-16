import { existsSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Deck } from '../src/server/core/basicUtils';
import { createGame, gameList, getProfile, opponentList } from '../src/server/core/roster';
import { validateProfile } from '../src/server/core/opponents/profile';
import { serializeGame, deserializeGame } from '../src/server/reddit_game_store';

vi.mock('../src/server/core/logger', () => ({ logEvent: vi.fn() }));
vi.mock('../src/server/core/opponents', async (original) => {
  const modules = await original<typeof import('../src/server/core/opponents')>();
  const { default: blank } = await import('../tools/character-builder/template.json');
  return {
    ...modules,
    Trial: {
      ...blank,
      id: 'Trial',
      name: 'Test Guest',
      currency: 'GBP',
      intro: 'INTRO',
      brashness: 3,
      portrait: 'portrait.png',
      openingMedia: 'start.jpg',
      wardrobe: [
        { item: 'hat', value: 20, line: '', media: 'hat.png' },
        { item: 'scarf', value: 60, line: 'SECOND', media: '' },
      ],
      ending: [{ line: 'ENDING', media: 'finish.mp4' }],
      dialogue: {
        ...blank.dialogue,
        deal: ['DEAL'],
        win: ['WIN'],
        lose: ['LOSE'],
        out: ['BYE'],
        oppFold: ['DEFAULT'],
        tipsy: ['DRINK'],
        shuffle: ['SHUFFLE'],
        oppStrip: ['{0} {1}'],
        bet: ['OPEN {0} {1}'],
        raise: ['RAISE {0} {1}'],
        newCards: ['DRAW {0}'],
      },
      scenarios: [
        {
          trigger: 'fold',
          speaker: 'Test Player',
          condition: 'tipsy',
          line: 'SPECIAL',
          media: 'react.mp4',
        },
        { trigger: 'fold', condition: 'lastItem', line: 'ONE LEFT' },
        { trigger: 'win', condition: 'inDebt', line: 'DEBT' },
        { trigger: 'win', condition: 'always', line: 'OTHER' },
      ],
    },
  };
});

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

function table(module = 'Trial') {
  return createGame({
    players: [{ name: 'Test Player' }, { module }],
    settings: { startMoney: 240 },
  });
}

const duels = [
  ['Vicki', -1, 4],
  ['Becky', 2, 4],
  ['Janet', 0, 3],
  ['JanetAfterDark', 0, 3],
  ['Maolla', 0, 4],
  ['AliceTwo', 0, 5],
  ['Aggeia', 0, 5],
  ['Patricia', 0, 6],
  ['Kirska', -1, 10],
  ['Imli', 0, 6],
  ['Koz', 0, 5],
  ['Lawra', 0, 3],
  ['Nessie', 2, 7],
  ['Penelope', 1, 8],
  ['Bangles', 0, 12],
  ['Katrina', 0, 5],
  ['Epraim', 0, 6],
  ['Trial', 3, 2],
] as const;

test.each(duels)(
  '%s retains individual inventory and betting style through hands and a save',
  (module, base, items) => {
    const g = table(module);
    expect(g.state().characters.map((p) => [p.money, p.maxTries])).toEqual([
      [240, 6],
      [240, items],
    ]);
    expect(g.state().characters[0]!.wardrobeItems).toHaveLength(6);
    g.change_mode('start_round');
    expect(g.characters[1]!.AI.brashness).toBe(base);
    const deal = g.messageDisplay.filter((m) => m.tags.includes('deal_line'));
    expect(deal).toHaveLength(1);
    expect(deal[0]!.name).toBe(g.characters[1]!.AI.name);
    expect(getProfile(module)!.dialogue.deal).toContain(deal[0]!.text);
    const accepts = g.characters[1]!.AI.drinkPolicy === 'always';
    g.poker_action('drink');
    const snapshot = JSON.parse(JSON.stringify(serializeGame(g)));
    expect(snapshot.players[1].ai.module).toBe(module);
    const loaded = deserializeGame(snapshot);
    expect(loaded.state()).toEqual(g.state());
    expect(loaded.characters[1]!.AI.brashness).toBe(base + (accepts ? 2 : 0));
    expect(loaded.characters[1]!.AI.intoxication).toBe(accepts ? 1 : 0);
    expect(loaded.state().characters[1]!.declinedDrink).toBe(!accepts);
    loaded.poker_action('fold');
    loaded.change_mode('start_round');
    expect(loaded.characters[1]!.AI.brashness).toBe(base);
    expect(loaded.characters[1]!.AI.intoxication).toBe(0);
  }
);

test('builder reads original character lines, media, wardrobe and endings in order', () => {
  for (const [id] of duels) {
    const profile = getProfile(id)!;
    const ai = table(id).characters[1]!.AI;
    expect(validateProfile(profile)).toEqual(profile);
    expect(profile.wardrobe.map((x) => x.item)).toEqual(ai.wardrobeItems);
    const transitions = [...profile.wardrobe, ...profile.ending];
    expect([profile.openingMedia, ...transitions.map((x) => x.media)]).toEqual(ai.media);
    expect(transitions.map((x) => x.line)).toEqual(ai.imageMessages);
    expect(profile.dialogue.bet).toEqual(ai.betMessages);
    expect(profile.dialogue.out).toEqual(ai.outMessages);
    expect(profile.dialogue.out).toHaveLength(1);
  }
  expect(getProfile('Vicki')!.ending).toHaveLength(1);
  expect(getProfile('Becky')!.ending).toHaveLength(0);
  expect(getProfile('Missing')).toBeUndefined();
});

test.each([
  ['Janet', 'Money', [1, 2, 3, 4, 4], ''],
  ['JanetAfterDark', 'Money', 5, ''],
  ['Maolla', 'Money', 9, ''],
  ['AliceTwo', 'Money', [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 13, 13], ''],
  ['Aggeia', 'Money', 9, ''],
  ['Patricia', 'Money', 7, 'rich/'],
  ['Kirska', 'Gold', 11, ''],
  ['Imli', 'Money', 8, ''],
  ['Koz', 'Money', 7, ''],
  ['Lawra', 'Money', 4, 'rich/'],
  ['Nessie', 'Money', 10, ''],
  ['Penelope', 'Money', 10, 'rich/'],
  ['Bangles', 'Money', 14, ''],
  ['Katrina', 'Money', 9, ''],
  ['Epraim', 'Money', 7, ''],
] as const)(
  '%s is a selectable duel with its portrait and all frames in order',
  (id, currency, sequence, folder) => {
    const duel = gameList.find((entry) => entry.name === id);
    if (!duel || 'seats' in duel) throw new Error('Missing duel ' + id);
    expect(table(id).currency).toBe(currency);
    const base = '/opponents/' + id + '/' + folder;
    const prefix = id === 'Kirska' ? 'kirska' : '';
    expect(duel.portrait).toBe(base + (prefix ? 'kirskaPortrait.png' : 'portrait.png'));
    const numbers =
      typeof sequence === 'number' ? Array.from({ length: sequence }, (_, i) => i + 1) : sequence;
    const frames = numbers.map((n) => base + prefix + n + '.png');
    expect(duel.media).toEqual(frames);
    for (const path of [duel.portrait, ...frames]) {
      expect(existsSync('src/client/public' + path), path).toBe(true);
      if (folder)
        expect(existsSync('src/client/public' + path.replace(folder, '')), path).toBe(true);
    }
  }
);

test('Janet After Dark keeps the original stakes and reacts to a fold with one item left', () => {
  const classic = getProfile('Janet')!;
  const night = getProfile('JanetAfterDark')!;
  expect(night.wardrobe.map(({ item, value }) => [item, value])).toEqual(
    classic.wardrobe.map(({ item, value }) => [item, value])
  );
  expect(night.ending).toMatchObject([{ media: '5.png' }]);
  expect(classic.ending).toMatchObject([{ media: '' }]);

  const game = table(night.id);
  game.dealer = 1;
  game.characters[1]!.AI.money = game.ante - 101;
  game.change_mode('start_round');
  expect(game.state().stripIndices[night.name]).toBe(2);
  const loaded = deserializeGame(JSON.parse(JSON.stringify(serializeGame(game))));
  loaded.poker_action('fold');
  const lines = loaded.messageDisplay.filter((msg) => msg.name === night.name);
  expect(lines.filter((msg) => msg.tags.includes('oppFold')).map((msg) => msg.text)).toEqual([
    'You folded? I had a finger under the strap.',
  ]);
  expect(lines.some((msg) => msg.tags.includes('ending'))).toBe(false);
  expect(table(classic.id).characters[1]!.AI.name).toBe('Janet');
});

test('individual authored introduction, reaction, media and currency survive normal play', () => {
  const g = table();
  expect(g.currency).toBe('GBP');
  expect(opponentList.find((p) => p.name === 'Trial')!.media).toEqual(
    ['start.jpg', 'hat.png', 'hat.png', 'finish.mp4'].map((path) => '/opponents/Trial/' + path)
  );
  g.change_mode('start_round');
  expect(g.messageDisplay[0]).toMatchObject({ name: 'Test Guest', text: 'INTRO' });
  expect(g.messageDisplay.filter((m) => m.assoc_action === 'start_round')).toEqual([
    expect.objectContaining({ name: 'Test Guest', text: 'DEAL' }),
  ]);
  const ai = g.characters[1]!.AI;
  expect(ai.handleMsg('new_cards', [2]).text).toBe('DRAW 2');
  expect(ai.respondToMsg('Test Player', ['fold'], [])[0]!.text).toBe('DEFAULT');
  ai.onTry = 1;
  expect(ai.respondToMsg('Test Player', ['fold'], [])[0]!.text).toBe('ONE LEFT');
  ai.onTry = 0;
  g.poker_action('drink');
  expect(ai.respondToMsg('Other', ['fold'], [])[0]!.text).toBe('DEFAULT');
  const loaded = deserializeGame(JSON.parse(JSON.stringify(serializeGame(g))));
  loaded.poker_action('fold');
  expect(loaded.messageDisplay.filter((m) => m.text === 'SPECIAL')).toEqual([
    expect.objectContaining({ name: ai.name, media: '/opponents/Trial/react.mp4' }),
  ]);
  expect(loaded.messageDisplay.some((m) => m.text === 'DEFAULT')).toBe(false);
  loaded.change_mode('start_round');
  expect(loaded.messageDisplay.some((m) => m.text === 'INTRO')).toBe(false);
  expect(loaded.messageDisplay.some((m) => m.text === 'SHUFFLE')).toBe(true);
});

test('prices control staged debt and a final hand settles before the ending and farewell', () => {
  const game = table();
  const ai = game.characters[1]!.AI;
  expect(game.getMaxPotLimit()).toBe(240 * 2 + 600 + 80);
  expect([0, 1, 20, 21, 80].map((d) => ai.getWardrobeRequiredTries(d, 100, 2))).toEqual([
    0, 1, 1, 2, 2,
  ]);
  ai.money = 0;
  game.dealer = 1;
  game.change_mode('start_round');
  expect(game.messageDisplay.find((m) => m.stripIndex === 1)).toMatchObject({ text: '' });
  expect(game.state().availableRaise).toBe(75);
  vi.spyOn(ai, 'processResponse').mockImplementation(() => ai.handleMsg('call'));
  game.poker_action('bet', 95);
  expect(game.pot).toBe(160);
  expect(ai.money).toBe(-80);
  expect(game.gameStage).not.toBe('game_over');
  const deck = new Deck().deck;
  game.characters[0]!.AI.cards.cards = deck.filter((c) => c.suit === 'diamonds' && c.value >= 10);
  ai.cards.cards = deck.filter((c) => c.suit === 'clubs' && c.value < 7);
  expect(game.gameStage).toBe('change_cards');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  // Neither seat has a reveal line. The client still needs the showdown cue before payout.
  const queue = game.state().messageQueue;
  expect(queue.some((m) => m.tags.includes('reveal'))).toBe(false);
  const markers = queue.filter((m) => m.tags.includes('showdown'));
  expect(markers).toHaveLength(1);
  expect(queue.indexOf(markers[0]!)).toBeLessThan(queue.findIndex((m) => m.tags.includes('win')));
  expect(game.state().revealHands).toBe(true);
  const lines = game.messageDisplay.filter((m) => m.name === ai.name).map((m) => m.text);
  expect(lines.filter((line) => line)).toEqual([
    'INTRO',
    'DEAL',
    'SHUFFLE',
    'SECOND',
    'Test Guest calls GBP75',
    'Test Guest holds.',
    'Test Guest stays',
    'DEBT',
    'ENDING',
    'BYE',
  ]);
  expect(game.gameStage).toBe('game_over');
  expect(game.state().stripIndices[ai.name]).toBe(3);
  expect(game.pot).toBe(0);
  expect(game.characters[0]!.AI.money + ai.money).toBe(240);
});

test('an opponent can win on the last item, redeem it and continue', () => {
  const game = table();
  const ai = game.characters[1]!.AI;
  ai.money = -78;
  game.dealer = 1;
  game.change_mode('start_round');
  expect(game.pot).toBe(4);
  expect(ai.money).toBe(-80);
  game.poker_action('fold');
  expect(ai.money).toBe(-76);
  expect(game.gameStage).toBe('end_round');
  expect(game.messageDisplay.some((m) => m.text === 'BYE')).toBe(false);
  game._apply_payout(game.characters[1]!, 70);
  expect(ai.onTry).toBe(1);
  expect(game.state().stripIndices[ai.name]).toBe(1);
});

test('no invalid media paths, duplicate items, prices or arbitrary scenario types', () => {
  const valid = getProfile('Trial')!;
  for (const path of ['../x.png', 'https://test/a.png', '/image.png', 'file.html', 'a\\b.jpg']) {
    expect(() => validateProfile({ ...valid, openingMedia: path })).toThrow();
  }
  expect(() =>
    validateProfile({ ...valid, wardrobe: [...valid.wardrobe, valid.wardrobe[0]] })
  ).toThrow();
  expect(() =>
    validateProfile({ ...valid, wardrobe: [{ ...valid.wardrobe[0], value: 0 }] })
  ).toThrow();
  expect(() => validateProfile({ ...valid, scenarios: [{ trigger: 'unknown' }] })).toThrow();
});

test.each(['Vicki', 'Becky'])('%s can win at −301 and redeem two items', (module) => {
  const game = table(module);
  const ai = game.characters[1]!.AI;
  const human = game.characters[0]!.AI;
  ai.money = -201;
  ai.checkDebt();
  ai.onTry = 3;
  human.money = 681;
  game.dealer = 1;
  game.change_mode('start_round');
  vi.spyOn(ai, 'processResponse').mockImplementation(() => ai.handleMsg('call'));
  game.poker_action('bet', 95);
  expect(ai.money).toBe(-301);
  expect(game.pot).toBe(200);
  const cards = new Deck().deck;
  ai.cards.cards = cards.filter((c) => c.suit === 'diamonds' && c.value >= 10);
  human.cards.cards = cards.filter((c) => c.suit === 'clubs' && c.value >= 5 && c.value <= 9);
  expect(game.gameStage).toBe('change_cards');
  game.poker_action('change_cards', 0, []);
  game.poker_action('stay');
  expect(game.gameStage).toBe('end_round');
  expect([ai.money, ai.onTry, human.money, game.pot]).toEqual([-101, 2, 581, 0]);
});

test.each(duels)(
  '%s plays every wardrobe step, ending and farewell once after losing the last ante',
  (module) => {
    const cards = new Deck().deck;
    const end = table(module);
    const opponent = end.characters[1]!.AI;
    end.dealer = 1;
    opponent.money = end.ante - opponent.getWardrobeMaxDebt(100, end.characters[1]!.maxTries);
    end.change_mode('start_round');
    expect(end.gameStage).not.toBe('game_over');
    vi.spyOn(opponent, 'processResponse').mockImplementation(() => opponent.handleMsg('stay'));
    opponent.cards.cards = cards.filter((c) => c.suit === 'clubs' && c.value >= 5 && c.value <= 9);
    end.characters[0]!.AI.cards.cards = cards.filter((c) => c.suit === 'diamonds' && c.value >= 10);
    end.poker_action('stay');
    end.poker_action('change_cards', 0, []);
    end.poker_action('stay');
    expect(end.gameStage).toBe('game_over');
    const played = end.messageDisplay.filter((m) => m.stripIndex || m.tags.includes('out'));
    expect(played.map((m) => m.text)).toEqual([...opponent.imageMessages, ...opponent.outMessages]);
    expect(end.state().stripIndices[opponent.name]).toBe(opponent.media.length - 1);
  }
);
