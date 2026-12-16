import { Card, Deck, Hand } from './core/basicUtils';
import { DEFAULT_ITEM_VALUE } from './core/StandardCharacter';
import type { BettingHistory } from './core/bettingHistory';
import { buildAI, detectModule } from './core/roster';
import { GameManager, GameStage, Player, type GameSettings, type QueuedMessage } from './core/gameManager';

const GAME_STATE_VERSION = 1;

type SerializedCard = {
  name: string;
  face: string;
  value: number;
  suit: string;
  color: string;
};

type SerializedAIState = {
  module: string;
  name: string;
  money: number;
  totalBet: number;
  lastBet: number;
  owed: number;
  callOwed: number;
  onTry: number;
  folded: boolean;
  wardrobeItems: string[];
  wardrobePrices?: Record<string, number>;
  brashness: number;
  baseBrashness: number;
  drinksTotal: number;
  consecutiveDrinks: number;
  drankThisRound: boolean;
  declinedDrink?: boolean;
  drinkCard?: string;
  lastTease?: string;
  cards: SerializedCard[];
};

type SerializedPlayer = {
  maxTries: number;
  ai: SerializedAIState;
};

export type SerializedGame = {
  version: number;
  table?: string | null;
  settings: GameSettings;
  currency: string;
  cardFolder: string;
  playerVar: number;
  isChar: boolean;
  rules: number;
  debug: boolean;
  state: {
    setMoney: number;
    setMax: number;
    ante: number;
    baseBetCap: number;
    pot: number;
    toPot: number;
    lastPot: number;
    betCap: number;
    numStayed: number;
    allStay: boolean;
    calls: string[];
    out: string[];
    lost: string[];
    dealer: number;
    currentlyOn: number;
    gameStage: GameStage | string;
    messageDisplay: QueuedMessage[];
    stripImages: Record<string, string | null>;
    stripIndices: Record<string, number>;
    lastRoundShowdown: boolean;
    drawOrder?: number[];
    handWinners?: string[];
    betting?: BettingHistory;
  };
  deck: SerializedCard[] | null;
  players: SerializedPlayer[];
};

function serializeCard(card: Card): SerializedCard {
  return {
    name: card.name,
    face: card.face,
    value: card.value,
    suit: card.suit,
    color: card.color,
  };
}

function deserializeCard(card: SerializedCard): Card {
  return new Card(card.name, card.face, card.value, card.suit, card.color);
}

function serializeHand(hand?: Hand | null): SerializedCard[] {
  if (!hand || !Array.isArray(hand.cards)) {
    return [];
  }
  return hand.cards.map(serializeCard);
}

function deserializeHand(cards?: SerializedCard[] | null): Hand {
  const hand = new Hand();
  hand.cards = Array.isArray(cards) ? cards.map(deserializeCard) : [];
  return hand;
}

function serializeDeck(deck?: Deck | null): SerializedCard[] | null {
  if (!deck || !Array.isArray(deck.deck)) {
    return null;
  }
  return deck.deck.map(serializeCard);
}

function deserializeDeck(cards?: SerializedCard[] | null): Deck | null {
  if (!Array.isArray(cards)) {
    return null;
  }
  const deck = new Deck();
  deck.deck = cards.map(deserializeCard);
  return deck;
}

export function serializeGame(manager: GameManager): SerializedGame {
  const settings: GameSettings = {
    startMoney: manager.setMoney,
    maxBet: manager.setMax,
    pokerType: manager.rules,
    ante: manager.ante,
    betCap: manager.baseBetCap,
  };
  return {
    version: GAME_STATE_VERSION,
    table: manager.table,
    settings,
    currency: manager.currency,
    cardFolder: manager.cardFolder,
    playerVar: manager.playerVar,
    isChar: manager.isChar,
    rules: manager.rules,
    debug: manager.debug,
    state: {
      setMoney: manager.setMoney,
      setMax: manager.setMax,
      ante: manager.ante,
      baseBetCap: manager.baseBetCap,
      pot: manager.pot,
      toPot: manager.toPot,
      lastPot: manager.lastPot,
      betCap: manager.betCap,
      numStayed: manager.numStayed,
      allStay: manager.allStay,
      calls: [...manager.calls],
      out: [...manager.out],
      lost: [...manager.lost],
      dealer: manager.dealer,
      currentlyOn: manager.currentlyOn,
      gameStage: manager.gameStage,
      messageDisplay: [...manager.messageDisplay],
      stripImages: { ...manager.stripImages },
      stripIndices: { ...manager.stripIndices },
      lastRoundShowdown: manager.lastRoundShowdown,
      drawOrder: [...manager.drawOrder],
      handWinners: [...manager.handWinners],
      betting: structuredClone(manager.betting),
    },
    deck: serializeDeck(manager.deck),
    players: manager.characters.map((player) => {
      const ai = player.AI;
      return {
        maxTries: player.maxTries,
        ai: {
          module: detectModule(ai),
          name: ai.name,
          money: ai.money ?? 0,
          totalBet: ai.totalBet ?? 0,
          lastBet: ai.lastBet ?? 0,
          owed: ai.owed ?? 0,
          callOwed: ai.callOwed ?? 0,
          onTry: ai.onTry ?? 0,
          folded: ai.folded ?? false,
          wardrobeItems: Array.isArray(ai.wardrobeItems) ? ai.wardrobeItems : [],
          wardrobePrices: { ...ai.wardrobePrices },
          brashness: ai.brashness ?? 0,
          baseBrashness: ai.baseBrashness ?? ai.brashness,
          drinksTotal: ai.drinksTotal ?? 0,
          consecutiveDrinks: ai.consecutiveDrinks ?? 0,
          drankThisRound: ai.drankThisRound ?? false,
          declinedDrink: ai.declinedDrink,
          drinkCard: ai.drinkCard,
          lastTease: ai.lastTease,
          cards: serializeHand(ai.cards),
        },
      };
    }),
  };
}

export function deserializeGame(payload: SerializedGame): GameManager {
  const settings: GameSettings = payload.settings ?? {};
  const players = (payload.players ?? []).map((player) => {
    const aiState = player.ai;
    const ai = buildAI(aiState?.module ?? 'Standard');
    if (aiState?.name) {
      ai.name = aiState.name;
    }
    ai.money = aiState?.money ?? 0;
    ai.totalBet = aiState?.totalBet ?? 0;
    ai.lastBet = aiState?.lastBet ?? 0;
    ai.owed = aiState?.owed ?? 0;
    ai.callOwed = aiState?.callOwed ?? 0;
    ai.onTry = aiState?.onTry ?? 0;
    ai.folded = aiState?.folded ?? false;
    if (Array.isArray(aiState?.wardrobeItems) && aiState.wardrobeItems.length) {
      ai.wardrobeItems = aiState.wardrobeItems;
    }
    if (aiState?.wardrobePrices) ai.wardrobePrices = { ...aiState.wardrobePrices };
    ai.baseBrashness = aiState?.baseBrashness ?? ai.brashness;
    ai.brashness = aiState?.brashness ?? ai.baseBrashness;
    ai.drinksTotal = aiState?.drinksTotal ?? 0;
    ai.consecutiveDrinks = aiState?.consecutiveDrinks ?? 0;
    ai.drankThisRound = aiState?.drankThisRound ?? false;
    ai.declinedDrink = aiState?.declinedDrink ?? false;
    ai.drinkCard = aiState?.drinkCard ?? '';
    ai.lastTease = aiState?.lastTease ?? '';
    ai.cards = deserializeHand(aiState?.cards ?? []);
    return new Player(ai, player.maxTries ?? 1);
  });
  const manager = new GameManager({
    characters: players,
    settings,
    currency: payload.currency ?? '$',
    cardFolder: payload.cardFolder ?? 'cards',
    playerVar: payload.playerVar ?? 0,
    isChar: payload.isChar ?? false,
    debug: payload.debug ?? false,
    rules: payload.rules ?? 0,
  });
  const state = payload.state ?? {};
  manager.setMoney = state.setMoney ?? manager.setMoney;
  manager.setMax = state.setMax ?? manager.setMax;
  manager.ante = state.ante ?? manager.ante;
  manager.baseBetCap = state.baseBetCap ?? manager.baseBetCap;
  manager.pot = state.pot ?? 0;
  manager.toPot = state.toPot ?? 0;
  manager.lastPot = state.lastPot ?? 0;
  manager.betCap = state.betCap ?? manager.betCap;
  manager.numStayed = state.numStayed ?? 0;
  manager.allStay = state.allStay ?? true;
  manager.calls = Array.isArray(state.calls) ? [...state.calls] : [];
  manager.out = Array.isArray(state.out) ? [...state.out] : [];
  manager.lost = Array.isArray(state.lost) ? [...state.lost] : [];
  manager.dealer = state.dealer ?? manager.dealer;
  manager.currentlyOn = state.currentlyOn ?? manager.currentlyOn;
  manager.gameStage = (state.gameStage as GameStage) ?? manager.gameStage;
  if (state.betting) {
    manager.betting = structuredClone(state.betting);
  } else if ([GameStage.BET_AND_STAY, GameStage.RAISE_AND_CALL, GameStage.BET_AND_CALL].includes(manager.gameStage)) {
    // A legacy save may already be part way through a betting sequence.
    manager.betting.history = '?';
  }
  // A save from the old spectator flow can already contain an eliminated human.
  const human = players[manager.playerVar];
  if (manager.gameStage === GameStage.END_ROUND && human && manager.lost.includes(human.AI.name)) {
    manager.gameStage = GameStage.GAME_OVER;
  }
  // Older v1 saves recorded signed, pre-payout balances in the showdown cue.
  // The current wardrobe may already have changed from the payout.
  const messages = Array.isArray(state.messageDisplay) ? state.messageDisplay : [];
  manager.messageDisplay = messages.filter(msg => !msg.tags?.includes('debt')).map(msg => {
    if (!msg.showdown?.balances?.some(balance => balance < 0)) return msg;
    const balances = msg.showdown.balances.map((balance, seat) => {
      const player = players[seat];
      if (balance >= 0 || !player) return balance;
      const removed = player.AI.getWardrobeRequiredTries(-balance, DEFAULT_ITEM_VALUE, player.maxTries);
      return balance + player.AI.getWardrobeMaxDebt(DEFAULT_ITEM_VALUE, removed);
    });
    return { ...msg, showdown: { ...msg.showdown, balances } };
  });
  manager.stripImages = state.stripImages ? { ...state.stripImages } : {};
  manager.stripIndices = state.stripIndices ? { ...state.stripIndices } : {};
  manager.table = payload.table ?? null;
  manager.lastRoundShowdown = state.lastRoundShowdown ?? false;
  manager.handWinners = [...(state.handWinners ?? [])];
  manager.drawOrder = [...(state.drawOrder ?? [])];
  if (!state.drawOrder && manager.gameStage === GameStage.CHANGE_CARDS) {
    manager.drawOrder = [manager.currentlyOn];
  }
  manager.deck = deserializeDeck(payload.deck ?? null);
  return manager;
}
