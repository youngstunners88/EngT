# lib/ — single job

Pure logic and persistence. No React, no UI. Every module here has Vitest tests beside it (`npm test`).

Learner model
- `mastery.ts` — SM-2: `gradeAttempt` (quality 0-5 from how a word went: burst/strike/timeout/game over, hints, typos, listening, time, scaffold), `nextEasiness`, `applyAttempt` / `applyExposure`, `wordStatus` / `describeDue`, `selectNextWord` (weighted: struggling 6 > due 4 > new 3 > learning 2 > mastered 0.5, with new-word pacing and a boss pool one tier up), `reviewQueue` / `selectReviewWord`, day streaks, `summarize`, `freshBriefing`.
- `scaffold.ts` — how much of a word is shown: `full` → `partial` (every other letter) → `recall` (definition only), stepped back by hints and by fading; `recallBonus` (score multiplier) and `blankExample`.
- `learner-store.ts` — the `LearnerStore` interface and its localStorage implementation (key `english-tetris.learner.v1`, last 200 events). `migrateProfile` fills fields added later, so old saves keep loading; an unreadable save is backed up under `…v1.corrupt-backup` before a reset. Also `loadSettings` / `saveSettings` (`english-tetris.settings.v1`). Swap it for Supabase later by implementing the same interface.
- `utils.ts` — `cn()` for class names.

Engine layer (never imports the learner model)
- `engine/core.ts` — the whole game as pure functions of `(state, time, ctx)`: SRS rotation with wall kicks, 7-bag, hold, 3-piece queue, lock delay (500 ms, 15 move resets), hit-stop, soft/hard drop scoring, the word fuse, boss words every 5 levels, jackpots, perfect clears, combos, typed strikes. `ctx` injects `pickWord`, `wordBonus` and the random source, so tests are deterministic.
- `engine/hazards.ts` — board rules for the living board: Word Burst detection (left→right / top→bottom only), Letter Strike cell picking, gravity after removal, the Snare's junk row, gem/snare decoration of new pieces, danger height (14), the redemption wipe (bottom 2 rows; 3 for a boss).

Rules
- Extend this model; don't replace it. Spec: `claude-pack/curriculum/mastery-model.md`, `spaced-repetition.md`.
- Changing a `WordStat` / `LearnerProfile` field needs a migration in `migrateProfile` so existing players keep their progress (and a test in `mastery.test.ts`).
