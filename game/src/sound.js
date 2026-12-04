// sound.js — tiny synthesized sound cues for Word Bridge (WebAudio, no
// audio files): a wooden thunk when a plank lands, a low buzz and crack
// when a word is rejected, a chime arpeggio on the crossing. Sound starts
// only after a player gesture, and the HUD button mutes it.

let ctx = null;
let muted = false;

function audio() {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, start, dur, type = "sine", gain = 0.12, slideTo = null) {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime + start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + start + dur);
  amp.gain.setValueAtTime(gain, ac.currentTime + start);
  amp.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(ac.currentTime + start);
  osc.stop(ac.currentTime + start + dur + 0.02);
}

// Soft tick when a rack tile is picked.
export function playTileTick() {
  tone(620, 0, 0.06, "triangle", 0.05);
}

// Wooden thunk plus a rising note when a plank lands; brighter on golden.
export function playPlankLand(golden) {
  tone(140, 0, 0.16, "sine", 0.22, 70);
  tone(golden ? 880 : 523, 0.05, 0.18, "triangle", 0.1);
  if (golden) tone(1175, 0.12, 0.22, "triangle", 0.09);
}

// Low buzz and a dry crack when a word is rejected.
export function playReject() {
  tone(160, 0, 0.2, "sawtooth", 0.07, 110);
  tone(900, 0, 0.05, "square", 0.04, 300);
}

// Falling slide when the plank gives way.
export function playFall() {
  tone(700, 0, 0.7, "sine", 0.14, 120);
  tone(220, 0.65, 0.3, "sine", 0.16, 60);
}

// Chime arpeggio when the far cliff is reached.
export function playWin() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, "triangle", 0.11));
}

// Toggles mute; returns the new muted flag for the button label.
export function toggleMute() {
  muted = !muted;
  return muted;
}
