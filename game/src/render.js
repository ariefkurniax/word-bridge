// render.js — everything the player sees: the canyon scene (inline SVG),
// the HUD, the letter rack, feedback, and the menu / win overlays.
// It only reads game state; bridge.js owns the rules.

import { requiredLetter, builtWord, starsFor } from "./bridge.js";
import { describeRune } from "./levels.js";

const SCENE_W = 1280;
const SCENE_H = 440;
const CLIFF_TOP = 212;
const GAP_LEFT = 298;
const GAP_RIGHT = 982;

const PALETTES = {
  sunset: {
    skyTop: "#3b2a63", skyMid: "#b04a6e", skyLow: "#f2a65a",
    sun: "#ffd98a", mesa: "#6e3b5e", cliff: "#8a4b3a", cliffDark: "#6e3828",
    strata: "#a05c40", river: "#2e6f8e", riverLight: "#57a7c4",
  },
  dawn: {
    skyTop: "#274b73", skyMid: "#7fb2c9", skyLow: "#f7d9a0",
    sun: "#fff3c4", mesa: "#4a6b7a", cliff: "#7a5a43", cliffDark: "#5e4430",
    strata: "#93755a", river: "#2f7f9e", riverLight: "#6fc3d9",
  },
  night: {
    skyTop: "#0d1633", skyMid: "#1d2f57", skyLow: "#3d4a7a",
    sun: "#e8ecff", mesa: "#232c4d", cliff: "#4a3a4d", cliffDark: "#382b3d",
    strata: "#5d4a63", river: "#1d3f63", riverLight: "#3d6f9e",
  },
};

// X centre of plank slot i (0-based) for a bridge of `total` planks.
function slotX(i, total) {
  const slotW = (GAP_RIGHT - GAP_LEFT) / total;
  return GAP_LEFT + slotW * (i + 0.5);
}

// Y of the bridge deck at slot i: a gentle sag, lowest mid-canyon.
function deckY(i, total) {
  const t = total <= 1 ? 0.5 : i / (total - 1);
  return CLIFF_TOP + 8 + Math.sin(t * Math.PI) * 26;
}

// The little explorer, drawn standing at (x, feetY).
function explorerSvg(x, feetY, night) {
  const lantern = night
    ? `<circle cx="${x + 20}" cy="${feetY - 26}" r="13" fill="#ffca6a" opacity="0.35"/><rect x="${x + 15}" y="${feetY - 33}" width="10" height="13" rx="2" fill="#ffca6a" stroke="#8a5a1e" stroke-width="1.5"/>`
    : "";
  return `<g class="explorer">
    <rect x="${x - 13}" y="${feetY - 34}" width="9" height="18" rx="3" fill="#b8542e"/>
    <rect x="${x - 7}" y="${feetY - 18}" width="6" height="18" rx="2" fill="#3d4a63"/>
    <rect x="${x + 2}" y="${feetY - 18}" width="6" height="18" rx="2" fill="#3d4a63"/>
    <rect x="${x - 9}" y="${feetY - 40}" width="18" height="24" rx="5" fill="#2e7d6b"/>
    <circle cx="${x}" cy="${feetY - 47}" r="8" fill="#f2c094"/>
    <path d="M ${x - 13} ${feetY - 50} L ${x + 13} ${feetY - 50} L ${x + 8} ${feetY - 58} L ${x - 8} ${feetY - 58} Z" fill="#c98a2e"/>
    <rect x="${x - 14}" y="${feetY - 52}" width="28" height="4" rx="2" fill="#a86e1f"/>
    ${lantern}
  </g>`;
}

// One wooden plank with its word carved across it.
function plankSvg(x, y, w, word, rune, tilt, night) {
  const fontSize = Math.max(11, Math.min(21, (w - 10) / (word.length * 0.62)));
  const runeMark = rune
    ? `<circle cx="${x + w / 2 - 9}" cy="${y - 8}" r="7" fill="#7a4fd0" stroke="#e8dcff" stroke-width="1.5"/><text x="${x + w / 2 - 9}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">R</text>`
    : "";
  const lantern = night
    ? `<circle cx="${x - w / 2 + 8}" cy="${y - 12}" r="9" fill="#ffca6a" opacity="0.3"/><rect x="${x - w / 2 + 4}" y="${y - 18}" width="8" height="11" rx="2" fill="#ffca6a" stroke="#8a5a1e"/>`
    : "";
  return `<g transform="rotate(${tilt} ${x} ${y})">
    <rect x="${x - w / 2}" y="${y - 11}" width="${w}" height="24" rx="5" fill="#c99a5b" stroke="#7a5226" stroke-width="2"/>
    <line x1="${x - w / 2 + 6}" y1="${y + 1}" x2="${x + w / 2 - 6}" y2="${y + 1}" stroke="#a87c3f" stroke-width="1.4"/>
    <text x="${x}" y="${y + fontSize * 0.36}" text-anchor="middle" font-size="${fontSize}" font-weight="800" letter-spacing="1" fill="#4a2c10" font-family="Georgia, serif">${word.toUpperCase()}</text>
    ${runeMark}${lantern}
  </g>`;
}

// The whole canyon scene as one SVG string.
export function buildScene(state) {
  const p = PALETTES[state.level.palette];
  const total = state.level.planks;
  const night = state.level.palette === "night";
  const placed = state.planks.length;
  const slotW = (GAP_RIGHT - GAP_LEFT) / total;
  const plankW = Math.min(100, slotW + 6);

  let planks = "";
  for (let i = 0; i < total; i++) {
    const x = slotX(i, total);
    const y = deckY(i, total) + (i % 2 === 0 ? -3 : 3);
    if (i < placed) {
      const tilt = i % 2 === 0 ? -1.2 : 1.2;
      planks += plankSvg(x, y, plankW, state.planks[i].word, state.planks[i].rune, tilt, night);
    } else {
      planks += `<rect x="${x - plankW / 2}" y="${y - 11}" width="${plankW}" height="24" rx="5" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="6 5"/>`;
    }
  }

  const explorerX = state.phase === "won" ? 1052 : placed === 0 ? 238 : slotX(placed - 1, total);
  const explorerY = state.phase === "won" ? CLIFF_TOP + 2 : placed === 0 ? CLIFF_TOP + 2 : deckY(placed - 1, total) + ((placed - 1) % 2 === 0 ? -3 : 3) - 10;

  const stars = night
    ? Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 173) % 1280}" cy="${(i * 67) % 150 + 8}" r="${1 + (i % 3) * 0.7}" fill="#dfe6ff" opacity="${0.4 + (i % 5) * 0.12}"/>`).join("")
    : "";
  const sunOrMoon = night
    ? `<circle cx="1085" cy="72" r="30" fill="${p.sun}"/><circle cx="1072" cy="64" r="26" fill="${p.skyMid}" opacity="0.55"/>`
    : `<circle cx="1085" cy="86" r="40" fill="${p.sun}" opacity="0.35"/><circle cx="1085" cy="86" r="28" fill="${p.sun}"/>`;

  return `<svg viewBox="0 0 ${SCENE_W} ${SCENE_H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A canyon crossed by a bridge of word planks">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.skyTop}"/><stop offset="0.55" stop-color="${p.skyMid}"/><stop offset="1" stop-color="${p.skyLow}"/>
    </linearGradient>
  </defs>
  <rect width="${SCENE_W}" height="${SCENE_H}" fill="url(#sky)"/>
  ${stars}${sunOrMoon}
  <g fill="#ffffff" opacity="0.5">
    <ellipse cx="240" cy="70" rx="70" ry="16"/><ellipse cx="290" cy="58" rx="44" ry="13"/>
    <ellipse cx="700" cy="48" rx="58" ry="13"/><ellipse cx="740" cy="38" rx="34" ry="10"/>
  </g>
  <path d="M0 210 L150 150 L330 190 L470 140 L640 185 L830 145 L1010 185 L1280 155 L1280 440 L0 440 Z" fill="${p.mesa}" opacity="0.75"/>
  <path d="M${GAP_LEFT} ${SCENE_H} L${GAP_LEFT} ${CLIFF_TOP} L${GAP_RIGHT} ${CLIFF_TOP} L${GAP_RIGHT} ${SCENE_H} Z" fill="#241a2e" opacity="0.35"/>
  <path d="M0 ${SCENE_H} L0 ${CLIFF_TOP} L${GAP_LEFT} ${CLIFF_TOP} L${GAP_LEFT - 26} 300 L${GAP_LEFT - 8} ${SCENE_H} Z" fill="${p.cliff}"/>
  <path d="M${SCENE_W} ${SCENE_H} L${SCENE_W} ${CLIFF_TOP} L${GAP_RIGHT} ${CLIFF_TOP} L${GAP_RIGHT + 26} 300 L${GAP_RIGHT + 8} ${SCENE_H} Z" fill="${p.cliff}"/>
  <g stroke="${p.strata}" stroke-width="5" opacity="0.7">
    <line x1="10" y1="262" x2="${GAP_LEFT - 14}" y2="262"/><line x1="10" y1="318" x2="${GAP_LEFT - 20}" y2="318"/><line x1="10" y1="374" x2="${GAP_LEFT - 12}" y2="374"/>
    <line x1="${GAP_RIGHT + 14}" y1="262" x2="1270" y2="262"/><line x1="${GAP_RIGHT + 20}" y1="318" x2="1270" y2="318"/><line x1="${GAP_RIGHT + 12}" y1="374" x2="1270" y2="374"/>
  </g>
  <rect x="0" y="${CLIFF_TOP - 8}" width="${GAP_LEFT}" height="10" fill="${p.cliffDark}"/>
  <rect x="${GAP_RIGHT}" y="${CLIFF_TOP - 8}" width="${SCENE_W - GAP_RIGHT}" height="10" fill="${p.cliffDark}"/>
  <path d="M${GAP_LEFT - 10} 408 Q 640 388 ${GAP_RIGHT + 10} 408 L${GAP_RIGHT + 10} ${SCENE_H} L${GAP_LEFT - 10} ${SCENE_H} Z" fill="${p.river}"/>
  <g stroke="${p.riverLight}" stroke-width="4" stroke-linecap="round" opacity="0.8">
    <line x1="430" y1="420" x2="520" y2="420"/><line x1="620" y1="428" x2="730" y2="428"/><line x1="790" y1="418" x2="860" y2="418"/>
  </g>
  <g>
    <rect x="62" y="${CLIFF_TOP - 66}" width="190" height="48" rx="7" fill="#8a5a2b" stroke="#5e3a16" stroke-width="3"/>
    <text x="157" y="${CLIFF_TOP - 45}" text-anchor="middle" font-size="15" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">START WORD</text>
    <text x="157" y="${CLIFF_TOP - 23}" text-anchor="middle" font-size="24" font-weight="800" letter-spacing="3" fill="#fff7e0" font-family="Georgia, serif">${state.level.startWord.toUpperCase()}</text>
    <rect x="150" y="${CLIFF_TOP - 18}" width="12" height="20" fill="#5e3a16"/>
  </g>
  <g>
    <rect x="1108" y="${CLIFF_TOP - 74}" width="5" height="74" fill="#5e3a16"/>
    <path d="M1113 ${CLIFF_TOP - 74} L1152 ${CLIFF_TOP - 62} L1113 ${CLIFF_TOP - 50} Z" fill="#e0483e"/>
    <text x="1130" y="${CLIFF_TOP + 26}" text-anchor="middle" font-size="15" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">FAR CLIFF</text>
  </g>
  <g fill="#5e3a16"><rect x="${GAP_LEFT - 16}" y="${CLIFF_TOP - 26}" width="9" height="28" rx="3"/><rect x="${GAP_RIGHT + 7}" y="${CLIFF_TOP - 26}" width="9" height="28" rx="3"/></g>
  ${planks}
  ${explorerSvg(explorerX, explorerY, night)}
</svg>`;
}

// Renders the full game screen from state into the page elements.
export function renderAll(state, els, levels) {
  els.scene.innerHTML = buildScene(state);
  els.score.textContent = state.score;
  els.plankCount.textContent = `${state.planks.length} / ${state.level.planks}`;
  els.canyonName.textContent = state.level.name;
  els.ropes.innerHTML = "🪢".repeat(state.ropes) + `<span class="ropes-used">${"·".repeat(3 - state.ropes)}</span>`;

  const letter = requiredLetter(state);
  els.nextLetter.textContent = state.phase === "won" ? "✓" : letter.toUpperCase();
  els.nextLetterLabel.textContent =
    state.phase === "won" ? "Crossing complete!" : `Next plank starts with`;

  if (state.phase === "playing" && state.rune) {
    els.runeBanner.hidden = false;
    els.runeBanner.innerHTML = `🔮 <strong>Rune plank:</strong> your word ${describeRune(state.rune)} — <strong>+25 bonus</strong>`;
  } else if (state.phase === "playing") {
    els.runeBanner.hidden = false;
    els.runeBanner.innerHTML = `Plank ${state.planks.length + 1} of ${state.level.planks}: any word starting with <strong>${letter.toUpperCase()}</strong> holds. Longer words score more.`;
  } else {
    els.runeBanner.hidden = true;
  }

  const built = builtWord(state);
  els.builtTiles.innerHTML = built
    .split("")
    .map((ch, i) => `<button class="tile built" data-built="${i}" title="Remove">${ch.toUpperCase()}</button>`)
    .join("") || `<span class="built-empty">Click rack tiles or type letters…</span>`;
  els.rack.innerHTML = state.rack
    .map((ch, i) => `<button class="tile${state.built.includes(i) ? " used" : ""}" data-tile="${i}">${ch.toUpperCase()}</button>`)
    .join("");
  els.builtTiles.classList.toggle("shake", state.shake);

  if (state.feedback) {
    els.toast.hidden = false;
    els.toast.className = `toast ${state.feedback.ok ? "good" : "bad"}`;
    els.toast.textContent = state.feedback.message;
  } else {
    els.toast.hidden = true;
  }

  if (state.popup && state.phase !== "menu") {
    const total = state.level.planks;
    const idx = Math.max(0, state.planks.length - 1);
    els.popup.hidden = false;
    els.popup.style.left = `${(slotX(idx, total) / SCENE_W) * 100}%`;
    els.popup.innerHTML =
      `+${state.popup.points}` +
      (state.popup.runeBonus ? ` <span class="popup-rune">Rune bonus!</span>` : "") +
      (state.popup.longBonus ? ` <span class="popup-long">Long word!</span>` : "");
  } else {
    els.popup.hidden = true;
  }

  els.ropeBtn.disabled = state.phase !== "playing" || state.ropes <= 0;
  els.ropeBtn.textContent = `🪢 Use a rope (${state.ropes} left)`;
  els.placeBtn.disabled = state.phase !== "playing" || built.length < 3;

  els.menu.hidden = state.phase !== "menu";
  els.win.hidden = state.phase !== "won";
  if (state.phase === "won") {
    const stars = starsFor(state);
    els.winStars.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
    els.winScore.textContent = state.score;
    els.winChain.innerHTML = [state.level.startWord, ...state.planks.map((p) => p.word)]
      .map((w) => `<span class="chain-word">${w.toUpperCase()}</span>`)
      .join('<span class="chain-arrow">→</span>');
    els.nextCanyonBtn.hidden = state.levelIndex >= levels.length - 1;
  }
}
