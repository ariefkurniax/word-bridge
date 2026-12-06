// bridge.js — the Word Bridge game state and rules: laying word planks,
// rune checks, scoring, cracks, ropes, hints, the next-letter forecast,
// the Endless Canyon score-chase, and winning or falling.
// No DOM code lives here; the renderer reads the state this module returns.
//
// The twist: every plank is a word, and every word must start with the
// last letter of the plank before it, so the word you lay also chooses
// the letter you must play next. The forecast makes that choice explicit:
// before you commit, the preview tells you which letter your word hands
// on and how hard that letter will be to start from. Bold endings
// (J, Q, X, Z, K, V) pay a bonus but leave a hard letter to start from.
// Wrong words crack the plank: three cracks and the bridge gives way.

import { LEVELS, RUNE_KINDS, runeSatisfied, runeBrokenReason, runeMissing } from "./levels.js";
import { isWord, canBuildFromRack, letterCounts, pickSolution, makeRack, findBuildableWord, continuationCount } from "./words.js";

export const RACK_SIZE = 9;
export const START_ROPES = 3;
export const RUNE_BONUS = 25;
export const LONG_WORD_BONUS = 15;
export const PERFECT_BONUS = 20;
export const ECHO_BONUS = 10;
export const BOLD_BONUS = 10;
export const STREAK_MIN_LENGTH = 6;
export const MAX_MULTIPLIER = 4;
export const GOLDEN_EVERY = 3;
export const HINT_COST = 10;
export const MAX_CRACKS = 3;
export const RARE_ENDINGS = "jqxzkv";
export const ENDLESS_ROPE_EVERY = 10;

const BEST_KEY = "wordbridge-endless-best";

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

// True when the word ends on a rare letter: a bold ending pays a bonus
// but forces the next plank to start from that hard letter.
export function isBoldEnding(word) {
  return word.length > 0 && RARE_ENDINGS.includes(word[word.length - 1]);
}

// The next-letter forecast for a word about to be laid: the letter it
// hands to the next plank, how many dictionary words start with that
// letter, and a plain difficulty read. This is the game's central
// decision made visible — an easy hand-on keeps the chain flowing, a
// bold ending banks +10 and dares you to start from a hard letter.
export function forecastFor(word) {
  const letter = word[word.length - 1];
  const count = continuationCount(letter);
  const bold = RARE_ENDINGS.includes(letter);
  const band = count >= 70 ? "easy" : count >= 28 ? "steady" : count >= 12 ? "tricky" : "hard";
  const label = bold
    ? `Hands on ${letter.toUpperCase()} — bold +${BOLD_BONUS}, ${band} start`
    : `Hands on ${letter.toUpperCase()} — ${band} next`;
  return { letter, count, band, bold, label };
}

// Full scoring for laying `word` as the next plank: base length² scaled by
// the streak multiplier (6+ letter words only) and doubled on a golden
// plank, then the flat bonuses on top — rune +25, long word +15, perfect
// plank +20 (7+ letters laid with no cracks), echo tile +10 (the glowing
// rack tile was used), bold ending +10 (ends on J, Q, X, Z, K or V).
export function scorePlank(state, word, echoUsed = false) {
  const base = word.length * word.length;
  const multiplier = word.length >= STREAK_MIN_LENGTH ? nextMultiplier(state) : 1;
  const golden = isGoldenPlank(state.planks.length);
  const runeBonus = state.rune ? RUNE_BONUS : 0;
  const longBonus = word.length >= 7 ? LONG_WORD_BONUS : 0;
  const perfect = word.length >= 7 && state.cracks === 0;
  const perfectBonus = perfect ? PERFECT_BONUS : 0;
  const echoBonus = echoUsed ? ECHO_BONUS : 0;
  const boldBonus = isBoldEnding(word) ? BOLD_BONUS : 0;
  const points = base * multiplier * (golden ? 2 : 1) + runeBonus + longBonus + perfectBonus + echoBonus + boldBonus;
  return { points, base, multiplier, golden, runeBonus, longBonus, perfect, perfectBonus, echoBonus, boldBonus };
}

// The best Endless run so far, kept in localStorage when the browser
// allows it and in memory otherwise. { score, planks } — score first.
let memoryBest = { score: 0, planks: 0 };
export function loadBestEndless() {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(BEST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.score === "number") return { score: parsed.score, planks: parsed.planks || 0 };
      }
    }
  } catch {
    // Storage blocked (private mode, headless): fall through to memory.
  }
  return { ...memoryBest };
}

export function saveBestEndless(best) {
  memoryBest = { ...best };
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // In-memory best still stands for this session.
  }
}

// Fresh game state for one canyon (or Endless). `phase` is "menu",
// "playing", "won" or "lost" (the plank cracked through and the
// explorer fell). Endless never reaches "won": the run ends at the fall.
export function createGame(levelIndex, seed) {
  const level = LEVELS[levelIndex];
  const rng = mulberry32(seed * 1000 + levelIndex * 77 + 13);
  const state = {
    levelIndex,
    level,
    endless: Boolean(level.endless),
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
    cracks: 0,
    perfectCount: 0,
    rack: [],
    echoIndex: -1,
    solution: null,
    rune: null,
    built: [],
    feedback: null,
    popup: null,
    shake: false,
    lastPlaced: null,
    bestEndless: loadBestEndless(),
    newBest: false,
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

// Whether the plank about to be laid carries a rune. Fixed canyons list
// their rune planks; Endless deals a rune on every third plank from the
// third on, plus the occasional surprise — always through the same
// solvability retry below, so an Endless rune is never impossible.
function plankHasRune(state) {
  const plankIndex = state.planks.length;
  if (state.endless) {
    if (plankIndex < 2) return false;
    if (plankIndex % 3 === 2) return true;
    return state.rng() < 0.2;
  }
  return state.level.runePlanks.includes(plankIndex);
}

// Chooses the rune for the plank about to be laid (or null). Retries a few
// rune kinds until one has a dictionary solution from this start letter, so
// a rune plank is never impossible.
function chooseRune(state) {
  if (!plankHasRune(state)) return null;
  const start = requiredLetter(state);
  for (let attempt = 0; attempt < 12; attempt++) {
    const kind = RUNE_KINDS[Math.floor(state.rng() * RUNE_KINDS.length)];
    const rune = kind.make(state.rng);
    if (pickSolution(start, rune, state.rng, runeSatisfied)) return rune;
  }
  return null;
}

// Deals the rack for the next plank: a hidden solution word (always
// buildable from the rack) plus distractor tiles. One tile glows as the
// echo tile: build your word with it for +10. A fresh plank starts with
// no cracks. Endless uses this exact generator, so every Endless rack
// carries the same solvability proof as a canyon rack.
export function dealPlank(state) {
  const start = requiredLetter(state);
  state.rune = chooseRune(state);
  state.solution = pickSolution(start, state.rune, state.rng, runeSatisfied);
  if (!state.solution) {
    state.rune = null;
    state.solution = pickSolution(start, null, state.rng, runeSatisfied);
  }
  state.rack = makeRack(state.solution, state.rng);
  state.echoIndex = Math.floor(state.rng() * state.rack.length);
  state.built = [];
  state.cracks = 0;
  state.hintLevel = 0;
  state.hintText = null;
  state.hintOffered = false;
}

// True when the current rack provably holds a legal word for this plank:
// the hidden solution is buildable from the tiles and the solver finds a
// buildable word through the same path the rope button uses. The
// autotest asserts this for every rack it deals, Endless included.
export function rackProvenSolvable(state) {
  if (!state.solution) return false;
  if (!canBuildFromRack(state.solution, state.rack)) return false;
  if (state.solution[0] !== requiredLetter(state)) return false;
  if (state.rune && !runeSatisfied(state.rune, state.solution)) return false;
  const found = findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scoreWord(w, state.rune));
  return found !== null;
}

// Starts (or restarts) the canyon in this state.
export function startCanyon(state) {
  state.planks = [];
  state.score = 0;
  state.ropes = START_ROPES;
  state.streak = 0;
  state.bestStreak = 1;
  state.hintsTotal = 0;
  state.perfectCount = 0;
  state.feedback = null;
  state.popup = null;
  state.lastPlaced = null;
  state.newBest = false;
  state.bestEndless = loadBestEndless();
  state.phase = "playing";
  dealPlank(state);
}

// The word the player has built from rack tiles so far.
export function builtWord(state) {
  return state.built.map((i) => state.rack[i]).join("");
}

// True when the glowing echo tile is part of the word being built.
export function echoUsed(state) {
  return state.built.includes(state.echoIndex);
}

// Rack tile indices that spell `word`, preferring the echo tile for its
// letter. Returns null when the rack cannot spell the word. The rope and
// the autotest lay words through this, the same tiles a player clicks.
export function buildIndicesForWord(state, word) {
  const used = new Set();
  const indices = [];
  for (const ch of word.toLowerCase()) {
    let pick = -1;
    if (state.rack[state.echoIndex] === ch && !used.has(state.echoIndex)) {
      pick = state.echoIndex;
    } else {
      pick = state.rack.findIndex((t, i) => t === ch && !used.has(i));
    }
    if (pick < 0) return null;
    used.add(pick);
    indices.push(pick);
  }
  return indices;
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

// Types one letter: picks the first unused rack tile with that letter,
// preferring the echo tile so typing earns the echo bonus too.
export function typeLetter(state, letter) {
  if (state.rack[state.echoIndex] === letter && !state.built.includes(state.echoIndex)) {
    pickTile(state, state.echoIndex);
    return;
  }
  const idx = state.rack.findIndex((t, i) => t === letter && !state.built.includes(i));
  if (idx >= 0) pickTile(state, idx);
}

// Live read on the word being built, for the feedback zone: every rule as
// a check with its exact state, the points it would score, and — when the
// word is valid — the next-letter forecast: which letter it hands on, how
// hard that start will be, and whether the next plank is golden.
// Nothing here mutates the game.
export function previewWord(state) {
  const word = builtWord(state);
  const start = requiredLetter(state);
  const checks = [];
  checks.push({
    label: `Starts with ${start.toUpperCase()}`,
    ok: word.length > 0 && word[0] === start,
    detail: word.length === 0 ? "pick a tile" : word[0] === start ? "chain holds" : `starts with ${word[0].toUpperCase()}`,
  });
  checks.push({
    label: "3+ letters",
    ok: word.length >= 3,
    detail: word.length >= 3 ? `${word.length} letters` : `${word.length} of 3`,
  });
  const wordOk = word.length >= 3 && isWord(word);
  checks.push({
    label: "Real word",
    ok: wordOk,
    detail: word.length < 3 ? "keep building" : wordOk ? "in the word list" : "not in the word list",
  });
  if (state.rune) {
    const missing = runeMissing(state.rune, word);
    checks.push({
      label: "Rune +25",
      ok: missing === null,
      detail: missing === null ? "rune satisfied" : missing,
    });
  }
  const submittable = checks.every((c) => c.ok);
  const scored = submittable ? scorePlank(state, word, echoUsed(state)) : null;
  return {
    word,
    checks,
    submittable,
    points: scored ? scored.points : null,
    scored,
    echoUsed: echoUsed(state),
    bold: isBoldEnding(word),
    nextLetter: word.length > 0 ? word[word.length - 1] : null,
    forecast: submittable ? forecastFor(word) : null,
    nextGolden: submittable ? isGoldenPlank(state.planks.length + 1) : false,
  };
}

// The first letter of `word` the rack cannot supply, for exact rejections.
function firstMissingLetter(word, rack) {
  const need = letterCounts(word);
  const have = letterCounts(rack.join(""));
  for (const ch of word) {
    if ((have[ch] || 0) < need[ch]) return ch;
  }
  return null;
}

// Places a word on the bridge if the rules allow it. Returns a result the
// renderer turns into feedback: { ok, message, points, multiplier, golden,
// runeBonus, won, lost }. A rejection keeps its exact reason, cracks the
// plank, and offers a hint; the third crack drops the explorer. In
// Endless the fall ends the run and banks the score against the best.
export function submitWord(state, rawWord) {
  const word = (rawWord || "").toLowerCase();
  const start = requiredLetter(state);
  const reject = (message) => {
    state.cracks += 1;
    state.shake = true;
    state.popup = null;
    if (state.cracks >= MAX_CRACKS) {
      state.phase = "lost";
      if (state.endless && state.score > state.bestEndless.score) {
        state.bestEndless = { score: state.score, planks: state.planks.length };
        state.newBest = true;
        saveBestEndless(state.bestEndless);
      }
      state.feedback = {
        ok: false,
        message: state.endless
          ? `${message} That was the third crack — the Endless run ends at ${state.planks.length} planks!`
          : `${message} That was the third crack — the plank gave way and the explorer fell into the river!`,
      };
      return { ok: false, lost: true, message: state.feedback.message };
    }
    state.hintOffered = true;
    const full = `${message} Plank crack ${state.cracks} of ${MAX_CRACKS}. Tap Hint for a clue (−${HINT_COST}).`;
    state.feedback = { ok: false, message: full };
    return { ok: false, message: full };
  };
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (word.length < 3) return reject("A plank word needs at least 3 letters.");
  if (word[0] !== start) return reject(`This plank must start with ${start.toUpperCase()} — the last letter of the plank before it.`);
  if (!canBuildFromRack(word, state.rack)) {
    const missing = firstMissingLetter(word, state.rack);
    return reject(`Your rack cannot spell that: no ${missing ? missing.toUpperCase() : ""} tile left for it.`);
  }
  if (!isWord(word)) return reject(`"${word.toUpperCase()}" is not in the word list. Try another word.`);
  if (state.rune && !runeSatisfied(state.rune, word)) return reject(runeBrokenReason(state.rune, word));

  const usedEcho = builtWord(state) === word && echoUsed(state);
  const scored = scorePlank(state, word, usedEcho);
  state.planks.push({
    word,
    rune: state.rune,
    golden: scored.golden,
    multiplier: scored.multiplier,
    points: scored.points,
    perfect: scored.perfect,
    echo: usedEcho,
    bold: scored.boldBonus > 0,
  });
  state.score += scored.points;
  if (scored.perfect) state.perfectCount += 1;
  if (word.length >= STREAK_MIN_LENGTH) {
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, scored.multiplier);
  } else {
    state.streak = 0;
  }
  state.lastPlaced = word;
  state.popup = { ...scored, word };
  const won = !state.endless && state.planks.length >= state.level.planks;
  let ropeNote = "";
  if (state.endless && state.planks.length % ENDLESS_ROPE_EVERY === 0 && state.ropes < START_ROPES) {
    state.ropes += 1;
    ropeNote = ` ${state.planks.length} planks — a rope is restored!`;
  }
  state.feedback = {
    ok: true,
    message:
      (won
        ? `The last plank lands — you crossed ${state.level.name}!`
        : scored.perfect
          ? `${word.toUpperCase()} lands perfect — no cracks! The explorer steps on.`
          : scored.multiplier > 1
            ? `${word.toUpperCase()} holds firm — streak ×${scored.multiplier}! The explorer steps on.`
            : `${word.toUpperCase()} holds firm. The explorer steps on.`) + ropeNote,
  };
  if (won) {
    state.phase = "won";
    state.built = [];
  } else {
    dealPlank(state);
  }
  return {
    ok: true,
    points: scored.points,
    multiplier: scored.multiplier,
    golden: scored.golden,
    runeBonus: scored.runeBonus,
    perfect: scored.perfect,
    won,
    message: state.feedback.message,
  };
}

// Spends one rope: the best buildable word is laid automatically, through
// the same tiles and submit path a player uses. A rope also mends the
// plank: the fresh plank it lays starts uncracked.
export function useRope(state) {
  if (state.phase !== "playing") return { ok: false, message: "" };
  if (state.ropes <= 0) {
    state.feedback = { ok: false, message: "No ropes left — this plank is yours to solve." };
    return { ok: false, message: state.feedback.message };
  }
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scorePlank(state, w).points) || state.solution;
  const indices = buildIndicesForWord(state, word);
  if (indices) state.built = indices;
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

// One-line grade for a finished run. A canyon grades on points per plank
// (long words, streaks and bonuses all feed it); Endless grades on how
// far the chain ran. Returns { grade, label } for the end panels.
export function gradeFor(state) {
  if (state.endless) {
    const n = state.planks.length;
    if (n >= 30) return { grade: "S", label: "Endless Legend" };
    if (n >= 20) return { grade: "A", label: "Canyon Runner" };
    if (n >= 12) return { grade: "B", label: "Long Chain" };
    if (n >= 6) return { grade: "C", label: "Good Run" };
    return { grade: "D", label: "Short Hop" };
  }
  const avg = state.planks.length > 0 ? state.score / state.planks.length : 0;
  if (avg >= 135) return { grade: "S", label: "Canyon Master" };
  if (avg >= 102) return { grade: "A", label: "Bridge Builder" };
  if (avg >= 72) return { grade: "B", label: "Steady Crosser" };
  if (avg >= 45) return { grade: "C", label: "Across!" };
  return { grade: "D", label: "Scraped Across" };
}
