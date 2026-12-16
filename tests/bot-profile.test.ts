import { expect, test, vi } from 'vitest';
import {
  profileOpponent,
  readOpponent,
  validateProfile,
} from '../src/server/core/opponents/profile';
import { buildAI, getProfile } from '../src/server/core/roster';
import template from '../tools/character-builder/template.json';

const draft = {
  ...template,
  id: 'Guest',
  name: 'Guest',
  wardrobe: [{ ...template.wardrobe[0], item: 'hat' }],
};

const reactions = {
  flirt: ['flirt one', 'flirt two'],
  mock: ['mock'],
  aroused: ['admire'],
  physical: ['notice'],
  turnedOn: ['admit'],
  drunk: ['another drink'],
  refuse: ['decline'],
};

test('older drafts keep their lines and start with empty optional reactions', () => {
  const dialogue: Record<string, string[]> = {
    ...template.dialogue,
    oppStrip: ['original'],
    tipsy: ['first drink'],
  };
  for (const key of Object.keys(reactions)) delete dialogue[key];
  const legacy = validateProfile({ ...draft, dialogue });
  expect(legacy.dialogue).toEqual({ ...template.dialogue, ...dialogue });
  const Opponent = profileOpponent(legacy);
  expect(new Opponent()).toMatchObject({
    oppLoseMessages: ['original'],
    tipsyMessages: ['first drink'],
    flirtMessages: [],
    drunkMessages: [],
    refuseMessages: [],
  });
  delete dialogue.oppStrip;
  expect(() => validateProfile({ ...draft, dialogue })).toThrow(/oppStrip/);
});

test('each reaction survives a profile round trip and only accepts lists of lines', () => {
  const dialogue = { ...template.dialogue, ...reactions };
  const Opponent = profileOpponent(validateProfile({ ...draft, dialogue }));
  const ai = new Opponent();
  for (const [key, lines] of Object.entries(reactions)) {
    expect(ai).toHaveProperty(key + 'Messages', lines);
    for (const invalid of [null, 'line', [' '], [1]]) {
      expect(() =>
        validateProfile({ ...draft, dialogue: { ...dialogue, [key]: invalid } })
      ).toThrow(key);
    }
  }
  expect(readOpponent('Copy', ai).dialogue).toEqual(dialogue);
  ai.flirtMessages.pop();
  expect(new Opponent().flirtMessages).toEqual(reactions.flirt);
});

test.each(['always', 'later', 'never', 'exotic'])(
  'a character copy retains the %s drink preference',
  (drinkPolicy) => {
    const Opponent = profileOpponent(validateProfile({ ...draft, drinkPolicy }));
    const ai = new Opponent();
    expect(ai.drinkPolicy).toBe(drinkPolicy);
    expect(readOpponent('Copy', ai).drinkPolicy).toBe(drinkPolicy);
  }
);

test('an authored strip scenario takes precedence over a regular reaction', () => {
  const Opponent = profileOpponent(
    validateProfile({
      ...draft,
      dialogue: { ...template.dialogue, physical: ['notice {1}{0}'] },
      scenarios: [
        {
          trigger: 'strip',
          condition: 'always',
          speaker: 'Guest2',
          line: 'scenario',
          media: 'scene.png',
        },
      ],
    })
  );
  const ai = new Opponent();
  const exposure = { step: 1, total: 6, physical: true };
  expect(ai.respondToMsg('Guest2', ['strip'], [], [100, '$'], exposure)).toMatchObject([
    { text: 'scenario', stored_vars: { media: '/opponents/Guest/scene.png' } },
  ]);
  const roll = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    expect(ai.respondToMsg('Player', ['strip'], [], [100, '$'], exposure)).toMatchObject([
      { text: 'notice $100' },
    ]);
  } finally {
    roll.mockRestore();
  }
});

test('legacy profiles inherit the same playing and speech defaults as new drafts', () => {
  const legacy = validateProfile(draft);
  delete legacy.skill;
  delete legacy.bluff;
  delete legacy.strategy;
  delete legacy.alternateStrategy;
  delete legacy.switchRate;
  delete legacy.verbosity;
  delete legacy.lewdness;
  delete legacy.drinkPolicy;
  const Opponent = profileOpponent(validateProfile(legacy));
  const defaults = {
    skill: 'regular',
    bluff: 0,
    strategy: 'cfr',
    alternateStrategy: 'equity',
    switchRate: 30,
    verbosity: 'normal',
    lewdness: 'playful',
    drinkPolicy: 'always',
  };
  expect(new Opponent()).toMatchObject(defaults);
  expect(template).toMatchObject(defaults);
});

test.each([0, 37, 100])('a draft preserves its tactics and %i%% alternate chance', (switchRate) => {
  const mix = { strategy: 'counter', alternateStrategy: 'mirror', switchRate };
  const Opponent = profileOpponent(validateProfile({ ...draft, ...mix }));
  const copy = readOpponent('Copy', new Opponent());
  expect(validateProfile(JSON.parse(JSON.stringify(copy)))).toMatchObject(mix);
});

test('Pilon and Rokoa keep distinct per-hand strategy mixes', () => {
  expect(buildAI('Pilon')).toMatchObject({
    strategy: 'equity',
    alternateStrategy: 'cfr',
    switchRate: 25,
  });
  expect(buildAI('Rokoa')).toMatchObject({
    strategy: 'equity',
    alternateStrategy: 'counter',
    switchRate: 40,
  });
});

test('playing skill, bluffing and speech preferences can be combined independently', () => {
  const preferences = { skill: 'expert', bluff: -2, verbosity: 'quiet', lewdness: 'bold' };
  const Opponent = profileOpponent(validateProfile({ ...draft, ...preferences }));
  expect(new Opponent()).toMatchObject({ ...preferences, brashness: 0 });
  for (const id of ['Vicki', 'Becky', 'Katrina', 'Maolla', 'Pilon', 'Rokoa']) {
    const { skill, bluff, verbosity, lewdness, strategy, alternateStrategy, switchRate } =
      getProfile(id)!;
    expect(buildAI(id)).toMatchObject({
      skill,
      bluff,
      verbosity,
      lewdness,
      strategy,
      alternateStrategy,
      switchRate,
    });
  }
});

test('builder rejects invalid optional bot settings', () => {
  for (const invalid of [
    { skill: 'always wins' },
    { bluff: -3 },
    { bluff: 3 },
    { bluff: 0.5 },
    { bluff: '2' },
    { strategy: 'unknown' },
    { strategy: null },
    { alternateStrategy: 'Expert' },
    { switchRate: -1 },
    { switchRate: 101 },
    { switchRate: 2.5 },
    { switchRate: '30' },
    { verbosity: 'silent' },
    { lewdness: null },
    { drinkPolicy: null },
    { drinkPolicy: 'sometimes' },
  ]) {
    expect(() => validateProfile({ ...draft, ...invalid })).toThrow();
  }
});
