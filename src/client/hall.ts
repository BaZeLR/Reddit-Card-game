import './hall.css';
import type { Hall, Statistics } from '../shared/types/api';

const hall = document.createElement('dialog');
hall.id = 'hall';
hall.setAttribute('aria-labelledby', 'hall-title');
hall.innerHTML = `
  <header>
    <h2 id="hall-title">Hall of Fame</h2>
    <form method="dialog"><button autofocus aria-label="Close Hall of Fame">×</button></form>
  </header>
  <div class="hall-scroll">
    <p class="hall-message" role="status"></p>
    <button id="hall-retry" hidden>Try again</button>
    <div id="hall-content" hidden>
      <nav aria-label="Hall of Fame views">
        <button aria-controls="hall-top">Top 10</button>
        <button aria-controls="hall-personal">Achievements</button>
        <button aria-controls="hall-stats" hidden>Private stats</button>
      </nav>
      <section id="hall-top">
        <p>Win a full match to beat a table. Each table counts once.</p>
        <ol aria-label="Players ranked by tables beaten"></ol>
        <p class="hall-empty">The board is open. Beat a table and join to claim a spot.</p>
      </section>
      <section id="hall-personal">
        <p id="hall-score"></p>
        <ul class="hall-badges" aria-label="Milestones"></ul>
        <h3>Table checklist</h3>
        <ul class="hall-tables"></ul>
      </section>
      <section id="hall-stats" aria-live="polite" hidden></section>
      <footer>
        <p id="hall-privacy"></p>
        <button id="hall-listing" aria-describedby="hall-privacy"></button>
      </footer>
    </div>
  </div>`;
document.body.append(hall);

const content = hall.querySelector<HTMLElement>('#hall-content')!;
const message = hall.querySelector<HTMLElement>('.hall-message')!;
const retry = hall.querySelector<HTMLButtonElement>('#hall-retry')!;
const listing = hall.querySelector<HTMLButtonElement>('#hall-listing')!;
const views = Array.from(hall.querySelectorAll<HTMLButtonElement>('nav button'));
const statsButton = hall.querySelector<HTMLButtonElement>('[aria-controls="hall-stats"]')!;
const stats = hall.querySelector<HTMLElement>('#hall-stats')!;
let statsRequest: AbortController | undefined;

function clearStats() {
  statsRequest?.abort();
  statsRequest = undefined;
  stats.replaceChildren();
}

hall.onclose = () => {
  // A queued close event may arrive after a new request has already reopened the dialog.
  if (hall.open) return;
  clearStats();
  statsButton.hidden = true;
};

function selectView(id: string) {
  if (id === stats.id && (statsButton.hidden || statsButton.disabled || !hall.open)) return;
  for (const button of views) {
    const target = button.getAttribute('aria-controls')!;
    button.setAttribute('aria-pressed', String(target === id));
    hall.querySelector<HTMLElement>('#' + target)!.hidden = target !== id;
  }
  hall.querySelector('footer')!.hidden = !stats.hidden;
  if (stats.hidden) clearStats();
  else void requestStats();
}
for (const button of views) {
  button.onclick = () => selectView(button.getAttribute('aria-controls')!);
}

function metrics(list: HTMLElement, values: Record<string, number | string>) {
  for (const [label, value] of Object.entries(values)) {
    const group = document.createElement('div');
    const title = document.createElement('dt');
    const total = document.createElement('dd');
    title.textContent = label;
    total.textContent = value.toLocaleString('en');
    group.append(title, total);
    list.append(group);
  }
}

function renderStats(data: Statistics) {
  stats.innerHTML = `
    <div class="hall-scope"><strong></strong><button id="hall-refresh">Refresh</button></div>
    <p>Since the stats update · UTC days · You and guests excluded</p>
    <h3>Other signed-in players</h3>
    <dl id="hall-players"></dl>
    <p>Returning players have played on at least two UTC dates.</p>
    <h3>Matches</h3>
    <dl id="hall-matches"></dl>
    <p>Estimated active time per completed match <strong id="hall-time"></strong><br>
      Gaps over five minutes are excluded.</p>
    <h3>Popular tables by starts</h3>
    <ul id="hall-popular"></ul>`;
  stats.querySelector('strong')!.textContent = 'Owner only · r/' + data.community;
  stats.querySelector('button')!.onclick = requestStats;
  metrics(stats.querySelector('#hall-players')!, {
    Total: data.players,
    Today: data.today,
    'Last 7 days': data.week,
    Returning: data.returning,
  });
  const result = (count: number) => {
    if (!data.completed) return '0 (—)';
    const rate = (count / data.completed).toLocaleString('en', {
      style: 'percent',
      maximumFractionDigits: 1,
    });
    return count.toLocaleString('en') + ' (' + rate + ')';
  };
  metrics(stats.querySelector('#hall-matches')!, {
    Started: data.started,
    Completed: data.completed,
    Wins: result(data.wins),
    Losses: result(data.losses),
  });
  const seconds = Math.round(data.averageSeconds ?? 0);
  stats.querySelector('#hall-time')!.textContent =
    data.averageSeconds === null ? '—' : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const tables = stats.querySelector('#hall-popular')!;
  const { popular } = data;
  if (!popular.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No matches started yet.';
    tables.replaceWith(empty);
    return;
  }
  for (const table of popular) {
    const row = document.createElement('li');
    const starts = document.createElement('strong');
    starts.textContent = table.starts.toLocaleString('en');
    row.append(table.name, starts);
    row.style.setProperty('--share', (100 * table.starts) / popular[0]!.starts + '%');
    tables.append(row);
  }
}

async function requestStats() {
  if (!hall.open || statsButton.hidden || stats.hidden) return;
  clearStats();
  stats.textContent = 'Loading private stats…';
  statsRequest = new AbortController();
  const { signal } = statsRequest;
  try {
    const response = await fetch('/api/statistics', { cache: 'no-store', signal });
    if (!response.ok) throw new Error('Stats unavailable');
    const data: Statistics = await response.json();
    if (!signal.aborted && hall.open) renderStats(data);
  } catch {
    if (signal.aborted || !hall.open) return;
    stats.innerHTML =
      '<p>Couldn’t load private stats.</p><button id="hall-refresh">Try again</button>';
    stats.querySelector('button')!.onclick = requestStats;
  }
}

function stamp(title: string, earned: boolean) {
  const item = document.createElement('li');
  item.classList.toggle('earned', earned);
  item.textContent = (earned ? '✓ ' : '○ ') + title;
  return item;
}

function render({ leaders, tables, me, canViewStats }: Hall) {
  statsButton.hidden = canViewStats !== true || !hall.open;
  const board = hall.querySelector('ol')!;
  board.replaceChildren();
  for (const player of leaders) {
    const row = document.createElement('li');
    row.dataset.rank = String(player.rank);
    row.classList.toggle('mine', player.me);
    const rank = document.createElement('b');
    rank.textContent = String(player.rank);
    const name = document.createElement('span');
    name.textContent = 'u/' + player.name + (player.me ? ' (you)' : '');
    const score = document.createElement('strong');
    score.textContent = player.score + ' / ' + tables.length;
    row.append(rank, name, score);
    board.append(row);
  }
  hall.querySelector<HTMLElement>('.hall-empty')!.hidden = leaders.length > 0;

  const beaten = new Set(me?.beaten);
  hall.querySelector('#hall-score')!.textContent = me
    ? `You've beaten ${beaten.size} of ${tables.length} tables.`
    : 'Sign in to Reddit to track your own achievements.';
  hall
    .querySelector('.hall-badges')!
    .replaceChildren(
      stamp('First table', beaten.size >= 1),
      stamp('5 tables', beaten.size >= 5),
      stamp('10 tables', beaten.size >= 10),
      stamp('All tables', beaten.size === tables.length && tables.length > 0),
      stamp('Neumono', beaten.has('Neumono'))
    );
  hall
    .querySelector('.hall-tables')!
    .replaceChildren(...tables.map(({ id, name }) => stamp(name, beaten.has(id))));
  const privacy = hall.querySelector('#hall-privacy')!;
  listing.hidden = !me?.name && !me?.listed;
  if (me?.listed) {
    privacy.textContent =
      'Your Reddit name and score are public on this board. Leaving keeps your progress.';
  } else if (me?.name) {
    privacy.textContent = `Your progress is private. Joining shares u/${me.name} and your score with this community.`;
  } else {
    privacy.textContent = me
      ? 'Your progress is private.'
      : 'Sign in to Reddit to join this board.';
  }
  listing.textContent = me?.listed ? 'Leave board' : 'Join board';
  listing.onclick = () => void requestHall(!me?.listed);
}

// A retry reads the saved preference, even if a previous update lost its response.
async function requestHall(listed?: boolean) {
  if (hall.hasAttribute('aria-busy')) return;
  hall.setAttribute('aria-busy', 'true');
  retry.hidden = true;
  listing.disabled = true;
  statsButton.disabled = true;
  message.textContent = listed === undefined ? 'Loading the board…' : 'Saving…';
  try {
    const response = await fetch(
      '/api/hall',
      listed === undefined
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ listed }),
          }
    );
    if (!response.ok) throw new Error('Hall unavailable');
    render(await response.json());
    content.hidden = false;
    message.textContent = '';
  } catch {
    message.textContent =
      listed === undefined
        ? 'Couldn’t load the board.'
        : 'Couldn’t confirm the change. Reload the board to check.';
    retry.hidden = false;
    content.hidden = true;
  } finally {
    hall.removeAttribute('aria-busy');
    listing.disabled = false;
    statsButton.disabled = false;
  }
}
retry.onclick = () => void requestHall();

for (const [selector, id] of [
  ['.table-actions', 'open-hall'],
  ['.game-over-actions', 'game-over-hall'],
] as const) {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.className = 'hall-trigger';
  button.textContent = 'Hall of Fame';
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => {
    selectView(id === 'open-hall' ? 'hall-top' : 'hall-personal');
    content.hidden = true;
    hall.showModal();
    hall.querySelector('.hall-scroll')!.scrollTop = 0;
    void requestHall();
  };
  document.querySelector(selector)!.append(button);
}
