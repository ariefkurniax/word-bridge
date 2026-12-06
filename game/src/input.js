// input.js — player input for Word Bridge: rack tile clicks, built-tile
// removal, physical keyboard typing, and the action buttons (including
// the How to play sheet and the Try Endless calls to action). Every path
// funnels into the same handlers, which main.js wires to bridge.js rules.

export function bindInput(els, handlers) {
  els.rack.addEventListener("click", (event) => {
    const tile = event.target.closest("[data-tile]");
    if (tile) handlers.onPickTile(Number(tile.dataset.tile));
  });

  els.builtTiles.addEventListener("click", (event) => {
    const tile = event.target.closest("[data-built]");
    if (tile) handlers.onUnpickTo(Number(tile.dataset.built));
  });

  els.placeBtn.addEventListener("click", () => handlers.onPlace());
  els.clearBtn.addEventListener("click", () => handlers.onClear());
  els.hintBtn.addEventListener("click", () => handlers.onHint());
  els.swapBtn.addEventListener("click", () => handlers.onSwapArm());
  els.ropeBtn.addEventListener("click", () => handlers.onRope());
  els.menuBtn.addEventListener("click", () => handlers.onMenu());
  els.soundBtn.addEventListener("click", () => handlers.onToggleSound());
  els.startBtn.addEventListener("click", () => handlers.onStart());
  els.howtoBtn.addEventListener("click", () => handlers.onToggleHowto());
  els.howtoClose.addEventListener("click", () => handlers.onToggleHowto());
  els.playAgainBtn.addEventListener("click", () => handlers.onStart());
  els.nextCanyonBtn.addEventListener("click", () => handlers.onNextCanyon());
  els.tryEndlessBtn.addEventListener("click", () => handlers.onTryEndless());
  els.winMenuBtn.addEventListener("click", () => handlers.onMenu());
  els.retryBtn.addEventListener("click", () => handlers.onStart());
  els.loseEndlessBtn.addEventListener("click", () => handlers.onTryEndless());
  els.loseMenuBtn.addEventListener("click", () => handlers.onMenu());

  els.levelSelect.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-level]");
    if (btn) handlers.onChooseLevel(Number(btn.dataset.level));
  });

  window.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      handlers.onPlace();
      event.preventDefault();
    } else if (event.key === "Backspace") {
      handlers.onBackspace();
      event.preventDefault();
    } else if (event.key === "Escape") {
      handlers.onCloseHowto();
    } else if (/^[a-zA-Z]$/.test(event.key)) {
      handlers.onTypeLetter(event.key.toLowerCase());
    }
  });
}
