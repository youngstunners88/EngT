# lib/ — single job

Pure learning logic and persistence. No React, no UI.

- `mastery.ts` — SM-2-lite: `applyCompletion` / `applyMiss` / `applyExposure`, `selectNextWord` (weighted: struggling 6 > due 4 > new 3 > learning 2 > mastered 0.5), `summarize`, and `freshBriefing` (a cached briefing is only valid if nothing has been played since).
- `learner-store.ts` — the `LearnerStore` interface and its localStorage implementation (key `english-tetris.learner.v1`, last 200 events). Swap it for Supabase later by implementing the same interface.
- `utils.ts` — `cn()` for class names.
- `engine/hazards.ts` — **engine layer**, pure board rules for the living board: Word Burst detection (left→right / top→bottom only), Letter Strike cell picking, gravity after removal, the Snare's junk row, gem/snare decoration of new pieces, danger height (14) and the redemption wipe (bottom 2 rows). Never imports the learner model.

Rules
- Extend this model; don't replace it. Spec: `claude-pack/curriculum/mastery-model.md`, `spaced-repetition.md`.
- Changing a `WordStat` / `LearnerProfile` field needs a migration in `load()` so existing players keep their progress.
