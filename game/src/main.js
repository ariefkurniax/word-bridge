// main.js — Word Bridge boot: reads the URL (seed / shot / autotest),
// creates the game, wires input to the rules, and renders after every move.

import { LEVELS } from "./levels.js";
import {
  createGame, startCanyon, pickTile, unpickLast, clearBuilt, typeLetter,
  builtWord, submitWord, useRope, useHint,
} from "./bridge.js";
import { renderAll } from "./render.js";
import { bindInput } from "./input.js";
import { applyShot, runAutotest } from "./shots.js";

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 1) || 1;
const shot = params.get("shot");
const autotest = params.get("autotest") === "1";

const els = {
  scene: document.getElementById("scene"),
  score: document.getElementById("hud-score"),
  plankCount: document.getElementById("hud-planks"),
  canyonName: document.getElementById("hud-canyon"),
  ropes: document.getElementById("hud-ropes"),
  streak: document.getElementById("hud-streak"),
  streakWrap: document.getElementById("hud-streak-wrap"),
  chainStrip: document.getElementById("chain-strip"),
  nextLetter: document.getElementById("next-letter"),
  nextLetterLabel: document.getElementById("next-letter-label"),
  nextLetterBox: document.getElementById("next-letter-box"),
  runeBanner: document.getElementById("rune-banner"),
  builtTiles: document.getElementById("built-tiles"),
  rack: document.getElementById("rack"),
  toast: document.getElementById("toast"),
  popup: document.getElementById("popup"),
  placeBtn: document.getElementById("place-btn"),
  clearBtn: document.getElementById("clear-btn"),
  hintBtn: document.getElementById("hint-btn"),
  ropeBtn: document.getElementById("rope-btn"),
  menuBtn: document.getElementById("menu-btn"),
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
    }, 2600);
  }
}

function announce(message) {
  els.status.textContent = message;
}

const handlers = {
  onPickTile(index) {
    pickTile(state, index);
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
    render();
  },
  onPlace() {
    if (state.phase === "menu") return handlers.onStart();
    const result = submitWord(state, builtWord(state));
    if (result.message) announce(result.message);
    render();
  },
  onClear() {
    clearBuilt(state);
    render();
  },
  onRope() {
    const result = useRope(state);
    if (result.message) announce(result.message);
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
    announce(`Crossing ${state.level.name}. Lay ${state.level.planks} word planks to reach the far cliff.`);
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
};

bindInput(els, handlers);

const api = {
  get state() {
    return state;
  },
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
