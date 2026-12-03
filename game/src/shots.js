// shots.js — screenshot states and the headless autotest. Every state here
// is reached by playing real moves through bridge.js (the same submitWord
// the buttons call), never by faking a picture of the game.

import { startCanyon, submitWord, requiredLetter, scorePlank } from "./bridge.js";
import { findBuildableWord } from "./words.js";
import { runeSatisfied } from "./levels.js";

// Plays one plank the way a strong player would: the buildable word worth
// the most points right now, streak multiplier and golden doubling counted.
function playBestPlank(state) {
  const word =
    findBuildableWord(requiredLetter(state), state.rune, state.rack, runeSatisfied, (w) => scorePlank(state, w).points) || state.solution;
  return submitWord(state, word);
}

// Sets up the game state a screenshot needs, then asks for one render.
// shot=start: menu with how-to-play. shot=play: mid-bridge with a rune
// banner live. shot=feedback: just after a rune plank lands, popup up.
// shot=win: the full crossing finished.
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
    // burning, and plank 6 ahead is Sunset's golden rune plank — the shot
    // shows the chain chips, streak badge, golden banner and a word
    // half-built on the rack.
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    // Leave a half-built word on the rack so the shot shows building too.
    const next = state.solution || "";
    for (const ch of next.slice(0, 3)) api.typeLetter(ch);
    render();
    return;
  }
  if (shot === "feedback") {
    // Six planks down: the golden rune plank has just landed, so the score
    // popup shows the full breakdown — streak multiplier, golden double
    // and rune bonus in one glance.
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
    playBestPlank(state);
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

// Headless proof of playability: solves a whole canyon with the dictionary
// solver through the real submit path and reports into the DOM title and
// the status line, where a screenshot or --dump-dom run can read it.
export function runAutotest(api) {
  const { state, render } = api;
  startCanyon(state);
  let guard = 0;
  while (state.phase === "playing" && guard < 40) {
    const before = state.planks.length;
    playBestPlank(state);
    if (state.planks.length === before) break;
    guard++;
  }
  render();
  const won = state.phase === "won";
  const report = won
    ? `AUTOTEST PASS planks=${state.planks.length} score=${state.score} ropesLeft=${state.ropes}`
    : `AUTOTEST FAIL planks=${state.planks.length} phase=${state.phase}`;
  document.title = report;
  const status = document.getElementById("status");
  if (status) status.textContent = report;
  return report;
}
