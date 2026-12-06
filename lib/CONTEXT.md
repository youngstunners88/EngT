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
- Tests: `npm test` (Vitest) runs every `lib/**/*.test.ts`. `npm run sim` runs `lib/sim/*.spec.ts` (simulated learners).

**AI Layer 3 — the game that learns you** (all pure, all tested; spec `claude-pack/planning/layer3-roadmap.md`, skill `engt-learning-loop`)
- `event-log.ts` — the long log: IndexedDB rolling 5,000 events + daily aggregates, memory fallback. Only `learner-store.ts` uses it.
- `learner-store.ts` — v3: `migrateProfile` v1/v2 → v3 seeds the model from existing stats (`seedModelFromStats`); export / import; briefings; custom words. Backfills the log once for migrated players.
- `phonetics.ts` — ARPAbet from `data/phonemes.ts` or letter-to-sound rules; `alignPhonemes`, `analyseAttempt` ("fesh" → `IH>EH`), `describePattern`, vetted `ARTICULATION_TIPS`.
- `learner-model.ts` — Elo ability (overall + spoken / typed / board) and learned word difficulty; confusion counts with opportunities and a per-phoneme window of the last 6 **unprompted** tries; letter errors; `playerSignals` (first-try rate, speed and success trends, hint dependency, frustration risk, engagement, weak patterns / letters).
- `adaptation.ts` — the Director: `chooseWord` (SM-2 × flow fit near 80 % × phoneme targeting × teacher's list), `chooseDrill` (systematic confusions only), `adjustKnobs` (fuse, word tier mix, snares, gravity; one step per encounter, cooldown 4, hysteresis), `feedbackTone`; every decision returns a reason sentence.
- `coach-outcomes.ts` / `coach-request.ts` — A/B arm per learner + session, hook outcomes measured before vs after, the briefing request (play data only).
- `recalibrate.ts` — pooled batch Elo across learners (the outer loop) + Spearman.
- `progress.ts` — the Progress / weekly-report view model and the director's reasons in plain language.
- `word-catalog.ts` — every word by id (core 1–30, drills ≥ 1000, approved generated ≥ 1100), pools, Elo seeds from `data/tuning.json`.
- `word-list.ts`, `lexicon.ts`, `content-validate.ts` — teacher lists and generated words: validated, never invented, fail closed without a lexicon.
- `sim/` — personas on the real engine + model + director vs the old picker; writes `reports/sim/latest.md` and `.telemetry/sim.jsonl`.

Rules
- Extend this model; don't replace it. Spec: `claude-pack/curriculum/mastery-model.md`, `spaced-repetition.md`.
- Changing a `WordStat` / `LearnerProfile` field needs a migration in `load()` so existing players keep their progress.
- The engine never imports any of the Layer 3 modules: the bridge injects `pickWord` and `tune`.
- Telemetry rule: every new event field names the decision it informs (see `types/learner.ts`).
