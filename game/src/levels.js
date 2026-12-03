// levels.js — the three canyons of Word Bridge and the rune rules that can
// be carved into a plank. Pure data plus the rune test/describe helpers.

export const LEVELS = [
  {
    id: "sunset",
    name: "Sunset Canyon",
    tagline: "A gentle first crossing",
    planks: 8,
    startWord: "river",
    runePlanks: [2, 5],
    palette: "sunset",
  },
  {
    id: "dawn",
    name: "Dawn Canyon",
    tagline: "More runes, longer chain",
    planks: 10,
    startWord: "bridge",
    runePlanks: [1, 3, 5, 7, 9],
    palette: "dawn",
  },
  {
    id: "lantern",
    name: "Lantern Canyon",
    tagline: "A night crossing by lantern light",
    planks: 12,
    startWord: "lantern",
    runePlanks: [1, 2, 4, 5, 7, 8, 10, 11],
    palette: "night",
  },
];

// The rune kinds a plank can carry. `make` builds one concrete rune of the
// kind, using the seeded rng so a canyon plays the same way every run.
export const RUNE_KINDS = [
  {
    kind: "contains",
    make(rng) {
      const letters = "aeiorstln";
      return { kind: "contains", letter: letters[Math.floor(rng() * letters.length)] };
    },
  },
  {
    kind: "minLength",
    make(rng) {
      return { kind: "minLength", count: 5 + Math.floor(rng() * 2) };
    },
  },
  {
    kind: "endsWith",
    make(rng) {
      const letters = "estyrdn";
      return { kind: "endsWith", letter: letters[Math.floor(rng() * letters.length)] };
    },
  },
  {
    kind: "double",
    make() {
      return { kind: "double" };
    },
  },
  {
    kind: "noRepeat",
    make() {
      return { kind: "noRepeat" };
    },
  },
];

// True when `word` (lowercase) obeys the rune.
export function runeSatisfied(rune, word) {
  if (!rune) return true;
  switch (rune.kind) {
    case "contains":
      return word.includes(rune.letter);
    case "minLength":
      return word.length >= rune.count;
    case "endsWith":
      return word.endsWith(rune.letter);
    case "double":
      return /(.)\1/.test(word);
    case "noRepeat":
      return new Set(word).size === word.length;
    default:
      return true;
  }
}

// Short player-facing text for a rune, shown in the rune banner.
export function describeRune(rune) {
  switch (rune.kind) {
    case "contains":
      return `must contain the letter ${rune.letter.toUpperCase()}`;
    case "minLength":
      return `at least ${rune.count} letters long`;
    case "endsWith":
      return `must end with ${rune.letter.toUpperCase()}`;
    case "double":
      return "must have a double letter (like LL or EE)";
    case "noRepeat":
      return "no repeated letters";
    default:
      return "";
  }
}

// The exact reason a word breaks a rune, for the feedback message.
export function runeBrokenReason(rune, word) {
  switch (rune.kind) {
    case "contains":
      return `Rune broken: the word needs the letter ${rune.letter.toUpperCase()}.`;
    case "minLength":
      return `Rune broken: the word needs at least ${rune.count} letters.`;
    case "endsWith":
      return `Rune broken: the word must end with ${rune.letter.toUpperCase()}.`;
    case "double":
      return "Rune broken: the word needs a double letter (like LL or EE).";
    case "noRepeat":
      return "Rune broken: no letter may repeat in this word.";
    default:
      return "Rune broken.";
  }
}
