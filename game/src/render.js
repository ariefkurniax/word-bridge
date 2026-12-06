// render.js — everything the player sees: the canyon scene (inline SVG),
// the HUD, the single feedback zone (plank context, last result, live
// preview with the next-letter forecast), the letter rack, and the menu /
// win / lose overlays. It only reads game state; bridge.js owns the rules.
// Planks are drawn big with dark carved letters so the words on the bridge
// stay readable even in a small screenshot, and the Endless bridge scrolls
// a window of planks so a run of any length stays in view.

import {
  requiredLetter, builtWord, starsFor, gradeFor, nextMultiplier, isGoldenPlank,
  mulberry32, previewWord, ropeTension, tensionLabel, LETTER_VALUES, MAX_CRACKS,
} from "./bridge.js";
import { describeRune, runeSatisfied, ENDLESS_WINDOW } from "./levels.js";
import { pickSolution } from "./words.js";

const SCENE_W = 1280;
const SCENE_H = 440;
const CLIFF_TOP = 228;
const GAP_LEFT = 300;
const GAP_RIGHT = 980;

// One palette per canyon hour. `lanterns` strings glowing lanterns along
// the handrail (dusk and the Endless night run); `mist` drifts river mist
// across the gap (dawn); `stars` fades in the first stars (dusk onward).
const PALETTES = {
  sunset: {
    skyTop: "#2e1a52", skyMid: "#8e3a63", skyLow: "#e8763f", skyGlow: "#ffb37a",
    sun: "#ffd98a", sunY: 86, mesaFar: "#7a4468", mesaMid: "#5e3355",
    cliff: "#8a4b3a", cliffDark: "#5e2f22", cliffFacet: "#74392a", strata: "#a05c40",
    river: "#2e6f8e", riverLight: "#7fd0e8", bird: "#2e1f3d", cloud: "#ffd9c4",
    lanterns: false, mist: false, stars: false,
  },
  dusk: {
    skyTop: "#141038", skyMid: "#3d2a6e", skyLow: "#b85a4a", skyGlow: "#ff9a5a",
    sun: "#ffb37a", sunY: 150, mesaFar: "#3d2a5e", mesaMid: "#2c1f47",
    cliff: "#5e3a4a", cliffDark: "#3d2432", cliffFacet: "#4a2c3a", strata: "#7a5064",
    river: "#243f66", riverLight: "#5a8fc4", bird: "#14102e", cloud: "#8a6aa8",
    lanterns: true, mist: false, stars: true,
  },
  dawnmist: {
    skyTop: "#5a7aa8", skyMid: "#c9a8b8", skyLow: "#f7d9a0", skyGlow: "#fff3c4",
    sun: "#fff3c4", sunY: 118, mesaFar: "#8a9ab0", mesaMid: "#6e7f96",
    cliff: "#7a5a43", cliffDark: "#54402e", cliffFacet: "#65482f", strata: "#93755a",
    river: "#3f8fae", riverLight: "#a8e0f0", bird: "#2c3d52", cloud: "#ffffff",
    lanterns: false, mist: true, stars: false,
  },
  endless: {
    skyTop: "#1d0f3d", skyMid: "#5e2458", skyLow: "#d96a3f", skyGlow: "#ff9a5a",
    sun: "#ffb37a", sunY: 122, mesaFar: "#4a2450", mesaMid: "#371a3d",
    cliff: "#7a3b4a", cliffDark: "#4a2230", cliffFacet: "#5e2a38", strata: "#94506a",
    river: "#2a5f7e", riverLight: "#57b7a4", bird: "#1d0f2e", cloud: "#c98ab0",
    lanterns: true, mist: false, stars: true,
  },
};

// Plank layout across the gap: each plank is as wide as its word needs,
// then all widths scale together to fit, so planks never overlap and
// short words get big carved letters. `lengths[i]` is the word length in
// slot i (6 for slots not laid yet). Returns [{cx, w}] per slot.
function plankLayout(total, lengths) {
  const widths = lengths.map((len) => Math.max(62, 38 + len * 12.5));
  const gap = 9;
  const avail = GAP_RIGHT - GAP_LEFT;
  const sum = widths.reduce((a, b) => a + b, 0) + gap * (total - 1);
  const scale = Math.min(1, avail / sum);
  let x = GAP_LEFT + Math.max(0, (avail - sum * scale) / 2);
  return widths.map((w) => {
    const sw = w * scale;
    const cx = x + sw / 2;
    x += sw + gap * scale;
    return { cx, w: sw };
  });
}

// Y of the bridge deck at slot i: a gentle sag, lowest mid-canyon.
function deckY(i, total) {
  const t = total <= 1 ? 0.5 : i / (total - 1);
  return CLIFF_TOP + 10 + Math.sin(t * Math.PI) * 30;
}

// A four-point sparkle star centered at (x, y).
function sparkle(x, y, r, fill, cls = "") {
  return `<path class="${cls}" d="M ${x} ${y - r} L ${x + r * 0.28} ${y - r * 0.28} L ${x + r} ${y} L ${x + r * 0.28} ${y + r * 0.28} L ${x} ${y + r} L ${x - r * 0.28} ${y + r * 0.28} L ${x - r} ${y} L ${x - r * 0.28} ${y - r * 0.28} Z" fill="${fill}"/>`;
}

// The little explorer, drawn with feet at (x, feetY), facing the far
// cliff. `step` plays the stride onto a freshly landed plank: he slides
// in from the previous plank with a hop, so a laid word visibly carries
// him one plank further. He stands at the right end of his plank so he
// never covers its word. At dusk he carries a lit lantern.
function explorerSvg(x, feetY, lanterns, step) {
  const lantern = lanterns
    ? `<circle cx="24" cy="-30" r="18" fill="#ffca6a" opacity="0.4"/><rect x="18" y="-38" width="12" height="15" rx="2" fill="#ffca6a" stroke="#8a5a1e" stroke-width="1.5"/><line x1="24" y1="-38" x2="24" y2="-44" stroke="#8a5a1e" stroke-width="2"/>`
    : "";
  return `<g transform="translate(${x} ${feetY}) scale(1.22)"><g class="explorer${step ? " explorer-step" : ""}">
    <rect x="-19" y="-36" width="10" height="20" rx="3" fill="#b8542e"/>
    <rect x="-8" y="-19" width="7" height="19" rx="2" fill="#3d4a63"/>
    <rect x="2" y="-19" width="7" height="19" rx="2" fill="#3d4a63"/>
    <rect x="-10" y="-43" width="20" height="26" rx="5" fill="#2e7d6b"/>
    <path d="M -10 -34 L 10 -34 L 10 -29 L -10 -29 Z" fill="#e0483e"/>
    <rect x="8" y="-38" width="10" height="5" rx="2.5" fill="#2e7d6b" transform="rotate(24 9 -36)"/>
    <circle cx="0" cy="-51" r="9" fill="#f2c094"/>
    <circle cx="4" cy="-52" r="1.6" fill="#3d2410"/>
    <path d="M -14 -54 L 14 -54 L 9 -63 L -9 -63 Z" fill="#c98a2e"/>
    <rect x="-15" y="-56" width="30" height="4" rx="2" fill="#a86e1f"/>
    ${lantern}
  </g></g>`;
}

// One wooden plank with its word carved across it in big dark letters.
// Golden planks shine gold with a ×2 badge and sparkles; rune planks wear
// a purple R badge and keep a soft rune glow; perfect planks wear a star.
// Badges sit above the plank ends so they never cover a letter. The
// newest plank drops in with a bounce and settles under the explorer's feet.
function plankSvg(x, y, w, plank, lanterns, isNew) {
  const word = plank.word;
  const fontSize = Math.max(13, Math.min(26, (w - 14) / (word.length * 0.74)));
  const runeGlow = plank.rune
    ? `<ellipse class="rune-glow" cx="${x}" cy="${y}" rx="${w / 2 + 7}" ry="24" fill="#9a6af0" opacity="0.3"/>`
    : "";
  const runeMark = plank.rune
    ? `<circle cx="${x + w / 2 - 5}" cy="${y - 27}" r="9" fill="#7a4fd0" stroke="#e8dcff" stroke-width="2"/><text x="${x + w / 2 - 5}" y="${y - 22.5}" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">R</text>`
    : "";
  const goldMark = plank.golden
    ? `<circle cx="${x - w / 2 + 5}" cy="${y - 27}" r="10" fill="#e8a51e" stroke="#fff3c4" stroke-width="2"/><text x="${x - w / 2 + 5}" y="${y - 22.5}" text-anchor="middle" font-size="11" font-weight="900" fill="#5e3a06">×2</text>` +
      sparkle(x - w / 2 + 22, y - 24, 7, "#fff3c4") + sparkle(x + w / 2 - 20, y - 22, 5, "#ffe98a")
    : "";
  const perfectMark = plank.perfect
    ? `<text x="${x}" y="${y - 25}" text-anchor="middle" font-size="15" font-weight="900" fill="#ffe98a" stroke="#8a5a06" stroke-width="0.6">★</text>`
    : "";
  const lantern = lanterns
    ? `<circle cx="${x - w / 2 + 8}" cy="${y - 14}" r="10" fill="#ffca6a" opacity="0.3"/><rect x="${x - w / 2 + 4}" y="${y - 20}" width="8" height="11" rx="2" fill="#ffca6a" stroke="#8a5a1e"/>`
    : "";
  const fill = plank.golden ? "url(#goldGrad)" : "#d9a860";
  const stroke = plank.golden ? "#8a5a06" : "#7a5226";
  const textFill = plank.golden ? "#5e3a06" : "#40260c";
  return `<g><g class="${isNew ? "plank-drop" : ""}">
    ${runeGlow}
    <rect x="${x - w / 2 + 2}" y="${y - 13}" width="${w}" height="34" rx="6" fill="#1d1024" opacity="0.35"/>
    <rect x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
    <line x1="${x - w / 2 + 7}" y1="${y + 9}" x2="${x + w / 2 - 7}" y2="${y + 9}" stroke="${plank.golden ? "#c98a2e" : "#b5853f"}" stroke-width="1.6"/>
    <circle cx="${x - w / 2 + 8}" cy="${y - 9}" r="2.2" fill="${stroke}"/><circle cx="${x + w / 2 - 8}" cy="${y - 9}" r="2.2" fill="${stroke}"/>
    <text x="${x}" y="${y + fontSize * 0.37}" text-anchor="middle" font-size="${fontSize}" font-weight="800" letter-spacing="0.5" fill="${textFill}" font-family="Georgia, serif">${word.toUpperCase()}</text>
    ${runeMark}${goldMark}${perfectMark}${lantern}
  </g></g>`;
}

// A glowing rune glyph hovering over a slot: a diamond with a carved
// stroke, pulsing so a rune plank reads as charged before you play it.
function runeGlyph(x, y) {
  return `<g class="rune-glyph">
    <ellipse cx="${x}" cy="${y + 30}" rx="30" ry="8" fill="#9a6af0" opacity="0.35"/>
    <path d="M ${x} ${y - 15} L ${x + 11} ${y} L ${x} ${y + 15} L ${x - 11} ${y} Z" fill="rgba(122,79,208,0.35)" stroke="#c9a8ff" stroke-width="2.6"/>
    <path d="M ${x} ${y - 8} L ${x} ${y + 8} M ${x} ${y - 3} L ${x + 6} ${y - 7}" stroke="#e8dcff" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

// An empty slot waiting for its plank. The current slot pulses and shows
// its cracks: one zigzag per wrong word, so the danger is visible. A
// current rune slot carries the glowing rune glyph. `ghost` slots
// (Endless planks still ahead) fade back.
function slotSvg(x, y, w, index, golden, isCurrent, cracks, ghost = false, hasRune = false) {
  const stroke = golden ? "#ffd94d" : "#ffffff";
  const mark = golden
    ? `<text x="${x}" y="${y - 24}" text-anchor="middle" font-size="15" font-weight="900" fill="#ffd94d" font-family="Georgia, serif">×2 GOLD</text>`
    : "";
  const glyph = isCurrent && hasRune ? runeGlyph(x, y - 44) : "";
  let crackLines = "";
  for (let c = 0; c < cracks; c++) {
    const cx0 = x - w / 2 + 10 + c * (w / Math.max(2, cracks + 1));
    crackLines += `<polyline points="${cx0},${y - 15} ${cx0 + 8},${y - 5} ${cx0 + 1},${y + 4} ${cx0 + 9},${y + 15}" fill="none" stroke="#ff6a55" stroke-width="3.4"/>`;
  }
  const label = `<text x="${x}" y="${y + 32}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#ffe9c4" opacity="${ghost ? 0.45 : 0.85}" font-family="Georgia, serif">${index + 1}</text>`;
  return `${glyph}<rect class="${isCurrent ? "slot-current" : ""}" x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="6" fill="${isCurrent ? "rgba(255,247,224,0.16)" : "none"}" stroke="${stroke}" stroke-opacity="${isCurrent ? 1 : ghost ? 0.3 : 0.55}" stroke-width="${isCurrent ? 3 : 2}" stroke-dasharray="7 5"/>${mark}${crackLines}${label}`;
}

// A short genuine word chain for the menu backdrop, solved from the start
// word with the same dictionary the game plays with. Six planks carry the
// explorer well out over the canyon, so the start screen reads as a game
// already in motion.
function demoChain(state) {
  const rng = mulberry32(7);
  const words = [];
  let prev = state.level.startWord;
  for (let i = 0; i < 6; i++) {
    const w = pickSolution(prev[prev.length - 1], null, rng, runeSatisfied);
    if (!w) break;
    words.push({ word: w, rune: i === 2 ? { kind: "contains", letter: "e" } : null, golden: isGoldenPlank(i), perfect: i === 3 });
    prev = w;
  }
  return words;
}

// Cliff-top dressing: a cactus, rocks and grass tufts on the near cliff.
function cliffDressing(p) {
  return `<g>
    <path d="M66 ${CLIFF_TOP} L66 ${CLIFF_TOP - 34} M66 ${CLIFF_TOP - 22} L52 ${CLIFF_TOP - 22} L52 ${CLIFF_TOP - 30} M66 ${CLIFF_TOP - 16} L80 ${CLIFF_TOP - 16} L80 ${CLIFF_TOP - 26}" stroke="#2e7d4f" stroke-width="7" stroke-linecap="round" fill="none"/>
    <ellipse cx="250" cy="${CLIFF_TOP - 4}" rx="16" ry="7" fill="${p.cliffDark}"/>
    <ellipse cx="1030" cy="${CLIFF_TOP - 4}" rx="19" ry="8" fill="${p.cliffDark}"/>
    <path d="M210 ${CLIFF_TOP} l4 -12 l4 12 M222 ${CLIFF_TOP} l4 -10 l4 10 M1180 ${CLIFF_TOP} l4 -12 l4 12" stroke="#57a75a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  </g>`;
}

// Twinkling celebration sparkles around the far cliff and the last
// planks when the crossing is complete — placed low and wide so they
// stay visible below and beside the win panel.
function celebrationSvg() {
  const spots = [
    [830, 198, 11], [905, 182, 9], [965, 205, 12], [1015, 178, 9],
    [1090, 200, 13], [1150, 172, 10], [1205, 202, 11], [1045, 222, 8],
  ];
  return `<g>${spots
    .map(([x, y, r], i) => sparkle(x, y, r, i % 2 ? "#ffe98a" : "#fff3c4", "celebrate-sparkle"))
    .join("")}</g>`;
}

// Two mesa silhouettes behind the cliffs: a tall pale far range and a
// darker mid range, so the canyon reads with real depth (parallax in
// motion, layered stillness in a screenshot).
function mesaLayers(p) {
  return `<path class="mesa-far" d="M0 210 L120 128 L260 176 L400 118 L560 168 L720 122 L880 170 L1030 126 L1180 166 L1280 138 L1280 440 L0 440 Z" fill="${p.mesaFar}" opacity="0.55"/>
  <path class="mesa-mid" d="M0 232 L150 166 L330 208 L470 158 L640 204 L830 163 L1010 204 L1280 173 L1280 440 L0 440 Z" fill="${p.mesaMid}" opacity="0.8"/>`;
}

// One cliff face with strata bands, angled rock facets, a lit top ledge
// and scree at the base. `side` is "left" or "right".
function cliffSvg(side, p) {
  const left = side === "left";
  const x0 = left ? 0 : SCENE_W;
  const xEdge = left ? GAP_LEFT : GAP_RIGHT;
  const inset = left ? -26 : 26;
  const body = `M${x0} ${SCENE_H} L${x0} ${CLIFF_TOP} L${xEdge} ${CLIFF_TOP} L${xEdge + inset} 316 L${xEdge + inset / 3} ${SCENE_H} Z`;
  const facet = left
    ? `<path d="M40 300 L170 268 L${GAP_LEFT - 30} 300 L${GAP_LEFT - 44} 380 L90 392 Z" fill="${p.cliffFacet}" opacity="0.65"/>
       <path d="M120 356 L240 338 L${GAP_LEFT - 36} 366 L210 404 L130 398 Z" fill="${p.cliffDark}" opacity="0.5"/>`
    : `<path d="M1240 300 L1110 268 L${GAP_RIGHT + 30} 300 L${GAP_RIGHT + 44} 380 L1190 392 Z" fill="${p.cliffFacet}" opacity="0.65"/>
       <path d="M1160 356 L1040 338 L${GAP_RIGHT + 36} 366 L1070 404 L1150 398 Z" fill="${p.cliffDark}" opacity="0.5"/>`;
  const strata = [278, 334, 390]
    .map((y) => `<line x1="${left ? 10 : GAP_RIGHT + 14}" y1="${y}" x2="${left ? GAP_LEFT - 14 : 1270}" y2="${y}" stroke="${p.strata}" stroke-width="5" opacity="0.65"/>`)
    .join("");
  const scree = left
    ? `<ellipse cx="${GAP_LEFT - 34}" cy="428" rx="26" ry="8" fill="${p.cliffDark}"/><ellipse cx="${GAP_LEFT - 66}" cy="434" rx="16" ry="6" fill="${p.cliffFacet}"/>`
    : `<ellipse cx="${GAP_RIGHT + 34}" cy="428" rx="26" ry="8" fill="${p.cliffDark}"/><ellipse cx="${GAP_RIGHT + 66}" cy="434" rx="16" ry="6" fill="${p.cliffFacet}"/>`;
  const ledge = `<rect x="${left ? 0 : GAP_RIGHT}" y="${CLIFF_TOP - 8}" width="${left ? GAP_LEFT : SCENE_W - GAP_RIGHT}" height="10" fill="${p.cliffDark}"/>
  <rect x="${left ? 0 : GAP_RIGHT}" y="${CLIFF_TOP - 8}" width="${left ? GAP_LEFT : SCENE_W - GAP_RIGHT}" height="3" fill="${p.strata}" opacity="0.9"/>`;
  return `<path d="${body}" fill="${p.cliff}"/>${facet}${strata}${scree}${ledge}`;
}

// The river far below: a gradient body, two shimmering bands and a
// broken column of sun-sparkle dashes drifting downstream.
function riverSvg(p) {
  const dashes = [452, 560, 668, 776]
    .map((x, i) => `<line x1="${x}" y1="${414 + (i % 2) * 8}" x2="${x + 34}" y2="${414 + (i % 2) * 8}" stroke="${p.riverLight}" stroke-width="3.4" stroke-linecap="round" opacity="0.75"/>`)
    .join("");
  return `<path d="M${GAP_LEFT - 10} 408 Q 640 388 ${GAP_RIGHT + 10} 408 L${GAP_RIGHT + 10} ${SCENE_H} L${GAP_LEFT - 10} ${SCENE_H} Z" fill="url(#riverGrad)"/>
  <g class="river-shine" stroke="${p.riverLight}" stroke-width="4" stroke-linecap="round" opacity="0.85">
    <line x1="430" y1="420" x2="520" y2="420"/><line x1="620" y1="428" x2="730" y2="428"/><line x1="790" y1="418" x2="860" y2="418"/>
  </g>
  <g class="river-sparkle">${dashes}</g>`;
}

// Dawn mist: soft bands lying on the river and one drifting across the
// gap below the deck, so the bridge floats over white water vapour.
function mistSvg() {
  return `<g fill="#ffffff">
    <ellipse class="mist-band" cx="470" cy="404" rx="230" ry="17" opacity="0.34"/>
    <ellipse class="mist-band mist-slow" cx="820" cy="416" rx="260" ry="15" opacity="0.3"/>
    <ellipse class="mist-band" cx="640" cy="352" rx="330" ry="13" opacity="0.2"/>
  </g>`;
}

// Lanterns strung along the handrail at dusk: one at every plank post,
// each with a warm flickering glow that lights the deck.
function lanternStringSvg(layout, total) {
  return layout
    .map((s, i) => {
      const y = deckY(i, total) - 18;
      return `<g><line x1="${s.cx}" y1="${y}" x2="${s.cx}" y2="${y + 5}" stroke="#5e3a16" stroke-width="2"/>
      <circle class="lantern-glow" cx="${s.cx}" cy="${y + 12}" r="15" fill="#ffca6a" opacity="0.4"/>
      <rect x="${s.cx - 5}" y="${y + 5}" width="10" height="14" rx="2.5" fill="#ffca6a" stroke="#8a5a1e" stroke-width="1.6"/></g>`;
    })
    .join("");
}

// Frayed rope strands at a hanger about to snap: short zigzags bursting
// from the rope so the danger reads at a glance.
function fraySvg(x, y) {
  return `<g stroke="#ffb37a" stroke-width="2.2" stroke-linecap="round">
    <path d="M ${x} ${y} l -7 -6 M ${x} ${y} l 7 -7 M ${x} ${y} l -6 5 M ${x} ${y} l 8 4"/>
  </g>`;
}

// Celebration burst around a freshly landed plank: twinkling stars and
// sparks in the plank's colours (gold for golden, purple for rune,
// green-white otherwise). Placed from a seeded rng so re-renders match.
function particlesSvg(cx, y, plank, absIndex) {
  const rng = mulberry32(absIndex * 31 + 7);
  const colors = plank.golden ? ["#ffe98a", "#ffd94d", "#fff3c4"] : plank.rune ? ["#c9a8ff", "#9a6af0", "#ffe98a"] : ["#a8e6c9", "#fff3c4", "#ffe98a"];
  let out = "";
  for (let i = 0; i < 11; i++) {
    const px = cx + (rng() - 0.5) * 150;
    const py = y - 12 - rng() * 62;
    const delay = (rng() * 0.9).toFixed(2);
    if (i % 2 === 0) {
      out += sparkle(Math.round(px), Math.round(py), 5 + Math.round(rng() * 6), colors[i % 3], "particle").replace('class="particle"', `class="particle" style="animation-delay:${delay}s"`);
    } else {
      out += `<circle class="particle" style="animation-delay:${delay}s" cx="${Math.round(px)}" cy="${Math.round(py)}" r="${2.4 + rng() * 2.4}" fill="${colors[i % 3]}"/>`;
    }
  }
  return `<g>${out}</g>`;
}

// The floating score callout above a landed plank: "+240" normally,
// "+480 GOLDEN!" in gold when the golden plank doubled the word.
function scoreFloatSvg(cx, y, popup) {
  const label = popup.golden ? `+${popup.points} GOLDEN!` : `+${popup.points}`;
  const fill = popup.golden ? "#ffd94d" : "#a8e6c9";
  return `<text class="score-float" x="${cx}" y="${y - 70}" text-anchor="middle" font-size="${popup.golden ? 30 : 27}" font-weight="900" fill="${fill}" stroke="#241430" stroke-width="5" paint-order="stroke" font-family="Georgia, serif">${label}</text>`;
}

// The whole canyon scene as one SVG string. Fixed canyons show every
// plank; Endless scrolls an 8-plank window (newest planks, the current
// slot, two ghosts ahead) so a run of any length stays readable. The
// scene is layered back to front: sky, sun glow, far mesas, near mesas,
// cliffs, river, mist, ropes (tension-coloured near the current slot),
// lanterns, planks, celebration, explorer.
export function buildScene(state) {
  const p = PALETTES[state.level.palette];
  const inMenu = state.phase === "menu";
  const shown = inMenu ? demoChain(state) : state.planks;
  const placed = shown.length;
  const tension = ropeTension(state);

  const total = state.endless ? ENDLESS_WINDOW : state.level.planks;
  const windowStart = state.endless && !inMenu ? Math.max(0, placed - (ENDLESS_WINDOW - 3)) : 0;
  const lengths = Array.from({ length: total }, (_, i) => {
    const abs = windowStart + i;
    return abs < placed ? shown[abs].word.length : 6;
  });
  const layout = plankLayout(total, lengths);

  let planks = "";
  for (let i = 0; i < total; i++) {
    const abs = windowStart + i;
    const { cx, w } = layout[i];
    const y = deckY(i, total) + (abs % 2 === 0 ? -2 : 2);
    if (abs < placed) {
      const isNew = !inMenu && abs === placed - 1 && state.lastPlaced;
      planks += plankSvg(cx, y, w, shown[abs], p.lanterns, isNew);
    } else {
      const isCurrent = !inMenu && state.phase === "playing" && abs === placed;
      const ghost = state.endless && abs > placed + 1;
      planks += slotSvg(cx, y, w, abs, isGoldenPlank(abs), isCurrent, isCurrent ? state.cracks : 0, ghost, isCurrent && Boolean(state.rune));
    }
  }

  // Rope handrails sagging along the deck, with a hanger rope down to
  // every plank so the bridge reads as one strung structure. The hangers
  // at the plank being built take the rope-tension colour — amber as the
  // ropes strain, red with frayed strands when they are about to snap.
  const ropePts = (dy) =>
    [`${GAP_LEFT - 12},${CLIFF_TOP - 24 + dy}`, ...layout.map((s, i) => `${s.cx},${deckY(i, total) + dy}`), `${GAP_RIGHT + 12},${CLIFF_TOP - 24 + dy}`].join(" ");
  const tensionColor = tension >= 2 / 3 ? "#ff5a3c" : tension >= 1 / 3 ? "#e8a51e" : "#7a4a22";
  const currentSlot = placed - windowStart;
  const hangers = layout
    .map((s, i) => {
      const hot = !inMenu && state.phase === "playing" && i === currentSlot;
      const color = hot ? tensionColor : "#7a4a22";
      const fray = hot && tension >= 2 / 3 ? fraySvg(s.cx, deckY(i, total) - 15) : "";
      return `<line x1="${s.cx}" y1="${deckY(i, total) - 18}" x2="${s.cx}" y2="${deckY(i, total) - 12}" stroke="${color}" stroke-width="${hot ? 3.4 : 2.4}" opacity="0.9"/>${fray}`;
    })
    .join("");
  const ropes = `<polyline points="${ropePts(-18)}" fill="none" stroke="#7a4a22" stroke-width="3.2" opacity="0.9"/>
  <polyline points="${ropePts(17)}" fill="none" stroke="#7a4a22" stroke-width="3" opacity="0.55"/>${hangers}`;

  // Celebration on the newest plank: particle burst + floating score.
  // On the win screen the panel carries the score, so only the burst
  // shows (the float would peek out from behind the panel).
  let celebration = "";
  if (!inMenu && state.popup && placed > 0 && state.phase !== "lost") {
    const idx = Math.max(0, placed - 1 - windowStart);
    const y = deckY(idx, total) + ((placed - 1) % 2 === 0 ? -2 : 2);
    celebration = particlesSvg(layout[idx].cx, y, shown[placed - 1], placed - 1) + (state.phase === "won" ? "" : scoreFloatSvg(layout[idx].cx, y, state.popup));
  }

  const explorerPos = placed - 1 - windowStart;
  const explorerX =
    state.phase === "won" ? 1056 : placed === 0 ? 242 : layout[Math.max(0, explorerPos)].cx + layout[Math.max(0, explorerPos)].w / 2 - 12;
  const explorerY =
    state.phase === "won" || placed === 0
      ? CLIFF_TOP + 2
      : deckY(Math.max(0, explorerPos), total) + ((placed - 1) % 2 === 0 ? -2 : 2) - 16;
  const step = !inMenu && Boolean(state.lastPlaced) && state.phase !== "lost";

  const stars = p.stars
    ? Array.from({ length: 46 }, (_, i) => `<circle class="star" style="animation-delay:${(i % 7) * 0.4}s" cx="${(i * 173) % 1280}" cy="${(i * 67) % 140 + 8}" r="${1 + (i % 3) * 0.7}" fill="#dfe6ff" opacity="${0.35 + (i % 5) * 0.13}"/>`).join("")
    : "";
  const sunOrMoon = `<circle cx="1085" cy="${p.sunY}" r="96" fill="url(#sunGlow)"/>
    <g stroke="${p.sun}" stroke-width="4" opacity="0.3" stroke-linecap="round">
      <line x1="1085" y1="${p.sunY - 68}" x2="1085" y2="${p.sunY - 52}"/><line x1="1018" y1="${p.sunY - 46}" x2="1030" y2="${p.sunY - 34}"/><line x1="1152" y1="${p.sunY - 46}" x2="1140" y2="${p.sunY - 34}"/>
      <line x1="1002" y1="${p.sunY}" x2="1018" y2="${p.sunY}"/><line x1="1152" y1="${p.sunY}" x2="1168" y2="${p.sunY}"/>
    </g><circle cx="1085" cy="${p.sunY}" r="29" fill="${p.sun}"/>`;
  const birds = p.lanterns
    ? `<g stroke="${p.bird}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.6">
        <path d="M420 70 q6 -5 12 0 q6 -5 12 0"/><path d="M862 82 q5 -4 10 0 q5 -4 10 0"/>
       </g>`
    : `<g stroke="${p.bird}" stroke-width="2.6" fill="none" stroke-linecap="round" opacity="0.75">
        <path d="M420 84 q7 -6 14 0 q7 -6 14 0"/><path d="M480 64 q6 -5 12 0 q6 -5 12 0"/><path d="M860 96 q6 -5 12 0 q6 -5 12 0"/>
       </g>`;
  const cloudsFar = `<g class="cloud-far" fill="${p.cloud}" opacity="0.4">
    <ellipse cx="330" cy="42" rx="52" ry="11"/><ellipse cx="368" cy="34" rx="30" ry="9"/>
    <ellipse cx="830" cy="30" rx="44" ry="10"/><ellipse cx="862" cy="23" rx="26" ry="8"/>
  </g>`;
  const cloudsNear = `<g class="cloud-near" fill="${p.cloud}" opacity="0.55">
    <ellipse cx="240" cy="78" rx="74" ry="16"/><ellipse cx="292" cy="65" rx="46" ry="13"/>
    <ellipse cx="700" cy="56" rx="60" ry="13"/><ellipse cx="742" cy="45" rx="35" ry="10"/>
  </g>`;

  // The near-cliff sign names the start word — or, once the Endless
  // window has scrolled, how much bridge lies behind the explorer.
  const startSign =
    windowStart > 0
      ? `<g>
    <rect x="118" y="${CLIFF_TOP - 72}" width="196" height="52" rx="7" fill="#8a5a2b" stroke="#5e3a16" stroke-width="3"/>
    <text x="216" y="${CLIFF_TOP - 50}" text-anchor="middle" font-size="15" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">BEHIND YOU</text>
    <text x="216" y="${CLIFF_TOP - 27}" text-anchor="middle" font-size="24" font-weight="800" letter-spacing="2" fill="#fff7e0" font-family="Georgia, serif">${windowStart} PLANKS</text>
    <rect x="210" y="${CLIFF_TOP - 20}" width="12" height="22" fill="#5e3a16"/>
  </g>`
      : `<g>
    <rect x="118" y="${CLIFF_TOP - 72}" width="196" height="52" rx="7" fill="#8a5a2b" stroke="#5e3a16" stroke-width="3"/>
    <text x="216" y="${CLIFF_TOP - 50}" text-anchor="middle" font-size="15" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">START WORD</text>
    <text x="216" y="${CLIFF_TOP - 27}" text-anchor="middle" font-size="26" font-weight="800" letter-spacing="3" fill="#fff7e0" font-family="Georgia, serif">${state.level.startWord.toUpperCase()}</text>
    <rect x="210" y="${CLIFF_TOP - 20}" width="12" height="22" fill="#5e3a16"/>
  </g>`;

  const farSign = state.endless
    ? `<g>
    <rect x="1088" y="${CLIFF_TOP - 80}" width="6" height="80" fill="#5e3a16"/>
    <path d="M1094 ${CLIFF_TOP - 80} L1138 ${CLIFF_TOP - 67} L1094 ${CLIFF_TOP - 54} Z" fill="#7a4fd0"/>
    <text x="1092" y="${CLIFF_TOP + 28}" text-anchor="middle" font-size="16" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">ENDLESS ∞</text>
    <text x="1092" y="${CLIFF_TOP + 50}" text-anchor="middle" font-size="13" font-weight="700" fill="#e8dcff" font-family="Georgia, serif">BEST ${state.bestEndless.score}</text>
  </g>`
    : `<g>
    <rect x="1088" y="${CLIFF_TOP - 80}" width="6" height="80" fill="#5e3a16"/>
    <path d="M1094 ${CLIFF_TOP - 80} L1138 ${CLIFF_TOP - 67} L1094 ${CLIFF_TOP - 54} Z" fill="#e0483e"/>
    <text x="1092" y="${CLIFF_TOP + 28}" text-anchor="middle" font-size="16" font-weight="700" fill="#ffe9c4" font-family="Georgia, serif">FAR CLIFF</text>
  </g>`;

  return `<svg viewBox="0 0 ${SCENE_W} ${SCENE_H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A canyon crossed by a bridge of word planks">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.skyTop}"/><stop offset="0.42" stop-color="${p.skyMid}"/><stop offset="0.74" stop-color="${p.skyLow}"/><stop offset="1" stop-color="${p.skyGlow}"/>
    </linearGradient>
    <radialGradient id="sunGlow">
      <stop offset="0" stop-color="${p.sun}" stop-opacity="0.55"/><stop offset="0.55" stop-color="${p.sun}" stop-opacity="0.18"/><stop offset="1" stop-color="${p.sun}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="riverGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.riverLight}"/><stop offset="0.35" stop-color="${p.river}"/><stop offset="1" stop-color="${p.river}"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe98a"/><stop offset="0.5" stop-color="#ffd94d"/><stop offset="1" stop-color="#e8a51e"/>
    </linearGradient>
  </defs>
  <rect width="${SCENE_W}" height="${SCENE_H}" fill="url(#sky)"/>
  ${stars}${sunOrMoon}${cloudsFar}
  ${mesaLayers(p)}
  ${cloudsNear}${birds}
  <path d="M${GAP_LEFT} ${SCENE_H} L${GAP_LEFT} ${CLIFF_TOP} L${GAP_RIGHT} ${CLIFF_TOP} L${GAP_RIGHT} ${SCENE_H} Z" fill="#241a2e" opacity="0.3"/>
  ${cliffSvg("left", p)}
  ${cliffSvg("right", p)}
  ${cliffDressing(p)}
  ${riverSvg(p)}
  ${p.mist ? mistSvg() : ""}
  ${startSign}
  ${farSign}
  <g fill="#5e3a16"><rect x="${GAP_LEFT - 16}" y="${CLIFF_TOP - 28}" width="9" height="30" rx="3"/><rect x="${GAP_RIGHT + 7}" y="${CLIFF_TOP - 28}" width="9" height="30" rx="3"/></g>
  ${ropes}
  ${p.lanterns ? lanternStringSvg(layout, total) : ""}
  ${planks}
  ${state.phase === "won" ? celebrationSvg() : ""}
  ${state.phase === "lost" ? "" : explorerSvg(explorerX, explorerY, p.lanterns, step)}
  ${celebration}
</svg>`;
}

// The score breakdown chips for a landed plank, biggest first, so one
// glance shows exactly where the points came from: letter points and
// length first, then the multipliers, bonuses and the rune gift.
function breakdownChips(popup) {
  const chips = [`Letters ${popup.letterPoints}`, `Length² ${popup.lengthPart}`];
  if (popup.multiplier > 1) chips.push(`Streak ×${popup.multiplier}`);
  if (popup.runeBonus) chips.push("Rune +25");
  if (popup.perfectBonus) chips.push("Perfect +20");
  if (popup.longBonus) chips.push("Long word +15");
  if (popup.echoBonus) chips.push("Echo +10");
  if (popup.boldBonus) chips.push("Bold ending +10");
  if (popup.golden) chips.push("Golden ×2");
  if (popup.gift === "rope") chips.push("Rune gift: rope +1");
  if (popup.gift === "swap") chips.push("Rune gift: swap +1");
  return chips;
}

// Feedback-zone row 1: where you are — plank number, rune rule, streak,
// cracks, hint. One line, one place, so the scene stays calm.
function contextLine(state, letter, goldenNext) {
  const parts = [];
  if (state.endless) {
    parts.push(`<strong>Endless plank ${state.planks.length + 1}</strong> · Best ${state.bestEndless.score}`);
  } else {
    parts.push(`<strong>Plank ${state.planks.length + 1} of ${state.level.planks}</strong>`);
  }
  if (goldenNext && state.rune) {
    parts.push(`✨🔮 <strong>Golden rune plank:</strong> word ${describeRune(state.rune)} — <strong>everything doubles +25!</strong>`);
  } else if (goldenNext) {
    parts.push(`✨ <strong>Golden plank:</strong> this word scores <strong>double</strong>!`);
  } else if (state.rune) {
    parts.push(`🔮 <strong>Rune:</strong> word ${describeRune(state.rune)} — <strong>+25 and a gift</strong>`);
  } else if (state.streak > 0) {
    parts.push(`🔥 <strong>Streak ×${nextMultiplier(state)}</strong> — another 6+ letter word keeps it burning`);
  } else {
    parts.push(`any word starting with <strong>${letter.toUpperCase()}</strong> holds · rare letters score more · 6+ letters starts a 🔥 streak`);
  }
  if (state.swaps > 0) {
    parts.push(`<span class="fz-swap">🔀 ${state.swaps} swap${state.swaps === 1 ? "" : "s"} banked — press Swap, then tap a tile</span>`);
  }
  if (state.cracks > 0) {
    parts.push(`<span class="fz-crack">⚠ Rope tension ${tensionLabel(state)} — crack ${state.cracks} of ${MAX_CRACKS}${state.cracks === MAX_CRACKS - 1 ? ", one more wrong word snaps it!" : ""}</span>`);
  }
  let line = parts.join('<span class="fz-sep">·</span>');
  if (state.hintText) line += `<span class="fz-hint">💡 ${state.hintText}</span>`;
  return line;
}

// Feedback-zone row 2: what just happened. A landed plank shows its
// points and breakdown; a rejection shows its exact reason; before any
// move, a calm reminder of the stakes.
function resultLine(state) {
  if (state.popup) {
    const chips = breakdownChips(state.popup)
      .map((c) => `<span class="bd-chip">${c}</span>`)
      .join("");
    return `<span class="fz-points">+${state.popup.points} pts</span><span class="fz-word">${state.popup.word.toUpperCase()}</span>${chips}`;
  }
  if (state.feedback) {
    return `<span class="fz-msg ${state.feedback.ok ? "good" : "bad"}">${state.feedback.message}</span>`;
  }
  return `<span class="fz-msg calm">Lay planks to reach the far cliff — wrong words crack the plank, three cracks and you fall.</span>`;
}

// Feedback-zone row 3: the live preview — every rule checked against the
// word being built, the points it would score, and the next-letter
// forecast chip: the letter this word hands on, how hard that start is,
// and whether the next plank is golden.
function previewLine(state, letter) {
  const preview = previewWord(state);
  if (preview.word.length === 0) {
    return `<span class="preview-prompt">Build a word starting with <strong>${letter.toUpperCase()}</strong> — click tiles or type. Rare letters score more; the glowing <strong>echo tile</strong> adds +10.</span>`;
  }
  const chips = preview.checks
    .map((c) => `<span class="check-chip ${c.ok ? "ok" : "no"}">${c.ok ? "✓" : "✗"} ${c.label}<small>${c.detail}</small></span>`)
    .join("");
  const lettersChip = `<span class="letters-chip">Letters ${preview.letterPoints}<small>Σ${preview.letterSum} ×2</small></span>`;
  if (!preview.submittable) {
    return `<span class="preview-word">${preview.word.toUpperCase()}</span>${chips}${lettersChip}<span class="preview-wait">Fix the ✗ — wrong words crack the plank.</span>`;
  }
  const f = preview.forecast;
  const forecast = `<span class="forecast-chip ${f.bold ? "bold" : f.band}">➜ ${f.label}${preview.nextGolden ? " · next plank GOLD ×2" : ""}${preview.echoUsed ? " · echo +10" : ""}</span>`;
  return `<span class="preview-word">${preview.word.toUpperCase()}</span>${chips}${lettersChip}<span class="preview-points">+${preview.points} pts</span>${forecast}`;
}

// Chain chips for the strip and end panels. Long Endless chains show the
// newest words with an ellipsis for the bridge behind.
function chainChips(state, maxShown) {
  const all = [{ word: state.level.startWord, start: true }, ...state.planks];
  const hidden = Math.max(0, all.length - maxShown);
  const shown = hidden > 0 ? all.slice(hidden) : all;
  const ellipsis = hidden > 0 ? `<span class="chain-chip more">… ${hidden} earlier</span><span class="chain-arrow">→</span>` : "";
  return (
    ellipsis +
    shown
      .map(
        (c, i) =>
          `<span class="chain-chip${c.start ? " start" : ""}${c.golden ? " golden" : ""}${c.rune ? " rune" : ""}${i === shown.length - 1 ? " latest" : ""}">${c.word.toUpperCase()}${c.golden ? " ×2" : ""}${c.rune ? " ◆" : ""}${c.perfect ? " ★" : ""}</span>`
      )
      .join('<span class="chain-arrow">→</span>')
  );
}

// Renders the full game screen from state into the page elements.
export function renderAll(state, els, levels) {
  els.scene.innerHTML = buildScene(state);
  // A wrong word shakes the whole scene once; removing and re-adding the
  // class restarts the animation on every crack.
  els.scene.classList.remove("scene-shake");
  if (state.shake && state.phase === "playing") {
    void els.scene.offsetWidth;
    els.scene.classList.add("scene-shake");
  }

  els.score.textContent = state.score;
  els.plankCount.textContent = state.endless ? `${state.planks.length} ∞` : `${state.planks.length} / ${state.level.planks}`;
  els.canyonName.textContent = state.endless ? state.level.name : `Canyon ${state.levelIndex + 1}/3 · ${state.level.name.replace(" Canyon", "")}`;
  els.ropes.innerHTML =
    Array.from({ length: 3 }, (_, i) => `<span class="rope-dot${i < state.ropes ? "" : " spent"}"></span>`).join("");
  els.swaps.textContent = `🔀×${state.swaps}`;
  els.swapsWrap.classList.toggle("swaps-ready", state.swaps > 0);
  els.streak.textContent = state.streak > 0 ? `🔥×${nextMultiplier(state)}` : "—";
  els.streakWrap.classList.toggle("streak-hot", state.streak > 0);
  // Streak meter: four segments, filled up to the multiplier the next
  // 6+ letter word will earn.
  els.streakPips.innerHTML = Array.from({ length: 4 }, (_, i) =>
    `<span class="streak-pip${i < nextMultiplier(state) ? " lit" : ""}"></span>`).join("");

  // Plank progress as segments: filled = laid, gold = golden slot,
  // ringed = the plank being built now. Endless shows its scroll window.
  const pipTotal = state.endless ? ENDLESS_WINDOW : state.level.planks;
  const pipStart = state.endless ? Math.max(0, state.planks.length - (ENDLESS_WINDOW - 3)) : 0;
  els.pips.innerHTML = Array.from({ length: pipTotal }, (_, i) => {
    const abs = pipStart + i;
    const cls = ["pip", abs < state.planks.length ? "done" : "", isGoldenPlank(abs) ? "gold" : "", abs === state.planks.length && state.phase === "playing" ? "current" : ""].join(" ");
    return `<span class="${cls}"></span>`;
  }).join("");

  // Rope tension: a bar that fills and reddens with every crack on the
  // plank being built, labelled steady / straining / about to snap.
  if (state.phase === "playing") {
    els.tensionWrap.hidden = false;
    const t = ropeTension(state);
    els.tensionFill.style.width = `${Math.round(t * 100)}%`;
    els.tensionFill.className = `tension-fill ${t >= 2 / 3 ? "snap" : t >= 1 / 3 ? "strain" : "steady"}`;
    els.tensionLabel.textContent = state.cracks > 0 ? `${t >= 2 / 3 ? "snap risk" : "straining"} ${state.cracks}/${MAX_CRACKS}` : "steady";
    els.tensionWrap.classList.toggle("danger", t >= 2 / 3);
  } else {
    els.tensionWrap.hidden = true;
  }

  const letter = requiredLetter(state);
  const goldenNext = state.phase === "playing" && isGoldenPlank(state.planks.length);
  els.nextLetter.textContent = state.phase === "won" ? "✓" : state.phase === "lost" ? "✗" : letter.toUpperCase();
  els.nextLetterLabel.textContent =
    state.phase === "won" ? "Crossing complete!" : state.phase === "lost" ? "The bridge gave way" : goldenNext ? "✨ Golden plank starts with" : "Next plank starts with";
  els.nextLetterBox.classList.toggle("golden-next", goldenNext);

  // The chain so far, as chips readable at a glance. Hidden on the end
  // screens, where the panel shows the chain instead.
  if (state.phase === "playing" && state.planks.length > 0) {
    els.chainStrip.hidden = false;
    els.chainStrip.innerHTML = `<span class="chain-strip-label">Chain</span>` + chainChips(state, 7);
  } else {
    els.chainStrip.hidden = true;
  }

  // The one feedback zone: context, result, preview — stacked in a
  // single band under the scene instead of banners over it.
  const playing = state.phase === "playing";
  els.feedbackZone.hidden = !playing;
  if (playing) {
    els.feedbackZone.classList.toggle("golden", goldenNext);
    els.fzContext.innerHTML = contextLine(state, letter, goldenNext);
    els.fzResult.innerHTML = resultLine(state);
    els.fzPreview.innerHTML = previewLine(state, letter);
  }

  // Tiles carry their Scrabble value in the corner, so the rack reads
  // as scoring material at a glance. In swap mode the rack pulses and
  // the next tile tap spends the swap instead of picking the tile.
  const tileHtml = (ch, cls, attrs, title = "") =>
    `<button class="tile ${cls}" ${attrs}${title ? ` title="${title}"` : ""}><span class="tile-letter">${ch.toUpperCase()}</span><span class="tile-value">${LETTER_VALUES[ch]}</span></button>`;
  const built = builtWord(state);
  els.builtTiles.innerHTML = built
    .split("")
    .map((ch, i) => tileHtml(ch, `built${state.built[i] === state.echoIndex ? " echo-built" : ""}`, `data-built="${i}"`, "Remove"))
    .join("") || `<span class="built-empty">Click rack tiles or type letters…</span>`;
  els.rack.innerHTML = state.rack
    .map((ch, i) =>
      tileHtml(
        ch,
        `${state.built.includes(i) ? "used" : ""}${i === state.echoIndex ? " echo" : ""}`,
        `data-tile="${i}"`,
        i === state.echoIndex ? "Echo tile: +10 if your word uses it" : `Letter value ${LETTER_VALUES[ch]}`
      )
    )
    .join("");
  els.builtTiles.classList.toggle("shake", state.shake);
  els.rack.classList.toggle("swap-armed", Boolean(state.swapArmed));

  els.ropeBtn.disabled = state.phase !== "playing" || state.ropes <= 0;
  els.ropeBtn.textContent = `Use a rope (${state.ropes} left)`;
  els.swapBtn.disabled = state.phase !== "playing" || state.swaps <= 0;
  els.swapBtn.textContent = state.swapArmed ? "Tap a tile to swap…" : `Swap tile (${state.swaps})`;
  els.swapBtn.classList.toggle("armed", Boolean(state.swapArmed));
  els.hintBtn.disabled = state.phase !== "playing";
  els.hintBtn.classList.toggle("pulse", state.hintOffered && state.phase === "playing");
  els.placeBtn.disabled = state.phase !== "playing" || built.length < 3;
  els.playArea.classList.toggle("ended", state.phase === "won" || state.phase === "lost");

  // Start screen: scene and title above, steps + canyon cards + Start
  // below. The play area and feedback zone swap in once a run begins.
  els.titleOverlay.hidden = state.phase !== "menu";
  els.menuBar.hidden = state.phase !== "menu";
  els.playArea.hidden = state.phase === "menu";
  els.endlessBest.textContent = state.bestEndless.score;

  els.win.hidden = state.phase !== "won";
  els.lose.hidden = state.phase !== "lost";
  if (state.phase === "won") {
    const stars = starsFor(state);
    const grade = gradeFor(state);
    els.winStars.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
    els.winGrade.textContent = `Grade ${grade.grade} — ${grade.label}`;
    els.winScore.textContent = state.score;
    els.winFlair.textContent = `Letter points ${state.letterPointsTotal} · Best streak 🔥×${state.bestStreak} · Perfect planks ★${state.perfectCount} · Ropes saved ${state.ropes} · Hints used ${state.hintsTotal}`;
    els.winChain.innerHTML = chainChips(state, 99);
    els.nextCanyonBtn.hidden = state.endless || state.levelIndex >= 2;
  }
  if (state.phase === "lost") {
    const grade = gradeFor(state);
    els.loseGrade.textContent = `Grade ${grade.grade} — ${grade.label}`;
    els.loseScore.textContent = state.score;
    if (state.endless) {
      els.loseTitle.textContent = "The Endless run ends!";
      els.loseProgress.textContent = `${state.planks.length} planks chained · Best ${state.bestEndless.score}${state.newBest ? " — new best! 🎉" : ""} · Best streak 🔥×${state.bestStreak} · Perfect ★${state.perfectCount}`;
      els.retryBtn.textContent = "Run Endless again";
      els.loseEndlessBtn.hidden = true;
    } else {
      els.loseTitle.textContent = "The plank gave way!";
      els.loseProgress.textContent = `You laid ${state.planks.length} of ${state.level.planks} planks across ${state.level.name} before the third crack. The explorer swam out — try the crossing again!`;
      els.retryBtn.textContent = "Try the crossing again";
      els.loseEndlessBtn.hidden = false;
    }
    els.loseChain.innerHTML = chainChips(state, 9);
  }
}
