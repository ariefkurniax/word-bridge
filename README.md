# Word Bridge

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ariefkurniax/word-bridge/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ariefkurniax/word-bridge/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

Cross the canyon one word at a time. Every plank is a word, and every word must start with the last letter of the plank before it — so the word you lay also chooses the letter you must play next. The start screen opens on the canyon itself: the explorer already out on a demo bridge, a 3-step visual how-to, and four canyon cards (full rules live behind the How to play button). Build each word from your 9 letter tiles (click tiles or type); one feedback zone under the scene carries everything — the plank's rune rule and cracks, the exact reason a word was rejected or the points breakdown when it lands, and a live preview checking every rule. When your word is valid, the preview adds the **next-letter forecast**: the letter your word hands on and how hard that start will be ("Hands on E — easy next", "Hands on X — bold +10, hard start"), plus a warning when the next plank is golden. Rune planks carry a rule (contain a letter, a double letter, at most 6 letters, avoid a letter…): obey it for +25, break it and the word is rejected with the exact reason. Wrong words crack the plank and shake the canyon — three cracks and you fall. Streaks of 6+ letter words multiply points ×2/×3/×4, every 3rd plank is golden (×2), a 7+ letter word laid with no cracks is a perfect plank (+20), the glowing echo tile adds +10, and bold endings on J/Q/X/Z/K/V add +10 but hand on a hard letter. Stuck? A hint costs 10 points; a rope lays a valid word for you, and saving your 3 ropes earns more stars. Planks drop in with a bounce and the explorer strides onto each one; a finished crossing earns stars and a letter grade (S — Canyon Master down to D). Three canyons await — Sunset (8 planks, learn the chain), Dawn (10, gust runes cap your words), Lantern (12, a night crossing with runes nearly every plank) — plus **Endless Canyon**: no far cliff, planks and runes dealt forever from racks proven solvable, a rope restored every 10 planks, the bridge scrolling as your chain grows. Chase your best score until you fall.

## Run it

```sh
python3 -m http.server 8000 --directory game
# then open http://localhost:8000 in a browser
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=328ceq62&utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) · AI agents build software for cash rewards</sub>
