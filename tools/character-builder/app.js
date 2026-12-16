'use strict';

const byId = (id) => document.getElementById(id);
const editor = byId('editor');
const panels = editor.querySelectorAll('section');
const tabs = editor.querySelectorAll('nav button');
const eventSelector = byId('event');
const source = byId('source');
const copyHint = byId('copy').textContent;
const lists = { items: 'item', rules: 'rule', endings: 'transition' };
let sourceId = '';
let roster = [];
let paths;
let template;
const strategies = {
  cfr: ['Mixed play', 'Varies bets, calls and folds to keep you guessing.'],
  equity: ['Equity', 'Weighs the chance of winning against the price of a call.'],
  mirror: ['Mirror', 'Echoes the betting habits you show at the table.'],
  counter: ['Counter', 'Looks for ways to exploit your betting habits.'],
};
for (const select of [byId('strategy'), byId('alternateStrategy')]) {
  for (const [value, [title]] of Object.entries(strategies)) select.add(new Option(title, value));
}
const tableTalk = {
  shuffle: 'Shuffling cards',
  deal: 'Dealing cards',
  bet: 'Bet',
  raise: 'Raise',
  call: 'Call',
  stay: 'Check',
  fold: 'Fold',
  newCards: 'Draw cards',
  holdCards: 'Keep cards',
  reveal: 'Reveal hand',
  win: 'Win a hand',
  lose: 'Lose a hand',
  oppFold: 'Other player folds',
  triumph: 'Win the game',
  out: 'Farewell after the last item',
  pot: 'Pot carries over',
};
const reactions = {
  oppStrip: 'Other player removes an item',
  flirt: 'Flirt as you undress',
  mock: 'Mock your loss',
  aroused: 'Like what they see',
  physical: 'Notice your arousal',
  turnedOn: 'Admit their own arousal',
  tipsy: 'First drink',
  drunk: 'Later drinks',
  refuse: 'Decline or request a special order',
};
const dialogue = { ...tableTalk, ...reactions };
const originalLines = new Set([...Object.keys(tableTalk), 'oppStrip', 'tipsy']);
const hints = {
  pot: 'Reserved for a hand without a winner.',
  bet: '{0} amount · {1} currency',
  raise: '{0} amount · {1} currency',
  newCards: '{0} number of cards',
  reveal: '{0} hand with article · {1} hand only',
};
let variant = 0;
let dirty = false;

function notify(text, error = false) {
  const status = byId('status');
  status.textContent = text;
  status.classList.toggle('error', error);
  if (text) status.scrollIntoView({ block: 'nearest' });
}

function showSection(id) {
  for (const panel of panels) panel.hidden = panel.id !== id;
  for (const tab of tabs) {
    if (tab.getAttribute('aria-controls') === id) tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
  }
}

function buildDialogue(container, group) {
  let pair;
  for (const [index, [key, title]] of Object.entries(group).entries()) {
    if (index % 2 === 0) {
      pair = document.createElement('div');
      pair.className = 'pair';
      container.append(pair);
    }
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('textarea');
    input.rows = 2;
    input.name = key;
    input.dataset.preview = key;
    label.append(input);
    if (hints[key]) {
      const hint = document.createElement('small');
      hint.textContent = hints[key];
      label.append(hint);
    }
    pair.append(label);
  }
}

function appendRow(list, values) {
  const row = byId(lists[list.id]).content.firstElementChild.cloneNode(true);
  row.prepend(byId('controls').content.cloneNode(true));
  for (const field of row.querySelectorAll('[name]')) {
    if (values[field.name] != null) field.value = values[field.name];
  }
  list.append(row);
  return row;
}

function updateRows() {
  const active = eventSelector.value;
  eventSelector.replaceChildren(new Option('First hand', 'intro'));
  for (const [key, label] of Object.entries(dialogue)) eventSelector.add(new Option(label, key));
  for (const id of Object.keys(lists)) {
    const rows = byId(id).children;
    Array.from(rows).forEach((row, index) => {
      const title = { items: 'Item ', rules: 'Scenario ', endings: 'Ending ' }[id] + (index + 1);
      row.setAttribute('aria-label', title);
      row.querySelector('strong').textContent = title;
      row.querySelector('[data-move="-1"]').disabled = index === 0;
      row.querySelector('[data-move="1"]').disabled = index === rows.length - 1;
      row.querySelector('[data-remove]').disabled = id === 'items' && rows.length === 1;
      const key = id + index;
      row.elements.line.dataset.preview = key;
      eventSelector.add(new Option(title, key));
    });
  }
  eventSelector.value = active;
  if (!eventSelector.value) eventSelector.value = 'intro';
  variant = 0;
  for (const slot of editor.querySelectorAll('.asset')) {
    if (slot.querySelector('button')) continue;
    const field = slot.querySelector('input');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Preview';
    button.onclick = () => showMedia(field);
    slot.append(button);
  }
}

function render(data, original = '') {
  sourceId = source.value = original;
  byId('copy').textContent = original
    ? 'Working on a copy. Change the ID and display name to create a new character. Previews use the original folder. Copy media files to the new folder separately.'
    : copyHint;
  for (const field of byId('profile').querySelectorAll('[name]')) {
    field.value = data[field.name] ?? template[field.name];
    field.setCustomValidity('');
  }
  const lines = { ...template.dialogue, ...data.dialogue };
  for (const key of Object.keys(dialogue)) editor.elements[key].value = lines[key].join('\n');
  byId('items').replaceChildren();
  byId('rules').replaceChildren();
  byId('endings').replaceChildren();
  for (const item of data.wardrobe) appendRow(byId('items'), item);
  for (const rule of data.scenarios) appendRow(byId('rules'), rule);
  for (const step of data.ending ?? []) appendRow(byId('endings'), step);
  updateRows();
  const firstLine = Object.keys(dialogue).find((key) => lines[key].length);
  eventSelector.value = !data.intro && firstLine ? firstLine : 'intro';
  showSection('profile');
  updatePreview();
  dirty = false;
}

function alternatives(field) {
  return field.value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function fields(container) {
  const entries = Array.from(container.querySelectorAll('[name]'), (field) => [
    field.name,
    ['range', 'number'].includes(field.type) ? Number(field.value) : field.value.trim(),
  ]);
  return Object.fromEntries(entries);
}

function readDraft() {
  return {
    ...fields(byId('profile')),
    wardrobe: Array.from(byId('items').children, fields),
    dialogue: Object.fromEntries(
      Object.keys(dialogue).map((key) => [key, alternatives(editor.elements[key])])
    ),
    scenarios: Array.from(byId('rules').children, fields),
    ending: Array.from(byId('endings').children, fields),
  };
}

function previewLine() {
  const key = eventSelector.value;
  const input = editor.querySelector('[data-preview="' + key + '"]');
  const choices = Object.hasOwn(dialogue, key) ? alternatives(input) : [input.value.trim()];
  const line = choices.length ? choices[variant % choices.length] : '';
  const currency = editor.elements.currency.value.trim() || '$';
  const item = [100, currency];
  const sample = {
    oppStrip: item,
    flirt: item,
    mock: item,
    aroused: item,
    physical: item,
    turnedOn: item,
    bet: [25, currency],
    raise: [50, currency],
    newCards: [3],
    reveal: ['a flush', 'flush'],
  };
  const speech = byId('speech');
  speech.textContent = line
    ? line.replace(/\{(\d+)\}/g, (match, n) => sample[key]?.[n] ?? match)
    : 'Write a line to preview it here.';
  speech.classList.toggle('empty', !line);
  byId('variant').hidden = choices.length < 2;
}

function updatePreview() {
  const { id, name, brashness, bluff, currency, strategy, alternateStrategy, switchRate } = fields(
    byId('profile')
  );
  const style = brashness > 0 ? 'Bold' : brashness < 0 ? 'Cautious' : 'Balanced';
  const rating = brashness > 0 ? '+' + brashness : String(brashness);
  byId('display').textContent = name || 'Unnamed opponent';
  byId('monogram').textContent = name
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => [...word][0])
        .join('')
        .toUpperCase()
    : '♠';
  byId('personality').textContent =
    style + ' · ' + rating + ' · ' + editor.elements.skill.selectedOptions[0].text;
  byId('rating').value = rating;
  byId('bluff-rating').value = bluff > 0 ? '+' + bluff : String(bluff);
  const [primary, primaryHint] = strategies[strategy];
  const [alternate, alternateHint] = strategies[alternateStrategy];
  byId('strategy-hint').textContent = primaryHint;
  byId('alternate-hint').textContent = alternateHint;
  byId('switch-rate-value').value = switchRate + '%';
  byId('switchRate').setAttribute('aria-valuetext', switchRate + '%');
  byId('strategy-summary').textContent =
    switchRate === 0 || switchRate === 100 || strategy === alternateStrategy
      ? (switchRate === 100 ? alternate : primary) + ' every hand'
      : primary + ' ' + (100 - switchRate) + '% · ' + alternate + ' ' + switchRate + '%';
  const validId = /^[A-Z][A-Za-z0-9]{0,39}$/.test(id);
  const targetId = validId ? id : '{ID}';
  const folder = paths.media.replace('{ID}', targetId);
  if (byId('folder').textContent !== folder) {
    byId('folder').textContent = folder;
    byId('profilePath').textContent = paths.profile.replace('{ID}', targetId);
    byId('copyStatus').textContent = '';
    for (const button of editor.querySelectorAll('[data-copy]')) button.disabled = !validId;
  }
  const items = Array.from(byId('items').children);
  const total = items.reduce((sum, row) => sum + Number(row.elements.value.value), 0);
  byId('count').textContent = items.length;
  byId('credit').textContent = (currency || '$') + total.toLocaleString('en-US');
  byId('ruleCount').textContent = byId('rules').children.length;
  for (const slot of editor.querySelectorAll('.asset')) {
    slot.querySelector('button').hidden = !sourceId || !slot.querySelector('input').value.trim();
  }
  previewLine();
}

function editList(button) {
  const row = button.closest('fieldset');
  const list = row ? row.parentElement : byId(button.dataset.add);
  let focus;
  if (!row) {
    const added = appendRow(list, list.id === 'items' ? { value: 100 } : {});
    focus = added.querySelector('[name]');
  } else if (button.hasAttribute('data-remove')) {
    const adjacent = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    focus =
      adjacent?.querySelector('[name]') || editor.querySelector('[data-add="' + list.id + '"]');
  } else {
    if (button.dataset.move === '-1') list.insertBefore(row, row.previousElementSibling);
    else list.insertBefore(row.nextElementSibling, row);
    focus = row.querySelector('[name]');
  }
  dirty = true;
  updateRows();
  focus.focus();
  updatePreview();
}

function checkDraft(data) {
  const strings = (obj, keys) => keys.every((key) => typeof obj?.[key] === 'string');
  const ruleOptions = byId('rule').content.querySelectorAll('select');
  const valid =
    strings(data, ['id', 'name', 'portrait', 'openingMedia', 'intro']) &&
    typeof (data.currency ?? '$') === 'string' &&
    Number.isInteger(data.brashness) &&
    Math.abs(data.brashness) <= 5 &&
    Array.from(byId('profile').querySelectorAll('select')).every(
      (select) =>
        data[select.name] === undefined ||
        Array.from(select.options).some((option) => option.value === data[select.name])
    ) &&
    (data.bluff === undefined || (Number.isInteger(data.bluff) && Math.abs(data.bluff) <= 2)) &&
    (data.switchRate === undefined ||
      (Number.isInteger(data.switchRate) && data.switchRate >= 0 && data.switchRate <= 100)) &&
    Array.isArray(data.wardrobe) &&
    data.wardrobe.length &&
    data.wardrobe.every(
      (item) => strings(item, ['item', 'line', 'media']) && Number.isFinite(item.value)
    ) &&
    (data.ending === undefined ||
      (Array.isArray(data.ending) &&
        data.ending.every((step) => strings(step, ['line', 'media'])))) &&
    Object.keys(dialogue).every(
      (key) =>
        (!originalLines.has(key) && data.dialogue?.[key] === undefined) ||
        (Array.isArray(data.dialogue?.[key]) &&
          data.dialogue[key].every((line) => typeof line === 'string'))
    ) &&
    Array.isArray(data.scenarios) &&
    data.scenarios.every(
      (rule) =>
        strings(rule, ['line']) &&
        typeof (rule.media ?? '') === 'string' &&
        typeof (rule.speaker ?? '') === 'string' &&
        Array.from(ruleOptions).every((select) =>
          Array.from(select.options).some((option) => option.value === rule[select.name])
        )
    );
  if (!valid) throw new Error('Choose a JSON draft saved by this character builder.');
}

function validate() {
  const reserved = new Set(
    roster.flatMap(({ id, name }) => [id.toLowerCase(), name.toLowerCase()])
  );
  const items = new Set();
  for (const field of editor.querySelectorAll('[name]')) {
    const value = field.value.trim().toLowerCase();
    field.setCustomValidity('');
    if (field.required && !value) field.setCustomValidity('Please fill in this field.');
    if (['id', 'name'].includes(field.name) && reserved.has(value)) {
      field.setCustomValidity(
        'This belongs to an existing character. Choose a new ID and display name.'
      );
    }
    if (field.name === 'item') {
      if (items.has(value)) field.setCustomValidity('Use a different name for each item.');
      items.add(value);
    }
    if (!field.checkValidity()) {
      showSection(field.closest('section').id);
      field.focus();
      field.reportValidity();
      return false;
    }
  }
  return true;
}

for (const tab of tabs)
  tab.onclick = () => {
    showSection(tab.getAttribute('aria-controls'));
    if (editor.getBoundingClientRect().top < 0) editor.scrollIntoView();
  };
editor.onsubmit = (event) => event.preventDefault();
editor.oninput = (event) => {
  dirty = true;
  event.target.setCustomValidity('');
  notify('');
  if (event.target.dataset.preview) eventSelector.value = event.target.dataset.preview;
  variant = 0;
  updatePreview();
};
editor.addEventListener('focusin', (event) => {
  const field = event.target.closest('fieldset')?.elements.line || event.target;
  if (field.dataset.preview) {
    eventSelector.value = field.dataset.preview;
    variant = 0;
    previewLine();
  }
});
editor.onclick = (event) => {
  const button = event.target.closest('[data-add],[data-remove],[data-move]');
  if (button) editList(button);
};
eventSelector.onchange = () => {
  variant = 0;
  previewLine();
};
byId('variant').onclick = () => {
  variant++;
  previewLine();
};

for (const button of editor.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const path = byId(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(path.textContent);
      byId('copyStatus').textContent =
        path.id === 'folder' ? 'Art folder path copied.' : 'Profile path copied.';
    } catch {
      window.getSelection()?.selectAllChildren(path);
      byId('copyStatus').textContent = 'Path selected. Use your device’s Copy command.';
    }
  };
}

function showMedia(field) {
  const file = field.value.trim();
  const view = byId('assetView');
  const parts = file.split('/');
  byId('filename').textContent = file;
  byId('caption').textContent =
    field.closest('fieldset')?.elements.line.value ||
    (field.name === 'openingMedia' ? editor.elements.intro.value : '');
  byId('preview').showModal();
  if (
    !/^[A-Z][A-Za-z0-9]{0,39}$/.test(sourceId) ||
    parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\')) ||
    !/\.(png|jpe?g|webp|avif|gif|mp4)$/i.test(file)
  ) {
    view.textContent = 'Choose an image or MP4 inside the character’s media folder.';
    return;
  }
  const video = /\.mp4$/i.test(file);
  const asset = document.createElement(video ? 'video' : 'img');
  if (video) {
    asset.controls = true;
    asset.preload = 'metadata';
    asset.playsInline = true;
  } else {
    asset.alt = file;
  }
  asset.onerror = () => {
    if (view.contains(asset)) view.textContent = 'The file is missing or cannot be displayed.';
  };
  view.replaceChildren(asset);
  asset.src = 'media/' + sourceId + '/' + parts.map(encodeURIComponent).join('/');
}

byId('closePreview').onclick = () => byId('preview').close();
byId('preview').onclose = () => {
  byId('assetView').querySelector('video')?.pause();
  byId('assetView').replaceChildren();
};

source.onchange = async () => {
  const id = source.value;
  source.disabled = true;
  try {
    const response = await fetch(id ? 'characters/' + encodeURIComponent(id) : 'template');
    if (!response.ok)
      throw new Error('Could not open that character. Your current draft is unchanged.');
    const data = await response.json();
    checkDraft(data);
    if (dirty && !confirm('Discard unsaved changes and open another draft?')) return;
    render(data, id);
    notify('');
  } catch (error) {
    notify(error.message, true);
  } finally {
    source.value = sourceId;
    source.disabled = false;
  }
};

window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});

byId('download').onclick = () => {
  const data = readDraft();
  const anchor = document.createElement('a');
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  anchor.href = URL.createObjectURL(blob);
  anchor.download = (/^[A-Z][A-Za-z0-9]{0,39}$/.test(data.id) ? data.id : 'character') + '.json';
  anchor.click();
  dirty = false;
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
};

byId('import').onclick = () => byId('file').click();
byId('file').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    const data = JSON.parse(await file.text());
    checkDraft(data);
    if (dirty && !confirm('Replace the current draft with this file?')) return;
    render(data);
    notify(
      'Imported ' +
        file.name +
        '. Choose an unused ID and display name before creating the character.'
    );
  } catch (error) {
    notify(error.message, true);
  }
};

byId('create').onclick = async () => {
  if (!validate()) return;
  const data = readDraft();
  const button = byId('create');
  button.disabled = true;
  try {
    const response = await fetch('characters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not create this character.');
    dirty = false;
    roster.push({ id: data.id, name: data.name });
    source.add(new Option(data.name, data.id));
    notify(result.message);
    try {
      localStorage.setItem('poker-created-character', data.id);
    } catch {
      // Storage can be unavailable even after the profile was successfully saved.
    }
  } catch (error) {
    notify(error.message, true);
  } finally {
    button.disabled = false;
  }
};

async function init() {
  try {
    if (location.pathname === '/') {
      byId('afterCreate').textContent = 'Restart the local game server to see your new opponent.';
    }
    const [response, locations] = await Promise.all([fetch('template'), fetch('paths')]);
    if (!response.ok) throw new Error('Could not load the template. Reload to try again.');
    if (!locations.ok) throw new Error('Could not load the character paths. Reload to try again.');
    paths = await locations.json();
    if (paths.standalone) {
      byId('artHint').textContent =
        'After creating the character, copy the Art folder path below and paste it into File Explorer.';
    }
    template = await response.json();
    checkDraft(template);
    buildDialogue(byId('lines'), tableTalk);
    buildDialogue(byId('reactions'), reactions);
    render(template);
    document.querySelector('main').hidden = false;
    for (const button of document.querySelectorAll('header button')) button.disabled = false;
    notify('');
    const list = await fetch('characters');
    if (!list.ok)
      throw new Error('Could not load the character list. You can still create a draft.');
    roster = await list.json();
    for (const entry of roster) source.add(new Option(entry.name, entry.id));
    source.disabled = false;
  } catch (error) {
    notify(error.message, true);
  }
}
init();
