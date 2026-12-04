// shots.js — screenshot states and the headless autotest. Every state here
// is reached by playing real moves through bridge.js (the same tile picks
// and submitWord the buttons call), never by faking a picture of the game.

import {
  createGame, startCanyon, submitWord, requiredLetter, scorePlank,
  buildIndicesForWord, builtWord,
} from "./bridge.js";
import { findBuildableWord, wordsStartingWith, canBuildFromRack } from "./words.js";
import { runeSatisfied } from "./levels.js";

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

// A real, buildable word that breaks the current rune, for the play shot:
// the preview bar then shows every check green except the rune, with the
// exact thing still missing. Returns null when the rack has none.
function runeBreakingWord(state) {
  if (!state.rune) return null;
  let best = null;
  for (const w of wordsStartingWith(requiredLetter(state))) {
    if (w.length < 4) continue;
    if (runeSatisfied(state.rune, w)) continue;
    if (!canBuildFromRack(w, state.rack)) continue;
    if (!best || w.length > best.length) best = w;
  }
  return best;
}

// Sets up the game state a screenshot needs, then asks for one render.
// shot=start: menu with the demo chain and how-to-play. shot=play: mid-
// bridge on the golden rune plank, one crack showing, preview bar live
// with the rune check failing on a built word. shot=feedback: just after
// the golden rune plank lands, score breakdown popup up. shot=win: the
// full crossing finished.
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
    // One wrong word first, so the shot shows the exact rejection reason,
    // the crack on the slot, and the strength pips at 2 of 3.
    submitWord(state, `${requiredLetter(state)}qq`);
    // Then build a real word that breaks the rune: the preview bar shows
    // the failing check and what is still missing, before any submit.
    const breaker = runeBreakingWord(state) || state.solution;
    const indices = buildIndicesForWord(state, breaker);
    if (indices) state.built = indices;
    render();
    return;
  }
  if (shot === "feedback") {
    // Six planks down: the golden rune plank has just landed, so the score
    // popup shows the full breakdown — streak multiplier, golden double,
    // rune bonus and the rest in one glance.
    for (let i = 0; i < 6; i++) playBestPlank(state);
    render();
    return;
  }
  if (shot === "win") {
    while (state.phase === "playing") playBestPlank(state);
    render();
    return;
  }
  render();
}

// Headless proof of playability: solves all three canyons end to end with
// the dictionary solver through the real tile-pick and submit path, and
// reports into the DOM title and the status line, where a screenshot or
// --dump-dom run can read it. One line per canyon: planks laid, score,
// ropes and cracks left standing.
export function runAutotest(api) {
  const lines = [];
  let allWon = true;
  for (let level = 0; level < 3; level++) {
    const state = createGame(level, api.seed);
    api.setState(state);
    startCanyon(state);
    let guard = 0;
    while (state.phase === "playing" && guard < 60) {
      const before = state.planks.length;
      playBestPlank(state);
      if (state.planks.length === before) break;
      guard++;
    }
    const won = state.phase === "won";
    allWon = allWon && won;
    lines.push(`L${level}:${won ? "PASS" : "FAIL"} planks=${state.planks.length}/${state.level.planks} score=${state.score} ropes=${state.ropes} perfect=${state.perfectCount}`);
  }
  api.render();
  const report = `AUTOTEST ${allWon ? "PASS" : "FAIL"} seed=${api.seed} ${lines.join(" | ")}`;
  document.title = report;
  const status = document.getElementById("status");
  if (status) status.textContent = report;
  return report;
}
