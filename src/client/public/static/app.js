const sections = {
  ageGate: document.getElementById("age-gate"),
  opponentSelect: document.getElementById("opponent-select"),
  game: document.getElementById("game-area"),
};
const statusChip = document.getElementById("status-chip");
const opponentGrid = document.getElementById("opponent-grid");
const opponentPages = document.getElementById("opponent-pages");
const previousPage = document.getElementById("previous-page");
const nextPage = document.getElementById("next-page");
const tablePage = document.getElementById("table-page");
const tableChoice = document.getElementById("table-choice");
const choicePrompt = tableChoice.textContent;
const tablesPerPage = 9;
const cardBack = "/cards/backred.png";
let currentPage = 0;
const startButton = document.getElementById("start-game");
const playerNameInput = document.getElementById("player-name-input");
const ageYesButton = document.getElementById("age-yes");
const ageNoButton = document.getElementById("age-no");
const ageExitModal = document.getElementById("age-exit-modal");
const betInput = document.getElementById("bet-amount");
const betButton = document.querySelector('button[data-action="bet"]');
const hands = document.querySelector("#table .hands");
const walletBar = document.querySelector(".wallet-bar");
const resultHands = document.getElementById("result-hands");
const drinkRecipient = document.getElementById("drink-recipient");
const drinkTarget = document.getElementById("drink-target");
const drinkButton = document.querySelector('[data-action="drink"]');
const castLabel = document.getElementById("table-cast");
const drawDoneButton = document.getElementById("draw-done");
const drawButton = document.querySelector('button[data-mode="change_cards"]');
const switchOpponentButton = document.getElementById("switch-opponent");
const mediaWindow = document.getElementById("media-window");
const bannerEl = document.getElementById("table-banner");
const messageLine = document.getElementById("message-line");
const betAlert = document.getElementById("bet-alert");
const betAlertMessage = betAlert ? betAlert.querySelector(".bet-alert__message") : null;
const showdownModal = document.getElementById("showdown-modal");
const showdownWinnerLine = document.getElementById("showdown-winner-line");
const showdownReasonLine = document.getElementById("showdown-reason-line");
const showdownProceed = document.getElementById("showdown-proceed");
const gameOverModal = document.getElementById("game-over-modal");
const gameOverWinner = document.getElementById("game-over-winner");
const gameOverNew = document.getElementById("game-over-new");
const gameOverQuit = document.getElementById("game-over-quit");
const handModal = document.getElementById("hand-modal");
const handModalTitle = document.getElementById("hand-modal-title");
const handModalMessage = document.getElementById("hand-modal-message");
const handModalCards = document.getElementById("hand-modal-cards");
const handModalProceed = document.getElementById("hand-modal-proceed");
const handModalDone = document.getElementById("hand-modal-done");
const rulesButton = document.getElementById("rules-button");
const mobileActionsButton = document.getElementById("mobile-actions-button");
const rulesModal = document.getElementById("rules-modal");
const rulesClose = document.getElementById("rules-close");
const settingsButton = document.getElementById("settings-button");
const settingsPanel = document.getElementById("settings-panel");
const soundToggle = document.getElementById("sound-toggle");
const tablePace = document.getElementById("table-pace");
const settingsSave = document.getElementById("settings-save");
const settingsLoad = document.getElementById("settings-load");
const settingsQuit = document.getElementById("settings-quit");
const settingsInventory = document.getElementById("settings-inventory");
const inventoryModal = document.getElementById("inventory-modal");
const inventorySeat = document.getElementById("inventory-seat");
const inventoryLine = document.getElementById("inventory-line");
const inventoryItems = document.getElementById("inventory-items");
const inventoryClose = document.getElementById("inventory-close");
const controlsScrim = document.getElementById("controls-scrim");
let betAlertTimer = null;

let selectedOpponent = null;
let gameId = null;
let focusSeat = 1;
let mediaSteps = [];
let seatViews = [];
let actionPending = false;
let currentState = null;
let lastStage = null;
let autoAdvancePending = false;
let drawSelectionEnabled = false;
let playerDrawnThisPhase = false;
let selectedCardIndices = new Set();
let messageCursor = 0;
let messagePlaybackQueue = [];
let messagePlaybackTimer = null;
let messagePlaybackActive = false;
let displayedMedia = null;
let anteVisualActive = false;
let anteVisualRemaining = 0;
let anteVisualPot = null;
let anteVisualMoney = null;
let handModalMode = null;
let audioEnabled = false;
let soundEnabled = true;
let stripSfxIndex = 0;
let dealInProgress = false;
let pendingDealAnimation = false;


document.addEventListener(
  "pointerdown",
  () => {
    audioEnabled = true;
  },
  { once: true }
);

const SFX = {
  shuffle: "assets/SFX/shuffle/riffle-card-shuffle-104313.mp3",
  deal: "assets/SFX/shuffle/playing-cards-being-delt-29099.mp3",
  flip: "assets/SFX/shuffle/flipcard-91468.mp3",
  money: "assets/SFX/money/handfull-of-poker-chips-95810.mp3",
  win: "assets/SFX/winning-82808.mp3",
  strip: [
    "assets/SFX/strip/throwing-clothes-on-the-floor-2-48133.mp3",
    "assets/SFX/strip/impact-clothes-308657.mp3",
    "assets/SFX/strip/clothing-impact-42290.mp3",
  ],
};

const NEW_ROUND_VIDEOS = [
  "assets/newRoundVids/next_round.mp4",
  "assets/newRoundVids/next_round_1.mp4",
  "assets/newRoundVids/next_round_3.mp4",
  "assets/newRoundVids/next_round_4.mp4",
  "assets/newRoundVids/next_round_5.mp4",
  "assets/newRoundVids/next_round_6.mp4",
  "assets/newRoundVids/next_round_7.mp4",
];

let newRoundVideoEl = null;
let stopRoundVideo = null;
let previousRoundVideo = null;
let opponentVideoEl = null;

function resolveMediaSrc(mediaSrc) {
  if (!mediaSrc) return null;
  if (
    mediaSrc.startsWith("http://") ||
    mediaSrc.startsWith("https://") ||
    mediaSrc.startsWith("data:") ||
    mediaSrc.startsWith("blob:")
  ) {
    return mediaSrc;
  }
  return mediaSrc.startsWith("/") ? mediaSrc : `/${mediaSrc}`;
}

function ensureOpponentVideoEl() {
  if (!mediaWindow) return null;
  if (opponentVideoEl) return opponentVideoEl;
  const video = document.createElement("video");
  video.className = "opponent-media-video";
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "true");
  video.preload = "auto";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  mediaWindow.appendChild(video);
  opponentVideoEl = video;
  return video;
}

// Keep each duel illustration between the hands, including in restored games.
const sceneArt = new Image();
sceneArt.onload = () => {
  sections.game.classList.toggle("duel-art", !selectedOpponent?.seats);
  sections.game.style.setProperty("--art-ratio", sceneArt.naturalHeight / sceneArt.naturalWidth);
};

// Decoding ahead is optional. A cache miss or a failed download must never hold up a deal.
const tableArt = [];
const upcomingArt = new Map();

function prepareImage(src) {
  const image = new Image();
  image.fetchPriority = "low";
  image.decoding = "async";
  image.src = src;
  return image;
}

function prepareTable() {
  if (tableArt.length || navigator.connection?.saveData) return;
  // Always warm the same deck, independent of the cards dealt to any player.
  const paths = [cardBack, "/assets/table only.png", "/assets/rpg_message_bg.jpg"];
  for (const suit of ["clubs", "diamonds", "hearts", "spades"]) {
    for (let value = 2; value <= 14; value++) paths.push(cardImagePath({ suit, value }));
  }
  // Limit concurrent requests so portraits and game actions can take priority.
  async function loadImages() {
    while (paths.length) {
      const image = prepareImage(paths.shift());
      tableArt.push(image);
      await image.decode().catch(() => {});
    }
  }
  for (let i = 0; i < 4; i++) loadImages();
}

function prepareNextArt(profile, step) {
  if (!profile || navigator.connection?.saveData) return;
  const next = resolveMediaSrc(profile.media?.[step + 1]);
  if (!next || next === profile.media[step] || !next.match(/\.(png|jpe?g|webp|avif|gif)$/i)) {
    upcomingArt.delete(profile.name);
    return;
  }
  if (upcomingArt.get(profile.name)?.getAttribute("src") === next) return;
  const image = prepareImage(next);
  upcomingArt.set(profile.name, image);
  image.decode().catch(() => {});
}

function setMediaWindowMedia(mediaSrc, portrait = cardBack) {
  if (!mediaWindow) return;
  const resolved = resolveMediaSrc(mediaSrc);
  const isVideo = resolved?.toLowerCase().endsWith(".mp4");
  function useFallback() {
    if (this.getAttribute("src") !== resolved) return;
    const fallback = resolveMediaSrc(portrait);
    if (fallback && fallback !== resolved) setMediaWindowMedia(fallback);
    else setMediaWindowMedia(resolved === cardBack ? null : cardBack);
  }
  if (!resolved || isVideo) {
    sceneArt.removeAttribute("src");
    sections.game.classList.remove("duel-art");
  }
  if (!resolved) {
    mediaWindow.style.backgroundImage = "none";
    if (opponentVideoEl) {
      opponentVideoEl.pause();
      opponentVideoEl.removeAttribute("src");
      opponentVideoEl.load();
    }
    return;
  }
  if (isVideo) {
    const video = ensureOpponentVideoEl();
    if (video) {
      mediaWindow.style.backgroundImage = "none";
      if (video.getAttribute("src") !== resolved) {
        video.onerror = useFallback;
        video.src = resolved;
        video.currentTime = 0;
      }
      const promise = video.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {});
      }
    }
  } else {
    if (opponentVideoEl) {
      opponentVideoEl.pause();
      opponentVideoEl.removeAttribute("src");
      opponentVideoEl.load();
    }
    if (sceneArt.getAttribute("src") !== resolved) {
      sceneArt.onerror = useFallback;
      sceneArt.src = resolved;
    }
    mediaWindow.style.backgroundImage = `url('${resolved}')`;
  }
}

const activeSounds = new Set();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  for (const sound of activeSounds) sound.pause();
  activeSounds.clear();
});

function playSfx(path, { volume = 0.6, rate = 1 } = {}) {
  if (!audioEnabled || !soundEnabled || !path || document.hidden) return;
  const audio = new Audio(path);
  audio.volume = volume;
  audio.playbackRate = rate;
  activeSounds.add(audio);
  const release = () => activeSounds.delete(audio);
  audio.onended = audio.onerror = release;
  audio.play().catch(release);
}

function playMoney(count) {
  if (!audioEnabled || !soundEnabled) return;
  const pulses = Math.max(1, count);
  for (let i = 0; i < pulses; i += 1) {
    setTimeout(() => playSfx(SFX.money, { volume: 0.55 }), i * 120);
  }
}

function playStrip() {
  const list = SFX.strip || [];
  if (!list.length) return;
  const path = list[stripSfxIndex % list.length];
  stripSfxIndex += 1;
  playSfx(path, { volume: 0.7 });
}

function ensureNewRoundVideoEl() {
  if (!mediaWindow) return null;
  if (newRoundVideoEl) return newRoundVideoEl;
  const video = document.createElement("video");
  video.className = "new-round-video";
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "true");
  video.preload = "auto";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  mediaWindow.appendChild(video);
  newRoundVideoEl = video;
  return video;
}

function pickNewRoundVideo() {
  const choices = NEW_ROUND_VIDEOS.filter((src) => src !== previousRoundVideo);
  previousRoundVideo = choices[Math.floor(Math.random() * choices.length)] || NEW_ROUND_VIDEOS[0];
  return previousRoundVideo;
}

function prepareRoundVideo() {
  if (!mediaWindow || stopRoundVideo || navigator.connection?.saveData) return;
  const video = ensureNewRoundVideoEl();
  if (!video.hasAttribute("src")) video.src = pickNewRoundVideo();
}

function playNewRoundVideo() {
  if (!mediaWindow || !NEW_ROUND_VIDEOS.length || stopRoundVideo) {
    return Promise.resolve(false);
  }
  const video = ensureNewRoundVideoEl();
  if (!video.hasAttribute("src") || video.error) video.src = pickNewRoundVideo();
  video.classList.add("is-visible");
  return new Promise((resolve) => {
    const finish = (played = false) => {
      if (stopRoundVideo !== finish) return;
      stopRoundVideo = null;
      clearTimeout(maxTimer);
      video.onended = video.onerror = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.classList.remove("is-visible");
      resolve(played);
    };
    stopRoundVideo = finish;
    const maxTimer = setTimeout(finish, 8000);
    video.onended = () => finish(true);
    video.onerror = () => finish();
    video.play().catch(() => finish());
  });
}

function isBigBet(amount, state) {
  if (!Number.isFinite(amount)) return false;
  const maxBet = Number.isFinite(state?.maxBet) ? Number(state.maxBet) : null;
  const betCap = Number.isFinite(state?.betCap) ? Number(state.betCap) : null;
  const threshold = Math.max(maxBet || 0, betCap || 0, 100);
  return amount >= threshold;
}

function anteTag(tags, prefix) {
  const tag = tags.find((value) => value.startsWith(prefix));
  return tag ? Number(tag.slice(prefix.length)) : null;
}

function setupAnteVisual(state, messages) {
  const antes = messages.filter((msg) => msg.tags?.includes("ante"));
  if (!antes.length) return;
  // The response may also contain conversions and bets made after the ante.
  anteVisualActive = true;
  anteVisualRemaining = antes.length;
  anteVisualPot = 0;
  anteVisualMoney = state.characters.map((seat) => seat.money);
  for (const { tags } of antes) {
    const seat = anteTag(tags, "ante_");
    if (seat === null) continue;
    const amount = anteTag(tags, "pot_") ?? state.ante;
    anteVisualMoney[seat] = anteTag(tags, "cashBefore_") ?? anteVisualMoney[seat] + amount;
  }
}

function applyAnteVisualStep(msg, state) {
  if (!anteVisualActive || !msg.tags?.includes("ante")) return;
  const seat = anteTag(msg.tags, "ante_");
  const amount = anteTag(msg.tags, "pot_") ?? state.ante;
  if (seat !== null) {
    anteVisualMoney[seat] = anteTag(msg.tags, "cashAfter_") ?? anteVisualMoney[seat] - amount;
  }
  anteVisualPot += amount;
  anteVisualRemaining -= 1;
  document.getElementById("pot").textContent = anteVisualPot;
  renderSeats(state);
}

function playSfxForMessage(msg, state) {
  if (!msg) return;
  const text = msg.text || "";
  const tags = Array.isArray(msg.tags) ? msg.tags : [];

  if (tags.includes("shuffle")) {
    playSfx(SFX.shuffle, { volume: 0.65 });
    return;
  }
  if (tags.includes("deal")) {
    playSfx(SFX.deal, { volume: 0.65, rate: 3 });
    return;
  }
  if (tags.includes("ante")) {
    playMoney(2);
    return;
  }
  if (tags.includes("reveal")) {
    playSfx(SFX.flip, { volume: 0.6 });
    return;
  }
  if (tags.includes("new_cards")) {
    playSfx(SFX.flip, { volume: 0.6 });
    return;
  }
  if (tags.includes("strip")) {
    playStrip();
    return;
  }
  if (tags.includes("win") && text.includes("wins the pot")) {
    playSfx(SFX.win, { volume: 0.7 });
    return;
  }
  if (tags.includes("fold") && text.includes("folds")) {
    playSfx(SFX.flip, { volume: 0.6 });
    return;
  }
  const potDelta = tags.find((tag) => tag.startsWith("pot_"));
  if (potDelta) {
    const amount = Number(potDelta.slice(4));
    playMoney(isBigBet(amount, state) ? 5 : 3);
    return;
  }
  if (tags.includes("drink")) {
    playMoney(2);
  }
}

const isReddit = document.documentElement.dataset.platform === "reddit";
const API_BASE = isReddit ? "/api" : "";

async function api(path, options = {}) {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!resp.ok) {
    const detail = await resp.text();
    throw new Error(`API ${resp.status}: ${detail}`);
  }
  return resp.json();
}

function setStatus(text) {
  statusChip.textContent = text;
}

function showSection(sectionName) {
  Object.entries(sections).forEach(([key, el]) => {
    el.classList.toggle("hidden", key !== sectionName);
  });
  if (sectionName !== "game") {
    setControlsOpen(false);
    if (settingsPanel) {
      settingsPanel.classList.add("hidden");
    }
  }
}

function isMobileLayout() {
  return window.matchMedia("(max-width: 720px)").matches;
}

function setControlsOpen(open) {
  document.body.classList.toggle("controls-open", open);
  mobileActionsButton.setAttribute("aria-expanded", String(open));
  if (controlsScrim) {
    controlsScrim.classList.toggle("hidden", !open);
  }
}

function updateSoundToggle() {
  if (!soundToggle) return;
  const label = soundToggle.querySelector(".sound-label");
  if (label) {
    label.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
  } else {
    soundToggle.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
  }
  soundToggle.classList.toggle("is-off", !soundEnabled);
}

function toggleSettingsPanel(force) {
  if (!settingsPanel) return;
  const shouldOpen =
    typeof force === "boolean" ? force : settingsPanel.classList.contains("hidden");
  settingsPanel.classList.toggle("hidden", !shouldOpen);
}

function closeInventoryModal() {
  inventoryModal.classList.add("hidden");
  settingsButton.focus();
}

function openInventoryModal() {
  if (!currentState?.characters.length) return;
  inventorySeat.replaceChildren(...currentState.characters.map((seat, i) => new Option(seat.name, String(i))));
  inventorySeat.value = "0";
  renderInventory();
  inventoryModal.classList.remove("hidden");
  inventorySeat.focus();
}

function renderInventory() {
  const seat = currentState.characters[Number(inventorySeat.value)];
  document.getElementById("inventory-cash").textContent = seat.money;
  document.getElementById("inventory-worn").textContent = seat.bettingFunds - seat.money;
  document.getElementById("inventory-funds").textContent = seat.bettingFunds;
  const worn = seat.wardrobeItems.length - seat.onTry;
  inventoryLine.textContent = `${worn} of ${seat.wardrobeItems.length} items worn · ${currentState.currency}`;
  inventoryItems.replaceChildren();
  seat.wardrobeItems.forEach((item, index) => {
    const removed = index < seat.onTry;
    const row = document.createElement("li");
    row.className = "inventory-item";
    row.dataset.status = removed ? "removed" : "worn";
    const name = document.createElement("span");
    name.textContent = item;
    const status = document.createElement("span");
    status.textContent = removed ? "Removed" : "Worn";
    const price = document.createElement("strong");
    price.textContent = seat.wardrobePrices[index];
    row.append(name, status, price);
    inventoryItems.append(row);
  });
  inventoryItems.scrollTop = 0;
}

function openRulesModal() {
  if (rulesModal) {
    rulesModal.classList.remove("hidden");
  }
}

function closeRulesModal() {
  if (rulesModal) {
    rulesModal.classList.add("hidden");
  }
}

function showTablePage(page) {
  const cards = Array.from(opponentGrid.children);
  const pages = Math.ceil(cards.length / tablesPerPage);
  currentPage = page;
  cards.forEach((card, i) => {
    const visible = Math.floor(i / tablesPerPage) === page;
    card.classList.toggle("hidden", !visible);
    if (visible) {
      const portrait = card.querySelector("img:not([src])");
      if (portrait) portrait.src = portrait.dataset.src;
    }
  });
  opponentPages.classList.toggle("hidden", pages <= 1);
  previousPage.disabled = page === 0;
  nextPage.disabled = page === pages - 1;
  tablePage.textContent = "Page " + (page + 1) + " of " + pages;
}

previousPage.addEventListener("click", () => showTablePage(currentPage - 1));
nextPage.addEventListener("click", () => showTablePage(currentPage + 1));

function renderOpponents(list) {
  opponentGrid.replaceChildren();
  playerNameInput.closest("label").classList.remove("hidden");
  castLabel.classList.add("hidden");
  list.forEach((opp) => {
    const display = opp.displayName || opp.name;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "opponent-card";
    card.dataset.name = opp.name;
    card.dataset.display = display;
    card.setAttribute("aria-pressed", "false");
    const img = document.createElement("img");
    img.dataset.src = opp.portrait || cardBack;
    if (img.dataset.src !== cardBack) {
      img.addEventListener("error", () => { img.src = cardBack; }, { once: true });
    }
    img.alt = "";
    const name = document.createElement("strong");
    name.textContent = display;
    const format = document.createElement("span");
    format.textContent = opp.seats ? opp.seats.length + " players" : "Duel";
    card.append(img, name, format);
    card.addEventListener("click", () => {
      selectedOpponent = { ...opp, display };
      upcomingArt.clear();
      tableChoice.textContent = display + " selected";
      focusSeat = opp.seats ? 0 : 1;
      mediaSteps = [];
      seatViews = [];
      opponentGrid.querySelectorAll(".opponent-card").forEach((entry) => {
        entry.classList.toggle("active", entry === card);
        entry.setAttribute("aria-pressed", String(entry === card));
      });
      playerNameInput.closest("label").classList.toggle("hidden", !!opp.seats);
      castLabel.classList.toggle("hidden", !opp.seats);
      if (opp.seats) {
        const [human, ...others] = opp.seats;
        castLabel.textContent = "Play as " + human.displayName + " against " +
          others.map((seat) => seat.displayName).join(" and ");
      }
      startButton.disabled = false;
      const preview = opp.seats?.[0] || opp;
      setMediaWindowMedia(preview.media?.[0] || preview.portrait, preview.portrait);
      prepareNextArt(preview, 0);
      prepareRoundVideo();
    });
    opponentGrid.appendChild(card);
  });
  showTablePage(0);
}

function selectOpponentByName(name) {
  if (!name || !opponentGrid) return false;
  const cards = Array.from(opponentGrid.children);
  const index = cards.findIndex(
    (entry) => entry.dataset.name === name || entry.dataset.display === name
  );
  if (index < 0) return false;
  showTablePage(Math.floor(index / tablesPerPage));
  cards[index].click();
  return true;
}

const desktopRecord = document.getElementById("desktop-record");
const desktopQuit = document.getElementById("desktop-quit");
const isDesktop = typeof window.quitPokerLounge === "function";
let nameRestored = false;

if (isDesktop) {
  desktopRecord.classList.remove("hidden");
  desktopQuit.classList.remove("hidden");
  desktopQuit.addEventListener("click", async () => {
    desktopQuit.disabled = true;
    try {
      await api("/desktop/stats", {
        method: "POST", body: JSON.stringify({ playerName: playerNameInput.value.trim() }),
      });
      window.quitPokerLounge();
    } catch {
      desktopRecord.textContent = "Couldn’t save your record.\nCheck disk space and try Quit again.";
    } finally {
      desktopQuit.disabled = false;
    }
  });
}

async function loadOpponents() {
  opponentPages.classList.add("hidden");
  tableChoice.textContent = choicePrompt;
  startButton.disabled = true;
  if (isDesktop) {
    desktopQuit.disabled = true;
    try {
      const record = await api("/desktop/stats");
      if (!nameRestored && !playerNameInput.value) playerNameInput.value = record.playerName;
      nameRestored = true;
      desktopRecord.textContent =
        `Matches   ${record.matchesWon} won · ${record.matchesLost} lost\n` +
        `Hands   ${record.handsWon} won · ${record.handsLost} lost · ${record.handsTied} tied`;
    } catch {
      desktopRecord.textContent = "Couldn’t load your record.";
    } finally {
      desktopQuit.disabled = false;
    }
  }
  try {
    const data = await api("/opponents");
    if (data.length === 0) {
      renderOpponents([
        { name: "Unknown Challenger", displayName: "Unknown Challenger", portrait: null },
      ]);
    } else {
      renderOpponents(data);
    }
  } catch {
    setStatus("Could not load opponents");
    renderOpponents([{ name: "Fallback Opponent", displayName: "Fallback Opponent", portrait: null }]);
  }
}

if (!isReddit && ["127.0.0.1", "localhost"].includes(location.hostname)) {
  tablePace.classList.remove("hidden");
  const addOpponent = document.getElementById("add-opponent");
  const guide = document.getElementById("add-opponent-guide");
  addOpponent.classList.remove("hidden");
  addOpponent.addEventListener("click", async () => {
    guide.showModal();
    try {
      const paths = await api("/builder/paths");
      document.getElementById("opponent-media-path").textContent = paths.media.replace("{ID}", "RiverGuest");
      document.getElementById("opponent-profile-path").textContent = paths.profile.replace("{ID}", "RiverGuest");
    } catch {
      // Keep the project-relative examples if the local paths are unavailable.
    }
  });

  let createdOpponent = null;
  const inPicker = () => !gameId && !sections.opponentSelect.classList.contains("hidden");

  async function refreshTables() {
    if (!inPicker()) return;
    const id = createdOpponent || selectedOpponent?.name;
    createdOpponent = null;
    guide.close();
    await loadOpponents();
    if (inPicker() && id) selectOpponentByName(id);
  }

  document.getElementById("refresh-tables").addEventListener("click", refreshTables);
  window.addEventListener("storage", (event) => {
    if (event.key !== "poker-created-character" || !event.newValue || !inPicker()) return;
    createdOpponent = event.newValue;
    if (document.hasFocus()) refreshTables();
  });
  window.addEventListener("focus", () => {
    if (createdOpponent) refreshTables();
  });
}

function cardImagePath(card) {
  if (!card || !card.suit || !card.value) return null;
  const suit = String(card.suit).toLowerCase();
  const value = String(card.value);
  return `/cards/${suit}${value}.png`;
}

function renderCards(container, cards, reveal, options = {}) {
  const {
    selectable = false,
    selectedIndices = new Set(),
    onToggle,
    padToFive = true,
  } = options;
  container.innerHTML = "";
  const base = cards && cards.length ? cards : [];
  const list = padToFive ? [...base, {}, {}, {}, {}, {}].slice(0, 5) : base;
  list.forEach((cardData, index) => {
    const card = document.createElement("div");
    card.className = "poker-card";
    const img = document.createElement("div");
    img.className = "card-face";
    const image = reveal ? cardImagePath(cardData) : null;
    img.style.backgroundImage = `url('${image || cardBack}')`;
    card.appendChild(img);
    const canSelect =
      selectable && typeof onToggle === "function" && cardData && cardData.suit && cardData.value;
    if (canSelect) {
      card.classList.add("selectable");
      if (selectedIndices.has(index)) {
        card.classList.add("selected");
      }
      card.addEventListener("click", (event) => {
        event.stopPropagation();
        onToggle(index);
      });
    }
    container.appendChild(card);
  });
}

function messageText(msg) {
  if (!msg.text) return "";
  if (!msg.name || msg.text.startsWith(msg.name + " ")) return msg.text;
  return msg.name + ": " + msg.text;
}

function lastMessageText(state) {
  const queue = state.messageQueue || [];
  if (!queue.length) return "";
  const lastAI = [...queue].reverse().find((m) => m.name && m.text);
  if (lastAI) return messageText(lastAI);
  const lastSystem = queue[queue.length - 1];
  return lastSystem.text || "";
}

function showBanner(text) {
  if (!text) return;
  bannerEl.textContent = text;
  bannerEl.classList.remove("hidden");
  requestAnimationFrame(() => bannerEl.classList.add("show"));
  setTimeout(() => bannerEl.classList.remove("show"), 1200);
}

function setControlsDisabled(disabled) {
  const state = currentState;
  // A reply can already contain the winner's payout and returned items.
  settingsInventory.disabled = messagePlaybackActive && (state?.revealHands || anteVisualActive);
  const player = state?.characters[0];
  const turn = !disabled && !actionPending && state?.currentlyOn === 0 &&
    !player?.eliminated && !player?.folded;
  const betting = turn && ["bet_and_stay", "raise_and_call", "bet_and_call"].includes(state.gameStage);
  const owing = player?.owed > 0;
  const room = maxAllowedBet(state);
  const canRaise = betting && (room === null || room > 0);
  betButton.disabled = !canRaise || owing;
  betInput.disabled = !canRaise;
  betInput.placeholder = room > 0 ? "≤" + room : "Bet";
  document.querySelector('[data-action="raise"]').disabled = !canRaise || !owing;
  document.querySelector('[data-action="stay"]').disabled = !betting || owing;
  document.querySelector('[data-action="call"]').disabled = !betting || !owing;
  document.querySelector('[data-action="fold"]').disabled = !betting;
  drinkTarget.disabled = !betting || !drinkTarget.value;
  drinkButton.disabled = drinkTarget.disabled || player.bettingFunds - player.owed < state.drinkPrice;
  drawButton.disabled = drawDoneButton.disabled = handModalDone.disabled = !turn || !drawSelectionEnabled;
  mobileActionsButton.disabled = !turn;
  betInput.classList.toggle("pulse-border", canRaise);
}

function enqueueMessages(queue) {
  if (!Array.isArray(queue) || queue.length === 0) {
    stopRoundVideo?.();
    messageCursor = 0;
    messagePlaybackQueue = [];
    messagePlaybackActive = false;
    anteVisualActive = false;
    anteVisualRemaining = 0;
    anteVisualPot = null;
    anteVisualMoney = null;
    if (messagePlaybackTimer) {
      clearTimeout(messagePlaybackTimer);
    }
    return;
  }
  if (messageCursor > queue.length) {
    messageCursor = 0;
    messagePlaybackQueue = [];
    messagePlaybackActive = false;
    anteVisualActive = false;
    anteVisualRemaining = 0;
    anteVisualPot = null;
    anteVisualMoney = null;
    if (messagePlaybackTimer) {
      clearTimeout(messagePlaybackTimer);
    }
  }
  const fresh = queue.slice(messageCursor);
  messageCursor = queue.length;
  if (!fresh.length) return;
  if (fresh.some((msg) => Array.isArray(msg.tags) && msg.tags.includes("deal"))) {
    pendingDealAnimation = true;
  }
  messagePlaybackQueue.push(...fresh);
  if (!messagePlaybackActive) {
    playNextMessage();
  }
}

function setupSeats(state) {
  sections.game.classList.toggle("three-seats", state.characters.length === 3);
  hands.replaceChildren();
  walletBar.replaceChildren();
  resultHands.replaceChildren();
  seatViews = state.characters.map((seat, index) => {
    const key = index === 0 ? "player" : index === 1 ? "opponent" : "opponent-" + index;
    const role = index === 0 ? "player" : "opponent";
    const hand = document.createElement("div");
    hand.className = "hand " + role;
    const cards = document.createElement("div");
    cards.className = "cards-row";
    cards.id = key + "-hand";
    cards.setAttribute("aria-label", seat.name + " cards");
    hand.append(cards);
    hands.append(hand);

    const wallet = document.createElement("button");
    wallet.type = "button";
    wallet.className = "wallet " + role;
    wallet.id = key + "-wallet";
    wallet.innerHTML = '<span class="name"></span><span class="money"></span><span class="seat-status"></span>';
    const name = wallet.querySelector(".name");
    const money = wallet.querySelector(".money");
    name.id = key + "-name";
    name.textContent = seat.name;
    money.id = key + "-money";
    walletBar.append(wallet);
    if (index === 0 && !selectedOpponent?.seats) {
      wallet.title = "View your cards";
      wallet.addEventListener("click", () => cards.click());
    } else {
      wallet.title = "View " + seat.name;
      wallet.addEventListener("click", () => {
        focusSeat = index;
        if (index > 0 && drinkTarget.querySelector('option[value="' + index + '"]:enabled')) {
          drinkTarget.value = String(index);
        }
        if (!messagePlaybackActive) showOpponentMedia(currentState);
      });
    }
    if (index === 0) {
      cards.addEventListener("click", () => {
        if (messagePlaybackActive || currentState.characters[0].eliminated) return;
        openHandModal(drawSelectionEnabled ? "draw" : "view");
      });
    }

    const result = document.createElement("div");
    result.className = "showdown-hand";
    result.innerHTML = '<div class="showdown-hand__label"><span></span>' +
      '<span class="showdown-hand__value"></span></div><div class="showdown-cards"></div>';
    const resultName = result.querySelector("span");
    resultName.id = "showdown-" + key + "-name";
    resultName.textContent = seat.name;
    const value = result.querySelector(".showdown-hand__value");
    value.id = "showdown-" + key + "-hand";
    const resultCards = result.querySelector(".showdown-cards");
    resultCards.id = "showdown-" + key + "-cards";
    resultHands.append(result);
    return { wallet, money, status: wallet.querySelector(".seat-status"), cards, result, value, resultCards };
  });
  drinkRecipient.classList.toggle("hidden", seatViews.length < 3);
  drinkTarget.replaceChildren();
}

function renderHands(state, dealing = null) {
  state.characters.forEach((seat, idx) => {
    const view = seatViews[idx];
    const cards = dealing ? dealing[idx] : seat.cards;
    const shownAtShowdown = state.revealHands && !seat.folded && seat.cards.length === 5;
    const peek = !dealing && !state.revealHands && seat.drankThisRound && !seat.folded && !seat.eliminated &&
      cards.filter(card => card.value).length === 1;
    const firstFlip = peek && !view.cards.querySelector(".drink-peek");
    const reveal = !dealing && (idx === 0 || shownAtShowdown || peek);
    view.cards.classList.toggle("folded", seat.folded === true);
    renderCards(view.cards, seat.eliminated && !shownAtShowdown ? [] : cards, reveal, {
      selectable: idx === 0 && drawSelectionEnabled && !dealing,
      selectedIndices: selectedCardIndices,
      onToggle: (i) => toggleCardSelection(i, cards),
      padToFive: false,
    });
    if (peek) {
      const index = cards.findIndex(card => card.value);
      const face = view.cards.children[index];
      face.classList.add("drink-peek");
      face.title = cards[index].name;
      if (firstFlip && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        face.animate([{ transform: "rotateY(90deg)" }, { transform: "rotateY(0deg)" }], 350);
      }
    }
  });
}

async function playDealAnimation(state) {
  if (dealInProgress) return false;
  pendingDealAnimation = false;
  const seats = state.characters;
  const order = seats.map((_, i) => (state.dealer + i + 1) % seats.length)
    .filter((i) => !seats[i].eliminated && seats[i].cards.length === 5);
  if (!order.length) return false;
  dealInProgress = true;
  const dealing = seats.map(() => []);
  const interval = 360 / order.length;
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let card = 0; card < 5; card++) {
    for (const idx of order) {
      if (state !== currentState) return false;
      dealing[idx].push(seats[idx].cards[card]);
      renderHands(state, dealing);
      window.animateCardBack?.(seatViews[idx].cards.lastElementChild, interval);
      await delay(interval);
    }
  }
  if (state !== currentState) return false;
  dealInProgress = false;
  renderHands(state);
  playSfx(SFX.flip, { volume: 0.6 });
  return true;
}

function getMessageHoldMs(msg, pace = tablePace.value) {
  const text = (msg && msg.text) ? String(msg.text) : "";
  const isAi = Boolean(msg && msg.name);
  const base = isAi ? 900 : 1100;
  const perChar = isAi ? 18 : 14;
  const cap = isAi ? 2600 : 2200;
  const normal = Math.min(cap, base + text.length * perChar);
  if (pace === "quick") return Math.round(normal * (isAi ? 0.65 : 0.4));
  if (pace === "relaxed") return Math.round(normal * (isAi ? 1.6 : 1.2));
  return normal;
}

function playNextMessage() {
  if (anteVisualActive && anteVisualRemaining === 0) {
    anteVisualActive = false;
    anteVisualPot = null;
    anteVisualMoney = null;
    document.getElementById("pot").textContent = currentState.pot;
    renderSeats(currentState);
  }
  if (!messagePlaybackQueue.length) {
    messagePlaybackActive = false;
    if (currentState?.revealHands) {
      // Now display the settled wallets, winner and result panel.
      renderState(currentState);
      return;
    }
    const finished = currentState?.gameStage === "game_over";
    if (!finished) prepareRoundVideo();
    renderSeats(currentState);
    setControlsDisabled(finished);
    showOpponentMedia(currentState);
    if (finished) gameOverModal?.classList.remove("hidden");
    else if (showResult(currentState)) showdownModal.classList.remove("hidden");
    else if (drawSelectionEnabled) openHandModal("draw");
    if (messageLine && (!currentState || !lastMessageText(currentState))) {
      messageLine.textContent = "Waiting for action...";
    }
    return;
  }
  messagePlaybackActive = true;
  setControlsDisabled(true);
  const msg = messagePlaybackQueue.shift();
  const line = messageText(msg);
  const holdMs = getMessageHoldMs(msg);
  const state = currentState;
  if (!state.revealHands) setStatus(pendingDealAnimation ? "Dealing" : "Table talk");
  if (msg.showdown && state.revealHands) {
    document.getElementById("stage").textContent = "Showdown";
    document.getElementById("call-amount").textContent = "0";
    document.getElementById("pot").textContent = msg.showdown.pot;
    setStatus("Bets closed");
    renderSeats(state, msg.showdown);
    renderHands(state);
  } else if (msg.assoc_action === "round_two") {
    document.getElementById("stage").textContent = "Final bet";
  }
  const speaker = state.characters.findIndex((seat) => seat.name === msg.name);
  if (speaker >= 0 && Number.isInteger(msg.stripIndex)) mediaSteps[speaker] = msg.stripIndex;
  if (speaker >= 0 && (speaker > 0 || selectedOpponent?.seats)) {
    showSeatMedia(speaker);
  }
  if (msg.media) setMediaWindowMedia(msg.media, displayedMedia?.portrait);
  if (messageLine) messageLine.textContent = line;
  const waitForVideo =
    msg.assoc_action === "start_round" ? playNewRoundVideo() : Promise.resolve(false);
  if (messagePlaybackTimer) {
    clearTimeout(messagePlaybackTimer);
  }
  waitForVideo.then((played) => {
    if (state !== currentState) return;
    playSfxForMessage(msg, currentState);
    applyAnteVisualStep(msg, currentState);
    const waitForDeal =
      msg.tags && msg.tags.includes("deal") ? playDealAnimation(currentState) : Promise.resolve(false);
    waitForDeal.then((dealt) => {
      if (state !== currentState) return;
      const delay = played || dealt ? 200 : holdMs;
      messagePlaybackTimer = setTimeout(() => {
        if (msg.media) setMediaWindowMedia(displayedMedia?.src, displayedMedia?.portrait);
        playNextMessage();
      }, delay);
    });
  });
}

function waitForRoundAdvance(minDelay = 1500) {
  const start = Date.now();
  // A player can slow down the remaining dialogue while the queue is playing.
  const longest = isReddit ? "normal" : "relaxed";
  const maxDelay = minDelay + 6000 + messagePlaybackQueue.reduce((sum, msg) => sum + getMessageHoldMs(msg, longest), 0);
  return new Promise((resolve) => {
    const tick = () => {
      const elapsed = Date.now() - start;
      if (!messagePlaybackActive && elapsed >= minDelay) {
        resolve();
        return;
      }
      if (elapsed >= maxDelay) {
        resolve();
        return;
      }
      setTimeout(tick, 100);
    };
    setTimeout(tick, 100);
  });
}

function showBetAlert(text) {
  if (!betAlert || !betAlertMessage) return;
  betAlertMessage.textContent = text;
  betAlert.classList.remove("hidden");
  if (betAlertTimer) {
    clearTimeout(betAlertTimer);
  }
  betAlertTimer = setTimeout(() => {
    betAlert.classList.add("hidden");
  }, 1600);
}

function maxAllowedBet(state) {
  if (!state || !state.characters || state.characters.length === 0) return null;
  const player = state.characters[0];
  if (!player) return null;
  const setMax = Number.isFinite(state.maxBet) ? state.maxBet : null;
  const betCap = Number.isFinite(state.betCap) ? state.betCap : null;
  const totalBet = Number.isFinite(player.totalBet) ? player.totalBet : 0;
  const callOwed = Number.isFinite(player.owed) ? player.owed : 0;
  const capRemaining =
    betCap === null ? null : betCap - totalBet - callOwed;
  let allowed = null;
  if (setMax !== null && capRemaining !== null) {
    allowed = Math.min(setMax, capRemaining);
  } else if (setMax !== null) {
    allowed = setMax;
  } else if (capRemaining !== null) {
    allowed = capRemaining;
  }
  if (Number.isFinite(state.availableRaise)) {
    allowed = Math.min(allowed ?? Infinity, state.availableRaise);
  }
  if (allowed === null) return null;
  return Math.max(0, Math.floor(allowed));
}

function showSeatMedia(index) {
  const profile = selectedOpponent?.seats?.[index] || selectedOpponent;
  const media = profile?.media || [];
  const step = mediaSteps[index] || 0;
  displayedMedia = {
    src: media[Math.min(step, media.length - 1)] || profile?.portrait,
    portrait: profile?.portrait,
  };
  setMediaWindowMedia(displayedMedia.src, displayedMedia.portrait);
  prepareNextArt(profile, step);
  seatViews.forEach((view, i) => {
    view.wallet.classList.toggle("on-screen", i === index);
    if (selectedOpponent?.seats) view.wallet.setAttribute("aria-pressed", String(i === focusSeat));
  });
}

function showOpponentMedia(state) {
  mediaSteps = state.characters.map((seat) => state.stripIndices?.[seat.name] || 0);
  showSeatMedia(focusSeat);
}

function showResult(state) {
  return state?.gameStage === "end_round" && (state.revealHands || state.characters.length > 2);
}

function renderSeats(state, showdown = null) {
  const betting = !["game_over", "end_round"].includes(state.gameStage);
  const previousTarget = drinkTarget.value;
  drinkTarget.replaceChildren();
  state.characters.forEach((seat, i) => {
    const view = seatViews[i];
    const out = seat.eliminated && !(showdown && seat.handName);
    const active = !out && !seat.folded;
    const turn = active && betting && !messagePlaybackActive && state.currentlyOn === i;
    if (i === 0 && !messagePlaybackActive) {
      const status = seat.folded ? "Folded" : turn ? "Your turn" : "Playing as " + seat.name;
      setStatus(betting ? status : state.gameStage === "game_over" ? "Game over" : "Hand complete");
    }
    const balance = showdown ? showdown.balances[i] : anteVisualActive ? anteVisualMoney[i] : seat.money;
    view.money.textContent = balance;
    view.money.title = `Cash · ${balance} ${state.currency}`;
    const label = out ? "Out" : seat.folded ? "Folded" : turn ? "Turn" : "";
    const mood = seat.drankThisRound && active ? (seat.drinksTotal > 1 ? "Drunk" : "Tipsy") : "";
    const labels = [i === 0 ? "You" : "", (showdown?.dealer ?? state.dealer) === i ? "Dealer" : "", label, mood];
    view.status.textContent = labels.filter(Boolean).join(" · ");
    view.wallet.classList.toggle("to-act", turn);
    view.wallet.classList.toggle("inactive", !active);
    if (i > 0) {
      const option = new Option(seat.name, String(i));
      option.disabled = !active || seat.declinedDrink || seat.drankThisRound || seat.drinksTotal >= 3;
      drinkTarget.add(option);
    }
  });
  const available = Array.from(drinkTarget.options).filter((o) => !o.disabled);
  const flips = state.peeksLeft;
  const declined = !available.length && state.characters.slice(1).some(seat => seat.declinedDrink);
  drinkButton.textContent = declined ? "Drink declined" : flips === 0
    ? `Drink (${state.drinkPrice}) · No flip` : `Buy drink (${state.drinkPrice})`;
  drinkButton.title = flips
    ? "If accepted, one card turns face up. " + flips + (flips === 1 ? " flip left." : " flips left.")
    : "Both card flips have been used this match. Drinks still affect play.";
  drinkTarget.value = available.find((o) => o.value === previousTarget)?.value || available[0]?.value || "";
}

function renderResult(state) {
  const win = state.messageQueue?.find((m) => m.tags?.includes("win") && m.assoc_action === "end_round");
  const winners = state.handWinners?.length ? state.handWinners : win ? [win.name] : [];
  document.getElementById("result-title").textContent = state.revealHands ? "Showdown" : "Hand complete";
  state.characters.forEach((seat, idx) => {
    const view = seatViews[idx];
    const show = state.revealHands && !seat.folded && seat.cards.length === 5;
    view.result.classList.toggle("winner", winners.includes(seat.name));
    view.value.textContent = show ? seat.handName : seat.eliminated ? "Out" : seat.folded ? "Folded" : "";
    renderCards(view.resultCards, show ? seat.cards : [], true, { padToFive: false });
  });
  showdownWinnerLine.textContent = winners.length > 1
    ? winners.join(" & ") + " split the pot"
    : win?.text || (winners.length ? winners[0] + " wins the pot" : "Round complete");
  const winningHand = state.characters.find((seat) => winners.includes(seat.name))?.handName;
  showdownReasonLine.textContent = state.revealHands && winningHand ? "Winning hand · " + winningHand : "";
}

function renderState(state) {
  if (state !== currentState && !inventoryModal.classList.contains("hidden")) closeInventoryModal();
  currentState = state;
  if (seatViews.length !== state.characters.length) setupSeats(state);
  const queueLength = Array.isArray(state.messageQueue) ? state.messageQueue.length : 0;
  const safeCursor = messageCursor > queueLength ? 0 : messageCursor;
  const pendingMessages = Array.isArray(state.messageQueue)
    ? state.messageQueue.slice(safeCursor)
    : [];
  // A single server reply can include the final calls, showdown and payout.
  // Keep the existing card backs and balances until playback reaches the showdown cue.
  if (state.revealHands && pendingMessages.length) {
    setStatus("Betting");
    enqueueMessages(state.messageQueue);
    return;
  }
  if (!anteVisualActive && pendingMessages.length) setupAnteVisual(state, pendingMessages);
  const stage = document.getElementById("stage");
  stage.textContent = ({
    bet_and_stay: "First bet", raise_and_call: "Raise", change_cards: "Draw",
    bet_and_call: "Final bet", end_round: "Result", game_over: "Finished"
  })[state.gameStage] || state.gameStage.replaceAll("_", " ");
  const displayPot =
    anteVisualActive && Number.isFinite(anteVisualPot) ? anteVisualPot : state.pot;
  document.getElementById("pot").textContent = displayPot;

  const player = state.characters?.[0] || { name: "Player", money: 0, owed: 0, cards: [] };
  const opponentNames = state.characters.slice(1).map((seat) => seat.name).join(" & ");
  const tableName = selectedOpponent?.display || state.table || opponentNames;
  document.getElementById("table-name").textContent = tableName + " · " + (state.currency || "$");
  document.getElementById("call-amount").textContent = player.owed || 0;

  if (state.gameStage !== "change_cards") {
    playerDrawnThisPhase = false;
  }
  const isPlayerTurn = state.currentlyOn === 0 && !player.folded && !player.eliminated;
  const enableDrawSelection =
    state.gameStage === "change_cards" && isPlayerTurn && !playerDrawnThisPhase;
  if (!enableDrawSelection) {
    selectedCardIndices.clear();
  }
  drawSelectionEnabled = enableDrawSelection;
  drawDoneButton.classList.toggle("hidden", !enableDrawSelection);
  const hasPendingDeal = pendingMessages.some((msg) => msg.tags?.includes("deal"));
  if (hasPendingDeal) {
    pendingDealAnimation = true;
    showdownWinnerLine.textContent = showdownReasonLine.textContent = "";
    for (const view of seatViews) {
      view.resultCards.replaceChildren();
      view.value.textContent = "";
      view.result.classList.remove("winner");
    }
  }
  if (!dealInProgress) renderHands(state, pendingDealAnimation ? state.characters.map(() => []) : null);

  const msgs = state.messageQueue || [];
  enqueueMessages(msgs);
  renderSeats(state);
  if (!messagePlaybackActive) {
    messageLine.textContent = lastMessageText(state) || "Waiting for action...";
  }

  setControlsDisabled(messagePlaybackActive);
  const shouldShowShowdown = showResult(state);
  showdownModal.classList.toggle("hidden", !shouldShowShowdown || messagePlaybackActive);
  if (shouldShowShowdown) renderResult(state);

  const isGameOver = state.gameStage === "game_over";
  if (gameOverModal) {
    gameOverModal.classList.toggle("hidden", !isGameOver || messagePlaybackActive);
  }
  if (isGameOver) {
    document.getElementById("game-over-title").textContent = player.eliminated
      ? "Game Over · You lost" : "Game Over · You won";
    gameOverWinner.textContent = player.eliminated
      ? "You have no money or clothing left to bet." + (state.winnerName ? " " + state.winnerName + " wins." : "")
      : player.name + " wins the table.";
    setControlsDisabled(true);
  }

  if (handModal && (isGameOver || shouldShowShowdown)) {
    closeHandModal();
  }

  if (enableDrawSelection && !messagePlaybackActive) {
    openHandModal("draw");
  } else if (handModalMode === "draw") {
    closeHandModal();
  }

  if (handModal && !handModal.classList.contains("hidden") && handModalCards) {
    const selectable = handModalMode === "draw";
    renderCards(handModalCards, player.cards, true, {
      selectable,
      selectedIndices: selectedCardIndices,
      onToggle: (idx) => toggleCardSelection(idx, player.cards),
    });
  }

  if (state.table) {
    bannerEl.classList.add("hidden");
  } else if (state.gameStage === "end_round") {
    const winnerMsg = msgs.find((m) => m.text && m.text.includes("wins the pot"));
    showBanner(winnerMsg ? winnerMsg.text : "Round Complete");
  } else if (state.gameStage === "game_over") {
    showBanner("Game Over");
  } else {
    bannerEl.classList.add("hidden");
  }

  if (state.gameStage === "end_round" && !shouldShowShowdown) {
    setControlsDisabled(true);
    if (lastStage !== "end_round" && !autoAdvancePending) {
      autoAdvancePending = true;
      waitForRoundAdvance().then(async () => {
        if (state === currentState) await changeMode("start_round");
        autoAdvancePending = false;
      });
    }
  } else if (autoAdvancePending) {
    autoAdvancePending = false;
  }

  if (switchOpponentButton) {
    switchOpponentButton.classList.toggle("hidden", state.gameStage !== "game_over");
  }

  lastStage = state.gameStage;

  if (!messagePlaybackActive) showOpponentMedia(state);

}

function toggleCardSelection(index, cards) {
  if (!drawSelectionEnabled) return;
  if (selectedCardIndices.has(index)) {
    selectedCardIndices.delete(index);
  } else {
    selectedCardIndices.add(index);
  }
  if (seatViews[0]) {
    renderCards(seatViews[0].cards, cards, true, {
      selectable: drawSelectionEnabled,
      selectedIndices: selectedCardIndices,
      onToggle: (idx) => toggleCardSelection(idx, cards),
    });
  }
  if (handModal && !handModal.classList.contains("hidden") && handModalCards) {
    renderCards(handModalCards, cards, true, {
      selectable: drawSelectionEnabled,
      selectedIndices: selectedCardIndices,
      onToggle: (idx) => toggleCardSelection(idx, cards),
    });
  }
}

function openHandModal(mode) {
  if (!handModal) return;
  if (!currentState) return;
  const nextMode = mode || "view";
  const inDrawStage = currentState.gameStage === "change_cards";
  if (nextMode === "draw" && !inDrawStage) {
    return;
  }
  handModalMode = nextMode;
  if (handModalTitle) {
    handModalTitle.textContent = nextMode === "draw" ? "Select Cards" : "Your Hand";
  }
  if (handModalMessage) {
    const showMessage = nextMode === "draw";
    handModalMessage.classList.toggle("hidden", !showMessage);
  }
  if (handModalProceed) {
    handModalProceed.classList.toggle("hidden", nextMode === "draw");
  }
  if (handModalDone) {
    handModalDone.classList.toggle("hidden", nextMode !== "draw");
  }
  handModal.classList.remove("hidden");
  if (handModalCards && currentState?.characters?.[0]) {
    const player = currentState.characters[0];
    const selectable = nextMode === "draw";
    renderCards(handModalCards, player.cards, true, {
      selectable,
      selectedIndices: selectedCardIndices,
      onToggle: (idx) => toggleCardSelection(idx, player.cards),
    });
  }
}

function closeHandModal() {
  if (!handModal) return;
  handModal.classList.add("hidden");
  handModalMode = null;
}

async function createAndStartGame() {
  if (!selectedOpponent) return;
  const playerName = playerNameInput.value.trim() || "Player";
  const payload = selectedOpponent.seats ? { table: selectedOpponent.name } : {
    players: [
      { name: playerName },
      { name: selectedOpponent.display, module: selectedOpponent.name },
    ],
    settings: {},
  };
  startButton.disabled = true;
  try {
    const data = await api("/games", { method: "POST", body: JSON.stringify(payload) });
    gameId = data.id;
    document.getElementById("game-id").textContent = gameId;
    await changeMode("start_round");
    showSection("game");
  } catch (err) {
    castLabel.classList.remove("hidden");
    castLabel.textContent = err.message;
    startButton.disabled = false;
  }
}

async function changeMode(mode) {
  if (!gameId) return;
  const data = await api("/games/" + gameId + "/mode", {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
  if (gameId !== data.id) return;
  enqueueMessages([]);
  renderState(data.state);
}

async function sendAction(action) {
  if (!gameId || actionPending || messagePlaybackActive) return;
  const payload = { action };
  if (action === "drink") payload.target = Number(drinkTarget.value);
  if (action === "change_cards") payload.indices = [...selectedCardIndices];
  if (action === "bet" || action === "raise") {
    payload.amount = Number(betInput.value || 0);
    const allowed = maxAllowedBet(currentState);
    if (!Number.isInteger(payload.amount) || payload.amount < 1 || (allowed !== null && payload.amount > allowed)) {
      showBetAlert("Enter an amount from 1 to " + allowed + ".");
      return;
    }
  }
  actionPending = true;
  setControlsDisabled(true);
  try {
    const data = await api("/games/" + gameId + "/action", { method: "POST", body: JSON.stringify(payload) });
    if (gameId !== data.id) return;
    if (action === "change_cards") {
      selectedCardIndices.clear();
      playerDrawnThisPhase = true;
      closeHandModal();
    }
    setControlsOpen(false);
    renderState(data.state);
  } catch (err) {
    showBetAlert(err.message);
  } finally {
    actionPending = false;
    setControlsDisabled(messagePlaybackActive);
  }
}

if (ageYesButton) {
  let launchDuel = new URLSearchParams(location.search).get("duel");
  ageYesButton.addEventListener("click", async () => {
    showSection("opponentSelect");
    setStatus("Pick a table");
    await loadOpponents();
    prepareTable();
    if (launchDuel && selectOpponentByName(launchDuel) && !selectedOpponent.seats) {
      launchDuel = null;
      await createAndStartGame();
    }
  });
}

if (ageNoButton) {
  ageNoButton.addEventListener("click", () => {
    const warning = document.getElementById("age-warning");
    warning.classList.remove("hidden");
    setStatus("Session ended");
    if (ageExitModal) {
      ageExitModal.classList.remove("hidden");
    }
    if (ageYesButton) {
      ageYesButton.disabled = true;
    }
    ageNoButton.disabled = true;
  });
}

startButton.addEventListener("click", createAndStartGame);

document.querySelectorAll("button[data-action]").forEach((btn) => {
  btn.addEventListener("click", () => sendAction(btn.dataset.action));
});

drawButton.addEventListener("click", () => {
  if (drawSelectionEnabled) openHandModal("draw");
  setControlsOpen(false);
});

drawDoneButton.addEventListener("click", () => sendAction("change_cards"));
drinkTarget.addEventListener("change", () => {
  focusSeat = Number(drinkTarget.value);
  showOpponentMedia(currentState);
});

showdownProceed.addEventListener("click", async () => {
  showdownProceed.disabled = true;
  try {
    await changeMode("start_round");
    setControlsOpen(false);
  } catch (err) {
    showBetAlert(err.message);
  } finally {
    showdownProceed.disabled = false;
  }
});

switchOpponentButton.addEventListener("click", resetToOpponentSelect);
handModalProceed.addEventListener("click", closeHandModal);
handModalDone.addEventListener("click", () => sendAction("change_cards"));

if (rulesButton) {
  rulesButton.addEventListener("click", () => openRulesModal());
}

if (rulesClose) {
  rulesClose.addEventListener("click", () => closeRulesModal());
}

if (rulesModal) {
  rulesModal.addEventListener("click", (event) => {
    if (event.target === rulesModal) {
      closeRulesModal();
    }
  });
}

if (settingsButton) {
  settingsButton.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleSettingsPanel();
  });
}

if (soundToggle) {
  soundToggle.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    updateSoundToggle();
  });
}

if (settingsSave) {
  settingsSave.addEventListener("click", async (event) => {
    event.stopPropagation();
    toggleSettingsPanel(false);
    await saveGameSnapshot();
  });
}

if (settingsLoad) {
  settingsLoad.addEventListener("click", async (event) => {
    event.stopPropagation();
    toggleSettingsPanel(false);
    await loadGameSnapshot();
  });
}

if (settingsInventory) {
  settingsInventory.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleSettingsPanel(false);
    openInventoryModal();
  });
}

if (settingsQuit) {
  settingsQuit.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleSettingsPanel(false);
    quitToAgeGate();
  });
}

inventorySeat.addEventListener("change", renderInventory);
inventoryClose.addEventListener("click", closeInventoryModal);
inventoryModal.addEventListener("click", (event) => {
  if (event.target === inventoryModal) closeInventoryModal();
});
inventoryModal.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeInventoryModal();
});

if (mobileActionsButton) {
  mobileActionsButton.addEventListener("click", () => {
    if (!isMobileLayout()) return;
    const isOpen = document.body.classList.contains("controls-open");
    setControlsOpen(!isOpen);
  });
}

if (controlsScrim) {
  controlsScrim.addEventListener("click", () => setControlsOpen(false));
}

window.addEventListener("resize", () => {
  if (!isMobileLayout()) {
    setControlsOpen(false);
  }
});

function leaveTable() {
  gameId = null;
  selectedOpponent = null;
  displayedMedia = null;
  currentState = null;
  seatViews = [];
  lastStage = null;
  playerDrawnThisPhase = false;
  selectedCardIndices.clear();
  dealInProgress = pendingDealAnimation = false;
  enqueueMessages([]);
  upcomingArt.clear();
  if (newRoundVideoEl?.hasAttribute("src")) {
    newRoundVideoEl.removeAttribute("src");
    newRoundVideoEl.load();
  }
  closeHandModal();
  setMediaWindowMedia(null);
}

function resetToOpponentSelect() {
  leaveTable();
  showSection("opponentSelect");
  loadOpponents();
  setStatus("Pick a table");
}

function quitToAgeGate() {
  leaveTable();
  showSection("ageGate");
  setStatus("Session ended");
}

async function saveGameSnapshot() {
  if (!gameId) {
    showBetAlert("No active game to save.");
    return;
  }
  try {
    await api("/save", { method: "POST", body: JSON.stringify({ gameId }) });
    setStatus("Game saved");
    showBetAlert("Game saved.");
  } catch (err) {
    showBetAlert(`Save failed: ${err.message}`);
  }
}

async function loadGameSnapshot() {
  try {
    const data = await api("/load", { method: "POST" });
    if (!data || !data.state) {
      showBetAlert("No saved game found.");
      return;
    }
    gameId = data.id;
    document.getElementById("game-id").textContent = gameId;
    const savedTable = data.state.table || data.state.characters[1].name;
    if (!selectOpponentByName(savedTable)) {
      await loadOpponents();
      if (gameId !== data.id) return;
      selectOpponentByName(savedTable);
    }
    enqueueMessages([]);
    messageCursor = data.state.messageQueue?.length || 0;
    selectedCardIndices.clear();
    playerDrawnThisPhase = dealInProgress = pendingDealAnimation = false;
    lastStage = null;
    renderState(data.state);
    showSection("game");
    setStatus("Loaded saved game");
  } catch (err) {
    showBetAlert(`Load failed: ${err.message}`);
  }
}

if (gameOverNew) {
  gameOverNew.addEventListener("click", () => {
    if (gameOverModal) {
      gameOverModal.classList.add("hidden");
    }
    resetToOpponentSelect();
  });
}

if (gameOverQuit) {
  gameOverQuit.addEventListener("click", () => {
    if (gameOverModal) {
      gameOverModal.classList.add("hidden");
    }
    quitToAgeGate();
  });
}

updateSoundToggle();

// Quick ping to update status chip so "Not connected" only shows if the API is unreachable.
(async function checkConnection() {
  try {
    await api("/opponents");
    setStatus("Connected");
  } catch {
    setStatus("Not connected");
  }
})();
