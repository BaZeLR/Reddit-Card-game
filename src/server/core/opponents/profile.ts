import { Message } from '../basicUtils';
import { strategies, type Skill, type Strategy } from '../botStrategy';
import { Character, type Exposure } from '../StandardCharacter';

// Older character files predate these optional reactions.
const reactions = {
  flirt: 'flirtMessages',
  mock: 'mockMessages',
  aroused: 'arousedMessages',
  physical: 'physicalMessages',
  turnedOn: 'turnedOnMessages',
  drunk: 'drunkMessages',
  refuse: 'refuseMessages',
} as const;
const fields = {
  shuffle: 'shuffleMessages',
  pot: 'potMessages',
  deal: 'dealMessages',
  bet: 'betMessages',
  raise: 'raiseMessages',
  call: 'callMessages',
  stay: 'stayMessages',
  fold: 'foldMessages',
  newCards: 'cardMessages',
  holdCards: 'noCardsMessages',
  reveal: 'revealMessages',
  win: 'winMessages',
  lose: 'loseMessages',
  oppFold: 'oppFoldMessages',
  oppStrip: 'oppLoseMessages',
  tipsy: 'tipsyMessages',
  triumph: 'gameOverMessages',
  out: 'outMessages',
  ...reactions,
} as const;
const dialogueKeys = Object.keys(fields) as (keyof typeof fields)[];
const triggers = [
  'fold',
  'strip',
  'win',
  'bet',
  'call',
  'stay',
  'new_cards',
  'hold_cards',
  'reveal',
] as const;
const conditions = ['always', 'inDebt', 'tipsy', 'lastItem'] as const;

export interface CharacterProfile {
  id: string;
  name: string;
  brashness: number;
  skill?: Skill;
  bluff?: number;
  strategy?: Strategy;
  alternateStrategy?: Strategy;
  switchRate?: number;
  verbosity?: Character['verbosity'];
  lewdness?: Character['lewdness'];
  drinkPolicy?: Character['drinkPolicy'];
  currency: string;
  portrait: string;
  openingMedia: string;
  intro: string;
  wardrobe: { item: string; value: number; line: string; media: string }[];
  ending: { line: string; media: string }[];
  dialogue: Record<keyof typeof fields, string[]>;
  scenarios: {
    speaker: string;
    media: string;
    trigger: (typeof triggers)[number];
    condition: (typeof conditions)[number];
    line: string;
  }[];
}

function record(input: unknown, field: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid ' + field);
  }
  return input as Record<string, unknown>;
}

function text(input: unknown, field: string, optional = false): string {
  if (typeof input !== 'string' || (!optional && !input.trim())) {
    throw new Error('Enter ' + field + '.');
  }
  return input.trim();
}

function choice<T extends string>(input: unknown, options: readonly T[]): T {
  const value = options.find((option) => option === input);
  if (!value) throw new Error('Choose one of ' + options.join(', ') + '.');
  return value;
}

function media(input: unknown, portrait = false): string {
  const file = text(input, 'a relative media filename', true);
  if (!file) return '';
  const image = /\.(?:png|jpe?g|webp|gif|avif)$/i.test(file);
  if (
    file.split('/').some((part) => !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(part)) ||
    !(image || (!portrait && /\.mp4$/i.test(file)))
  ) {
    throw new Error(
      'Use a relative ' +
        (portrait ? 'image' : 'image or MP4') +
        ' filename under the character folder.'
    );
  }
  return file;
}

export function validateProfile(input: unknown): CharacterProfile {
  const data = record(input, 'profile');
  const id = text(data.id, 'a character ID');
  if (
    !/^[A-Z][A-Za-z0-9]{0,39}$/.test(id) ||
    /^(?:standard|con|prn|aux|nul|com\d|lpt\d)$/i.test(id)
  ) {
    throw new Error(
      'Use a unique ID starting with an uppercase letter followed by letters or digits, up to 40 characters.'
    );
  }
  const name = text(data.name, 'a display name');
  const { brashness, bluff, switchRate } = data;
  if (typeof brashness !== 'number' || !Number.isInteger(brashness) || Math.abs(brashness) > 5) {
    throw new Error('Brashness must be a whole number from −5 to 5.');
  }
  const skill =
    data.skill === undefined ? undefined : choice(data.skill, ['casual', 'regular', 'expert']);
  if (
    bluff !== undefined &&
    (typeof bluff !== 'number' || !Number.isInteger(bluff) || Math.abs(bluff) > 2)
  ) {
    throw new Error('Bluff frequency must be a whole number from −2 to 2.');
  }
  const strategy = data.strategy === undefined ? undefined : choice(data.strategy, strategies);
  const alternateStrategy =
    data.alternateStrategy === undefined ? undefined : choice(data.alternateStrategy, strategies);
  if (
    switchRate !== undefined &&
    (typeof switchRate !== 'number' ||
      !Number.isInteger(switchRate) ||
      switchRate < 0 ||
      switchRate > 100)
  ) {
    throw new Error('Alternate chance must be a whole percentage from 0 to 100.');
  }
  const verbosity =
    data.verbosity === undefined
      ? undefined
      : choice(data.verbosity, ['quiet', 'normal', 'chatty']);
  const lewdness =
    data.lewdness === undefined
      ? undefined
      : choice(data.lewdness, ['reserved', 'playful', 'bold']);
  const drinkPolicy =
    data.drinkPolicy === undefined
      ? undefined
      : choice(data.drinkPolicy, ['always', 'later', 'never', 'exotic']);
  if (!Array.isArray(data.wardrobe) || !data.wardrobe.length)
    throw new Error('Add at least one item.');
  const items = new Set<string>();
  let credit = 0;
  const wardrobe = data.wardrobe.map((raw: unknown, i) => {
    const row = record(raw, 'wardrobe row');
    const item = text(row.item, 'the name of item ' + (i + 1));
    if (items.has(item.toLowerCase())) throw new Error('Give each item a unique name.');
    items.add(item.toLowerCase());
    const value = row.value;
    if (
      typeof value !== 'number' ||
      value <= 0 ||
      !Number.isSafeInteger(value) ||
      !Number.isSafeInteger(credit + value)
    ) {
      throw new Error('Enter a positive whole dollar value for ' + item + '.');
    }
    credit += value;
    return { item, value, line: text(row.line, 'a stage line', true), media: media(row.media) };
  });
  const extras = data.ending ?? [];
  if (!Array.isArray(extras)) throw new Error('Expected a list of ending scenes.');
  const ending = extras.map((raw: unknown) => {
    const row = record(raw, 'ending scene');
    return { line: text(row.line, 'an ending line', true), media: media(row.media) };
  });
  const lines = record(data.dialogue, 'dialogue');
  const dialogue = {} as CharacterProfile['dialogue'];
  for (const key of dialogueKeys) {
    const pool = lines[key];
    if (pool === undefined && Object.hasOwn(reactions, key)) {
      dialogue[key] = [];
      continue;
    }
    if (!Array.isArray(pool)) throw new Error('Expected a list of lines for ' + key + '.');
    dialogue[key] = pool.map((line: unknown) => text(line, 'a line for ' + key));
  }
  if (!Array.isArray(data.scenarios)) throw new Error('Expected a list of scenarios.');
  const scenarios = data.scenarios.map((raw: unknown) => {
    const row = record(raw, 'scenario');
    return {
      speaker: text(row.speaker ?? '', 'a speaker', true),
      media: media(row.media ?? ''),
      trigger: choice(row.trigger, triggers),
      condition: choice(row.condition, conditions),
      line: text(row.line, 'the scenario response'),
    };
  });
  return {
    id,
    name,
    brashness,
    ...(skill !== undefined && { skill }),
    ...(bluff !== undefined && { bluff }),
    ...(strategy !== undefined && { strategy }),
    ...(alternateStrategy !== undefined && { alternateStrategy }),
    ...(switchRate !== undefined && { switchRate }),
    ...(verbosity !== undefined && { verbosity }),
    ...(lewdness !== undefined && { lewdness }),
    ...(drinkPolicy !== undefined && { drinkPolicy }),
    currency: text(data.currency ?? '$', 'a currency', true) || '$',
    portrait: media(data.portrait, true),
    openingMedia: media(data.openingMedia),
    intro: text(data.intro, 'an introduction', true),
    wardrobe,
    ending,
    dialogue,
    scenarios,
  };
}

// Inspect authored TypeScript opponents without storing a second copy of their dialogue.
export function readOpponent(id: string, ai: Character): CharacterProfile {
  const dialogue = {} as CharacterProfile['dialogue'];
  for (const key of dialogueKeys) dialogue[key] = [...ai[fields[key]]];
  const wardrobe = ai.wardrobeItems.map((item, i) => ({
    item,
    value: ai.wardrobePrices[item] ?? 100,
    line: ai.imageMessages[i] ?? '',
    media: ai.media[i + 1] ?? '',
  }));
  const ending = ai.imageMessages.slice(wardrobe.length).map((line, i) => ({
    line,
    media: ai.media[wardrobe.length + i + 1] ?? '',
  }));
  return {
    id,
    name: ai.name,
    brashness: ai.brashness,
    skill: ai.skill,
    bluff: ai.bluff,
    strategy: ai.strategy,
    alternateStrategy: ai.alternateStrategy,
    switchRate: ai.switchRate,
    verbosity: ai.verbosity,
    lewdness: ai.lewdness,
    drinkPolicy: ai.drinkPolicy,
    currency: ai.currency,
    intro: ai.intro,
    portrait: ai.portrait,
    openingMedia: ai.media[0] ?? '',
    wardrobe,
    ending,
    dialogue,
    scenarios: [],
  };
}

// Produce a native Character subclass once per registered profile. Each game gets a fresh seat.
export function profileOpponent(
  profile: CharacterProfile,
  folder = profile.id
): new () => Character {
  const { wardrobe, dialogue, scenarios } = profile;
  const stages = [...wardrobe, ...profile.ending];
  return class extends Character {
    override name = profile.name;
    override brashness = profile.brashness;
    override portrait = profile.portrait;
    override intro = profile.intro;
    override currency = profile.currency;
    override media = [profile.openingMedia, ...stages.map((step) => step.media)];
    override wardrobeItems = wardrobe.map((step) => step.item);
    override wardrobePrices = Object.fromEntries(wardrobe.map((step) => [step.item, step.value]));
    override imageMessages = stages.map((step) => step.line);

    constructor() {
      super();
      if (profile.skill !== undefined) this.skill = profile.skill;
      if (profile.bluff !== undefined) this.bluff = profile.bluff;
      if (profile.strategy !== undefined) this.strategy = profile.strategy;
      if (profile.alternateStrategy !== undefined)
        this.alternateStrategy = profile.alternateStrategy;
      if (profile.switchRate !== undefined) this.switchRate = profile.switchRate;
      if (profile.verbosity !== undefined) this.verbosity = profile.verbosity;
      if (profile.lewdness !== undefined) this.lewdness = profile.lewdness;
      if (profile.drinkPolicy !== undefined) this.drinkPolicy = profile.drinkPolicy;
      for (const key of dialogueKeys) this[fields[key]] = [...dialogue[key]];
    }

    override respondToMsg(
      name: string,
      tags: string[],
      lost: string[],
      format: (number | string)[] = [],
      exposure?: Exposure
    ): Message[] {
      if (lost.includes(this.name) || (this.folded && tags.includes('win'))) return [];
      const match = scenarios.find(
        ({ trigger, condition, speaker }) =>
          (!speaker || speaker === name) &&
          tags.includes(trigger) &&
          (condition === 'always' ||
            (condition === 'inDebt' && this.money < 0) ||
            (condition === 'tipsy' && this.drankThisRound) ||
            (condition === 'lastItem' && this.wardrobeItems.length - this.onTry === 1))
      );
      if (!match) return super.respondToMsg(name, tags, lost, format, exposure);
      const type =
        match.trigger === 'fold'
          ? 'oppFold'
          : match.trigger === 'strip'
            ? 'gloat'
            : match.trigger === 'win'
              ? 'lose'
              : 'reaction';
      const vars = match.media ? { media: '/opponents/' + folder + '/' + match.media } : {};
      return [new Message(this.name, match.line, [], vars, type, [type])];
    }
  };
}
