# components/ — single job

Screens and presentational pieces. Components **compose hooks and render**; rules and learning logic live in `hooks/` and `lib/`.

| File | Role |
|---|---|
| `main-menu.tsx` | Difficulty picker → calls `onStartGame` |
| `learner-briefing.tsx` | Pre-game coach screen; fetches `/api/coach/briefing` when the cached briefing is stale |
| `tetris-game.tsx` | **Desktop shell**: layout + keyboard only (fits the window, no scroll) |
| `mobile-tetris-game.tsx` | **Mobile shell**: layout + touch only; header · word bar (tap to type) · stats strip · board · `touch-pad.tsx`. Fits 375×667 |
| `game-board.tsx` | The one board for both shells. Sizes itself to its box (container queries), ghost piece, trails, pop-ups, countdown, pause/game-over overlays |
| `board-fx.tsx` | Shared living-board visuals: `ShakeFrame` (replays shakes without remounting), `BoardFxOverlay` (flash, light beam, callouts), gem/snare/junk cell classes |
| `arena-hud.tsx` | HUD pieces: `WordPanel`, `HeatMeter` (combo/streak), `NextPiece`, `Stat`, `Legend` |
| `coach-insight.tsx`, `layer-badge.tsx` | Read-only displays |
| `touch-pad.tsx` | On-screen buttons (pointer events; move and soft drop repeat while held) |
| `particle-effects.tsx`, `evolving-background.tsx` | Visual feedback only |
| `ui/` | shadcn-generated primitives — don't hand-edit |

Rules
- Both shells must offer the same game: if you change one, change the other, or move the shared logic into a hook.
- Input: letters type the target word. Hotkeys use non-letter keys (Esc = pause; R/Enter restart only after game over).
- Both shells call **one** hook, `useGameSession` (`hooks/use-game-session.ts`), which wires picker → engine → learning bridge → audio, music, announcer, countdown, fx. Shells add only layout and input.
