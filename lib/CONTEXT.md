# lib/ — single job

Pure learning logic and persistence. No React, no UI.

- `mastery.ts` — SM-2-lite: `applyCompletion` / `applyMiss` / `applyExposure`, `selectNextWord` (weighted: struggling 6 > due 4 > new 3 > learning 2 > mastered 0.5), `summarize`, and `freshBriefing` (a cached briefing is only valid if nothing has been played since).
- `learner-store.ts` — the `LearnerStore` interface and its localStorage implementation (key `english-tetris.learner.v1`, last 200 events). Swap it for Supabase later by implementing the same interface.
- `utils.ts` — `cn()` for class names.
- `engine/hazards.ts` — **engine layer**, pure board rules for the living board: Word Burst detection (left→right / top→bottom only), Letter Strike cell picking, gravity after removal, the Snare's junk row, gem/snare decoration of new pieces, danger height (14) and the redemption wipe (bottom 2 rows). Never imports the learner model.

- `engine/rules.ts` — **engine layer**, the game's state transitions as pure functions (`lockPiece`, `speak`, `speakClose`, `typed`, `spawn`, `rotate`, `dealFromBag`, `endFever`): fuse + Gloom Surge, Courage, Voice Blast, Hype → Fever, boss floors. `Deps` injects `pickWord`, `rand`, `now`. Tests: `rules.test.ts`.
- `engine/adventure.ts` — tuning numbers and small pure helpers for the above (`fuseFor`, `voiceBlastCells`, `addHype`, `summonMs`, …).
- `speech-match.ts` — did the player say the word? `matchSpeech(target, heard)` → correct / close / spelled / wrong. Pure, tested.
- `learner-store.ts` also exports `migrateProfile` (v1 → v2: `spokenCorrect`, `flags`, `version`). Tests: `learner-store.test.ts`.
- Tests: `npm test` (Vitest) runs every `lib/**/*.test.ts`.

Rules
- Extend this model; don't replace it. Spec: `claude-pack/curriculum/mastery-model.md`, `spaced-repetition.md`.
- Changing a `WordStat` / `LearnerProfile` field needs a migration in `load()` so existing players keep their progress.
