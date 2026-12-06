// shots.js — screenshot states and the headless autotest. Every state here
// is reached by playing real moves through bridge.js (the same tile picks
// and submitWord the buttons call), never by faking a picture of the game.
//
// The autotest is the perfection gate in one run: it wins all three
// canyons across 10 seeds, runs Endless for 50 planks across 5 seeds,
// proves every dealt rack solvable through the game's own generator,
// re-derives every plank's score from its word (letter points, streak,
// golden doubling, bonuses) and checks the books balance, verifies the
// letter-value table, rune gifts, swaps and rope tension against
// hand-computed cases, and fuzzes random play asserting zero crashes and
// an exact rejection reason for every refused word or swap. It reports
// into the DOM title and the status line, where a screenshot or
// --dump-dom run can read it.

import {
  createGame, startCanyon, submitWord, requiredLetter, scorePlank,
  buildIndicesForWord, builtWord, rackProvenSolvable, mulberry32,
  pickTile, unpickLast, clearBuilt, typeLetter, previewWord, useHint, useRope,
  swapTile, letterValueSum, wordBase, ropeTension, tensionLabel,
  LETTER_VALUES, LETTER_POINT_FACTOR, MAX_CRACKS, RUNE_BONUS, LONG_WORD_BONUS,
  PERFECT_BONUS, ECHO_BONUS, BOLD_BONUS,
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

// Plays one plank the way a streak hunter would: the best 6+ letter word
// on the rack (keeping the multiplier climbing), falling back to the
// best word overall when no long word is buildable.
function playStreakPlank(state) {
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => (w.length >= 6 ? 100000 : 0) + scorePlank(state, w).points) || state.solution;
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
// shot=start: the visual start — sunset scene with the demo bridge and
// explorer, big title, 3-step how-to, four canyon cards (Endless
// included) and Start. shot=play: Dusk Canyon (2 of 3) just after the
// golden rune plank EXPLORE lands at streak ×4 — lanterns lit, particle
// burst and +788 GOLDEN! over the plank, breakdown and swap gift in the
// zone, letter values on the rack, best next word built with its
// forecast. shot=feedback: the same crossing two wrong words later —
// rope tension about to snap, frayed hangers, crack zigzags, the exact
// rejection reason, hint pulsing, and a valid word built to recover.
// shot=win: Dawn Canyon crossed through the mist, grade and Try Endless.
export function applyShot(shot, api) {
  const { state, render } = api;
  if (shot === "start") {
    state.phase = "menu";
    render();
    return;
  }
  if (shot === "play" || shot === "feedback") {
    // Dusk Canyon, seed 17: streak play lays NARROW WOLF FLAVOR RIBBON
    // NEEDLE, then EXPLORE lands golden + rune at ×4 for 788 and banks
    // a swap gift.
    const dusk = createGame(1, 17);
    api.setState(dusk);
    startCanyon(dusk);
    for (let i = 0; i < 6; i++) playStreakPlank(dusk);
    if (shot === "feedback") {
      // Two wrong words strain the ropes to the edge: an unspellable
      // word, then a real word with the wrong chain letter.
      submitWord(dusk, `${requiredLetter(dusk)}qq`);
      const wrongStart = wordsStartingWith("z").find((w) => w[0] !== requiredLetter(dusk)) || "zebra";
      submitWord(dusk, wrongStart);
    }
    buildBestWord(dusk);
    render();
    return;
  }
  if (shot === "win") {
    const dawn = createGame(2, 109);
    api.setState(dawn);
    startCanyon(dawn);
    while (dawn.phase === "playing") playStreakPlank(dawn);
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
// precisely why a word (or swap) was refused.
const REASON_FRAGMENTS = [
  "at least 3 letters",
  "must start with",
  "cannot spell",
  "not in the word list",
  "Rune broken",
  "third crack",
  "No ropes left",
  "No swaps banked",
  "Pick a rack tile",
  "would strand",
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

  // Re-derives one landed plank's points from its word and recorded
  // flags, independently of scorePlank: letter points + length², streak
  // multiplier, flat bonuses, golden doubling the whole subtotal.
  const rederivePoints = (plank) => {
    const subtotal =
      wordBase(plank.word) * plank.multiplier +
      (plank.rune ? RUNE_BONUS : 0) +
      (plank.word.length >= 7 ? LONG_WORD_BONUS : 0) +
      (plank.perfect ? PERFECT_BONUS : 0) +
      (plank.echo ? ECHO_BONUS : 0) +
      (plank.bold ? BOLD_BONUS : 0);
    return plank.golden ? subtotal * 2 : subtotal;
  };
  // The books must balance for a finished run: every plank's points
  // re-derive exactly, the score is their sum (minus hints), and the
  // letter-points total is the sum of the words' letter points.
  const auditRun = (state) => {
    let sum = 0;
    let letters = 0;
    for (const plank of state.planks) {
      if (rederivePoints(plank) !== plank.points) defects++;
      sum += plank.points;
      letters += letterValueSum(plank.word) * LETTER_POINT_FACTOR;
    }
    if (state.score !== sum - state.hintsTotal * 10 && state.score !== Math.max(0, sum - state.hintsTotal * 10)) defects++;
    if (state.letterPointsTotal !== letters) defects++;
  };

  // 1) Full-canyon wins: 10 seeds × 3 canyons through the real submit
  //    path, every rack proven solvable before its plank is laid, every
  //    finished run's score books audited.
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
        auditRun(state);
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
    auditRun(state);
  }

  // 3) Scoring and mechanics against hand-computed cases: the letter
  //    table, word bases, streak gating, golden doubling the whole
  //    subtotal (bonuses included), rune gifts, swaps, rope tension.
  let scoreCases = 0;
  const expect = (cond) => {
    scoreCases++;
    if (!cond) defects++;
  };
  expect(LETTER_VALUES.q === 10 && LETTER_VALUES.z === 10 && LETTER_VALUES.j === 8 && LETTER_VALUES.x === 8 && LETTER_VALUES.k === 5 && LETTER_VALUES.e === 1);
  expect(letterValueSum("quartz") === 24 && letterValueSum("jazz") === 29 && letterValueSum("bridge") === 10 && letterValueSum("river") === 8 && letterValueSum("explore") === 16);
  expect(wordBase("quartz") === 84 && wordBase("bridge") === 56 && wordBase("river") === 41 && wordBase("jazz") === 74);
  {
    const st = createGame(0, 4242);
    startCanyon(st);
    st.rune = null;
    st.streak = 0;
    st.cracks = 0;
    const plain = scorePlank(st, "bridge", false);
    expect(plain.base === 56 && plain.multiplier === 1 && plain.points === 56 && plain.letterPoints === 20 && plain.lengthPart === 36);
    st.streak = 3;
    const hot = scorePlank(st, "bridge", false);
    expect(hot.multiplier === 4 && hot.points === 224);
    const short = scorePlank(st, "wolf", false);
    expect(short.multiplier === 1 && short.points === wordBase("wolf"));
    // Golden (third plank) doubles bonuses too, not just the base.
    st.planks = [{ word: "river" }, { word: "rope" }];
    st.rune = { kind: "contains", letter: "e" };
    st.cracks = 0;
    const gold = scorePlank(st, "explore", true);
    const goldSubtotal = wordBase("explore") * 4 + RUNE_BONUS + LONG_WORD_BONUS + PERFECT_BONUS + ECHO_BONUS;
    expect(gold.golden === true && gold.subtotal === goldSubtotal && gold.points === goldSubtotal * 2);
    // Preview letter points read the built tiles.
    st.rack = ["q", "u", "a", "r", "t", "z", "e", "e", "e"];
    st.built = [0, 1, 2, 3, 4, 5];
    const pv = previewWord(st);
    expect(pv.letterSum === 24 && pv.letterPoints === 48);
  }
  {
    // Rune gifts: mend a rope when one is spent, bank a swap otherwise.
    const st = createGame(1, 17);
    startCanyon(st);
    for (let i = 0; i < 6; i++) playStreakPlank(st);
    // Dusk rune planks 2, 4 and 6 (indices 1, 3, 5) each bank a swap
    // because the ropes stayed whole; EXPLORE lands golden at ×4.
    expect(
      st.planks[5].word === "explore" && st.planks[5].gift === "swap" &&
      st.planks[1].gift === "swap" && st.planks[3].gift === "swap" &&
      st.swaps === 3 && st.popup.points === 788 && st.popup.golden === true && st.popup.multiplier === 4
    );
    const st2 = createGame(0, 7);
    startCanyon(st2);
    st2.ropes = 1;
    // Carve a rune the dealt solution already satisfies, then lay it:
    // the gift must mend the spent rope.
    st2.rune = { kind: "contains", letter: st2.solution[1] };
    const idx2 = buildIndicesForWord(st2, st2.solution);
    if (idx2) st2.built = idx2;
    const r2 = submitWord(st2, st2.solution);
    expect(r2.ok && r2.gift === "rope" && st2.ropes === 2 && st2.swaps === 0);
    // Swaps: refusal without a token, success keeps the rack solvable,
    // bad index refused, token spent exactly once.
    const st3 = createGame(0, 11);
    startCanyon(st3);
    const noToken = swapTile(st3, 0);
    expect(!noToken.ok && hasExactReason(noToken.message) && st3.swaps === 0);
    st3.swaps = 1;
    const badIndex = swapTile(st3, 99);
    expect(!badIndex.ok && hasExactReason(badIndex.message) && st3.swaps === 1);
    const before = st3.rack[0];
    const swapped = swapTile(st3, 0);
    expect(swapped.ok && st3.swaps === 0 && st3.rack[0] !== before && rackProvenSolvable(st3));
    // Rope tension follows the cracks.
    st3.cracks = 0;
    expect(ropeTension(st3) === 0 && tensionLabel(st3) === "steady");
    st3.cracks = 1;
    expect(Math.abs(ropeTension(st3) - 1 / 3) < 1e-9 && tensionLabel(st3) === "straining");
    st3.cracks = 2;
    expect(Math.abs(ropeTension(st3) - 2 / 3) < 1e-9 && tensionLabel(st3) === "about to snap");
  }

  // 4) Fuzz: random junk words, random tile play and random swaps across
  //    all four modes. Zero crashes allowed; every rejection must carry
  //    an exact reason, crack the plank exactly once, and end the run
  //    only on the third crack; a successful swap must leave the rack
  //    provably solvable and spend exactly one token.
  const rng = mulberry32(baseSeed * 7 + 99);
  let fuzzCases = 0;
  let fuzzRejects = 0;
  let fuzzCrashes = 0;
  let fuzzSwaps = 0;
  for (let iter = 0; iter < 600; iter++) {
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
        if (op < 0.34) pickTile(state, Math.floor(rng() * 9));
        else if (op < 0.48) unpickLast(state);
        else if (op < 0.57) clearBuilt(state);
        else if (op < 0.71) typeLetter(state, "abcdefghijklmnopqrstuvwxyz"[Math.floor(rng() * 26)]);
        else if (op < 0.8) useHint(state);
        else if (op < 0.88) useRope(state);
        else {
          const swapsBefore = state.swaps;
          const sr = swapTile(state, Math.floor(rng() * 11) - 1);
          fuzzSwaps++;
          if (sr.ok) {
            if (state.swaps !== swapsBefore - 1) defects++;
            if (!rackProvenSolvable(state)) defects++;
          } else {
            if (!hasExactReason(sr.message)) defects++;
            if (state.swaps !== swapsBefore) defects++;
          }
        }
        if (state.built.length > 9) defects++;
        if (state.swaps < 0 || state.score < 0 || state.letterPointsTotal < 0) defects++;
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
    `scoring=${scoreCases} fuzz=${fuzzCases} rejects=${fuzzRejects} swaps=${fuzzSwaps} crashes=${fuzzCrashes} defects=${defects}`;
  if (typeof document !== "undefined") {
    document.title = report;
    const status = document.getElementById("status");
    if (status) status.textContent = report;
  }
  return report;
}
