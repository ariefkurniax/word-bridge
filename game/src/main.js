// main.js — Word Bridge boot: reads the URL (seed / shot / autotest),
// creates the game, wires input to the rules, plays the sound cues, and
// renders after every move.

import { LEVELS } from "./levels.js";
import {
  createGame, startCanyon, pickTile, unpickLast, clearBuilt, typeLetter,
  builtWord, submitWord, useRope, useHint,
} from "./bridge.js";
import { renderAll } from "./render.js";
import { bindInput } from "./input.js";
import { applyShot, runAutotest } from "./shots.js";
import { playTileTick, playPlankLand, playReject, playFall, playWin, toggleMute } from "./sound.js";

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 1) || 1;
const shot = params.get("shot");
const autotest = params.get("autotest") === "1";

const els = {
  scene: document.getElementById("scene"),
  score: document.getElementById("hud-score"),
  plankCount: document.getElementById("hud-planks"),
  pips: document.getElementById("hud-pips"),
  canyonName: document.getElementById("hud-canyon"),
  ropes: document.getElementById("hud-ropes"),
  streak: document.getElementById("hud-streak"),
  streakWrap: document.getElementById("hud-streak-wrap"),
  strength: document.getElementById("hud-strength"),
  strengthWrap: document.getElementById("hud-strength-wrap"),
  chainStrip: document.getElementById("chain-strip"),
  nextLetter: document.getElementById("next-letter"),
  nextLetterLabel: document.getElementById("next-letter-label"),
  nextLetterBox: document.getElementById("next-letter-box"),
  runeBanner: document.getElementById("rune-banner"),
  previewBar: document.getElementById("preview-bar"),
  playArea: document.getElementById("play-area"),
  builtTiles: document.getElementById("built-tiles"),
  rack: document.getElementById("rack"),
  toast: document.getElementById("toast"),
  popup: document.getElementById("popup"),
  placeBtn: document.getElementById("place-btn"),
  clearBtn: document.getElementById("clear-btn"),
  hintBtn: document.getElementById("hint-btn"),
  ropeBtn: document.getElementById("rope-btn"),
  menuBtn: document.getElementById("menu-btn"),
  soundBtn: document.getElementById("sound-btn"),
  menu: document.getElementById("menu"),
  startBtn: document.getElementById("start-btn"),
  levelSelect: document.getElementById("level-select"),
  win: document.getElementById("win"),
  winStars: document.getElementById("win-stars"),
  winScore: document.getElementById("win-score"),
  winFlair: document.getElementById("win-flair"),
  winChain: document.getElementById("win-chain"),
  playAgainBtn: document.getElementById("play-again-btn"),
  nextCanyonBtn: document.getElementById("next-canyon-btn"),
  winMenuBtn: document.getElementById("win-menu-btn"),
  lose: document.getElementById("lose"),
  loseScore: document.getElementById("lose-score"),
  loseProgress: document.getElementById("lose-progress"),
  loseChain: document.getElementById("lose-chain"),
  retryBtn: document.getElementById("retry-btn"),
  loseMenuBtn: document.getElementById("lose-menu-btn"),
  status: document.getElementById("status"),
};

let state = createGame(0, seed);
let chosenLevel = 0;
let popupTimer = null;

function render() {
  renderAll(state, els, LEVELS);
  document.querySelectorAll("[data-level]").forEach((btn) => {
    btn.classList.toggle("chosen", Number(btn.dataset.level) === chosenLevel);
  });
  if (state.popup && !shot && !autotest) {
    clearTimeout(popupTimer);
    popupTimer = setTimeout(() => {
      state.popup = null;
      renderAll(state, els, LEVELS);
    }, 3200);
  }
}

function announce(message) {
  els.status.textContent = message;
}

// Sound follows the result of a move: thunk on a landed plank, buzz and
// crack on a rejection, the fall slide on the third crack, chimes on win.
function soundFor(result) {
  if (!result) return;
  if (result.lost) playFall();
  else if (result.won) playWin();
  else if (result.ok) playPlankLand(result.golden);
  else if (result.message) playReject();
}

const handlers = {
  onPickTile(index) {
    pickTile(state, index);
    playTileTick();
    render();
  },
  onUnpickTo(builtIndex) {
    state.built = state.built.slice(0, builtIndex);
    render();
  },
  onBackspace() {
    unpickLast(state);
    render();
  },
  onTypeLetter(letter) {
    if (state.phase !== "playing") return;
    typeLetter(state, letter);
    playTileTick();
    render();
  },
  onPlace() {
    if (state.phase === "menu") return handlers.onStart();
    const result = submitWord(state, builtWord(state));
    if (result.message) announce(result.message);
    soundFor(result);
    render();
  },
  onClear() {
    clearBuilt(state);
    render();
  },
  onRope() {
    const result = useRope(state);
    if (result.message) announce(result.message);
    soundFor(result);
    render();
  },
  onHint() {
    const result = useHint(state);
    if (result.message) announce(result.message);
    render();
  },
  onChooseLevel(index) {
    chosenLevel = index;
    state = createGame(index, seed);
    render();
  },
  onStart() {
    state = createGame(chosenLevel, seed);
    startCanyon(state);
    announce(`Crossing ${state.level.name}. Lay ${state.level.planks} word planks to reach the far cliff. Three wrong words on one plank and you fall!`);
    render();
  },
  onNextCanyon() {
    chosenLevel = Math.min(chosenLevel + 1, LEVELS.length - 1);
    handlers.onStart();
  },
  onMenu() {
    state = createGame(chosenLevel, seed);
    render();
  },
  onToggleSound() {
    const muted = toggleMute();
    els.soundBtn.textContent = muted ? "Sound off" : "Sound on";
  },
};

bindInput(els, handlers);

const api = {
  get state() {
    return state;
  },
  setState(next) {
    state = next;
  },
  seed,
  render,
  typeLetter: (ch) => typeLetter(state, ch),
};

if (autotest) {
  runAutotest(api);
} else if (shot) {
  applyShot(shot, api);
} else {
  render();
}
