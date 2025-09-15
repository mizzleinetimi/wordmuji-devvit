// Client-only daily WordEmoji game

const titleElement = document.getElementById("title") as HTMLHeadingElement;
const messageElement = document.getElementById("message") as HTMLDivElement;
const boardElement = document.getElementById("board") as HTMLDivElement;
const keyboardElement = document.getElementById("keyboard") as HTMLDivElement;
const progressElement = document.getElementById("progress") as HTMLDivElement;
const hintElement = document.getElementById("hint") as HTMLDivElement;
const confettiElement = document.getElementById("confetti") as HTMLDivElement;

const btnHelp = document.getElementById("btn-help") as HTMLButtonElement;
const btnStats = document.getElementById("btn-stats") as HTMLButtonElement;
const modalOverlay = document.getElementById("modal-overlay") as HTMLDivElement;
const modalHelp = document.getElementById("modal-help") as HTMLDivElement;
const modalStats = document.getElementById("modal-stats") as HTMLDivElement;
const modalComplete = document.getElementById("modal-complete") as HTMLDivElement;
const btnCloseHelp = document.getElementById("close-help") as HTMLButtonElement;
const btnCloseStats = document.getElementById("close-stats") as HTMLButtonElement;
const statsElement = document.getElementById("stats") as HTMLDivElement;
const completeSummaryEl = document.getElementById("complete-summary") as HTMLDivElement;
const btnViewStats = document.getElementById("btn-view-stats") as HTMLButtonElement;
const btnShare = document.getElementById("btn-share") as HTMLButtonElement;

const DAILY_PUZZLES = 10;
const MAX_GUESSES = 5;

type GuessStatus = "correct" | "present" | "absent";
type KeyStatus = GuessStatus | undefined;

type Stats = {
  gamesPlayed: number;
  gamesWon: number;
  currentStreak: number;
  maxStreak: number;
  lastWinDate?: string; // YYYY-MM-DD (UTC)
  guessDistribution: { [k: string]: number }; // 1..5
};

type DailyProgress = {
  currentIndex: number;
};

const WORD_BANK: string[] = [
  // 3-letter
  "SUN", "MOON", "CAT", "DOG", "MAP", "CAR", "BEE", "ICE",
  // 4-letter
  "STAR", "TREE", "WAVE", "FISH", "FIRE", "WIND", "SNOW", "BOOK", "GAME", "LION",
  // 5-letter
  "APPLE", "SMILE", "LIGHT", "EARTH", "ROBOT", "CLOUD", "GRAPE", "WATER", "HEART", "SHARE", "PLANT", "CRANE", "SPACE",
  // 6-letter
  "PLANET", "PUZZLE", "BANANA", "ORANGE", "SPRING", "SUMMER", "WINTER", "AUTUMN", "RAINBO", "FLOWER", "BRIDGE", "GUITAR",
];

const EMOJI_HINTS: Record<string, string> = {
  SUN: "☀️🌞🔥",
  MOON: "🌙🌝🌌",
  CAT: "🐱😺🐈",
  DOG: "🐶🐕🥏",
  MAP: "🗺️📍🧭",
  CAR: "🚗🛣️⛽",
  BEE: "🐝🍯🌼",
  ICE: "🧊❄️🥶",
  STAR: "⭐🌟✨",
  TREE: "🌳🌲🍃",
  WAVE: "🌊🏄‍♂️🌴",
  FISH: "🐟🎣🐠",
  FIRE: "🔥🪵🔥",
  WIND: "💨🌬️🍃",
  SNOW: "❄️⛄🏔️",
  BOOK: "📖📚🧠",
  GAME: "🎮🕹️🏆",
  LION: "🦁👑🦴",
  APPLE: "🍎🍏🌳",
  SMILE: "😊😁🙂",
  LIGHT: "💡🔦✨",
  EARTH: "🌍🌎🌏",
  ROBOT: "🤖⚙️🔋",
  CLOUD: "☁️🌥️🌦️",
  GRAPE: "🍇🍷🍇",
  WATER: "💧🌊🚿",
  HEART: "❤️💓💕",
  SHARE: "↗️🔗📤",
  PLANT: "🪴🌿🌱",
  CRANE: "🏗️🐦🔩",
  SPACE: "🚀🛰️🌌",
  PLANET: "🪐🌍✨",
  PUZZLE: "🧩🧠🤔",
  BANANA: "🍌🐒😋",
  ORANGE: "🍊🍹🌞",
  SPRING: "🌸🪺🌦️",
  SUMMER: "☀️🏖️🍉",
  WINTER: "❄️☃️🧣",
  AUTUMN: "🍂🍁🎃",
  RAINBO: "🌈🎨✨",
  FLOWER: "🌼🌷🌹",
  BRIDGE: "🌉🏗️🌁",
  GUITAR: "🎸🎶🎵",
};

function utcDateKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(arr: T[], seed: string): T[] {
  const out = arr.slice();
  let s = hashString(seed);
  function rand() {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

function pickDailyWords(dateKey: string): string[] {
  return seededShuffle(WORD_BANK, `wordemoji:${dateKey}`).slice(0, DAILY_PUZZLES);
}

function setMessage(msg: string, durationMs?: number) {
  messageElement.textContent = msg;
  if (durationMs) {
    const id = setTimeout(() => {
      if (messageElement.textContent === msg) messageElement.textContent = "";
      clearTimeout(id);
    }, durationMs);
  }
}

function shakeRow(rowIndex: number) {
  const row = boardElement.children.item(rowIndex) as HTMLDivElement | null;
  if (!row) return;
  row.classList.remove("shake");
  void row.offsetWidth;
  row.classList.add("shake");
}

function launchConfetti() {
  confettiElement.innerHTML = "";
  const emojis = ["🎉", "✨", "🎊", "⭐", "🎈", "💥"];
  for (let i = 0; i < 24; i++) {
    const span = document.createElement("span");
    span.textContent = emojis[i % emojis.length] ?? "";
    span.style.position = "absolute";
    span.style.left = Math.random() * 100 + "%";
    span.style.top = "-10%";
    span.style.fontSize = 16 + Math.random() * 16 + "px";
    confettiElement.appendChild(span);
    const duration = 1200 + Math.random() * 800;
    const endTop = 110 + Math.random() * 10;
    const start = performance.now();
    const anim = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      span.style.top = (-10 + (endTop + 10) * p) + "%";
      span.style.transform = `translateX(${Math.sin(p * 6 + i) * 20}px) rotate(${p * 360}deg)`;
      if (p < 1) requestAnimationFrame(anim); else span.remove();
    };
    requestAnimationFrame(anim);
  }
}

let dateKey = utcDateKey();
let dailyWords: string[] = pickDailyWords(dateKey);
let currentIndex = 0;
let completed: boolean[] = new Array(DAILY_PUZZLES).fill(false);
let wordLength = (dailyWords[0] ?? "APPLE").length;
let guesses: { guess: string; statuses?: GuessStatus[] }[] = [];
let currentInput = "";
let keyStatuses: Record<string, KeyStatus> = {};

type SavedGuesses = { [index: number]: string[] };

function loadStats(): Stats {
  try {
    const raw = localStorage.getItem("wordMujiStats");
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    gamesPlayed: 0,
    gamesWon: 0,
    currentStreak: 0,
    maxStreak: 0,
    guessDistribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
  };
}

function saveStats(s: Stats) {
  localStorage.setItem("wordMujiStats", JSON.stringify(s));
}

function loadDaily() {
  const savedDate = localStorage.getItem("wordMujiDate");
  if (savedDate !== dateKey) {
    localStorage.setItem("wordMujiDate", dateKey);
    localStorage.setItem("wordMujiProgress", JSON.stringify({ currentIndex: 0 } as DailyProgress));
    localStorage.setItem("wordMujiCompleted", JSON.stringify(new Array(DAILY_PUZZLES).fill(false)));
    localStorage.removeItem("wordMujiGuesses");
    return;
  }
  try {
    const progress = JSON.parse(localStorage.getItem("wordMujiProgress") || "{}") as DailyProgress;
    if (typeof progress.currentIndex === "number") currentIndex = Math.min(Math.max(progress.currentIndex, 0), DAILY_PUZZLES - 1);
    const compArr = JSON.parse(localStorage.getItem("wordMujiCompleted") || "[]");
    if (Array.isArray(compArr)) completed = compArr.map(Boolean).slice(0, DAILY_PUZZLES);
    const sg = JSON.parse(localStorage.getItem("wordMujiGuesses") || "{}") as SavedGuesses;
    const g = sg[currentIndex] || [];
    guesses = g.map((x) => ({ guess: x }));
  } catch {}
}

function persistDaily() {
  localStorage.setItem("wordMujiProgress", JSON.stringify({ currentIndex } as DailyProgress));
  localStorage.setItem("wordMujiCompleted", JSON.stringify(completed));
  const sg = JSON.parse(localStorage.getItem("wordMujiGuesses") || "{}") as SavedGuesses;
  sg[currentIndex] = guesses.map((g) => g.guess);
  localStorage.setItem("wordMujiGuesses", JSON.stringify(sg));
}

function resetForNewPuzzle() {
  wordLength = (dailyWords[currentIndex] ?? "APPLE").length;
  guesses = [];
  currentInput = "";
  keyStatuses = {};
}

function renderProgress() {
  progressElement.innerHTML = "";
  const left = document.getElementById("progress-left") as HTMLSpanElement | null;
  const right = document.getElementById("progress-right") as HTMLSpanElement | null;
  if (left) left.textContent = `Puzzle ${currentIndex + 1} of ${DAILY_PUZZLES}`;
  const done = completed.filter(Boolean).length;
  if (right) right.textContent = `${done}/${DAILY_PUZZLES} completed`;
  for (let i = 0; i < DAILY_PUZZLES; i++) {
    const seg = document.createElement("div");
    seg.className = "seg";
    if (completed[i]) seg.classList.add("done");
    else if (i === currentIndex) seg.classList.add("current");
    progressElement.appendChild(seg);
  }
}

function renderHint() {
  const word = dailyWords[currentIndex] ?? "";
  hintElement.textContent = EMOJI_HINTS[word] || "❓❓❓";
}

function renderBoard() {
  boardElement.innerHTML = "";
  for (let r = 0; r < MAX_GUESSES; r++) {
    const row = document.createElement("div");
    row.className = "row";
    (row.style as any).gridTemplateColumns = `repeat(${wordLength}, 1fr)`;
    const rowGuess = guesses[r]?.guess ?? (r === guesses.length ? currentInput : "");
    for (let c = 0; c < wordLength; c++) {
      const tile = document.createElement("div");
      tile.className = "tile";
      const letter = rowGuess[c] ?? "";
      tile.textContent = letter;
      const status = guesses[r]?.statuses?.[c];
      if (status) tile.classList.add(status);
      else if (r === guesses.length) {
        tile.classList.add(letter ? "partial" : "empty");
      } else {
        tile.classList.add("empty");
      }
      row.appendChild(tile);
    }
    boardElement.appendChild(row);
  }
}

function buildKeyboard() {
  const rows = [
    "QWERTYUIOP".split(""),
    "ASDFGHJKL".split(""),
    ["ENTER", ..."ZXCVBNM".split(""), "⌫"],
  ];
  keyboardElement.innerHTML = "";
  rows.forEach((keys) => {
    const row = document.createElement("div");
    row.className = "key-row";
    keys.forEach((k) => {
      const key = document.createElement("div");
      const st = keyStatuses[k];
      key.className = "key" + (k.length > 1 ? " large" : "") + (st ? ` ${st}` : "");
      key.textContent = k;
      key.addEventListener("click", () => onKey(k));
      row.appendChild(key);
    });
    keyboardElement.appendChild(row);
  });
}

function updateKeyboardStatuses(guess: string, statuses: GuessStatus[]) {
  for (let i = 0; i < guess.length; i++) {
    const ch = guess.charAt(i);
    const st = statuses[i] ?? "absent";
    const prev = keyStatuses[ch] as GuessStatus | undefined;
    if (prev === "correct") continue;
    if (st === "correct") keyStatuses[ch] = "correct";
    else if (st === "present") keyStatuses[ch] = "present";
    else if (!prev) keyStatuses[ch] = "absent";
  }
}

function scoreSimple(guess: string, target: string): GuessStatus[] {
  const upGuess = guess.toUpperCase();
  const upTarget = target.toUpperCase();
  const out: GuessStatus[] = new Array(upGuess.length).fill("absent");
  for (let i = 0; i < upGuess.length; i++) {
    const g = upGuess.charAt(i);
    if (g === upTarget.charAt(i)) out[i] = "correct";
    else if (upTarget.includes(g)) out[i] = "present";
    else out[i] = "absent";
  }
  return out;
}

function nextLocalMidnightMs(): number {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return midnight.getTime() - now.getTime();
}

function showCompleteModal() {
  modalOverlay.classList.remove("hidden");
  modalComplete.style.display = "block";
  modalHelp.style.display = "none";
  modalStats.style.display = "none";
  const done = completed.filter(Boolean).length;
  const pct = Math.round((done / DAILY_PUZZLES) * 100);
  const ms = nextLocalMidnightMs();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  completeSummaryEl.innerHTML = `Completed: ${done}/${DAILY_PUZZLES} • Success: ${pct}%<br/>Next Challenge in ${h}h ${m}m ${s}s`;
}

function openHelp() {
  modalOverlay.classList.remove("hidden");
  modalHelp.style.display = "block";
  modalStats.style.display = "none";
  modalComplete.style.display = "none";
}

function openStats() {
  const s = loadStats();
  const totalWins = s.gamesWon;
  const totalPlayed = s.gamesPlayed;
  const winRate = totalPlayed ? Math.round((totalWins / totalPlayed) * 100) : 0;
  const dist = [1,2,3,4,5].map((k) => `${k}: ${s.guessDistribution[String(k)] || 0}`).join("<br/>");
  statsElement.innerHTML = `Played: ${totalPlayed}<br/>Won: ${totalWins}<br/>Win rate: ${winRate}%<br/>Streak: ${s.currentStreak} (max ${s.maxStreak})<br/><br/>Guess distribution:<br/>${dist}`;
  modalOverlay.classList.remove("hidden");
  modalStats.style.display = "block";
  modalHelp.style.display = "none";
  modalComplete.style.display = "none";
}

function closeModals() {
  modalOverlay.classList.add("hidden");
}

function updateTitle() {
  const idx = currentIndex + 1;
  // Logo is visual; keep an accessible title node hidden
  if (titleElement) titleElement.textContent = `WordEmoji • Puzzle ${idx} of ${DAILY_PUZZLES}`;
}

function renderAll() {
  updateTitle();
  renderProgress();
  renderHint();
  buildKeyboard();
  renderBoard();
}

function moveToNextPuzzle() {
  completed[currentIndex] = true;
  persistDaily();
  const next = currentIndex + 1;
  if (next >= DAILY_PUZZLES) {
    showCompleteModal();
    return;
  }
  currentIndex = next;
  resetForNewPuzzle();
  persistDaily();
  renderAll();
  setMessage(`Puzzle ${currentIndex + 1} of ${DAILY_PUZZLES}`, 1500);
}

function recordStats(win: boolean, guessesUsed?: number) {
  const s = loadStats();
  s.gamesPlayed += 1;
  const today = utcDateKey();
  if (win) {
    s.gamesWon += 1;
    if (guessesUsed && guessesUsed >= 1 && guessesUsed <= 5) {
      s.guessDistribution[String(guessesUsed)] = (s.guessDistribution[String(guessesUsed)] || 0) + 1;
    }
    if (s.lastWinDate) {
      const prev = new Date(s.lastWinDate + "T00:00:00Z");
      const current = new Date(today + "T00:00:00Z");
      const diffDays = Math.round((current.getTime() - prev.getTime()) / 86400000);
      if (diffDays === 1) s.currentStreak += 1;
      else if (diffDays > 1) s.currentStreak = 1;
    } else {
      s.currentStreak = 1;
    }
    s.lastWinDate = today;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  }
  saveStats(s);
}

function onKey(k: string) {
  if (completed[currentIndex]) return;
  if (k === "ENTER") {
    submitGuess();
    return;
  }
  if (k === "⌫") {
    currentInput = currentInput.slice(0, -1);
    renderBoard();
    return;
  }
  if (/^[A-Z]$/.test(k) && currentInput.length < wordLength) {
    currentInput += k;
    renderBoard();
  }
}

function submitGuess() {
  const target = dailyWords[currentIndex] ?? "";
  if (currentInput.length !== wordLength) {
    setMessage(`Word must be ${wordLength} letters`);
    shakeRow(guesses.length);
    return;
  }
  const guess = currentInput.toUpperCase();
  const statuses = scoreSimple(guess, target);
  guesses.push({ guess, statuses });
  updateKeyboardStatuses(guess, statuses);
  currentInput = "";
  renderAll();

  const solved = statuses.every((s) => s === "correct");
  const attempts = guesses.length;
  if (solved) {
    setMessage("Correct!", 1200);
    launchConfetti();
    recordStats(true, attempts);
    setTimeout(moveToNextPuzzle, 1200);
    return;
  }
  if (attempts >= MAX_GUESSES) {
    setMessage(`Puzzle Failed • ${target}`, 1500);
    recordStats(false);
    setTimeout(moveToNextPuzzle, 1200);
  }
  persistDaily();
}

window.addEventListener("keydown", (ev) => {
  const key = ev.key;
  if (key === "Enter") onKey("ENTER");
  else if (key === "Backspace") onKey("⌫");
  else if (/^[a-zA-Z]$/.test(key)) onKey(key.toUpperCase());
});

btnHelp.addEventListener("click", openHelp);
btnStats.addEventListener("click", openStats);
btnCloseHelp.addEventListener("click", closeModals);
btnCloseStats.addEventListener("click", closeModals);
btnViewStats.addEventListener("click", () => {
  closeModals();
  openStats();
});
btnShare.addEventListener("click", async () => {
  const done = completed.filter(Boolean).length;
  const text = `WordEmoji ${dateKey}: ${done}/${DAILY_PUZZLES} puzzles completed! 🎯`;
  try {
    if ((navigator as any).share) {
      await (navigator as any).share({ text });
      setMessage("Shared!", 1200);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      setMessage("Copied!", 1200);
    }
  } catch {}
});

modalOverlay.addEventListener("click", (e) => {
  if (e.target === modalOverlay) closeModals();
});

function initClient() {
  const savedDate = localStorage.getItem("wordMujiDate");
  dateKey = utcDateKey();
  if (savedDate !== dateKey) {
    dailyWords = pickDailyWords(dateKey);
    currentIndex = 0;
    completed = new Array(DAILY_PUZZLES).fill(false);
    localStorage.setItem("wordMujiDate", dateKey);
    localStorage.setItem("wordMujiProgress", JSON.stringify({ currentIndex } as DailyProgress));
    localStorage.setItem("wordMujiCompleted", JSON.stringify(completed));
    localStorage.removeItem("wordMujiGuesses");
  } else {
    dailyWords = pickDailyWords(dateKey);
    loadDaily();
  }

  resetForNewPuzzle();
  const sg = JSON.parse(localStorage.getItem("wordMujiGuesses") || "{}") as SavedGuesses;
  const g = sg[currentIndex] || [];
  guesses = g.map((x) => ({ guess: x, statuses: scoreSimple(x, dailyWords[currentIndex] ?? "") }));
  keyStatuses = {};
  for (const gr of guesses) if (gr.statuses) updateKeyboardStatuses(gr.guess, gr.statuses);

  renderAll();
  setMessage(`Puzzle ${currentIndex + 1} of ${DAILY_PUZZLES}`, 1200);
}

initClient();
