// levels.js — the canyons of Word Bridge and the rune rules that can be
// carved into a plank. Pure data plus the rune test/describe helpers.
// Each canyon has its own hour and twist: Sunset teaches the chain under
// a low sun, Dusk strings lanterns along the ropes and adds gust runes
// that cap word length, Dawn crosses through river mist with runes
// nearly every plank, and Endless Canyon never ends: procedurally dealt
// planks and runes, score-chasing until the third crack drops you.

export const LEVELS = [
  {
    id: "sunset",
    name: "Sunset Canyon",
    tagline: "A gentle first crossing",
    twist: "Learn the chain: every word starts with the last letter before it.",
    planks: 8,
    startWord: "river",
    runePlanks: [2, 5],
    palette: "sunset",
  },
  {
    id: "dusk",
    name: "Dusk Canyon",
    tagline: "Lantern light and gust runes",
    twist: "Lanterns glow along the ropes as the light fades. Gust runes cap your word length — light words only, or the plank sails away.",
    planks: 10,
    startWord: "lantern",
    runePlanks: [1, 3, 5, 7, 9],
    palette: "dusk",
  },
  {
    id: "dawn",
    name: "Dawn Canyon",
    tagline: "Mist on the river, gold on the ropes",
    twist: "Runes on nearly every plank, and the dawn mist hides nothing: plan two letters ahead.",
    planks: 12,
    startWord: "sunrise",
    runePlanks: [1, 2, 4, 5, 7, 8, 10, 11],
    palette: "dawnmist",
  },
  {
    id: "endless",
    name: "Endless Canyon",
    tagline: "No far cliff — chase your best score",
    twist: "Planks and runes dealt forever from solvable racks. Every 10 planks restores a rope. How far can your chain run?",
    planks: 0,
    endless: true,
    startWord: "endless",
    runePlanks: [],
    palette: "endless",
  },
];

// Index of the Endless Canyon in LEVELS (the three crossings come first).
export const ENDLESS_INDEX = 3;
// How many planks the Endless scene shows at once: the bridge scrolls,
// keeping the newest planks, the current slot and two ghosts in view.
export const ENDLESS_WINDOW = 8;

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
      return { kind: "minLength", count: 5 + Math.floor(rng() * 3) };
    },
  },
  {
    kind: "maxLength",
    make() {
      return { kind: "maxLength", count: 6 };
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
    kind: "endsVowel",
    make() {
      return { kind: "endsVowel" };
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
  {
    kind: "twoVowels",
    make() {
      return { kind: "twoVowels" };
    },
  },
  {
    kind: "avoid",
    make(rng) {
      const letters = "eas";
      return { kind: "avoid", letter: letters[Math.floor(rng() * letters.length)] };
    },
  },
];

const VOWELS = "aeiou";

// True when `word` (lowercase) obeys the rune.
export function runeSatisfied(rune, word) {
  if (!rune) return true;
  switch (rune.kind) {
    case "contains":
      return word.includes(rune.letter);
    case "minLength":
      return word.length >= rune.count;
    case "maxLength":
      return word.length <= rune.count;
    case "endsWith":
      return word.endsWith(rune.letter);
    case "endsVowel":
      return VOWELS.includes(word[word.length - 1]);
    case "double":
      return /(.)\1/.test(word);
    case "noRepeat":
      return new Set(word).size === word.length;
    case "twoVowels":
      return word.split("").filter((ch) => VOWELS.includes(ch)).length >= 2;
    case "avoid":
      return !word.includes(rune.letter);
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
    case "maxLength":
      return `at most ${rune.count} letters — a gust rune, keep it light`;
    case "endsWith":
      return `must end with ${rune.letter.toUpperCase()}`;
    case "endsVowel":
      return "must end with a vowel (A, E, I, O or U)";
    case "double":
      return "must have a double letter (like LL or EE)";
    case "noRepeat":
      return "no repeated letters";
    case "twoVowels":
      return "at least two vowels";
    case "avoid":
      return `must not use the letter ${rune.letter.toUpperCase()}`;
    default:
      return "";
  }
}

// What the built word still misses for this rune, for the live preview bar.
// Returns null when the rune is already satisfied.
export function runeMissing(rune, word) {
  if (!rune || runeSatisfied(rune, word)) return null;
  switch (rune.kind) {
    case "contains":
      return `needs the letter ${rune.letter.toUpperCase()}`;
    case "minLength":
      return `needs ${rune.count - word.length} more letter${rune.count - word.length === 1 ? "" : "s"}`;
    case "maxLength":
      return `${word.length - rune.count} letter${word.length - rune.count === 1 ? "" : "s"} too long`;
    case "endsWith":
      return `must end with ${rune.letter.toUpperCase()}`;
    case "endsVowel":
      return "must end with a vowel";
    case "double":
      return "needs a double letter";
    case "noRepeat":
      return "a letter repeats";
    case "twoVowels":
      return "needs two vowels";
    case "avoid":
      return `the letter ${rune.letter.toUpperCase()} is forbidden`;
    default:
      return "rune not met";
  }
}

// The exact reason a word breaks a rune, for the feedback message.
export function runeBrokenReason(rune, word) {
  switch (rune.kind) {
    case "contains":
      return `Rune broken: the word needs the letter ${rune.letter.toUpperCase()}.`;
    case "minLength":
      return `Rune broken: the word needs at least ${rune.count} letters.`;
    case "maxLength":
      return `Rune broken: gust rune — the word must be at most ${rune.count} letters.`;
    case "endsWith":
      return `Rune broken: the word must end with ${rune.letter.toUpperCase()}.`;
    case "endsVowel":
      return "Rune broken: the word must end with a vowel (A, E, I, O or U).";
    case "double":
      return "Rune broken: the word needs a double letter (like LL or EE).";
    case "noRepeat":
      return "Rune broken: no letter may repeat in this word.";
    case "twoVowels":
      return "Rune broken: the word needs at least two vowels.";
    case "avoid":
      return `Rune broken: the letter ${rune.letter.toUpperCase()} is forbidden on this plank.`;
    default:
      return "Rune broken.";
  }
}
