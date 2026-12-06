// render.js — everything the player sees: the canyon scene (inline SVG),
// the HUD, the single feedback zone (plank context, last result, live
// preview with the next-letter forecast), the letter rack, and the menu /
// win / lose overlays. It only reads game state; bridge.js owns the rules.
// Planks are drawn big with dark carved letters so the words on the bridge
// stay readable even in a small screenshot, and the Endless bridge scrolls
// a window of planks so a run of any length stays in view.

import {
  requiredLetter, builtWord, starsFor, gradeFor, nextMultiplier, isGoldenPlank,
  mulberry32, previewWord, MAX_CRACKS,
} from "./bridge.js";
import { describeRune, runeSatisfied, ENDLESS_WINDOW } from "./levels.js";
import { pickSolution } from "./words.js";

const SCENE_W = 1280;
const SCENE_H = 440;
const CLIFF_TOP = 228;
const GAP_LEFT = 300;
const GAP_RIGHT = 980;

const PALETTES = {
  sunset: {
    skyTop: "#3b2a63", skyMid: "#b04a6e", skyLow: "#f2a65a",
    sun: "#ffd98a", mesa: "#6e3b5e", cliff: "#8a4b3a", cliffDark: "#6e3828",
    strata: "#a05c40", river: "#2e6f8e", riverLight: "#57a7c4", bird: "#2e1f3d",
  },
  dawn: {
    skyTop: "#274b73", skyMid: "#7fb2c9", skyLow: "#f7d9a0",
    sun: "#fff3c4", mesa: "#4a6b7a", cliff: "#7a5a43", cliffDark: "#5e4430",
    strata: "#93755a", river: "#2f7f9e", riverLight: "#6fc3d9", bird: "#22384a",
  },
  night: {
    skyTop: "#0d1633", skyMid: "#1d2f57", skyLow: "#3d4a7a",
    sun: "#e8ecff", mesa: "#232c4d", cliff: "#4a3a4d", cliffDark: "#382b3d",
    strata: "#5d4a63", river: "#1d3f63", riverLight: "#3d6f9e", bird: "#0a1024",
  },
  endless: {
    skyTop: "#241244", skyMid: "#6e2a63", skyLow: "#e87a4a",
    sun: "#ffb37a", mesa: "#4a2450", cliff: "#7a3b4a", cliffDark: "#5e2a38",
    strata: "#94506a", river: "#2a5f7e", riverLight: "#57b7a4", bird: "#1d0f2e",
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
// never covers its word.
function explorerSvg(x, feetY, night, step) {
  const lantern = night
    ? `<circle cx="24" cy="-30" r="16" fill="#ffca6a" opacity="0.35"/><rect x="18" y="-38" width="12" height="15" rx="2" fill="#ffca6a" stroke="#8a5a1e" stroke-width="1.5"/>`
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
// a purple R badge; perfect planks wear a star. Badges sit above the
// plank ends so they never cover a letter. The newest plank drops in
// with a bounce and settles under the explorer's feet.
function plankSvg(x, y, w, plank, night, isNew) {
  const word = plank.word;
  const fontSize = Math.max(13, Math.min(26, (w - 14) / (word.length * 0.74)));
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
  const lantern = night
    ? `<circle cx="${x - w / 2 + 8}" cy="${y - 14}" r="10" fill="#ffca6a" opacity="0.3"/><rect x="${x - w / 2 + 4}" y="${y - 20}" width="8" height="11" rx="2" fill="#ffca6a" stroke="#8a5a1e"/>`
    : "";
  const fill = plank.golden ? "url(#goldGrad)" : "#d9a860";
  const stroke = plank.golden ? "#8a5a06" : "#7a5226";
  const textFill = plank.golden ? "#5e3a06" : "#40260c";
  return `<g><g class="${isNew ? "plank-drop" : ""}">
    <rect x="${x - w / 2 + 2}" y="${y - 13}" width="${w}" height="34" rx="6" fill="#1d1024" opacity="0.35"/>
    <rect x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
    <line x1="${x - w / 2 + 7}" y1="${y + 9}" x2="${x + w / 2 - 7}" y2="${y + 9}" stroke="${plank.golden ? "#c98a2e" : "#b5853f"}" stroke-width="1.6"/>
    <circle cx="${x - w / 2 + 8}" cy="${y - 9}" r="2.2" fill="${stroke}"/><circle cx="${x + w / 2 - 8}" cy="${y - 9}" r="2.2" fill="${stroke}"/>
    <text x="${x}" y="${y + fontSize * 0.37}" text-anchor="middle" font-size="${fontSize}" font-weight="800" letter-spacing="0.5" fill="${textFill}" font-family="Georgia, serif">${word.toUpperCase()}</text>
    ${runeMark}${goldMark}${perfectMark}${lantern}
  </g></g>`;
}

// An empty slot waiting for its plank. The current slot pulses and shows
// its cracks: one zigzag per wrong word, so the danger is visible.
// `ghost` slots (Endless planks still ahead) fade back.
function slotSvg(x, y, w, index, golden, isCurrent, cracks, ghost = false) {
  const stroke = golden ? "#ffd94d" : "#ffffff";
  const mark = golden
    ? `<text x="${x}" y="${y - 24}" text-anchor="middle" font-size="15" font-weight="900" fill="#ffd94d" font-family="Georgia, serif">×2 GOLD</text>`
    : "";
  let crackLines = "";
  for (let c = 0; c < cracks; c++) {
    const cx0 = x - w / 2 + 10 + c * (w / Math.max(2, cracks + 1));
    crackLines += `<polyline points="${cx0},${y - 15} ${cx0 + 8},${y - 5} ${cx0 + 1},${y + 4} ${cx0 + 9},${y + 15}" fill="none" stroke="#ff6a55" stroke-width="3.4"/>`;
  }
  const label = `<text x="${x}" y="${y + 32}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#ffe9c4" opacity="${ghost ? 0.45 : 0.85}" font-family="Georgia, serif">${index + 1}</text>`;
  return `<rect class="${isCurrent ? "slot-current" : ""}" x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="6" fill="${isCurrent ? "rgba(255,247,224,0.16)" : "none"}" stroke="${stroke}" stroke-opacity="${isCurrent ? 1 : ghost ? 0.3 : 0.55}" stroke-width="${isCurrent ? 3 : 2}" stroke-dasharray="7 5"/>${mark}${crackLines}${label}`;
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
    words.push({ word: w, rune: null, golden: isGoldenPlank(i), perfect: i === 3 });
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

// The whole canyon scene as one SVG string. Fixed canyons show every
// plank; Endless scrolls an 8-plank window (newest planks, the current
// slot, two ghosts ahead) so a run of any length stays readable.
export function buildScene(state) {
  const p = PALETTES[state.level.palette];
  const night = state.level.palette === "night";
  const inMenu = state.phase === "menu";
  const shown = inMenu ? demoChain(state) : state.planks;
  const placed = shown.length;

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
      planks += plankSvg(cx, y, w, shown[abs], night, isNew);
    } else {
      const isCurrent = !inMenu && state.phase === "playing" && abs === placed;
      const ghost = state.endless && abs > placed + 1;
      planks += slotSvg(cx, y, w, abs, isGoldenPlank(abs), isCurrent, isCurrent ? state.cracks : 0, ghost);
    }
  }

  // Rope handrails sagging along the deck, with a hanger rope down to
  // every plank so the bridge reads as one strung structure.
  const ropePts = (dy) =>
    [`${GAP_LEFT - 12},${CLIFF_TOP - 24 + dy}`, ...layout.map((s, i) => `${s.cx},${deckY(i, total) + dy}`), `${GAP_RIGHT + 12},${CLIFF_TOP - 24 + dy}`].join(" ");
  const hangers = layout
    .map((s, i) => `<line x1="${s.cx}" y1="${deckY(i, total) - 18}" x2="${s.cx}" y2="${deckY(i, total) - 12}" stroke="#7a4a22" stroke-width="2.4" opacity="0.85"/>`)
    .join("");
  const ropes = `<polyline points="${ropePts(-18)}" fill="none" stroke="#7a4a22" stroke-width="3.2" opacity="0.9"/>
  <polyline points="${ropePts(17)}" fill="none" stroke="#7a4a22" stroke-width="3" opacity="0.55"/>${hangers}`;

  const explorerPos = placed - 1 - windowStart;
  const explorerX =
    state.phase === "won" ? 1056 : placed === 0 ? 242 : layout[Math.max(0, explorerPos)].cx + layout[Math.max(0, explorerPos)].w / 2 - 12;
  const explorerY =
    state.phase === "won" || placed === 0
      ? CLIFF_TOP + 2
      : deckY(Math.max(0, explorerPos), total) + ((placed - 1) % 2 === 0 ? -2 : 2) - 16;
  const step = !inMenu && Boolean(state.lastPlaced) && state.phase !== "lost";

  const stars = night
    ? Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 173) % 1280}" cy="${(i * 67) % 150 + 8}" r="${1 + (i % 3) * 0.7}" fill="#dfe6ff" opacity="${0.4 + (i % 5) * 0.12}"/>`).join("")
    : "";
  const sunOrMoon = night
    ? `<circle cx="1085" cy="72" r="30" fill="${p.sun}"/><circle cx="1072" cy="64" r="26" fill="${p.skyMid}" opacity="0.55"/>`
    : `<g stroke="${p.sun}" stroke-width="4" opacity="0.3" stroke-linecap="round">
        <line x1="1085" y1="18" x2="1085" y2="34"/><line x1="1018" y1="40" x2="1030" y2="52"/><line x1="1152" y1="40" x2="1140" y2="52"/>
        <line x1="1002" y1="86" x2="1018" y2="86"/><line x1="1152" y1="86" x2="1168" y2="86"/>
       </g><circle cx="1085" cy="86" r="42" fill="${p.sun}" opacity="0.35"/><circle cx="1085" cy="86" r="29" fill="${p.sun}"/>`;
  const birds = night
    ? ""
    : `<g stroke="${p.bird}" stroke-width="2.6" fill="none" stroke-linecap="round" opacity="0.75">
        <path d="M420 84 q7 -6 14 0 q7 -6 14 0"/><path d="M480 64 q6 -5 12 0 q6 -5 12 0"/><path d="M860 96 q6 -5 12 0 q6 -5 12 0"/>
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
      <stop offset="0" stop-color="${p.skyTop}"/><stop offset="0.55" stop-color="${p.skyMid}"/><stop offset="1" stop-color="${p.skyLow}"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe98a"/><stop offset="0.5" stop-color="#ffd94d"/><stop offset="1" stop-color="#e8a51e"/>
    </linearGradient>
  </defs>
  <rect width="${SCENE_W}" height="${SCENE_H}" fill="url(#sky)"/>
  ${stars}${sunOrMoon}${birds}
  <g class="clouds" fill="#ffffff" opacity="0.5">
    <ellipse cx="240" cy="70" rx="70" ry="16"/><ellipse cx="290" cy="58" rx="44" ry="13"/>
    <ellipse cx="700" cy="48" rx="58" ry="13"/><ellipse cx="740" cy="38" rx="34" ry="10"/>
  </g>
  <path d="M0 226 L150 166 L330 206 L470 156 L640 201 L830 161 L1010 201 L1280 171 L1280 440 L0 440 Z" fill="${p.mesa}" opacity="0.75"/>
  <path d="M${GAP_LEFT} ${SCENE_H} L${GAP_LEFT} ${CLIFF_TOP} L${GAP_RIGHT} ${CLIFF_TOP} L${GAP_RIGHT} ${SCENE_H} Z" fill="#241a2e" opacity="0.35"/>
  <path d="M0 ${SCENE_H} L0 ${CLIFF_TOP} L${GAP_LEFT} ${CLIFF_TOP} L${GAP_LEFT - 26} 316 L${GAP_LEFT - 8} ${SCENE_H} Z" fill="${p.cliff}"/>
  <path d="M${SCENE_W} ${SCENE_H} L${SCENE_W} ${CLIFF_TOP} L${GAP_RIGHT} ${CLIFF_TOP} L${GAP_RIGHT + 26} 316 L${GAP_RIGHT + 8} ${SCENE_H} Z" fill="${p.cliff}"/>
  <g stroke="${p.strata}" stroke-width="5" opacity="0.7">
    <line x1="10" y1="278" x2="${GAP_LEFT - 14}" y2="278"/><line x1="10" y1="334" x2="${GAP_LEFT - 20}" y2="334"/><line x1="10" y1="390" x2="${GAP_LEFT - 12}" y2="390"/>
    <line x1="${GAP_RIGHT + 14}" y1="278" x2="1270" y2="278"/><line x1="${GAP_RIGHT + 20}" y1="334" x2="1270" y2="334"/><line x1="${GAP_RIGHT + 12}" y1="390" x2="1270" y2="390"/>
  </g>
  <g stroke="${p.riverLight}" stroke-width="3" opacity="0.45" stroke-linecap="round">
    <line x1="${GAP_RIGHT + 52}" y1="300" x2="${GAP_RIGHT + 48}" y2="398"/><line x1="${GAP_RIGHT + 64}" y1="292" x2="${GAP_RIGHT + 60}" y2="402"/><line x1="${GAP_RIGHT + 76}" y1="300" x2="${GAP_RIGHT + 72}" y2="396"/>
  </g>
  <rect x="0" y="${CLIFF_TOP - 8}" width="${GAP_LEFT}" height="10" fill="${p.cliffDark}"/>
  <rect x="${GAP_RIGHT}" y="${CLIFF_TOP - 8}" width="${SCENE_W - GAP_RIGHT}" height="10" fill="${p.cliffDark}"/>
  ${cliffDressing(p)}
  <path d="M${GAP_LEFT - 10} 408 Q 640 388 ${GAP_RIGHT + 10} 408 L${GAP_RIGHT + 10} ${SCENE_H} L${GAP_LEFT - 10} ${SCENE_H} Z" fill="${p.river}"/>
  <g class="river-shine" stroke="${p.riverLight}" stroke-width="4" stroke-linecap="round" opacity="0.8">
    <line x1="430" y1="420" x2="520" y2="420"/><line x1="620" y1="428" x2="730" y2="428"/><line x1="790" y1="418" x2="860" y2="418"/>
  </g>
  ${startSign}
  ${farSign}
  <g fill="#5e3a16"><rect x="${GAP_LEFT - 16}" y="${CLIFF_TOP - 28}" width="9" height="30" rx="3"/><rect x="${GAP_RIGHT + 7}" y="${CLIFF_TOP - 28}" width="9" height="30" rx="3"/></g>
  ${ropes}
  ${planks}
  ${state.phase === "won" ? celebrationSvg() : ""}
  ${state.phase === "lost" ? "" : explorerSvg(explorerX, explorerY, night, step)}
</svg>`;
}

// The score breakdown chips for a landed plank, biggest first, so one
// glance shows exactly where the points came from.
function breakdownChips(popup) {
  const chips = [`${popup.word.length} letters = ${popup.base}`];
  if (popup.multiplier > 1) chips.push(`Streak ×${popup.multiplier}`);
  if (popup.golden) chips.push("Golden ×2");
  if (popup.runeBonus) chips.push("Rune +25");
  if (popup.perfectBonus) chips.push("Perfect +20");
  if (popup.longBonus) chips.push("Long word +15");
  if (popup.echoBonus) chips.push("Echo +10");
  if (popup.boldBonus) chips.push("Bold ending +10");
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
    parts.push(`✨🔮 <strong>Golden rune plank:</strong> word ${describeRune(state.rune)} — <strong>double +25!</strong>`);
  } else if (goldenNext) {
    parts.push(`✨ <strong>Golden plank:</strong> this word scores <strong>double</strong>!`);
  } else if (state.rune) {
    parts.push(`🔮 <strong>Rune:</strong> word ${describeRune(state.rune)} — <strong>+25</strong>`);
  } else if (state.streak > 0) {
    parts.push(`🔥 <strong>Streak ×${nextMultiplier(state)}</strong> — another 6+ letter word keeps it burning`);
  } else {
    parts.push(`any word starting with <strong>${letter.toUpperCase()}</strong> holds · 6+ letters starts a 🔥 streak`);
  }
  if (state.cracks > 0) {
    parts.push(`<span class="fz-crack">⚠ Crack ${state.cracks} of ${MAX_CRACKS}${state.cracks === MAX_CRACKS - 1 ? " — one more wrong word breaks it!" : ""}</span>`);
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
    return `<span class="preview-prompt">Build a word starting with <strong>${letter.toUpperCase()}</strong> — click tiles or type. The glowing <strong>echo tile</strong> adds +10.</span>`;
  }
  const chips = preview.checks
    .map((c) => `<span class="check-chip ${c.ok ? "ok" : "no"}">${c.ok ? "✓" : "✗"} ${c.label}<small>${c.detail}</small></span>`)
    .join("");
  if (!preview.submittable) {
    return `<span class="preview-word">${preview.word.toUpperCase()}</span>${chips}<span class="preview-wait">Fix the ✗ — wrong words crack the plank.</span>`;
  }
  const f = preview.forecast;
  const forecast = `<span class="forecast-chip ${f.bold ? "bold" : f.band}">➜ ${f.label}${preview.nextGolden ? " · next plank GOLD ×2" : ""}${preview.echoUsed ? " · echo +10" : ""}</span>`;
  return `<span class="preview-word">${preview.word.toUpperCase()}</span>${chips}<span class="preview-points">+${preview.points} pts</span>${forecast}`;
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
          `<span class="chain-chip${c.start ? " start" : ""}${c.golden ? " golden" : ""}${i === shown.length - 1 ? " latest" : ""}">${c.word.toUpperCase()}${c.golden ? " ×2" : ""}${c.perfect ? " ★" : ""}</span>`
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
  els.canyonName.textContent = state.level.name;
  els.ropes.innerHTML =
    Array.from({ length: 3 }, (_, i) => `<span class="rope-dot${i < state.ropes ? "" : " spent"}"></span>`).join("") +
    `<span class="rope-count">×${state.ropes}</span>`;
  els.streak.textContent = state.streak > 0 ? `🔥×${nextMultiplier(state)}` : "—";
  els.streakWrap.classList.toggle("streak-hot", state.streak > 0);

  // Plank progress as segments: filled = laid, gold = golden slot,
  // ringed = the plank being built now. Endless shows its scroll window.
  const pipTotal = state.endless ? ENDLESS_WINDOW : state.level.planks;
  const pipStart = state.endless ? Math.max(0, state.planks.length - (ENDLESS_WINDOW - 3)) : 0;
  els.pips.innerHTML = Array.from({ length: pipTotal }, (_, i) => {
    const abs = pipStart + i;
    const cls = ["pip", abs < state.planks.length ? "done" : "", isGoldenPlank(abs) ? "gold" : "", abs === state.planks.length && state.phase === "playing" ? "current" : ""].join(" ");
    return `<span class="${cls}"></span>`;
  }).join("");

  // Plank strength: three segments, one lost per crack.
  if (state.phase === "playing") {
    els.strengthWrap.hidden = false;
    els.strength.innerHTML = Array.from({ length: MAX_CRACKS }, (_, i) =>
      `<span class="str-pip${i < MAX_CRACKS - state.cracks ? "" : " lost"}"></span>`).join("");
    els.strengthWrap.classList.toggle("danger", state.cracks >= MAX_CRACKS - 1);
  } else {
    els.strengthWrap.hidden = true;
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

  const built = builtWord(state);
  els.builtTiles.innerHTML = built
    .split("")
    .map((ch, i) => `<button class="tile built${state.built[i] === state.echoIndex ? " echo-built" : ""}" data-built="${i}" title="Remove">${ch.toUpperCase()}</button>`)
    .join("") || `<span class="built-empty">Click rack tiles or type letters…</span>`;
  els.rack.innerHTML = state.rack
    .map((ch, i) => `<button class="tile${state.built.includes(i) ? " used" : ""}${i === state.echoIndex ? " echo" : ""}" data-tile="${i}"${i === state.echoIndex ? ' title="Echo tile: +10 if your word uses it"' : ""}>${ch.toUpperCase()}</button>`)
    .join("");
  els.builtTiles.classList.toggle("shake", state.shake);

  els.ropeBtn.disabled = state.phase !== "playing" || state.ropes <= 0;
  els.ropeBtn.textContent = `Use a rope (${state.ropes} left)`;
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
    els.winFlair.textContent = `Best streak 🔥×${state.bestStreak} · Perfect planks ★${state.perfectCount} · Ropes saved ${state.ropes} · Hints used ${state.hintsTotal}`;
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
