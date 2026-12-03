// bridge.js — the Word Bridge game state and rules: laying word planks,
// rune checks, scoring, ropes, and winning. No DOM code lives here; the
// renderer reads the state this module returns.

import { LEVELS, RUNE_KINDS, runeSatisfied, runeBrokenReason } from "./levels.js";
import { isWord, canBuildFromRack, pickSolution, makeRack, findBuildableWord } from "./words.js";

export const RACK_SIZE = 9;
export const START_ROPES = 3;
export const RUNE_BONUS = 25;
export const LONG_WORD_BONUS = 15;

// Deterministic random source (mulberry32) so a ?seed= replays identically.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Points for one placed word: length squared, plus the rune bonus when the
// plank carries a rune, plus a chain bonus for words of 7+ letters.
export function scoreWord(word, rune) {
  let points = word.length * word.length;
  if (rune) points += RUNE_BONUS;
  if (word.length >= 7) points += LONG_WORD_BONUS;
  return points;
}

// Fresh game state for one canyon. `phase` is "menu", "playing" or "won".
export function createGame(levelIndex, seed) {
  const level = LEVELS[levelIndex];
  const rng = mulberry32(seed * 1000 + levelIndex * 77 + 13);
  const state = {
    levelIndex,
    level,
    seed,
    rng,
    phase: "menu",
    planks: [],
    score: 0,
    ropes: START_ROPES,
    rack: [],
    solution: null,
    rune: null,
    built: [],
    feedback: null,
    popup: null,
    shake: false,
    lastPlaced: null,
  };
  // Deal the first rack right away so the menu backdrop already shows tiles.
  dealPlank(state);
  return state;
}

// The letter the next plank's word must start with.
export function requiredLetter(state) {
  const prev = state.planks.length > 0 ? state.planks[state.planks.length - 1].word : state.level.startWord;
  return prev[prev.length - 1];
}

// Chooses the rune for the plank about to be laid (or null). Retries a few
// rune kinds until one has a dictionary solution from this start letter, so
// a rune plank is never impossible.
function chooseRune(state) {
  const plankIndex = state.planks.length;
  if (!state.level.runePlanks.includes(plankIndex)) return null;
  const start = requiredLetter(state);
  for (let attempt = 0; attempt < 8; attempt++) {
    const kind = RUNE_KINDS[Math.floor(state.rng() * RUNE_KINDS.length)];
    const rune = kind.make(state.rng);
    if (pickSolution(start, rune, state.rng, runeSatisfied)) return rune;
  }
  return null;
}

// Deals the rack for the next plank: a hidden solution word (always
// buildable from the rack) plus distractor tiles.
export function dealPlank(state) {
  const start = requiredLetter(state);
  state.rune = chooseRune(state);
  state.solution = pickSolution(start, state.rune, state.rng, runeSatisfied);
  if (!state.solution) {
    state.rune = null;
    state.solution = pickSolution(start, null, state.rng, runeSatisfied);
  }
  state.rack = makeRack(state.solution, state.rng);
  state.built = [];
}

// Starts (or restarts) the canyon in this state.
export function startCanyon(state) {
  state.planks = [];
  state.score = 0;
  state.ropes = START_ROPES;
  state.feedback = null;
  state.popup = null;
  state.lastPlaced = null;
  state.phase = "playing";
  dealPlank(state);
}

// The word the player has built from rack tiles so far.
export function builtWord(state) {
  return state.built.map((i) => state.rack[i]).join("");
}

// Adds the rack tile at `index` to the word being built.
export function pickTile(state, index) {
  if (state.phase !== "playing") return;
  if (state.built.includes(index)) return;
  state.built.push(index);
  state.shake = false;
}

// Removes the last built letter (Backspace / tapping a built tile).
export function unpickLast(state) {
  state.built.pop();
}

// Clears the word being built back to an empty plank slot.
export function clearBuilt(state) {
  state.built = [];
}

// Types one letter: picks the first unused rack tile with that letter.
export function typeLetter(state, letter) {
  const idx = state.rack.findIndex((t, i) => t === letter && !state.built.includes(i));
  if (idx >= 0) pickTile(state, idx);
}

// Places a word on the bridge if the rules allow it. Returns a result the
// renderer turns into feedback: { ok, message, points, runeBonus, won }.
export function submitWord(state, rawWord) {
  const word = (rawWord || "").toLowerCase();
  const start = requiredLetter(state);
  const reject = (message) => {
    state.feedback = { ok: false, message };
    state.shake = true;
    return { ok: false, message };
  };
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (word.length < 3) return reject("A plank word needs at least 3 letters.");
  if (word[0] !== start) return reject(`This plank must start with ${start.toUpperCase()} — the last letter of the plank before it.`);
  if (!canBuildFromRack(word, state.rack)) return reject("Those letters are not all in your rack.");
  if (!isWord(word)) return reject(`"${word.toUpperCase()}" is not in the word list. Try another word.`);
  if (state.rune && !runeSatisfied(state.rune, word)) return reject(runeBrokenReason(state.rune, word));

  const points = scoreWord(word, state.rune);
  const runeBonus = state.rune ? RUNE_BONUS : 0;
  state.planks.push({ word, rune: state.rune, points });
  state.score += points;
  state.lastPlaced = word;
  state.popup = { points, runeBonus, longBonus: word.length >= 7 ? LONG_WORD_BONUS : 0, word };
  const won = state.planks.length >= state.level.planks;
  state.feedback = {
    ok: true,
    message: won
      ? `The last plank lands — you crossed ${state.level.name}!`
      : `${word.toUpperCase()} holds firm. The explorer steps on.`,
  };
  if (won) {
    state.phase = "won";
    state.built = [];
  } else {
    dealPlank(state);
  }
  return { ok: true, points, runeBonus, won, message: state.feedback.message };
}

// Spends one rope: the best buildable word is laid automatically.
export function useRope(state) {
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (state.ropes <= 0) {
    state.feedback = { ok: false, message: "No ropes left — this plank is yours to solve." };
    return { ok: false, message: state.feedback.message };
  }
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, scoreWord) || state.solution;
  state.ropes -= 1;
  const result = submitWord(state, word);
  if (result.ok) {
    state.feedback = { ok: true, message: `Rope used: ${word.toUpperCase()} swings into place. ${state.ropes} rope${state.ropes === 1 ? "" : "s"} left.` };
  }
  return result;
}

// Stars for a finished canyon: ropes saved are what counts.
export function starsFor(state) {
  if (state.ropes >= 3) return 3;
  if (state.ropes === 2) return 2;
  return 1;
}
