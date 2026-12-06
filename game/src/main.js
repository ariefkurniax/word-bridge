// main.js — Word Bridge boot: reads the URL (seed / shot / autotest),
// creates the game, wires input to the rules, plays the sound cues, and
// renders after every move.

import { LEVELS, ENDLESS_INDEX } from "./levels.js";
import {
  createGame, startCanyon, pickTile, unpickLast, clearBuilt, typeLetter,
  builtWord, submitWord, useRope, useHint, swapTile,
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
  streakPips: document.getElementById("hud-streak-pips"),
  swaps: document.getElementById("hud-swaps"),
  swapsWrap: document.getElementById("hud-swaps-wrap"),
  tensionFill: document.getElementById("hud-tension-fill"),
  tensionLabel: document.getElementById("hud-tension-label"),
  tensionWrap: document.getElementById("hud-tension-wrap"),
  chainStrip: document.getElementById("chain-strip"),
  titleOverlay: document.getElementById("title-overlay"),
  nextLetter: document.getElementById("next-letter"),
  nextLetterLabel: document.getElementById("next-letter-label"),
  nextLetterBox: document.getElementById("next-letter-box"),
  feedbackZone: document.getElementById("feedback-zone"),
  fzContext: document.getElementById("fz-context"),
  fzResult: document.getElementById("fz-result"),
  fzPreview: document.getElementById("fz-preview"),
  playArea: document.getElementById("play-area"),
  builtTiles: document.getElementById("built-tiles"),
  rack: document.getElementById("rack"),
  placeBtn: document.getElementById("place-btn"),
  clearBtn: document.getElementById("clear-btn"),
  hintBtn: document.getElementById("hint-btn"),
  swapBtn: document.getElementById("swap-btn"),
  ropeBtn: document.getElementById("rope-btn"),
  menuBtn: document.getElementById("menu-btn"),
  soundBtn: document.getElementById("sound-btn"),
  menuBar: document.getElementById("menu-bar"),
  startBtn: document.getElementById("start-btn"),
  howtoBtn: document.getElementById("howto-btn"),
  howtoSheet: document.getElementById("howto-sheet"),
  howtoClose: document.getElementById("howto-close"),
  levelSelect: document.getElementById("level-select"),
  endlessBest: document.getElementById("endless-best"),
  win: document.getElementById("win"),
  winStars: document.getElementById("win-stars"),
  winGrade: document.getElementById("win-grade"),
  winScore: document.getElementById("win-score"),
  winFlair: document.getElementById("win-flair"),
  winChain: document.getElementById("win-chain"),
  playAgainBtn: document.getElementById("play-again-btn"),
  nextCanyonBtn: document.getElementById("next-canyon-btn"),
  tryEndlessBtn: document.getElementById("try-endless-btn"),
  winMenuBtn: document.getElementById("win-menu-btn"),
  lose: document.getElementById("lose"),
  loseTitle: document.getElementById("lose-title"),
  loseGrade: document.getElementById("lose-grade"),
  loseScore: document.getElementById("lose-score"),
  loseProgress: document.getElementById("lose-progress"),
  loseChain: document.getElementById("lose-chain"),
  retryBtn: document.getElementById("retry-btn"),
  loseEndlessBtn: document.getElementById("lose-endless-btn"),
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
  els.startBtn.textContent = chosenLevel === ENDLESS_INDEX ? "Start Endless ∞" : "Start crossing →";
  if (state.popup && !shot && !autotest) {
    clearTimeout(popupTimer);
    popupTimer = setTimeout(() => {
      state.popup = null;
      renderAll(state, els, LEVELS);
    }, 3400);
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
    // In swap mode a tile tap spends the banked swap on that tile
    // instead of picking it into the word.
    if (state.swapArmed) {
      const result = swapTile(state, index);
      if (result.message) announce(result.message);
      if (result.ok) playPlankLand(false);
      else playReject();
      render();
      return;
    }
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
    state.swapArmed = false;
    typeLetter(state, letter);
    playTileTick();
    render();
  },
  onPlace() {
    if (state.phase === "menu") return handlers.onStart();
    state.swapArmed = false;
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
  onSwapArm() {
    if (state.phase !== "playing" || state.swaps <= 0) return;
    state.swapArmed = !state.swapArmed;
    announce(state.swapArmed ? "Swap armed: tap a rack tile to trade it for a new letter." : "Swap disarmed.");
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
    announce(
      state.endless
        ? `Endless Canyon. Chain word planks for as long as you can — best score ${state.bestEndless.score}. Three wrong words on one plank and the run ends!`
        : `Crossing ${state.level.name}. Lay ${state.level.planks} word planks to reach the far cliff. Three wrong words on one plank and you fall!`
    );
    render();
  },
  onNextCanyon() {
    chosenLevel = Math.min(chosenLevel + 1, 2);
    handlers.onStart();
  },
  onTryEndless() {
    chosenLevel = ENDLESS_INDEX;
    handlers.onStart();
  },
  onMenu() {
    state = createGame(chosenLevel, seed);
    els.howtoSheet.hidden = true;
    render();
  },
  onToggleHowto() {
    els.howtoSheet.hidden = !els.howtoSheet.hidden;
  },
  onCloseHowto() {
    els.howtoSheet.hidden = true;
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
