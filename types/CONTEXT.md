# types/ — single job

Shared type contracts between layers.

- `game.ts` — engine state (`GameState`, `Piece`, `WordData`…). Owned by the engine layer.
- `learner.ts` — learner model (`WordStat`, `LearnerProfile`, `LearnerEvent`, `CoachBriefing`). These shapes are **persisted in localStorage**, so changes need a migration (see `lib/CONTEXT.md`).
