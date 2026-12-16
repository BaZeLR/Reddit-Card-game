import { Hand, Message, aan } from './basicUtils';
import { decide, discards, type Skill, type Strategy } from './botStrategy';
import type { BettingRead } from './bettingHistory';

export const DEFAULT_ITEM_VALUE = 100;

function randInt(min: number, max: number): number {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

function formatString(template: string, ...args: Array<string | number>): string {
  return template.replace(/{(\d+)}/g, (match, idx) => {
    const value = args[Number(idx)];
    return value === undefined ? match : String(value);
  });
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function rankName(value: number, plural = false): string {
  const nameMap: Record<number, string> = {
    14: 'Ace',
    13: 'King',
    12: 'Queen',
    11: 'Jack',
    10: 'Ten',
    9: 'Nine',
    8: 'Eight',
    7: 'Seven',
    6: 'Six',
    5: 'Five',
    4: 'Four',
    3: 'Three',
    2: 'Two',
  };
  const base = nameMap[value] ?? String(value);
  if (!plural) return base;
  const pluralMap: Record<number, string> = {
    14: 'Aces',
    13: 'Kings',
    12: 'Queens',
    11: 'Jacks',
    10: 'Tens',
    9: 'Nines',
    8: 'Eights',
    7: 'Sevens',
    6: 'Sixes',
    5: 'Fives',
    4: 'Fours',
    3: 'Threes',
    2: 'Twos',
  };
  return pluralMap[value] ?? `${base}s`;
}

type HandValue = [string, number, number, string | number | number[] | undefined, number[]];
export type Exposure = { step: number; total: number; physical: boolean; stakes?: number };

export class Character {
  name = 'Standard Character';
  brashness = 0;
  skill: Skill = 'regular';
  strategy: Strategy = 'cfr';
  alternateStrategy: Strategy = 'equity';
  switchRate = 30;
  bluff = 0;
  verbosity: 'quiet' | 'normal' | 'chatty' = 'normal';
  lewdness: 'reserved' | 'playful' | 'bold' = 'playful';
  drinkPolicy: 'always' | 'later' | 'never' | 'exotic' = 'always';
  images = '';
  portrait = '';
  intro = '';
  currency = '$';
  media: string[] = [];
  outMessages: string[] = [];
  wardrobeItems: string[] = ['boxers', 'socks', 'sleepers', 'tee', 'shorts', 'hoodie'];
  wardrobePrices: Record<string, number> = {};
  betMessages: string[] = [];
  callMessages: string[] = [];
  cardMessages: string[] = [];
  dealMessages: string[] = [
    "Here they come... my cards are being dealt. Please don't laugh if they're terrible.",
    "Cards dealt. Let's see how cruel or kind the deck is feeling tonight.",
    "Hehe... dealing while the room spins just a tiny bit. Don't tell.",
    'Dealing again... because apparently I love losing to you.',
    "Dealing while my pile grows. You're going to look so pretty stripped bare.",
    "Dealing cards while you stare. Eyes up here... or lower, your choice.",
    'Cards on the felt. In poker, as in passion: position is everything.',
  ];
  foldMessages: string[] = [];
  gameOverMessages: string[] = [];
  imageMessages: string[] = [];
  loseMessages: string[] = [];
  noCardsMessages: string[] = [];
  oppFoldMessages: string[] = [];
  oppLoseMessages: string[] = [];
  potMessages: string[] = [];
  raiseMessages: string[] = [];
  revealMessages: string[] = [];
  shuffleMessages: string[] = [];
  stayMessages: string[] = [];
  winMessages: string[] = [];
  tipsyMessages: string[] = [];
  drunkMessages: string[] = [];
  refuseMessages: string[] = [];
  flirtMessages: string[] = [];
  mockMessages: string[] = [];
  arousedMessages: string[] = [];
  turnedOnMessages: string[] = [];
  physicalMessages: string[] = [];
  lastTease = '';
  declinedDrink = false;
  drinkCard = '';
  cards: Hand = new Hand();
  lastBet = 0;
  // Saves store net money. Each removed item has already funded the wallet.
  money = 0;
  get cash(): number {
    return this.money + (this.onTry > 0 ? this.getWardrobeMaxDebt(DEFAULT_ITEM_VALUE, this.onTry) : 0);
  }
  owed = 0;
  callOwed = 0;
  totalBet = 0;
  onTry = 0;
  folded = false;
  baseBrashness?: number;
  drinksTotal = 0;
  consecutiveDrinks = 0;
  drankThisRound = false;

  get intoxication(): number {
    return this.drankThisRound ? this.drinksTotal : 0;
  }

  // Only visible changes at the table influence interest. No private hand strength.
  excitement({ step, total, stakes = 0 }: Exposure): number {
    const heat = { reserved: 0, playful: 0.14, bold: 0.27 }[this.lewdness];
    const ownLoss = this.onTry / Math.max(1, this.wardrobeItems.length);
    return Math.min(1, heat + 0.75 * step / Math.max(1, total) + 0.3 * ownLoss +
      0.6 * stakes + 0.13 * this.intoxication);
  }

  getWardrobeMaxTries(tries: number): number {
    const safeTries = Number.isFinite(tries) ? Math.max(tries, 0) : 0;
    const wardrobeCount = Array.isArray(this.wardrobeItems) ? this.wardrobeItems.length : 0;
    if (wardrobeCount > 0) {
      return safeTries > 0 ? Math.min(safeTries, wardrobeCount) : wardrobeCount;
    }
    return safeTries;
  }

  getWardrobePrices(defaultAmount: number, tries: number): number[] {
    const baseAmount = Math.max(defaultAmount, 1);
    const maxTries = this.getWardrobeMaxTries(tries);
    if (maxTries <= 0) return [];
    const items = Array.isArray(this.wardrobeItems) ? this.wardrobeItems : [];
    const prices: number[] = [];
    for (let i = 0; i < maxTries; i += 1) {
      const item = items[i];
      const override = item ? this.wardrobePrices[item] ?? baseAmount : baseAmount;
      const amount = Number.isFinite(override) && override > 0 ? override : baseAmount;
      prices.push(amount);
    }
    return prices;
  }

  getWardrobeMaxDebt(defaultAmount: number, tries: number): number {
    return this.getWardrobePrices(defaultAmount, tries).reduce((sum, price) => sum + price, 0);
  }

  getWardrobeRequiredTries(debt: number, defaultAmount: number, tries: number): number {
    if (debt <= 0) return 0;
    const baseAmount = Math.max(defaultAmount, 1);
    const maxTries = this.getWardrobeMaxTries(tries);
    const prices = this.getWardrobePrices(baseAmount, maxTries);
    if (!prices.length || maxTries <= 0) {
      return Math.min(maxTries, Math.max(Math.ceil(debt / baseAmount), 1));
    }
    let total = 0;
    for (let i = 0; i < prices.length; i += 1) {
      total += Math.max(prices[i] ?? baseAmount, 0);
      if (total >= debt) {
        return i + 1;
      }
    }
    return prices.length;
  }

  bet(betAmt: number, toPot: number): void {
    this.lastBet = betAmt;
    this.money -= betAmt + toPot;
    this.totalBet += betAmt + toPot;
    this.checkDebt();
  }

  checkDebt(): void {
    this.owed = Math.min(0, this.money);
  }

  processCards(): number[] {
    return discards(this.cards.cards, this.checkHand(this.cards.cards));
  }

  processResponse(
    pot: number,
    gameStage: string,
    currency: string,
    setMax: number,
    betCap: number,
    toPot: number,
    chars: number,
    _numStayed: number,
    _lastPot: number,
    read?: BettingRead
  ): Message {
    const decision = decide(
      {
        cards: this.cards.cards,
        canDraw: gameStage !== 'bet_and_call',
        pot,
        call: toPot,
        maxRaise: Math.min(setMax, betCap - this.totalBet - toPot),
        rivals: Math.max(1, chars - 1),
        cash: this.cash,
        brashness: this.brashness,
        intoxication: this.intoxication,
        bluff: this.bluff,
        skill: this.skill,
        strategy: read?.alternate ? this.alternateStrategy : this.strategy,
        read,
      },
      (cards) => this.checkHand(cards)
    );
    if (decision.action !== 'bet') return this.handleMsg(decision.action);
    const betAmt = decision.amount;
    const template = this.tableLine(toPot === 0 ? this.betMessages : this.raiseMessages);
    const text = formatString(template, betAmt, currency);
    const betMsg = template.startsWith('{1}') ? capitalize(text) : text;
    return new Message(this.name, betMsg, ['bet'], { betAmt }, 'bet', ['bet']);
  }

  // Choose among the character's own variants for this event. No extra message
  // or change to the number of random draws when only the voice settings change.
  private tableLine(lines: string[], event?: string, roll = Math.random()): string {
    const rate = event === 'gloat'
      ? { reserved: 0.2, playful: 0.65, bold: 1 }[this.lewdness]
      : this.verbosity === 'quiet' && (event === 'stay' || event === 'call') ? 0.45 + 0.15 * this.intoxication : 1;
    if (roll >= rate) return '';
    roll /= rate;
    if (lines.length < 2) return lines[0] ?? '';
    const weights = lines.map((line) => {
      const length = Math.min(5, 1 + line.length / 12);
      const voice = this.verbosity === 'quiet' ? 1 / length : this.verbosity === 'chatty' ? length : 1;
      const tease = /~|\b(strip|naked|undress|blush|kiss|panties|clothes|shirt|bra|squirm|lips?|legs|topless)\b/i.test(line);
      return voice * (tease ? { reserved: 0.2, playful: 1, bold: 4 }[this.lewdness] : 1);
    });
    let target = roll * weights.reduce((sum, weight) => sum + weight, 0);
    for (const [i, weight] of weights.entries()) {
      target -= weight;
      if (target < 0) return lines[i]!;
    }
    return lines[lines.length - 1]!;
  }

  showdown(): Message {
    const template = this.revealMessages[randInt(0, this.revealMessages.length - 1)] ?? '';
    const hand = this.checkHand(this.cards.cards)[0];
    const text = formatString(template, aan(hand), hand);
    const reveal = template.startsWith('{0}') || template.startsWith('{1}') ? capitalize(text) : text;
    return new Message(this.name, reveal, [], {}, 'reveal', ['reveal']);
  }

  checkImage(
    isChar: boolean,
    tries: number,
    winner: number,
    playerName: string,
    loanAmount: number
  ): Message[] | 'player' | false {
    return winner === -1 ? false : this.handleDebt(isChar, tries, playerName, loanAmount);
  }

  handleDebt(
    isChar: boolean,
    tries: number,
    playerName: string,
    loanAmount: number
  ): Message[] | 'player' | false {
    if (this.owed >= 0) return false;
    const required = this.getWardrobeRequiredTries(-this.owed, loanAmount, tries);
    if (this.onTry >= required) return false;
    if (!isChar && this.name === playerName) {
      this.onTry = required;
      return 'player';
    }
    const messages: Message[] = [];
    while (this.onTry < required) {
      const line = this.imageMessages[this.onTry] ?? '';
      this.onTry += 1;
      messages.push(new Message(this.name, line, ['strip'], { stripIndex: this.onTry }, 'strip', ['strip']));
    }
    return messages;
  }

  private stripReaction(exposure: Exposure, format: (number | string)[]): Message {
    const heat = this.excitement(exposure);
    const bold = this.lewdness === 'bold';
    const groups: [string[], number][] = [
      [this.physicalMessages, exposure.physical ? 7 : 0],
      [this.turnedOnMessages, heat >= (bold ? 0.42 : 0.62) ? heat * (bold ? 9 : 5) : 0],
      [this.arousedMessages, heat >= 0.3 ? 4 * heat : 0],
      [this.mockMessages, Math.max(0.5, 1.5 + this.brashness * 0.4)],
      [this.flirtMessages, 2],
    ];
    if (!groups.some(([lines, weight]) => lines.length && weight)) {
      return this.handleMsg('gloat', format);
    }
    groups.push([this.oppLoseMessages, 1]);
    // One line per loss and spectator. Avoid repeating the same quip on a multi-item bet.
    const choices = groups.filter(([lines, weight]) => weight && lines.some(line => line !== this.lastTease));
    const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
    const rate = Math.min(1, { quiet: 0.4, normal: 0.68, chatty: 0.9 }[this.verbosity] + heat * 0.4);
    let pick = Math.random() * total / rate;
    for (const [lines, weight] of choices) {
      if (pick < weight) {
        this.lastTease = this.tableLine(lines.filter(line => line !== this.lastTease), undefined, pick / weight);
        return new Message(this.name, formatString(this.lastTease, ...format), [], {}, 'gloat', ['gloat']);
      }
      pick -= weight;
    }
    return new Message(this.name, '', [], {}, 'gloat', ['gloat']);
  }

  respondToMsg(
    _name: string, tags: string[], lost: string[], format: (number | string)[] = [], exposure?: Exposure
  ): Message[] {
    const msgs: Message[] = [];
    for (const tag of tags) {
      if (!lost.includes(this.name)) {
        if (tag === 'fold') {
          msgs.push(this.handleMsg('oppFold'));
        }
        if (tag === 'strip') {
          msgs.push(exposure ? this.stripReaction(exposure, format) : this.handleMsg('gloat', format));
        }
        if (tag === 'win' && !this.folded) {
          msgs.push(this.handleMsg('lose'));
        }
      }
    }
    return msgs;
  }

  handleMsg(
    type: string,
    format: Array<string | number> = [''],
    extraTags: string[] = [],
    s_vars: Record<string, unknown> = {}
  ): Message {
    let typeMsg = this.betMessages;
    const tags = [type, ...extraTags];
    const assoc_action: string[] = [];
    if (type === 'bet') {
      assoc_action.push('bet');
    } else if (type === 'stay') {
      typeMsg = this.stayMessages;
      assoc_action.push('stay');
    } else if (type === 'call') {
      typeMsg = this.callMessages;
      assoc_action.push('call');
    } else if (type === 'fold') {
      typeMsg = this.foldMessages;
      assoc_action.push('fold');
    } else if (type === 'oppFold') {
      typeMsg = this.oppFoldMessages;
    } else if (type === 'new_cards') {
      typeMsg = this.cardMessages;
    } else if (type === 'hold_cards') {
      typeMsg = this.noCardsMessages;
    } else if (type === 'pot_stays') {
      typeMsg = this.potMessages;
    } else if (type === 'gloat') {
      typeMsg = this.oppLoseMessages;
    } else if (type === 'out') {
      typeMsg = this.outMessages;
    } else if (type === 'triumph') {
      typeMsg = this.gameOverMessages;
    } else if (type === 'shuffle') {
      typeMsg = this.shuffleMessages;
      assoc_action.push('shuffle');
    } else if (type === 'lose') {
      typeMsg = this.loseMessages;
    } else if (type === 'win') {
      typeMsg = this.winMessages;
    } else if (type === 'raise') {
      typeMsg = this.raiseMessages;
    } else if (type === 'tipsy') {
      typeMsg = this.intoxication > 1 && this.drunkMessages.length ? this.drunkMessages : this.tipsyMessages;
    } else if (type === 'refuse') {
      typeMsg = this.refuseMessages;
    } else {
      typeMsg = ['', ''];
    }
    const optional = ['bet', 'raise', 'call', 'stay', 'fold', 'oppFold', 'gloat', 'win', 'lose'];
    const template = optional.includes(type)
      ? this.tableLine(typeMsg, type)
      : typeMsg[randInt(0, typeMsg.length - 1)] ?? '';
    return new Message(this.name, formatString(template, ...format), assoc_action, s_vars, type, tags);
  }

  cleanCards(): void {
    this.cards = new Hand();
  }

  checkHand(cards: Array<{ suit: string; value: number; face: string; name: string }>): HandValue {
    if (!cards || cards.length !== 5) {
      return ["cheater's hand", 11, 0, undefined, []];
    }
    const sorted = cards
      .slice()
      .sort((a, b) => a.value - b.value || a.suit.localeCompare(b.suit));
    const valuesAsc = sorted.map((card) => card.value);
    const valuesDesc = valuesAsc.slice().sort((a, b) => b - a);
    const suits = sorted.map((card) => card.suit);
    const isFlush = new Set(suits).size === 1;
    const uniqueValues = Array.from(new Set(valuesAsc));
    let isStraight = false;
    let straightHigh = 0;
    if (uniqueValues.length === 5) {
      const min = Math.min(...uniqueValues);
      const max = Math.max(...uniqueValues);
      if (max - min === 4) {
        isStraight = true;
        straightHigh = max;
      } else if (
        uniqueValues[0] === 2 &&
        uniqueValues[1] === 3 &&
        uniqueValues[2] === 4 &&
        uniqueValues[3] === 5 &&
        uniqueValues[4] === 14
      ) {
        isStraight = true;
        straightHigh = 5;
      }
    }
    const groups: Array<{ value: number; count: number; endIndex: number }> = [];
    for (const [index, value] of valuesAsc.entries()) {
      const last = groups.at(-1);
      if (last && last.value === value) {
        last.count += 1;
        last.endIndex = index + 1;
      } else {
        groups.push({ value, count: 1, endIndex: index + 1 });
      }
    }
    const pairs = groups.filter((group) => group.count === 2);
    const trip = groups.find((group) => group.count === 3);
    const four = groups.find((group) => group.count === 4);
    const countsList = groups.map((group) => group.count);
    const pair = pairs[0];
    const straightCardName =
      straightHigh === 5
        ? sorted.find((card) => card.value === 5)?.name ?? sorted[3]?.name ?? ''
        : sorted[4]?.name ?? '';

    if (isStraight && isFlush) {
      if (straightHigh === 14 && uniqueValues[0] === 10) {
        return ['royal flush', 1, straightHigh, straightCardName, [straightHigh]];
      }
      return ['straight flush', 2, straightHigh, straightCardName, [straightHigh]];
    }
    if (countsList.includes(5)) {
      const value = groups[0]?.value ?? 0;
      return ["cheater's hand", 11, value, groups[0]?.endIndex, [value]];
    }
    if (four) {
      const fourVal = four.value;
      const kicker = valuesDesc.find((value) => value !== fourVal) ?? 0;
      return ['four of a kind', 3, fourVal, four.endIndex, [fourVal, kicker]];
    }
    if (trip && pair) {
      const threeVal = trip.value;
      const pairVal = pair.value;
      return ['full house', 4, threeVal + pairVal, undefined, [threeVal, pairVal]];
    }
    if (isFlush) {
      const highCard = sorted[4];
      return ['flush', 5, valuesDesc[0] ?? 0, highCard?.name, valuesDesc.slice()];
    }
    if (isStraight) {
      if (straightHigh === 5 && uniqueValues[0] === 2 && uniqueValues[4] === 14) {
        return ['wheel', 6, straightHigh, straightCardName, [straightHigh]];
      }
      return ['straight', 6, straightHigh, straightCardName, [straightHigh]];
    }
    if (trip) {
      const threeVal = trip.value;
      const remaining = valuesDesc.filter((value) => value !== threeVal);
      return ['three of a kind', 7, threeVal, trip.endIndex, [threeVal, ...remaining]];
    }
    if (pairs.length === 2) {
      const pairValuesAsc = pairs.map((pair) => pair.value);
      const pairValuesDesc = pairValuesAsc.slice().sort((a, b) => b - a);
      const kicker = valuesDesc.find((value) => !pairValuesAsc.includes(value)) ?? 0;
      const locs = pairs.map((pair) => pair.endIndex);
      const pairSum = pairValuesAsc.reduce((sum, value) => sum + value, 0);
      return ['two pair', 8, pairSum, locs, [pairValuesDesc[0] ?? 0, pairValuesDesc[1] ?? 0, kicker]];
    }
    if (pair) {
      const pairVal = pair.value;
      const remaining = valuesDesc.filter((value) => value !== pairVal);
      return ['pair', 9, pairVal, pair.endIndex, [pairVal, ...remaining]];
    }
    const highCard = sorted[4];
    const highFace = highCard?.face ?? String(valuesDesc[0] ?? '');
    return [`${highFace} high`, 10, valuesDesc[0] ?? 0, highCard?.name, valuesDesc.slice()];
  }

  describeHand(cards: Array<{ suit: string; value: number; face: string; name: string }>): string {
    if (!cards || cards.length !== 5) return '';
    const [, rank, , , kickers] = this.checkHand(cards);
    const [top, second] = kickers;
    if (top === undefined) return "Cheater's Hand";
    switch (rank) {
      case 1:
        return 'Royal Flush';
      case 2:
        return `Straight Flush, ${rankName(top)} high`;
      case 3:
        return `Four of a Kind, ${rankName(top, true)}`;
      case 4:
        return second === undefined ? '' : `Full House, ${rankName(top, true)} over ${rankName(second, true)}`;
      case 5:
        return `Flush, ${rankName(top)} high` + (second === undefined ? '' : ` (${rankName(second)} kicker)`);
      case 6:
        return `Straight, ${rankName(top)} high`;
      case 7:
        return `Three of a Kind, ${rankName(top, true)}`;
      case 8:
        return second === undefined ? '' : `Two Pair, ${rankName(top, true)} and ${rankName(second, true)}`;
      case 9:
        return `Pair of ${rankName(top, true)}`;
      case 10:
        return `High Card, ${rankName(top)}` + (second === undefined ? '' : ` (${rankName(second)} kicker)`);
      default:
        return "Cheater's Hand";
    }
  }
}
