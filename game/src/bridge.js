// bridge.js — the Word Bridge game state and rules: laying word planks,
// rune checks, scoring, ropes, and winning. No DOM code lives here; the
// renderer reads the state this module returns.

import { LEVELS, RUNE_KINDS, runeSatisfied, runeBrokenReason } from "./levels.js";
import { isWord, canBuildFromRack, pickSolution, makeRack, findBuildableWord } from "./words.js";

export const RACK_SIZE = 9;
export const START_ROPES = 3;
export const RUNE_BONUS = 25;
export const LONG_WORD_BONUS = 15;
export const STREAK_MIN_LENGTH = 6;
export const MAX_MULTIPLIER = 4;
export const GOLDEN_EVERY = 3;
export const HINT_COST = 10;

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

// Base points for one word before streak and golden factors: length
// squared, plus the rune bonus, plus a chain bonus for words of 7+ letters.
// The solver uses this to compare candidate words.
export function scoreWord(word, rune) {
  let points = word.length * word.length;
  if (rune) points += RUNE_BONUS;
  if (word.length >= 7) points += LONG_WORD_BONUS;
  return points;
}

// Every third plank (3rd, 6th, 9th…) is golden and scores double.
export function isGoldenPlank(plankIndex) {
  return (plankIndex + 1) % GOLDEN_EVERY === 0;
}

// The multiplier the NEXT 6+ letter word will earn: consecutive long words
// build it ×2, ×3, ×4. A short word resets the streak to ×1.
export function nextMultiplier(state) {
  return Math.min(1 + state.streak, MAX_MULTIPLIER);
}

// Full scoring for laying `word` as the next plank: base length² scaled by
// the streak multiplier (6+ letter words only) and doubled on a golden
// plank, then the flat rune and long-word bonuses on top.
export function scorePlank(state, word) {
  const base = word.length * word.length;
  const multiplier = word.length >= STREAK_MIN_LENGTH ? nextMultiplier(state) : 1;
  const golden = isGoldenPlank(state.planks.length);
  const runeBonus = state.rune ? RUNE_BONUS : 0;
  const longBonus = word.length >= 7 ? LONG_WORD_BONUS : 0;
  const points = base * multiplier * (golden ? 2 : 1) + runeBonus + longBonus;
  return { points, base, multiplier, golden, runeBonus, longBonus };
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
    streak: 0,
    bestStreak: 1,
    hintsTotal: 0,
    hintLevel: 0,
    hintText: null,
    hintOffered: false,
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
  state.hintLevel = 0;
  state.hintText = null;
  state.hintOffered = false;
}

// Starts (or restarts) the canyon in this state.
export function startCanyon(state) {
  state.planks = [];
  state.score = 0;
  state.ropes = START_ROPES;
  state.streak = 0;
  state.bestStreak = 1;
  state.hintsTotal = 0;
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
// renderer turns into feedback: { ok, message, points, multiplier, golden,
// runeBonus, won }. A rejection keeps its exact reason and offers a hint.
export function submitWord(state, rawWord) {
  const word = (rawWord || "").toLowerCase();
  const start = requiredLetter(state);
  const reject = (message) => {
    state.hintOffered = true;
    const full = `${message} Tap Hint for a clue (−${HINT_COST}).`;
    state.feedback = { ok: false, message: full };
    state.shake = true;
    return { ok: false, message: full };
  };
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (word.length < 3) return reject("A plank word needs at least 3 letters.");
  if (word[0] !== start) return reject(`This plank must start with ${start.toUpperCase()} — the last letter of the plank before it.`);
  if (!canBuildFromRack(word, state.rack)) return reject("Those letters are not all in your rack.");
  if (!isWord(word)) return reject(`"${word.toUpperCase()}" is not in the word list. Try another word.`);
  if (state.rune && !runeSatisfied(state.rune, word)) return reject(runeBrokenReason(state.rune, word));

  const scored = scorePlank(state, word);
  state.planks.push({ word, rune: state.rune, golden: scored.golden, multiplier: scored.multiplier, points: scored.points });
  state.score += scored.points;
  if (word.length >= STREAK_MIN_LENGTH) {
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, scored.multiplier);
  } else {
    state.streak = 0;
  }
  state.lastPlaced = word;
  state.popup = { ...scored, word };
  const won = state.planks.length >= state.level.planks;
  state.feedback = {
    ok: true,
    message: won
      ? `The last plank lands — you crossed ${state.level.name}!`
      : scored.multiplier > 1
        ? `${word.toUpperCase()} holds firm — streak ×${scored.multiplier}! The explorer steps on.`
        : `${word.toUpperCase()} holds firm. The explorer steps on.`,
  };
  if (won) {
    state.phase = "won";
    state.built = [];
  } else {
    dealPlank(state);
  }
  return { ok: true, points: scored.points, multiplier: scored.multiplier, golden: scored.golden, runeBonus: scored.runeBonus, won, message: state.feedback.message };
}

// Spends one rope: the best buildable word is laid automatically.
export function useRope(state) {
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (state.ropes <= 0) {
    state.feedback = { ok: false, message: "No ropes left — this plank is yours to solve." };
    return { ok: false, message: state.feedback.message };
  }
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scorePlank(state, w).points) || state.solution;
  state.ropes -= 1;
  const result = submitWord(state, word);
  if (result.ok) {
    state.feedback = { ok: true, message: `Rope used: ${word.toUpperCase()} swings into place. ${state.ropes} rope${state.ropes === 1 ? "" : "s"} left.` };
  }
  return result;
}

// Buys a clue about this plank's hidden solution for HINT_COST points.
// The first hint names the word's length and fit; each further hint reveals
// one more letter of the solution, last letter first (it plans the chain).
export function useHint(state) {
  if (state.phase !== "playing" || !state.solution) return { ok: false, message: "" };
  state.score = Math.max(0, state.score - HINT_COST);
  state.hintsTotal += 1;
  state.hintLevel += 1;
  state.hintOffered = false;
  const sol = state.solution;
  const start = requiredLetter(state).toUpperCase();
  const fit = state.rune ? " fits the rune" : " holds this plank";
  let text;
  if (state.hintLevel === 1) {
    text = `Hint: a ${sol.length}-letter word starting with ${start}${fit}.`;
  } else {
    const revealOrder = [sol.length - 1, 1, Math.floor(sol.length / 2), 2, sol.length - 2, 3, sol.length - 3];
    const revealed = new Set([0, ...revealOrder.slice(0, state.hintLevel - 1)]);
    const pattern = sol
      .split("")
      .map((ch, i) => (revealed.has(i) ? ch.toUpperCase() : "·"))
      .join(" ");
    text = `Hint: ${pattern} — a ${sol.length}-letter word${fit}.`;
  }
  state.hintText = text;
  state.feedback = { ok: true, message: text };
  return { ok: true, message: text };
}

// Stars for a finished canyon: ropes saved are what counts.
export function starsFor(state) {
  if (state.ropes >= 3) return 3;
  if (state.ropes === 2) return 2;
  return 1;
}
