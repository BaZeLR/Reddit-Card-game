import { Deck, type Card } from '../../src/server/core/basicUtils';
import { buildAI, opponentList, registerDuel } from '../../src/server/core/roster';
import { validateProfile } from '../../src/server/core/opponents/profile';
import { effectiveStrategy, type Strategy } from '../../src/server/core/botStrategy';
import {
  newBettingHistory,
  observeAction,
  type BettingRead,
  type HumanTendencies,
} from '../../src/server/core/bettingHistory';

const options = [
  ['Nine high', '2s 4c 5s 7h 9d'],
  ['Four hearts', '2h 5h 9h Qc Kh'],
  ['Open straight draw', '5s 6c 7h 8d Qd'],
  ['Low ace draw', '2d 3s 4c 9h Ad'],
  ['Pair of eights', '5c 8d 8s Jh As'],
  ['Pair of queens', 'Qh Qs 7d 5s 3c'],
  ['Two pair', '2c 4s 4d Kh Ks'],
  ['Three queens', '3c 9h Qd Qh Qs'],
  ['Royal flush', 'Th Jh Qh Kh Ah'],
] as const;
const repeats = 40;
const glyph: Record<string, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};
const deck = new Deck().deck;
const get = <T extends HTMLElement = HTMLElement>(s: string, parent: ParentNode = document) =>
  parent.querySelector<T>(s)!;
const hand = get<HTMLSelectElement>('#hand');
const pot = get<HTMLInputElement>('#pot');
const call = get<HTMLInputElement>('#call');
const after = get<HTMLInputElement>('#after');
const next = get<HTMLButtonElement>('#next');
const rank = (c: Card) => (c.value <= 10 ? String(c.value) : 'JQKA'.charAt(c.value - 11));
const code = (c: Card) => rank(c) + glyph[c.suit]!;
const signed = (v: number) => (v > 0 ? '+' + v : String(v));
const voice = get<HTMLSelectElement>('#voice');
const human = get<HTMLSelectElement>('#human');
const tactics: Record<Strategy, string> = {
  cfr: 'Trained CFR',
  equity: 'Equity',
  mirror: 'Mirror',
  counter: 'Counter',
};
const histories: Record<string, [string, HumanTendencies]> = {
  attacking: [
    'Aggressive',
    { free: 12, opens: 10, facing: 12, raises: 8, folds: 1, sizeTotal: 17 },
  ],
  cautious: ['Cautious', { free: 12, opens: 2, facing: 12, raises: 1, folds: 9, sizeTotal: 1 }],
  sticky: ['Calls often', { free: 12, opens: 3, facing: 12, raises: 0, folds: 1, sizeTotal: 1.5 }],
  unobserved: ['First hand', newBettingHistory(2).human],
};
for (const [id, [name, stats]] of Object.entries(histories)) {
  const option = new Option(name, id);
  option.title = !stats.free
    ? 'No previous hands'
    : 'Opens ' +
      stats.opens +
      '/' +
      stats.free +
      ' times. Facing a bet, raises ' +
      stats.raises +
      ' and folds ' +
      stats.folds +
      ' out of ' +
      stats.facing +
      ' times.';
  human.add(option);
}
const traits = {
  skill: ['casual', 'regular', 'expert'],
  bluff: [-2, -1, 0, 1, 2],
  brashness: Array.from({ length: 11 }, (_, i) => i - 5),
  verbosity: ['quiet', 'normal', 'chatty'],
  lewdness: ['reserved', 'playful', 'bold'],
};

options.forEach(([label, value]) => hand.add(new Option(label, value)));
const players = ['Pilon', 'Rokoa'].map((initial, index) => {
  const node = get<HTMLTemplateElement>('#player').content.firstElementChild!.cloneNode(
    true
  ) as HTMLElement;
  get('#pair').append(node);
  const select = get<HTMLSelectElement>('select', node);
  select.setAttribute('aria-label', initial === 'Pilon' ? 'First opponent' : 'Second opponent');
  const primary = get<HTMLSelectElement>('[name=strategy]', node);
  const alternate = get<HTMLSelectElement>('[name=alternateStrategy]', node);
  const rate = get<HTMLInputElement>('[name=switchRate]', node);
  for (const field of [primary, alternate, rate]) {
    field.id = field.name + '-' + (index + 1);
    field.closest('label')!.htmlFor = field.id;
  }
  for (const field of [primary, alternate]) {
    for (const [value, label] of Object.entries(tactics)) field.add(new Option(label, value));
  }
  get('output', node).setAttribute('for', rate.id);
  for (const opponent of opponentList) {
    if (opponent.name !== 'Polo') select.add(new Option(opponent.displayName, opponent.name));
  }
  select.value = initial;
  const settings = Object.entries(traits).map(([key, values], i) => {
    const box = node.querySelectorAll('dd')[i]!;
    const field = document.createElement('select');
    field.setAttribute('aria-label', select.getAttribute('aria-label') + ' ' + key);
    field.name = key;
    for (const value of values)
      field.add(new Option(typeof value === 'number' ? signed(value) : value, String(value)));
    box.append(field);
    return field;
  });
  function reset() {
    const ai = buildAI(select.value);
    primary.value = ai.strategy;
    alternate.value = ai.alternateStrategy;
    rate.value = String(ai.switchRate);
    for (const el of settings) el.value = String(ai[el.name as keyof typeof traits]);
  }
  select.addEventListener('input', reset);
  reset();
  return { node, select, primary, alternate, rate, settings, reset };
});
get('#reset').onclick = () => {
  for (const player of players) player.reset();
  void update();
};

// Give each character the same stream for each trial. Restore the browser RNG
// before yielding the main thread, including when an exception is raised.
function run(
  ai: ReturnType<typeof buildAI>,
  cards: Card[],
  trial: number,
  base: number,
  owed: number,
  final: boolean,
  context: Omit<BettingRead, 'alternate'>
) {
  let seed = (0x91328fb ^ Math.imul(trial + 1, 0x9e3779b9)) >>> 0;
  const random = Math.random;
  try {
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    ai.cards.cards = cards.slice();
    ai.totalBet = base / 2;
    ai.money = 200 - ai.totalBet;
    ai.callOwed = owed;
    const alternate = Math.random() * 100 < ai.switchRate;
    const read = { ...context, alternate };
    const chosen = alternate ? ai.alternateStrategy : ai.strategy;
    const used = effectiveStrategy(chosen, read, base + owed, owed);
    const message = ai.processResponse(
      base + owed,
      final ? 'bet_and_call' : 'bet_and_stay',
      ai.currency,
      200,
      final ? 200 : 100,
      owed,
      2,
      owed ? 1 : 0,
      0,
      read
    );
    const action = message.assoc_action[0];
    const group: 0 | 1 | 2 = action === 'bet' ? 0 : action === 'fold' ? 2 : 1;
    const decision =
      action === 'bet'
        ? (owed ? 'Raise by ' : 'Bet ') + message.stored_vars.betAmt
        : action === 'fold'
          ? 'Fold'
          : owed
            ? 'Call ' + owed
            : 'Check';
    const event = voice.value;
    const line =
      event === 'action'
        ? message.text
        : event === 'strip' || event === 'fold'
          ? ai.respondToMsg('Player', [event], [], [100, ai.currency])[0]?.text
          : ai.handleMsg(event).text;
    return {
      decision,
      group,
      line: line?.trim() || '',
      alternate,
      chosen,
      used,
    };
  } finally {
    Math.random = random;
  }
}

let version = 0;
async function update() {
  const current = ++version;
  const final = after.checked;
  const base = +pot.value;
  call.max = String((final ? 200 : 100) - base / 2);
  if (+call.value > +call.max) call.value = call.max;
  const owed = +call.value;
  // Start from the simulated match history, then observe the current wager
  // exactly as the game does. The 40 trials replay this same decision.
  const history = newBettingHistory(2);
  history.human = { ...histories[human.value]![1] };
  if (owed) observeAction(history, true, 'bet', 0, owed, base);
  const context = {
    seats: 2,
    history: history.history,
    human: history.human,
    humanActive: true,
  };
  human.title = human.selectedOptions[0]!.title;
  get('#pot-value').textContent = String(base);
  get('#call-value').textContent = String(owed);
  get('#in-pot').textContent = String(base + owed);
  get('#price').textContent = ((100 * owed) / (base + 2 * owed)).toFixed(1).replace('.0', '') + '%';
  const cards = hand.value
    .split(' ')
    .map(
      (token) =>
        deck.find((card) => '23456789TJQKA'.charAt(card.value - 2) + card.suit.charAt(0) === token)!
    );
  const cardBox = get('#cards');
  cardBox.replaceChildren();
  for (const card of cards) {
    const node = document.createElement('div');
    node.className = 'card ' + card.color;
    node.setAttribute('aria-label', card.name);
    node.innerHTML =
      '<span>' +
      rank(card) +
      '</span><b>' +
      glyph[card.suit] +
      '</b><span>' +
      rank(card) +
      '</span>';
    cardBox.append(node);
  }
  const series = players.map(({ node, select, primary, alternate, rate, settings }) => {
    const id = select.value;
    const ai = buildAI(id);
    ai.strategy = primary.value as Strategy;
    ai.alternateStrategy = alternate.value as Strategy;
    ai.switchRate = +rate.value;
    get('output', node).textContent = rate.value + '%';
    ai.cards.cards = cards.slice();
    for (const el of settings)
      Object.assign(ai, {
        [el.name]: el.name === 'bluff' || el.name === 'brashness' ? Number(el.value) : el.value,
      });
    const draw = get('.draw', node);
    draw.hidden = final;
    if (final) draw.textContent = '';
    else {
      const flip = ai.processCards().map((index) => code(cards[index]!));
      draw.textContent = flip.length
        ? 'Would replace  ' + flip.join('  ·  ')
        : 'Would keep all five';
    }
    return {
      node,
      ai,
      samples: [] as ReturnType<typeof run>[],
      counts: [0, 0, 0] as [number, number, number],
    };
  });
  const labels = [owed ? 'Raise' : 'Bet', owed ? 'Call' : 'Check', 'Fold'];
  let index = 0;
  function showDecision() {
    for (const { node, samples } of series) {
      const sample = samples[index]!;
      const action = get('.decision', node);
      action.dataset.group = String(sample.group);
      action.textContent = sample.decision;
      const prefix = sample.alternate ? 'Alternate' : 'Primary';
      const fallback = sample.chosen === sample.used ? '' : ' → ' + tactics[sample.used];
      get('.active-strategy', node).textContent =
        prefix + ' · ' + tactics[sample.chosen] + fallback;
      const quote = get('q', node);
      quote.classList.toggle('silent', !sample.line);
      quote.textContent = sample.line || 'No extra comment';
    }
    get('#count').textContent = 'Decision ' + (index + 1) + ' of ' + repeats;
  }
  next.disabled = true;
  next.onclick = () => {
    index = (index + 1) % repeats;
    showDecision();
  };
  for (let trial = 0; trial < repeats; trial++) {
    if (version !== current) return;
    for (const { ai, node, samples, counts } of series) {
      const result = run(ai, cards, trial, base, owed, final, context);
      samples.push(result);
      counts[result.group]++;
      if (trial === 0 || trial === repeats - 1) {
        const ready = trial === repeats - 1;
        get('.alternate-count', node).textContent =
          'Alternate ' +
          (ready ? samples.filter((s) => s.alternate).length : '…') +
          ' of ' +
          repeats;
        node.querySelectorAll<HTMLElement>('.track i').forEach((part, i) => {
          part.style.width = ready ? (counts[i]! / repeats) * 100 + '%' : '0';
        });
        node.querySelectorAll<HTMLElement>('.totals span').forEach((item, i) => {
          item.textContent = labels[i] + ' ' + (ready ? counts[i] : '…');
        });
      }
    }
    if (!trial) showDecision();
    if (!(trial % 3)) await new Promise(requestAnimationFrame);
  }
  if (current === version) next.disabled = false;
}
document.addEventListener('input', () => void update());
void update();

// Profiles created while this preview is open are already playable in the
// local server. Pull only new profiles when returning from Character Builder.
async function syncRoster() {
  const response = await fetch('/builder/characters');
  if (!response.ok) throw new Error('Cannot load local characters');
  const characters: { id: string }[] = await response.json();
  for (const { id } of characters) {
    if (opponentList.some((seat) => seat.name === id)) continue;
    const res = await fetch('/builder/characters/' + encodeURIComponent(id));
    const profile = validateProfile(await res.json());
    if (opponentList.some((seat) => seat.name === profile.id)) continue;
    registerDuel(profile);
    for (const { select } of players) select.add(new Option(profile.name, profile.id));
  }
}
if (location.protocol === 'http:') {
  const sync = () => void syncRoster().catch((error) => console.warn('Character Builder', error));
  window.addEventListener('focus', sync);
  sync();
}
