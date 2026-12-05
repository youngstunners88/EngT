# Build Log

Use this file to track meaningful product and architecture changes.

Log format:
- date
- change
- reason
- files touched
- follow-up work

Suggested entries:
- current base game imported
- TTS boundary confirmed server-side
- Layer 3 docs created
- learner model planned
- telemetry spec added

## 2026-12-05 — Game made playable; learner layer wired; routing system added

**Change**
- Install fixed: React pinned to 18.3.1 (Next 14 requires it; `^19` blocked `npm install`). Next 14.2.25 → 14.2.35 (security patch).
- Pause now actually pauses. Before, `isPaused` only dimmed the board while pieces kept falling.
- Desktop hotkeys moved off letters (Esc = pause; R/Enter restart after game over). P/R/M had been swallowed by word typing, so they never worked, and they clashed with target-word letters.
- Learner layer connected: menu → coach briefing → game; SM-2 picks the next word; shown/completed/missed and session events are recorded.
- `useLearner` writes serialised and read fresh (fixes lost counts when two events fire together).
- Cached coach briefing invalidated after any new session.
- Mobile: tap the word to open the phone keyboard; on-screen buttons use pointer events (they were touch-only).
- Hydration error in `layout.tsx` fixed; TypeScript is now 0 errors (`npm run typecheck`).
- Routing: `EngT/CLAUDE.md` (layers + routing table), per-folder `CONTEXT.md`, `claude-pack/creative-tools/CONTEXT.md`.

**Reason** — the game would not install, and the coach / spaced-repetition work existed but nothing used it.

**Files** — package.json, app/page.tsx, app/layout.tsx, app/api/coach/briefing/route.ts, hooks/use-game-state.ts,
hooks/use-learner.ts, hooks/use-learning-session.ts (new), hooks/use-speech.ts, lib/mastery.ts, components/tetris-game.tsx,
components/mobile-tetris-game.tsx, components/mobile-controls.tsx, README.md, .env.example, .gitignore, CONTEXT files.

**Follow-up** — host music locally (currently remote blob URLs); replace v0 placeholder icons; a "timeout" miss signal
(roadmap Phase 1 lists hints/timing that are not tracked yet); `next.config.mjs` still sets `ignoreBuildErrors`.
