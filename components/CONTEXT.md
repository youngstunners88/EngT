# components/ — single job

Screens and presentational pieces. Components **compose hooks and render**; rules and learning logic live in `hooks/` and `lib/`.

| File | Role |
|---|---|
| `main-menu.tsx` | Difficulty picker → calls `onStartGame` |
| `learner-briefing.tsx` | Pre-game coach screen; fetches `/api/coach/briefing` when the cached briefing is stale |
| `tetris-game.tsx` | **Desktop shell**: keyboard input, HUD, `CoachInsight` panel |
| `mobile-tetris-game.tsx` | **Mobile shell**: touch board, on-screen controls, tap-to-type hidden input (opens the phone keyboard) |
| `game-board.tsx`, `mobile-game-board.tsx` | Draw the board (no rules) |
| `game-hud.tsx`, `coach-insight.tsx`, `layer-badge.tsx` | Read-only displays |
| `mobile-controls.tsx` | On-screen buttons. They use `onPointerDown` so touch, mouse and pen all work |
| `particle-effects.tsx`, `evolving-background.tsx` | Visual feedback only |
| `ui/` | shadcn-generated primitives — don't hand-edit |

Rules
- Both shells must offer the same game: if you change one, change the other, or move the shared logic into a hook.
- Input: letters type the target word. Hotkeys use non-letter keys (Esc = pause; R/Enter restart only after game over).
- Each shell wires the same three hooks in this order: `useAdaptiveWordPicker` → `useGameState(difficulty, { isPaused, pickWord })` → `useLearningSession`.
