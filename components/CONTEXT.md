# components/ — single job

Screens and presentational pieces. Components **compose hooks and render**; rules and learning logic live in `hooks/` and `lib/`.

| File | Role |
|---|---|
| `main-menu.tsx` | Player card (day streak, mastered, best score), the review run when ≥ 3 words wait, the three levels with progress and best scores, the word collection |
| `learner-briefing.tsx` | Pre-game coach screen; fetches `/api/coach/briefing` when the cached briefing is stale |
| `word-collection.tsx` | Every word by level with its status (new / learning / due / tricky / mastered), mastery and next review; a word card with definition, example, history and its clip |
| `tetris-game.tsx` | **Desktop shell**: layout only (fits the window, no scroll). Keys come from `useKeyboardControls` |
| `mobile-tetris-game.tsx` | **Mobile shell**: header · word bar (a `<label>`: tap to type) · hold/score │ board │ next/heat · `touch-pad.tsx`. Fits 375×667 |
| `game-board.tsx` | The one board for both shells. Sizes itself to its box (container queries): coloured pieces, landing ghost, burst ghosts on their own layer, trails, pop-ups, countdown, pause / buried overlays, boss frame |
| `board-fx.tsx` | Shared living-board visuals: `ShakeFrame` (replays shakes without remounting), `BoardFxOverlay` (flash, light beam, callouts), gem/snare/junk cell classes |
| `arena-hud.tsx` | HUD pieces: `WordPanel` (scaffolded letters, Listen / Hint, fuse bar, blanked example), `HoldBox`, `QueueBox`, `PiecePreview`, `HeatMeter`, `Stat`, `Legend`, `sessionLabel` |
| `session-report.tsx` | End-of-run card: score and record, run stats, every word with how it went and its mastery before → after, day streak, Play again / Menu |
| `coach-insight.tsx`, `layer-badge.tsx` | Read-only displays |
| `touch-pad.tsx` | On-screen buttons (pointer events): ← → (held: repeat), rotate, hold, soft drop (held: repeat), hard drop |
| `particle-effects.tsx`, `evolving-background.tsx` | Visual feedback only (the background fades phases with CSS, not per-frame state) |
| `ui/` | shadcn-generated primitives — don't hand-edit |

Rules
- Both shells must offer the same game: if you change one, change the other, or move the shared logic into a hook.
- Input: letters type the target word. Hotkeys use non-letter keys only (`hooks/use-keyboard-controls.ts`).
- Both shells call **one** hook, `useGameSession` (`hooks/use-game-session.ts`), which wires picker → engine → learning bridge → audio, music, announcer, countdown, fx. Shells add only layout.
- Test hook for playtests: the target word's letters render in `.target-letters`.
