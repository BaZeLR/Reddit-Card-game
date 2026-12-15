import { createGameManagerFromInit } from './exampleInit';
import type { GameSettings } from './gameManager';
import { Character } from './StandardCharacter';
import * as modules from './opponents';
import {
  profileOpponent,
  readOpponent,
  validateProfile,
  type CharacterProfile,
} from './opponents/profile';

// The Python module names the first seat as playerCharacter and shares one asset folder.
const neumono = { id: 'Neumono', seats: ['Polo', 'Pilon', 'Rokoa'] };

export function mediaFolder(id: string): string {
  return neumono.seats.includes(id) ? neumono.id : id;
}

type Opponent = new () => Character;
type Entry = { Opponent: Opponent } | { id: string };
const registry = new Map<string, { Type: Opponent; entry: Entry }>();

function register(name: string, entry: Entry) {
  if (!('Opponent' in entry) && name !== entry.id)
    throw new Error('Character ID does not match registry entry ' + name);
  const Type =
    'Opponent' in entry
      ? entry.Opponent
      : profileOpponent(validateProfile(entry), mediaFolder(name));
  const character = new Type();
  registry.set(name, { Type, entry });
  const base = '/opponents/' + mediaFolder(name) + '/';
  const portrait = character.portrait ? base + character.portrait : '/cards/backred.png';
  let current = portrait;
  const media = character.media.map((file) => {
    if (file) current = base + file;
    return current;
  });
  return { name, displayName: character.name, portrait, media };
}

export const opponentList = Object.entries(modules).map(([name, entry]) => register(name, entry));

const seats = neumono.seats.map((id) => opponentList.find((seat) => seat.name === id)!);
export const gameList = [
  ...opponentList.filter((seat) => !neumono.seats.includes(seat.name)),
  {
    name: neumono.id,
    displayName: neumono.id,
    portrait: seats[0]!.portrait,
    currency: buildAI(seats[0]!.name).currency,
    media: [],
    seats,
  },
];

// Local additions use the same constructors as bundled opponents, including on save/load.
export function registerDuel(profile: CharacterProfile) {
  const seat = register(profile.id, profile);
  opponentList.push(seat);
  gameList.push(seat);
}

export function getProfile(id: string): CharacterProfile | undefined {
  const entry = registry.get(id)?.entry;
  if (!entry) return undefined;
  return 'Opponent' in entry ? readOpponent(id, new entry.Opponent()) : validateProfile(entry);
}

export function buildAI(moduleName = 'Standard'): Character {
  const Type = registry.get(moduleName)?.Type ?? Character;
  return new Type();
}

export function detectModule(ai: Character): string {
  for (const [id, { Type }] of registry) {
    if (ai instanceof Type) return id;
  }
  return 'Standard';
}

interface GameCreateRequest {
  table?: string;
  players?: { name?: string; module?: string }[];
  settings?: GameSettings;
  currency?: string;
  rules?: number;
  isChar?: boolean;
  playerVar?: number;
}

// Starting cash belongs to the table. Wardrobes belong to the individual seats.
export function createGame(body: GameCreateRequest) {
  if (body.table && body.table !== neumono.id) throw new Error('Unknown table.');
  const namedTable = body.table === neumono.id;
  const playerVar = namedTable ? 0 : (body.playerVar ?? 0);
  const opponents = namedTable
    ? seats.map((seat) => ({ ai: buildAI(seat.name) }))
    : (body.players ?? []).map(({ name, module }) => {
        const ai = buildAI(module);
        if (name) ai.name = name;
        return { ai };
      });
  if (opponents.length < 2 || opponents.length > 3 || !opponents[playerVar]) {
    throw new Error('Select a table with two or three players.');
  }
  if (new Set(opponents.map(({ ai }) => ai.name)).size !== opponents.length) {
    throw new Error('Each seat needs a different name.');
  }
  const opponent = opponents.find((_, index) => index !== playerVar);
  const manager = createGameManagerFromInit({
    opponents,
    settings: body.settings ?? {},
    currency: namedTable
      ? opponents[0]!.ai.currency
      : (body.currency ?? opponent?.ai.currency ?? '$'),
    playerVar,
    isChar: namedTable || (body.isChar ?? false),
    rules: body.rules ?? 0,
  });
  manager.table = body.table ?? null;
  return manager;
}
