// shots.js — screenshot states and the headless autotest. Every state here
// is reached by playing real moves through bridge.js (the same tile picks
// and submitWord the buttons call), never by faking a picture of the game.
//
// The autotest is the perfection gate in one run: it wins all three
// canyons across 10 seeds, runs Endless for 50 planks across 5 seeds,
// proves every dealt rack solvable through the game's own generator,
// and fuzzes random play asserting zero crashes and an exact rejection
// reason for every refused word. It reports into the DOM title and the
// status line, where a screenshot or --dump-dom run can read it.

import {
  createGame, startCanyon, submitWord, requiredLetter, scorePlank,
  buildIndicesForWord, builtWord, rackProvenSolvable, mulberry32,
  pickTile, unpickLast, clearBuilt, typeLetter, previewWord, useHint, useRope,
  MAX_CRACKS,
} from "./bridge.js";
import { findBuildableWord, wordsStartingWith, canBuildFromRack, isWord } from "./words.js";
import { runeSatisfied, ENDLESS_INDEX } from "./levels.js";

// Plays one plank the way a strong player would: pick the buildable word
// worth the most points right now (streak and golden counted), click its
// tiles (echo tile preferred), and submit through the real submit path.
function playBestPlank(state) {
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scorePlank(state, w).points) || state.solution;
  const indices = buildIndicesForWord(state, word);
  if (indices) state.built = indices;
  return submitWord(state, builtWord(state) || word);
}

// Builds (without submitting) the best legal word on the current rack,
// so the play screenshot shows the preview zone all-green with points
// and the next-letter forecast chip.
function buildBestWord(state) {
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scorePlank(state, w).points) || state.solution;
  const indices = buildIndicesForWord(state, word);
  if (indices) state.built = indices;
  return word;
}

// Sets up the game state a screenshot needs, then asks for one render.
// shot=start: the visual start — canyon scene with the demo bridge and
// explorer, big title, 3-step how-to, four canyon cards (Endless
// included) and Start. shot=play: mid-bridge on the golden rune plank,
// one crack showing; the feedback zone carries the exact rejection
// reason above a valid built word with its forecast chip. shot=feedback:
// just after the golden rune plank lands, score breakdown in the zone.
// shot=win: the full crossing finished, grade and Try Endless showing.
export function applyShot(shot, api) {
  const { state, render } = api;
  if (shot === "start") {
    state.phase = "menu";
    render();
    return;
  }
  startCanyon(state);
  if (shot === "play") {
    // Five planks down: golden plank 3 is in the bridge, the streak is
    // burning, and plank 6 ahead is Sunset's golden rune plank.
    for (let i = 0; i < 5; i++) playBestPlank(state);
    // One wrong word first, so the zone shows the exact rejection reason
    // and the crack on the slot (strength 2 of 3).
    submitWord(state, `${requiredLetter(state)}qq`);
    // Then build the best legal word: preview checks green, points and
    // the next-letter forecast chip live, before any submit.
    buildBestWord(state);
    render();
    return;
  }
  if (shot === "feedback") {
    // Six planks down: the golden rune plank has just landed, so the
    // feedback zone shows the full breakdown — streak multiplier, golden
    // double, rune bonus and the rest in one glance.
    for (let i = 0; i < 6; i++) playBestPlank(state);
    render();
    return;
  }
  if (shot === "win") {
    while (state.phase === "playing") playBestPlank(state);
    render();
    return;
  }
  if (shot === "endless") {
    // Verification state (not one of the four entry screenshots): an
    // Endless run 14 planks in, window scrolled, best word built so the
    // forecast chip shows. Proves the scrolling bridge renders clean.
    const endless = createGame(ENDLESS_INDEX, api.seed);
    api.setState(endless);
    startCanyon(endless);
    for (let i = 0; i < 14; i++) playBestPlank(endless);
    buildBestWord(endless);
    render();
    return;
  }
  if (shot === "howto") {
    // Verification state: the full-rules sheet open over the start scene.
    state.phase = "menu";
    render();
    if (typeof document !== "undefined") {
      const sheet = document.getElementById("howto-sheet");
      if (sheet) sheet.hidden = false;
    }
    return;
  }
  render();
}

// Exact rejection reasons the rules can produce. A fuzz rejection whose
// message matches none of these is a defect: feedback must always say
// precisely why a word was refused.
const REASON_FRAGMENTS = [
  "at least 3 letters",
  "must start with",
  "cannot spell",
  "not in the word list",
  "Rune broken",
  "third crack",
  "No ropes left",
];

function hasExactReason(message) {
  return typeof message === "string" && REASON_FRAGMENTS.some((f) => message.includes(f));
}

// One fuzz word: junk built from the live game — too short, wrong chain
// letter, unspellable from the rack, a non-word, a mutated solution, or
// a real word that breaks the rune. Each kind must be refused with its
// exact reason (or, rarely, a mutated word is legal and lands).
function fuzzWord(state, rng) {
  const start = requiredLetter(state);
  const kind = Math.floor(rng() * 6);
  if (kind === 0) return rng() < 0.5 ? "" : "ab";
  if (kind === 1) {
    const pool = wordsStartingWith("abcdefghijklmnopqrstuvwxyz"[Math.floor(rng() * 26)]);
    const w = pool[Math.floor(rng() * pool.length)] || "zebra";
    return w[0] === start ? `${start}qq` : w;
  }
  if (kind === 2) return `${start}${state.solution}q`;
  if (kind === 3) {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    let w = start;
    for (let i = 0; i < 4; i++) w += letters[Math.floor(rng() * 26)];
    return isWord(w) ? `${w}z` : w;
  }
  if (kind === 4) {
    const sol = state.solution;
    const i = 1 + Math.floor(rng() * (sol.length - 1));
    return sol.slice(0, i) + "q" + sol.slice(i + 1);
  }
  for (const w of wordsStartingWith(start)) {
    if (w.length >= 4 && canBuildFromRack(w, state.rack) && state.rune && !runeSatisfied(state.rune, w)) return w;
  }
  return `${start}qq`;
}

// Headless proof of playability and robustness. Returns the report line
// and, in a browser, writes it to the title and status line.
export function runAutotest(api) {
  const baseSeed = api.seed;
  let defects = 0;
  let racksProven = 0;
  let racksTotal = 0;
  const proveRack = (state) => {
    racksTotal++;
    if (rackProvenSolvable(state)) racksProven++;
    else defects++;
  };

  // 1) Full-canyon wins: 10 seeds × 3 canyons through the real submit
  //    path, every rack proven solvable before its plank is laid.
  let canyonWins = 0;
  const canyonRuns = 10 * 3;
  let lastWon = null;
  for (let s = 0; s < 10; s++) {
    for (let level = 0; level < 3; level++) {
      const state = createGame(level, baseSeed + s);
      startCanyon(state);
      let guard = 0;
      while (state.phase === "playing" && guard < 60) {
        proveRack(state);
        const before = state.planks.length;
        playBestPlank(state);
        if (state.planks.length === before) break;
        guard++;
      }
      if (state.phase === "won") {
        canyonWins++;
        lastWon = state;
      } else {
        defects++;
      }
    }
  }

  // 2) Endless sanity: 5 seeds × 50 planks. The run must still be alive
  //    at plank 50 (never won, never fallen under best play) and every
  //    procedurally dealt rack must prove solvable.
  let endlessPlanks = 0;
  const endlessTarget = 5 * 50;
  for (let s = 0; s < 5; s++) {
    const state = createGame(ENDLESS_INDEX, baseSeed + 100 + s);
    startCanyon(state);
    for (let i = 0; i < 50; i++) {
      if (state.phase !== "playing") break;
      proveRack(state);
      const before = state.planks.length;
      playBestPlank(state);
      if (state.planks.length === before) break;
      endlessPlanks++;
    }
    if (state.phase !== "playing" || state.planks.length !== 50) defects++;
  }

  // 3) Fuzz: random junk words and random tile play across all four
  //    modes. Zero crashes allowed; every rejection must carry an exact
  //    reason, crack the plank exactly once, and end the run only on the
  //    third crack.
  const rng = mulberry32(baseSeed * 7 + 99);
  let fuzzCases = 0;
  let fuzzRejects = 0;
  let fuzzCrashes = 0;
  for (let iter = 0; iter < 400; iter++) {
    try {
      const level = Math.floor(rng() * 4);
      const state = createGame(level, baseSeed + 500 + iter);
      startCanyon(state);
      const warm = Math.floor(rng() * 4);
      for (let i = 0; i < warm && state.phase === "playing"; i++) playBestPlank(state);
      if (state.phase !== "playing") continue;
      // Random tile fiddling must never break the built word's bounds.
      for (let t = 0; t < 8; t++) {
        const op = rng();
        if (op < 0.4) pickTile(state, Math.floor(rng() * 9));
        else if (op < 0.55) unpickLast(state);
        else if (op < 0.65) clearBuilt(state);
        else if (op < 0.8) typeLetter(state, "abcdefghijklmnopqrstuvwxyz"[Math.floor(rng() * 26)]);
        else if (op < 0.9) useHint(state);
        else useRope(state);
        if (state.built.length > 9) defects++;
        previewWord(state);
        if (state.phase !== "playing") break;
      }
      if (state.phase !== "playing") continue;
      clearBuilt(state);
      const cracksBefore = state.cracks;
      const planksBefore = state.planks.length;
      const result = submitWord(state, fuzzWord(state, rng));
      fuzzCases++;
      if (result.ok) {
        if (state.planks.length !== planksBefore + 1) defects++;
      } else {
        fuzzRejects++;
        if (!hasExactReason(result.message)) defects++;
        if (result.lost) {
          if (state.cracks < MAX_CRACKS || state.phase !== "lost") defects++;
        } else if (state.cracks !== cracksBefore + 1) {
          defects++;
        }
      }
    } catch {
      fuzzCrashes++;
      defects++;
    }
  }

  const pass = defects === 0 && canyonWins === canyonRuns && endlessPlanks === endlessTarget && racksProven === racksTotal;
  if (lastWon) api.setState(lastWon);
  api.render();
  const report =
    `AUTOTEST ${pass ? "PASS" : "FAIL"} seed=${baseSeed} canyons=${canyonWins}/${canyonRuns} ` +
    `endless=${endlessPlanks}/${endlessTarget} racks=${racksProven}/${racksTotal} ` +
    `fuzz=${fuzzCases} rejects=${fuzzRejects} crashes=${fuzzCrashes} defects=${defects}`;
  if (typeof document !== "undefined") {
    document.title = report;
    const status = document.getElementById("status");
    if (status) status.textContent = report;
  }
  return report;
}
