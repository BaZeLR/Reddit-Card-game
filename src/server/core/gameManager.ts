import { Deck, Hand, Message } from './basicUtils';
import { newBettingHistory, observeAction, type BettingHistory } from './bettingHistory';
import { Character, DEFAULT_ITEM_VALUE as LOAN_AMOUNT, type Exposure } from './StandardCharacter';
import { logEvent } from './logger';

export const DEFAULT_START_MONEY = 200;
export const DEFAULT_ANTE = 5;
const DRINK_PRICE = 50;
const MATCH_PEEKS = 2;

export enum GameStage {
  NOT_STARTED = 'not_started',
  START_ROUND = 'start_round',
  BET_AND_STAY = 'bet_and_stay',
  RAISE_AND_CALL = 'raise_and_call',
  BET_AND_CALL = 'bet_and_call',
  CHANGE_CARDS = 'change_cards',
  ROUND_TWO = 'round_two',
  SHOWDOWN = 'showdown',
  END_ROUND = 'end_round',
  GAME_OVER = 'game_over',
}

export interface GameSettings {
  startMoney?: number;
  maxBet?: number;
  pokerType?: number;
  ante?: number;
  betCap?: number;
}

export interface QueuedMessage {
  name: string;
  text: string;
  assoc_action: string;
  media?: string;
  stripIndex?: number;
  showdown?: { dealer: number; pot: number; balances: number[] };
  tags: string[];
}

export interface GameState {
  table: string | null;
  currency: string;
  handWinners: string[];
  peeksLeft: number;
  drinkPrice: number;
  characters: Array<{
    name: string;
    folded: boolean;
    eliminated: boolean;
    drankThisRound: boolean;
    declinedDrink: boolean;
    drinksTotal: number;
    money: number;
    bettingFunds: number;
    totalBet: number;
    lastBet: number;
    owed: number;
    cards: Array<{ face: string; suit: string; value: number; name: string }>;
    onTry: number;
    maxTries: number;
    wardrobeItems: string[];
    wardrobePrices: number[];
    handName?: string;
  }>;
  pot: number;
  toPot: number;
  dealer: number;
  currentlyOn: number;
  gameStage: string;
  betCap: number;
  maxBet: number;
  availableRaise: number;
  ante: number;
  winnerName: string;
  messageQueue: QueuedMessage[];
  stripImages: Record<string, string | null>;
  stripIndices: Record<string, number>;
  revealHands: boolean;
}

export class Player {
  AI: Character;
  maxTries: number;

  constructor(ai: Character, maxTries: number) {
    ai.baseBrashness ??= ai.brashness;
    this.AI = ai;
    this.maxTries = maxTries;
  }

  get bettingFunds(): number {
    return this.AI.money + this.AI.getWardrobeMaxDebt(LOAN_AMOUNT, this.maxTries);
  }

  reset_for_round(): void {
    this.AI.totalBet = 0;
    this.AI.lastBet = 0;
    this.AI.callOwed = 0;
    this.AI.folded = false;
    if (typeof this.AI.cleanCards === 'function') {
      this.AI.cleanCards();
    } else {
      this.AI.cards = new Hand();
    }
  }
}

export class GameManager {
  betting: BettingHistory;
  table: string | null = null;
  handWinners: string[] = [];
  setMoney: number;
  setMax: number;
  currency: string;
  rules: number;
  ante: number;
  characters: Player[];
  playerVar: number;
  isChar: boolean;
  pot: number;
  toPot: number;
  lastPot: number;
  baseBetCap: number;
  betCap: number;
  numStayed: number;
  allStay: boolean;
  calls: string[];
  out: string[];
  lost: string[];
  dealer: number;
  currentlyOn: number;
  gameStage: GameStage;
  messageDisplay: QueuedMessage[];
  deck: Deck | null;
  stripImages: Record<string, string | null>;
  stripIndices: Record<string, number>;
  drawOrder: number[];
  lastRoundShowdown: boolean;
  cardFolder: string;
  debug: boolean;

  constructor({
    characters,
    settings,
    currency = '$',
    cardFolder = 'cards',
    playerVar = 0,
    isChar = false,
    debug = false,
    rules = 0,
  }: {
    characters: Player[];
    settings: GameSettings;
    currency?: string;
    cardFolder?: string;
    playerVar?: number;
    isChar?: boolean;
    debug?: boolean;
    rules?: number;
  }) {
    this.setMoney = settings.startMoney ?? DEFAULT_START_MONEY;
    this.setMax = settings.maxBet ?? this.setMoney;
    this.currency = currency;
    this.rules = rules || settings.pokerType || 0;
    this.ante = settings.ante ?? DEFAULT_ANTE;
    this.characters = characters;
    this.betting = newBettingHistory(characters.length);
    this.playerVar = playerVar;
    this.isChar = isChar;
    this.pot = 0;
    this.toPot = 0;
    this.lastPot = 0;
    this.baseBetCap = Math.min(settings.betCap ?? this.setMax, this.setMoney * 2);
    this.betCap = this.baseBetCap;
    this.numStayed = 0;
    this.allStay = true;
    this.calls = [];
    this.out = [];
    this.lost = [];
    this.dealer = 0;
    this.currentlyOn = 0;
    this.gameStage = GameStage.NOT_STARTED;
    this.messageDisplay = [];
    this.deck = null;
    this.stripImages = {};
    this.stripIndices = {};
    this.drawOrder = [];
    this.lastRoundShowdown = false;
    this.cardFolder = cardFolder;
    this.debug = debug;
    this._log('game_init', {
      settings,
      currency: this.currency,
      rules: this.rules,
      playerVar: this.playerVar,
      isChar: this.isChar,
      characters: this.characters.map((p) => p.AI.name),
    });
  }

  _snapshot() {
    const dealerName = this.characters[this.dealer]?.AI.name ?? '';
    const currentName = this.characters[this.currentlyOn]?.AI.name ?? '';
    return {
      stage: this.gameStage,
      pot: this.pot,
      toPot: this.toPot,
      dealer: this.dealer,
      dealerName,
      currentlyOn: this.currentlyOn,
      currentName,
      betCap: this.betCap,
      numStayed: this.numStayed,
      allStay: this.allStay,
      out: [...this.out],
      lost: [...this.lost],
      players: this.characters.map((p) => ({
        name: p.AI.name,
        money: p.AI.money,
        cash: p.AI.cash,
        totalBet: p.AI.totalBet,
        lastBet: p.AI.lastBet,
        callOwed: p.AI.callOwed ?? 0,
        debt: p.AI.owed ?? 0,
        folded: p.AI.folded,
        onTry: p.AI.onTry ?? 0,
        maxTries: p.maxTries,
      })),
    };
  }

  _log(event: string, data: Record<string, unknown> = {}): void {
    logEvent(event, { ...data, ...this._snapshot() });
  }

  getMaxPlayerMoney(player: Player): number {
    const baseMoney = Math.max(this.setMoney, 0);
    return baseMoney + player.AI.getWardrobeMaxDebt(LOAN_AMOUNT, player.maxTries);
  }

  getMaxPotLimit(): number {
    return this.characters.reduce((sum, player) => sum + this.getMaxPlayerMoney(player), 0);
  }

  // A new wager cannot exceed the credit any active seat can match.
  _available_raise(): number {
    const balances = this._active_players().map((seat) => seat.bettingFunds - seat.AI.callOwed);
    return balances.length < 2 ? 0 : Math.max(0, Math.min(...balances));
  }

  _trace_accounting(player: Player, reason: string, extra: Record<string, unknown> = {}): void {
    const ai = player.AI;
    const money = ai.money ?? 0;
    const debt = ai.owed ?? 0;
    const expectedDebt = money < 0 ? money : 0;
    const expectedOnTry =
      money < 0 ? ai.getWardrobeRequiredTries(Math.abs(money), LOAN_AMOUNT, player.maxTries) : 0;
    this._log('accounting', {
      reason,
      actor: ai.name,
      money,
      debt,
      expectedDebt,
      onTry: ai.onTry ?? 0,
      expectedOnTry,
      totalBet: ai.totalBet ?? 0,
      lastBet: ai.lastBet ?? 0,
      callOwed: ai.callOwed ?? 0,
      ...extra,
    });
  }

  queue_message(text: string, assoc_action = '', tags: string[] = [], name = ''): void {
    const entry: QueuedMessage = { name, text, assoc_action, tags };
    if (assoc_action === 'showdown') {
      // The hand will be paid out before this message reaches the screen.
      entry.showdown = {
        dealer: this.dealer,
        pot: this.pot,
        balances: this.characters.map(({ AI }) => AI.cash),
      };
    }
    this.messageDisplay.push(entry);
    this._log('message', { ...entry });
  }

  _queue_ai_message(msg: Message): void {
    const { media, stripIndex } = msg.stored_vars;
    if (!msg.text && !media && !stripIndex) return;
    const assoc = msg.assoc_action;
    this.messageDisplay.push({
      name: msg.name ?? '',
      text: msg.text,
      assoc_action: assoc.join(','),
      ...(typeof media === 'string' && { media }),
      ...(typeof stripIndex === 'number' && { stripIndex }),
      tags: msg.tags ?? [],
    });
    this._log('ai_message', {
      name: msg.name ?? '',
      text: msg.text,
      assoc_action: assoc,
      tags: msg.tags ?? [],
    });
  }

  private playerExposure(step?: number): Exposure {
    const human = this.characters[this.playerVar]!;
    return {
      step: step ?? human.AI.onTry,
      total: human.maxTries,
      physical: step === 1 && (!this.isChar || this.table === 'Neumono'),
      stakes: Math.min(1, Math.max(0, this.pot - this.ante * this.characters.length) / LOAN_AMOUNT),
    };
  }

  _queue_responses(speaker: string, tags: string[], format: (number | string)[] = [], step?: number): void {
    if (!tags.length) return;
    const exposure = tags.includes('strip') && speaker === this.characters[this.playerVar]?.AI.name
      ? this.playerExposure(step) : undefined;
    for (const player of this.characters) {
      if (player.AI.name === speaker || (tags.includes('win') && this.handWinners.includes(player.AI.name))) {
        continue;
      }
      if (typeof player.AI.respondToMsg === 'function') {
        let responses: Message[] = [];
        try {
          responses = player.AI.respondToMsg(speaker, tags, this.lost, format, exposure) || [];
        } catch {
          responses = [];
        }
        for (const resp of responses) {
          if (resp instanceof Message) {
            this._queue_ai_message(resp);
            const respName = resp.name ?? player.AI.name;
            this._queue_responses(respName, resp.tags ?? []);
          }
        }
      }
    }
  }

  _record_strip_image(player: Player, stripIndex?: number): void {
    const ai = player.AI;
    if (!ai.media.length && !ai.imageMessages.length) return;
    const index = stripIndex ?? ai.onTry;
    this.stripImages[ai.name] = ai.imageMessages[index - 1] ?? null;
    this.stripIndices[ai.name] = index;
  }

  _wardrobe_receipt(ai: Character, step: number, price: number, action: 'convert' | 'buyback', human = false): void {
    const item = ai.wardrobeItems[step - 1] || `item ${step}`;
    const amount = this.currency === '$' ? `$${price}` : `${price} ${this.currency}`;
    if (action === 'buyback') {
      this.queue_message(`${ai.name} buys back ${item} for ${amount}.`, '', [action]);
    } else {
      const extra = human && step === 1 ? ` ${ai.name} has a boner.` : '';
      this.queue_message(`${ai.name} removes ${item} for +${amount}.${extra}`,
        human ? 'strip' : '', human ? ['strip', action] : [action]);
    }
  }

  _apply_payout(player: Player, potAward: number): void {
    const potAmount = Math.max(0, Math.trunc(potAward));
    const ai = player.AI;
    ai.money += potAmount;
    ai.checkDebt();
    // Redeem whole items, newest first, so the remaining prefix still matches the artwork.
    const required = ai.getWardrobeRequiredTries(-ai.owed, LOAN_AMOUNT, player.maxTries);
    if (required < ai.onTry) {
      const prices = ai.getWardrobePrices(LOAN_AMOUNT, player.maxTries);
      for (let step = ai.onTry; step > required; step--) {
        this._wardrobe_receipt(ai, step, prices[step - 1]!, 'buyback');
      }
      ai.onTry = required;
      if (required) {
        this._record_strip_image(player, required);
      } else {
        delete this.stripImages[ai.name];
        delete this.stripIndices[ai.name];
      }
      this._log('strip_redeem', { actor: ai.name, onTry: required, cleared: !required });
    }
    this._trace_accounting(player, 'payout', { potAward: potAmount });
  }

  _apply_game_over(player: Player): void {
    const ai = player.AI;
    if (this.lost.includes(ai.name)) return;
    this.lost.push(ai.name);
    if (!this.out.includes(ai.name)) this.out.push(ai.name);
    ai.callOwed = 0;
    if (ai.onTry >= player.maxTries && ai.onTry > 0) {
      for (let stage = player.maxTries; stage < ai.imageMessages.length; stage += 1) {
        const stripIndex = stage + 1;
        this._queue_ai_message(new Message(ai.name, ai.imageMessages[stage]!, [], { stripIndex }, 'ending', ['ending']));
        this._record_strip_image(player, stripIndex);
      }
      if (ai.outMessages.length) this._queue_ai_message(ai.handleMsg('out'));
    }
    this.queue_message(`${ai.name} is out of the game.`, '', ['eliminated']);
  }

  next_message(): QueuedMessage | undefined {
    return this.messageDisplay.shift();
  }

  _advance_player(): void {
    const total = this.characters.length;
    if (!total) return;
    for (let i = 0; i < total; i += 1) {
      this.currentlyOn = (this.currentlyOn + 1) % total;
      const current = this.characters[this.currentlyOn];
      if (current && !current.AI.folded && !this.lost.includes(current.AI.name)) {
        break;
      }
    }
    this._recalculate_call_owed();
    this._log('advance_player');
  }

  _active_players(): Player[] {
    return this.characters.filter((p) => !p.AI.folded && !this.lost.includes(p.AI.name));
  }

  _recalculate_call_owed(): void {
    const active = this._active_players();
    const currentBet = active.reduce((max, p) => Math.max(max, p.AI.totalBet), 0);
    for (const p of this.characters) {
      const callOwed = !p.AI.folded && !this.lost.includes(p.AI.name) ? Math.max(currentBet - p.AI.totalBet, 0) : 0;
      p.AI.callOwed = callOwed;
    }
    const currentPlayer = this.characters[this.currentlyOn];
    this.toPot = currentPlayer?.AI.callOwed ?? 0;
  }

  _deal_new_deck(): void {
    this.deck = new Deck();
    this._log('shuffle_deck');
  }

  _deal_cards(): void {
    if (!this.deck) {
      this._deal_new_deck();
    }
    if (!this.deck) return;
    for (const player of this.characters) {
      player.AI.cards = new Hand();
    }
    const seats = this._active_players();
    for (let i = 0; i < 5; i += 1) {
      for (const player of seats) {
        const card = this.deck.pullCard();
        player.AI.cards.addCard(card);
      }
    }
    for (const player of this.characters) {
      player.AI.cards.organize();
    }
    this._log('deal_cards');
  }

  state(): GameState {
    const cardPayload = (card: { face: string; suit: string; value: number; name: string }) => ({
      face: card.face ?? '',
      suit: card.suit ?? '',
      value: card.value ?? 0,
      name: card.name ?? '',
    });
    const revealHands =
      this.gameStage === GameStage.SHOWDOWN ||
      ([GameStage.END_ROUND, GameStage.GAME_OVER].includes(this.gameStage) && this.lastRoundShowdown);
    const winnerName =
      this.gameStage === GameStage.GAME_OVER && this.characters.length - this.lost.length === 1
        ? this.characters.find(({ AI }) => !this.lost.includes(AI.name))?.AI.name ?? ''
        : '';
    return {
      table: this.table,
      currency: this.currency,
      peeksLeft: this.peeksLeft,
      drinkPrice: DRINK_PRICE,
      handWinners: [...this.handWinners],
      characters: this.characters.map((p, seat) => ({
        name: p.AI.name,
        folded: p.AI.folded,
        eliminated: this.lost.includes(p.AI.name),
        drankThisRound: p.AI.drankThisRound,
        declinedDrink: p.AI.declinedDrink && !this.acceptsDrink(p.AI),
        drinksTotal: p.AI.drinksTotal,
        money: p.AI.cash,
        bettingFunds: p.bettingFunds,
        totalBet: p.AI.totalBet,
        lastBet: p.AI.lastBet,
        owed: p.AI.callOwed ?? 0,
        cards: p.AI.cards.cards.map((card) =>
          seat === this.playerVar || (!p.AI.folded && (revealHands ||
            (p.AI.drankThisRound && p.AI.drinksTotal > 0 && p.AI.drinkCard === card.name)))
            ? cardPayload(card)
            : { face: '', name: '', suit: '', value: 0 }
        ),
        onTry: p.AI.onTry ?? 0,
        maxTries: p.maxTries,
        wardrobeItems: Array.isArray(p.AI.wardrobeItems) ? [...p.AI.wardrobeItems] : [],
        wardrobePrices: p.AI.getWardrobePrices(LOAN_AMOUNT, p.maxTries),
        handName: revealHands && !p.AI.folded && p.AI.cards.cards.length === 5
          ? p.AI.describeHand(p.AI.cards.cards)
          : '',
      })),
      pot: this.pot,
      toPot: this.toPot,
      dealer: this.dealer,
      currentlyOn: this.currentlyOn,
      gameStage: this.gameStage,
      betCap: this.betCap,
      maxBet: this.setMax,
      availableRaise: this._available_raise(),
      ante: this.ante,
      winnerName,
      messageQueue: [...this.messageDisplay],
      stripImages: { ...this.stripImages },
      stripIndices: { ...this.stripIndices },
      revealHands,
    };
  }

  start_round(firstHand = this.gameStage === GameStage.NOT_STARTED): void {
    if (!this.characters.length) return;
    if (this.gameStage === GameStage.GAME_OVER || this.lost.includes(this.characters[this.playerVar]!.AI.name)) {
      throw new Error('This match is over.');
    }
    this.messageDisplay = [];
    this.handWinners = [];
    this.lastRoundShowdown = false;
    this.pot = 0;
    this.toPot = 0;
    this.lastPot = 0;
    this.out = [...this.lost];
    this.numStayed = this.out.length;
    this.allStay = true;
    this.calls = [];
    this.dealer %= this.characters.length;
    this.currentlyOn = this.dealer;
    this.betCap = Math.max(1, Math.floor(this.baseBetCap / 2));
    this.drawOrder = [];
    for (const p of this.characters) {
      p.reset_for_round();
      const ai = p.AI;
      if (this.lost.includes(ai.name)) continue;
      if (firstHand && ai.intro) this.queue_message(ai.intro, '', ['intro'], ai.name);
      const drankLastRound = ai.drankThisRound === true;
      if (!drankLastRound) {
        ai.consecutiveDrinks = 0;
      }
      ai.drankThisRound = false;
      ai.drinkCard = '';
      ai.brashness = ai.baseBrashness ?? ai.brashness;
    }
    this._advance_player();
    this._deal_new_deck();
    this._deal_cards();
    const antePay = Math.min(Math.max(this.ante, 0), this._available_raise());
    const beforeAnte = new Map<Player, number>();
    for (const player of this._active_players()) {
      this._handle_debt_strip(player);
      if (this._active_players().length <= 1) {
        return;
      }
      beforeAnte.set(player, player.AI.cash);
      player.AI.money -= antePay;
      player.AI.totalBet += antePay;
      this.pot += antePay;
      this._handle_debt_strip(player);
      this._trace_accounting(player, 'ante', { amount: antePay });
      if (this._active_players().length <= 1) {
        return;
      }
    }
    this._log('post_ante');
    this._recalculate_call_owed();
    this.gameStage = GameStage.BET_AND_STAY;
    const dealer = this.characters[this.dealer]!.AI;
    const speaker = this.isChar
      ? dealer
      : this.characters.find(({ AI }, seat) => seat !== this.playerVar && !this.lost.includes(AI.name))?.AI;
    const lines = speaker?.dealMessages ?? [];
    if (speaker && lines.length) {
      const line = lines[Math.floor(Math.random() * lines.length)]!;
      this.queue_message(line, 'start_round', ['deal_line'], speaker.name);
    } else {
      this.queue_message('New round started', 'start_round');
    }
    this.queue_message(`Dealer: ${dealer.name}`, 'dealer');
    this.queue_message('Shuffling cards', 'shuffle', ['shuffle']);
    if (dealer.shuffleMessages.length) this._queue_ai_message(dealer.handleMsg('shuffle'));
    this.queue_message('Dealing cards', 'deal', ['deal']);
    for (let idx = 0; idx < this.characters.length; idx += 1) {
      const player = this.characters[idx];
      if (!player || this.lost.includes(player.AI.name)) continue;
      const name = player.AI.name || `Player ${idx + 1}`;
      this.queue_message(`${name} posts ante`, 'ante', [
        'ante',
        `ante_${idx}`,
        `actor_${idx}`,
        `pot_${antePay}`,
        `cashBefore_${beforeAnte.get(player)}`,
        `cashAfter_${player.AI.cash}`,
      ]);
    }
    this.queue_message('Place your bets', 'place_bets', ['place_bets']);
    const active = this._active_players();
    this.betting.seats = active.length;
    this.betting.history = '';
    this.betting.alternate = this.characters.map((p, seat) => {
      const rate = p.AI.switchRate;
      return seat !== this.playerVar && active.includes(p) && rate > 0 &&
        (rate >= 100 || Math.random() * 100 < rate);
    });
    this._log('start_round');
    this._auto_act_if_ai();
  }

  change_mode(mode: GameStage | string): void {
    const nextMode = mode as GameStage;
    if (!Object.values(GameStage).includes(nextMode)) throw new Error('Unknown table command.');
    if (this.gameStage === GameStage.GAME_OVER) throw new Error('This match is over.');
    if (nextMode === GameStage.START_ROUND && this.gameStage !== GameStage.NOT_STARTED && this.gameStage !== GameStage.END_ROUND) {
      throw new Error('The previous hand is not finished.');
    }
    if (nextMode === GameStage.END_ROUND) throw new Error('The hand must settle through play.');
    if (nextMode === GameStage.SHOWDOWN &&
        (this.gameStage !== GameStage.BET_AND_CALL || !this._betting_complete())) {
      throw new Error('Finish the final bets before showdown.');
    }
    if (nextMode === GameStage.CHANGE_CARDS &&
        (![GameStage.BET_AND_STAY, GameStage.RAISE_AND_CALL].includes(this.gameStage) ||
          !this._betting_complete())) return;
    const firstHand = this.gameStage === GameStage.NOT_STARTED;
    this.gameStage = nextMode;
    if (this.gameStage === GameStage.START_ROUND) {
      this.start_round(firstHand);
    } else if (this.gameStage === GameStage.CHANGE_CARDS) {
      this._log('change_mode', { mode: this.gameStage });
      this._handle_draw_phase();
    } else if (this.gameStage === GameStage.ROUND_TWO) {
      this.gameStage = GameStage.BET_AND_CALL;
      this.betting.seats = this._active_players().length;
      this.betting.history = '';
      this.numStayed = this.out.length;
      this.allStay = true;
      this.calls = [];
      this.betCap = Math.min(this.baseBetCap, Math.max(1, this.betCap * 2));
      this.currentlyOn = this.dealer;
      this._advance_player();
      this.queue_message('Second betting round', 'round_two');
      this._log('round_two');
    } else if (this.gameStage === GameStage.SHOWDOWN) {
      this._log('showdown');
      this._handle_showdown();
    } else if (this.gameStage === GameStage.GAME_OVER) {
      this.queue_message('Game over', 'game_over', ['game_over']);
      this._log('game_over');
      this._queue_responses('system', ['game_over']);
    }
  }

  poker_action(action: string, amount?: number, indices?: number[], target?: number): void {
    const player = this.characters[this.playerVar];
    if (!player || this.currentlyOn !== this.playerVar || this.lost.includes(player.AI.name) || player.AI.folded) {
      throw new Error('It is not your turn.');
    }
    const move = action.toLowerCase();
    if (move === 'change_cards') {
      this._action_change_cards(player, indices ?? []);
      return;
    }
    if (![GameStage.BET_AND_STAY, GameStage.RAISE_AND_CALL, GameStage.BET_AND_CALL].includes(this.gameStage)) {
      throw new Error('Betting is closed.');
    }
    if (move === 'drink') {
      this._action_drink(player, target);
      return;
    }
    let advanced: boolean;
    if (move === 'bet' || move === 'raise') advanced = this._action_bet(player, amount ?? 0);
    else if (move === 'stay' || move === 'call') advanced = this._action_stay(player);
    else if (move === 'fold') advanced = this._action_fold(player);
    else throw new Error(`Unsupported action: ${action}`);
    if (!advanced) {
      this._advance_player();
      this._auto_act_if_ai();
    }
  }

  _action_bet(player: Player, amount: number): boolean {
    if (!Number.isFinite(amount)) throw new Error('Invalid bet amount.');
    let betAmount = Math.trunc(amount);
    if (betAmount <= 0) {
      throw new Error('Bet amount must be positive');
    }
    betAmount = Math.min(betAmount, this.setMax, this._available_raise());
    const callOwed = player.AI.callOwed ?? 0;
    betAmount = Math.min(betAmount, this.betCap - player.AI.totalBet - callOwed);
    if (betAmount <= 0) {
      throw new Error('Bet amount must be positive');
    }
    this._handle_debt_strip(player);
    const stageBeforeBet = this.gameStage;
    if (stageBeforeBet === GameStage.GAME_OVER) {
      return true;
    }
    if (this.isChar && player === this.characters[this.playerVar]) {
      this._queue_ai_message(player.AI.handleMsg(callOwed ? 'raise' : 'bet', [betAmount, this.currency]));
    }
    player.AI.bet(betAmount, callOwed);
    observeAction(this.betting, player === this.characters[this.playerVar], 'bet', callOwed, betAmount, this.pot);
    this.pot += betAmount + callOwed;
    this._handle_debt_strip(player);
    this.numStayed = this.out.length + 1;
    this.allStay = false;
    this.calls = [];
    if (this.rules === 1 && this.gameStage === GameStage.BET_AND_STAY) {
      this.gameStage = GameStage.RAISE_AND_CALL;
    }
    this._recalculate_call_owed();
    this._trace_accounting(player, 'bet', { amount: betAmount, callOwed });
    const playerIdx = this.characters.indexOf(player);
    const potDelta = betAmount + callOwed;
    this.queue_message(
      `${player.AI.name} bets ${this.currency}${betAmount}`,
      'bet',
      ['bet', `actor_${playerIdx}`, `pot_${potDelta}`],
      player.AI.name
    );
    this._log('bet', { actor: player.AI.name, amount: betAmount, callOwed });
    this._queue_responses(player.AI.name, ['bet']);
    return this.gameStage === GameStage.GAME_OVER;
  }

  _action_call(player: Player): boolean {
    const pay = Math.trunc(player.AI.callOwed ?? 0);
    this._handle_debt_strip(player);
    const stageBeforeCall = this.gameStage;
    if (stageBeforeCall === GameStage.GAME_OVER) {
      return true;
    }
    if (pay <= 0) {
      return this._action_stay(player);
    }
    if (this.isChar && player === this.characters[this.playerVar]) this._queue_ai_message(player.AI.handleMsg('call'));
    player.AI.money -= pay;
    player.AI.totalBet += pay;
    player.AI.lastBet = pay;
    observeAction(this.betting, player === this.characters[this.playerVar], 'call', pay);
    this.pot += pay;
    this._handle_debt_strip(player);
    if (this.gameStage === GameStage.GAME_OVER) {
      return true;
    }
    this.calls.push(player.AI.name);
    this.numStayed += 1;
    this._recalculate_call_owed();
    this._trace_accounting(player, 'call', { amount: pay });
    const playerIdx = this.characters.indexOf(player);
    this.queue_message(
      `${player.AI.name} calls ${this.currency}${pay}`,
      'call',
      ['call', `actor_${playerIdx}`, `pot_${pay}`],
      player.AI.name
    );
    this._log('call', { actor: player.AI.name, amount: pay });
    this._queue_responses(player.AI.name, ['call']);
    return this._maybe_advance_after_resolution();
  }

  _action_stay(player: Player): boolean {
    if ((player.AI.callOwed ?? 0) > 0) {
      return this._action_call(player);
    }
    this._handle_debt_strip(player);
    if (this.gameStage === GameStage.GAME_OVER) {
      return true;
    }
    observeAction(this.betting, player === this.characters[this.playerVar], 'check');
    this.numStayed += 1;
    this._recalculate_call_owed();
    if (this.isChar && player === this.characters[this.playerVar]) this._queue_ai_message(player.AI.handleMsg('stay'));
    this.queue_message(`${player.AI.name} stays`, 'stay', ['stay'], player.AI.name);
    this._log('stay', { actor: player.AI.name });
    this._queue_responses(player.AI.name, ['stay']);
    return this._maybe_advance_after_resolution();
  }

  _action_fold(player: Player): boolean {
    if (this.isChar && player === this.characters[this.playerVar]) this._queue_ai_message(player.AI.handleMsg('fold'));
    player.AI.folded = true;
    observeAction(this.betting, player === this.characters[this.playerVar], 'fold', player.AI.callOwed);
    if (!this.out.includes(player.AI.name)) {
      this.out.push(player.AI.name);
    }
    this.numStayed += 1;
    this._recalculate_call_owed();
    this.queue_message(`${player.AI.name} folds`, 'fold', ['fold'], player.AI.name);
    this._log('fold', { actor: player.AI.name });
    this._queue_responses(player.AI.name, ['fold']);
    const remaining = this._active_players();
    if (remaining.length === 1) {
      this._finish_hand([this.characters.indexOf(remaining[0]!)], false);
      return true;
    }
    return this._maybe_advance_after_resolution();
  }

  _handle_debt_strip(player: Player, settledWinner?: number): void {
    const ai = player.AI;
    ai.checkDebt();
    if (ai.owed >= 0) return;
    const isChar = this.isChar || player !== this.characters[this.playerVar];
    const playerName = this.characters[this.playerVar]?.AI.name ?? '';
    const before = ai.onTry;
    const messages = settledWinner === undefined
      ? ai.handleDebt(isChar, player.maxTries, playerName, LOAN_AMOUNT)
      : ai.checkImage(isChar, player.maxTries, settledWinner, playerName, LOAN_AMOUNT);
    if (messages) {
      const prices = ai.getWardrobePrices(LOAN_AMOUNT, player.maxTries);
      for (let step = before + 1; step <= ai.onTry; step += 1) {
        const price = prices[step - 1]!;
        this._wardrobe_receipt(ai, step, price, 'convert', messages === 'player');
        if (messages !== 'player') {
          this._queue_ai_message(messages[step - before - 1]!);
          this._record_strip_image(player, step);
        }
        this._queue_responses(ai.name, ['strip'], [price, this.currency], step);
      }
    }
    // The last item still has value. Finish the hand and redeem any winnings first.
    if (settledWinner !== undefined && player.bettingFunds <= 0) {
      this._apply_game_over(player);
    }
  }

  _betting_complete(): boolean {
    const active = this._active_players();
    return active.length > 1 && this.numStayed >= this.out.length + active.length &&
      active.every(({ AI }) => AI.callOwed === 0);
  }

  _maybe_advance_after_resolution(): boolean {
    if (!this._betting_complete()) return false;
    if (this.gameStage === GameStage.BET_AND_STAY || this.gameStage === GameStage.RAISE_AND_CALL) {
      this.change_mode(GameStage.CHANGE_CARDS);
      return true;
    }
    if (this.gameStage === GameStage.BET_AND_CALL) {
      this.change_mode(GameStage.SHOWDOWN);
      return true;
    }
    return false;
  }

  _handle_draw_phase(): void {
    if (!this.deck) {
      this._deal_new_deck();
    }
    if (!this.deck) return;
    this.drawOrder = [];
    const total = this.characters.length;
    if (!total) {
      this._complete_draw_phase();
      return;
    }
    for (let i = 0; i < total; i += 1) {
      const idx = (this.dealer + 1 + i) % total;
      const player = this.characters[idx];
      if (player && !player.AI.folded && !this.lost.includes(player.AI.name)) {
        this.drawOrder.push(idx);
      }
    }
    if (!this.drawOrder.length) {
      this._complete_draw_phase();
      return;
    }
    this.currentlyOn = this.drawOrder[0] ?? this.currentlyOn;
    const orderNames = this.drawOrder
      .map((idx) => this.characters[idx]?.AI.name)
      .filter((name): name is string => Boolean(name));
    this._log('draw_phase_start', { order: orderNames });
    this._auto_draw_if_ai();
  }

  _auto_draw_if_ai(): void {
    if (this.gameStage !== GameStage.CHANGE_CARDS) {
      return;
    }
    while (this.drawOrder.length) {
      const idx = this.drawOrder[0];
      if (idx === undefined || idx === this.playerVar) {
        return;
      }
      const player = this.characters[idx];
      if (player) {
        this._perform_ai_draw(player);
      }
      this.drawOrder.shift();
      if (this.drawOrder.length) {
        this.currentlyOn = this.drawOrder[0] ?? this.currentlyOn;
      }
    }
    this._complete_draw_phase();
  }

  _complete_draw_phase(): void {
    this.drawOrder = [];
    this.queue_message('Draw phase completed', 'change_cards');
    this._log('draw_phase_completed');
    this.change_mode(GameStage.ROUND_TWO);
    this._auto_act_if_ai();
  }

  _perform_ai_draw(player: Player): void {
    if (!this.deck) {
      this._deal_new_deck();
    }
    if (!this.deck) return;
    if (typeof player.AI.processCards !== 'function') {
      return;
    }
    const toFlip = player.AI.processCards();
    const drawTags = toFlip.length ? ['change_cards', 'new_cards'] : ['change_cards', 'hold_cards'];
    const drawCount = toFlip.length;
    for (const flipIdx of toFlip) {
      if (flipIdx < player.AI.cards.cards.length) {
        player.AI.cards.flipCard(flipIdx, this.deck.pullCard());
      }
    }
    player.AI.cards.organize();
    let queuedDrawMessage = false;
    if (typeof player.AI.handleMsg === 'function') {
      const msgType = toFlip.length ? 'new_cards' : 'hold_cards';
      try {
        const msg = player.AI.handleMsg(msgType, toFlip.length ? [toFlip.length] : ['']);
        this._queue_ai_message(msg);
        this._queue_responses(player.AI.name, msg.tags ?? [msgType]);
        this._log('ai_draw', { actor: player.AI.name, cardsChanged: toFlip.length });
        queuedDrawMessage = Boolean(msg?.text && String(msg.text).trim());
      } catch {
        // ignore response failures
      }
    }
    if (!queuedDrawMessage) {
      const drawLine = drawCount
        ? `${player.AI.name} asks for ${drawCount} card${drawCount === 1 ? '' : 's'}.`
        : `${player.AI.name} holds.`;
      this.queue_message(drawLine, 'change_cards', drawTags, player.AI.name);
      this._log('ai_draw', { actor: player.AI.name, cardsChanged: drawCount, fallback: true });
    }
  }

  _action_change_cards(player: Player, indices: number[]): void {
    if (this.gameStage !== GameStage.CHANGE_CARDS) {
      throw new Error('Draw phase has not started.');
    }
    const playerIdx = this.characters.indexOf(player);
    if (playerIdx !== this.playerVar) {
      throw new Error('AI draws automatically.');
    }
    if (this.drawOrder.length && this.drawOrder[0] !== playerIdx) {
      throw new Error('Not your turn to draw.');
    }
    if (!this.deck) {
      this._deal_new_deck();
    }
    if (!this.deck) return;
    if (!player.AI.cards) {
      player.AI.cards = new Hand();
    }
    const hand = player.AI.cards;
    for (const idx of [...new Set(indices)].sort((a, b) => a - b)) {
      if (idx >= 0 && idx < hand.cards.length) {
        hand.flipCard(idx, this.deck.pullCard());
      }
    }
    hand.organize();
    if (typeof player.AI.handleMsg === 'function') {
      const msgType = indices.length ? 'new_cards' : 'hold_cards';
      try {
        const msg = player.AI.handleMsg(msgType, indices.length ? [indices.length] : ['']);
        this._queue_ai_message(msg);
        this._queue_responses(player.AI.name, msg.tags ?? [msgType]);
      } catch {
        // ignore response failures
      }
    }
    const drawTags = indices.length ? ['change_cards', 'new_cards'] : ['change_cards', 'hold_cards'];
    this.queue_message(`${player.AI.name} draws cards`, 'change_cards', drawTags);
    this._log('player_draw', { actor: player.AI.name, cardsChanged: indices.length });
    if (this.drawOrder.length) {
      this.drawOrder.shift();
    }
    if (this.drawOrder.length) {
      this.currentlyOn = this.drawOrder[0] ?? this.currentlyOn;
      this._auto_draw_if_ai();
      return;
    }
    this._complete_draw_phase();
  }

  private get peeksLeft(): number {
    return Math.max(0, MATCH_PEEKS - this.characters.reduce((n, p) => n + p.AI.drinksTotal, 0));
  }

  private acceptsDrink(target: Character): boolean {
    return target.drinkPolicy === 'always' ||
      (target.drinkPolicy === 'later' && target.excitement(this.playerExposure()) >= 0.55);
  }

  _action_drink(player: Player, targetIndex?: number): boolean {
    const others = this._active_players().filter((p) => p !== player);
    const opponent = targetIndex === undefined && others.length === 1
      ? others[0] : this.characters[targetIndex ?? -1];
    if (!opponent || !others.includes(opponent)) {
      throw new Error('Select an active opponent for the drink.');
    }
    const target = opponent.AI;
    if (target.drankThisRound) {
      throw new Error('Only one drink per round.');
    }
    if (target.drinksTotal >= 3) {
      throw new Error('No more drinks this session.');
    }
    if (player.bettingFunds - player.AI.callOwed < DRINK_PRICE) {
      throw new Error('Insufficient funds for a drink.');
    }
    if (!this.acceptsDrink(target)) {
      if (target.declinedDrink) throw new Error('That opponent has declined the offer.');
      target.declinedDrink = true;
      const reply = target.handleMsg('refuse');
      if (reply.text) this._queue_ai_message(reply);
      const reason = target.drinkPolicy === 'exotic' ? 'The bar does not stock that drink.'
        : target.drinkPolicy === 'later' ? 'Try again when the stakes rise.' : 'No drinks for ' + target.name + '.';
      this.queue_message(reason + ' No charge.', '', ['refuse']);
      return false;
    }
    // Remember the actual card, never a slot which could later hold a different card.
    const cards = target.cards.cards;
    const peek = this.peeksLeft > 0 ? cards[Math.floor(Math.random() * cards.length)] : undefined;
    player.AI.money -= DRINK_PRICE;
    target.declinedDrink = false;
    target.drinkCard = peek?.name ?? '';
    target.drankThisRound = true;
    target.drinksTotal += 1;
    target.consecutiveDrinks += 1;
    target.brashness = (target.baseBrashness ?? target.brashness ?? 0) + 2;
    this.queue_message(
      `${player.AI.name} buys ${target.name} a drink (${this.currency}${DRINK_PRICE}).` +
        (peek ? ` ${target.name} turns up the ${peek.name}.` : ' No more card flips this match.'),
      'drink',
      ['drink'],
      player.AI.name
    );
    this._queue_ai_message(target.handleMsg('tipsy'));
    this._handle_debt_strip(player);
    this._log('drink', { buyer: player.AI.name, target: target.name, total: target.drinksTotal });
    if (target.consecutiveDrinks >= 3) {
      this.queue_message(`${target.name} passes out after too many drinks.`, 'drink', ['drink']);
      // Only consume a pending turn. A target who already checked stays counted.
      const active = this._active_players();
      const offset = (active.indexOf(opponent) - active.indexOf(player) + active.length) % active.length;
      if (offset < this.characters.length - this.numStayed) this.numStayed += 1;
      target.folded = true;
      // Losing a seat out of turn has no equivalent in the trained betting tree.
      this.betting.history = '?';
      this._apply_game_over(opponent);
      this._recalculate_call_owed();
      const remaining = this._active_players();
      if (remaining.length === 1) {
        this._finish_hand([this.characters.indexOf(remaining[0]!)], false);
      }
      return true;
    }
    return false;
  }

  _handle_showdown(): void {
    // Always signal the reveal, including when no character has a spoken hand description.
    this.queue_message('Showdown', 'showdown', ['showdown']);
    for (const { AI } of this._active_players()) {
      const message = AI.showdown();
      this._queue_ai_message(message);
      this._queue_responses(AI.name, message.tags);
    }
    this._finish_hand(this._pick_winners(), true);
  }

  _finish_hand(winners: number[], showdown: boolean): void {
    if (!winners.length) throw new Error('No active hand to settle.');
    this.lastRoundShowdown = showdown;
    this.handWinners = winners.map((seat) => this.characters[seat]!.AI.name);
    const share = Math.floor(this.pot / winners.length);
    const remainder = this.pot % winners.length;
    // Winners are in clockwise order starting to the left of the dealer.
    for (const [position, seat] of winners.entries()) {
      const player = this.characters[seat]!;
      const award = share + (position < remainder ? 1 : 0);
      const netGain = award - player.AI.totalBet;
      const result = winners.length > 1 ? 'splits the pot and receives' : 'wins the pot of';
      this.queue_message(
        `${player.AI.name} ${result} ${award}${this.currency} (net gain ${netGain}${this.currency})`,
        'end_round', ['win'], player.AI.name
      );
      this._apply_payout(player, award);
      this._log('win', { winner: player.AI.name, pot: this.pot, award, netGain });
    }
    this._queue_responses(this.handWinners[0]!, ['win']);
    for (const seat of winners) this._queue_ai_message(this.characters[seat]!.AI.handleMsg('win'));

    this.lastPot = this.pot;
    this.pot = 0;
    this.toPot = 0;
    for (const player of this.characters) {
      player.AI.callOwed = 0;
      if (!this.lost.includes(player.AI.name)) this._handle_debt_strip(player, winners[0]!);
    }
    const survivors = this.characters.filter(({ AI }) => !this.lost.includes(AI.name));
    const playerLost = this.lost.includes(this.characters[this.playerVar]!.AI.name);
    if (playerLost || survivors.length === 1) {
      this.gameStage = GameStage.GAME_OVER;
      this.queue_message(playerLost ? 'You lost. Game over.' : 'You won! Game over.', 'game_over', ['game_over']);
      if (survivors.length === 1) this._queue_ai_message(survivors[0]!.AI.handleMsg('triumph'));
      this._queue_responses('system', ['game_over']);
      return;
    }
    do {
      this.dealer = (this.dealer + 1) % this.characters.length;
    } while (survivors.length && this.lost.includes(this.characters[this.dealer]!.AI.name));
    this.gameStage = GameStage.END_ROUND;
  }

  _compare_scores(a: number[], b: number[]): number {
    const maxLen = Math.max(a.length, b.length);
    for (let i = 0; i < maxLen; i += 1) {
      const av = a[i] ?? 0;
      const bv = b[i] ?? 0;
      if (av !== bv) {
        return av - bv;
      }
    }
    return 0;
  }

  _pick_winners(): number[] {
    let best: number[] | null = null;
    const winners: number[] = [];
    for (let offset = 1; offset <= this.characters.length; offset += 1) {
      const seat = (this.dealer + offset) % this.characters.length;
      const { AI } = this.characters[seat]!;
      if (AI.folded || this.lost.includes(AI.name)) continue;
      const [, rank, , , kickers] = AI.checkHand(AI.cards.cards);
      const score = [rank, ...(kickers ?? []).map((value) => -value)];
      const comparison = best ? this._compare_scores(score, best) : -1;
      if (comparison < 0) {
        best = score;
        winners.length = 0;
      }
      if (comparison <= 0) winners.push(seat);
    }
    return winners;
  }

  _auto_act_if_ai(): void {
    while (this.currentlyOn !== this.playerVar &&
           [GameStage.BET_AND_STAY, GameStage.RAISE_AND_CALL, GameStage.BET_AND_CALL].includes(this.gameStage)) {
      const player = this.characters[this.currentlyOn]!;
      const ai = player.AI;
      const callOwed = ai.callOwed;
      const matched = ai.totalBet + callOwed;
      const active = this._active_players();
      const msg = ai.processResponse(
        this.pot, this.gameStage, this.currency, this.setMax,
        Math.min(this.betCap, matched + this._available_raise()),
        callOwed, active.length, this.numStayed, this.lastPot,
        {
          seats: this.betting.seats,
          history: this.betting.history,
          alternate: this.betting.alternate[this.currentlyOn] ?? false,
          humanActive: active.includes(this.characters[this.playerVar]!),
          human: { ...this.betting.human },
        }
      );
      this._queue_ai_message(msg);
      this._log('ai_decision', { actor: ai.name, tags: msg.tags, actions: msg.assoc_action });
      const action = msg.assoc_action[0];
      let advanced: boolean;
      if (action === 'bet') advanced = this._action_bet(player, Number(msg.stored_vars.betAmt));
      else if (action === 'stay' || action === 'call') advanced = this._action_stay(player);
      else if (action === 'fold') advanced = this._action_fold(player);
      else throw new Error(`Invalid action from ${ai.name}.`);
      if (advanced) return;
      this._advance_player();
    }
  }
}
