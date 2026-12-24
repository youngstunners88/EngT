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
| `board-motion.tsx` | How blocks move: falling, landing, rising junk (`useBoardMotion`, tracks each cell object between boards) and the gliding live piece (`FallingPiece`). Presentation only |
| `arena-hud.tsx` | HUD pieces: `WordPanel`, `HeatMeter` (combo/streak), `NextPiece`, `Stat`, `Legend` |
| `coach-insight.tsx`, `layer-badge.tsx` | Read-only displays |
| `touch-pad.tsx` | On-screen buttons (pointer events; move and soft drop repeat while held), **Hold** (shows the held piece) + the hold-to-talk **Say it** mic |
| `encounter-banner.tsx` | The word encounter: fuse, kinetic spell-out letters (GSAP), definition / coaching, mic + waveform + what was heard. Replaces `WordPanel` in play |
| `stakes-hud.tsx` | `CourageHearts`, `HypeMeter` (Fever), `BossBar`, `WordBook` (`data-wordbook` = where letters fly), `Heat` |
| `cast/` | SVG cast rigs (`characters.tsx`), the GSAP rig driver with lip-flap (`rig.tsx`), where they stand (`cast-stage.tsx`: `BoardCast`, `LumenPanel`) |
| `fx-canvas.tsx` | Pixi 8 canvas over the arena: particles, rings, Fever embers, letters → Word Book. Lazy-loaded; pauses with the game |
| `tutorial.tsx` | First-run, voiced, skippable (flag `tutorialDone` in the learner store) |
| `run-summary.tsx` | End-of-run Word Book + "Say them again" review round |
| `particle-effects.tsx`, `evolving-background.tsx` | Visual feedback only |
| `progress/` | `/progress` (Layer 3): `progress-screen.tsx` (desktop grid / phone tabs), `constellation.tsx`, `sound-radar.tsx`, `growth-chart.tsx`, `teacher-panel.tsx` (weekly report, word-list import, data controls) |
| `director-overlay.tsx` | Debug overlay (`?director`): why this word, knob changes, live knobs. Both shells |
| `ui/` | shadcn-generated primitives — don't hand-edit |

Rules
- Both shells must offer the same game: if you change one, change the other, or move the shared logic into a hook.
- Input: letters type the target word. Hotkeys use non-letter keys (Esc = pause; **hold Enter = Say it!** during play; **tap Shift = Hold**, counted only when Shift is released without another key, so a capital letter never holds; Enter restarts only after game over). The desktop Hold box is also a button that never takes focus (Space must keep dropping, not re-press it).
- Both shells call **one** hook, `useGameSession` (`hooks/use-game-session.ts`), which wires picker → engine → learning bridge → audio, music, announcer, countdown, fx. Shells add only layout and input.
