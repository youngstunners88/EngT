---
name: engt-game-feel
description: Make EngT (English-vocabulary Tetris) feel like an action game - stakes, impacts, juice, characters. Use for any request that the game is boring, dead, flat, not fun, not "alive", needs more action, shakes, combos, hazards, rewards, events, pacing, or when adding a new board mechanic or feedback effect to EngT.
---

# EngT game feel

The board is a stage with a cast. Every meaningful thing that happens is an **event** the engine reports, and the feedback layer
**dramatises** it with picture, sound, voice and touch at the same moment. If a mechanic has no event, it doesn't exist to the player.

## Where things live (one home per job)

| Job | File | Rule |
|---|---|---|
| Pure board rules (burst, strike, snare, gem, danger, landing) | `lib/engine/hazards.ts` | No React, no timers, `rand` injectable |
| Engine state + event emission | `hooks/use-game-state.ts` (`withEvents`, `resolveWordClear`) | Updaters stay pure; events are data, never sound |
| Event types | `types/game.ts` `GameEventType` | Add the type here first |
| Event → shake / flash / ghost / trail / popup / voice / haptics | `hooks/use-game-fx.ts` | `PRIORITY` decides the one callout per batch |
| Visual pieces | `components/board-fx.tsx`, `components/game-board.tsx`, `app/globals.css` (`fx-*`, `cell-*`) | CSS keyframes, reduced-motion block at the end |
| Spoken lines (shown == spoken) | `data/announcer.json` → `npm run voice` | See skill `engt-voice` |
| SFX | `hooks/use-audio.ts` (`playCrash`, `playSnare`, ...) | See skill `engt-music-sfx` |
| Session wiring for both shells | `hooks/use-game-session.ts` | Shells are layout + input only |

## Recipe: add a new mechanic in 6 steps

1. Rule as a pure function in `lib/engine/hazards.ts` (board rules) or `lib/engine/core.ts` (flow), with a Vitest case
   beside it (`hazards.test.ts` / `core.test.ts`; seeded random, injected `pickWord`).
2. New `GameEventType` in `types/game.ts` with a one-line comment.
3. Emit it from `lib/engine/core.ts` with `intensity` 0..1, `points`, `cells` (snapshot **before** removal), `word`/`wordId`
   if a word is involved. Count it in `RunStats` if the report card should show it.
4. In `hooks/use-game-fx.ts`: add to `PRIORITY`, the switch (shake level, flash tone, sfx, vibrate, ghosts), and `cueFor`
   (title + line id). Callouts hold 1.7 s (2.4 s for the big ones); the card animation follows `holdMs`.
5. Add 2-3 voiced lines to `data/announcer.json` under a character, run `npm run voice`.
6. Play it (skill `engt-playtest`) at 1024×768 and 375×667.

## Tuning numbers (current, change with evidence)

- Gravity ms: easy 800, medium 650, hard 500; −60 per level, floor 90. Review runs use easy pacing.
- Level = (lines + 2 × words) / 10 + 1.
- Lock delay 500 ms, up to 15 move/rotate resets (restored on reaching a new lowest row). Spawn delay (hit-stop) 70 ms,
  170 ms after a clear, 340 ms after a quake / redemption / boss down / perfect clear. Queue shows 3; hold once per piece.
- Word fuse: 10 + word length pieces (boss 14). "Hurry" voice at 3 left, a tick per piece from 3. Out → `word-timeout`.
- Boss word every 5 levels: one of the 12 longest words a tier up; snare chance ×2 (cap 30%) until spelled; spelling it
  wipes 3 rows.
- Snare chance 5% +1.2%/level, cap 16%. Gem 8%. Danger at stack height 14. Redemption wipes 2 rows.
- Scores: lines 100/300/500/800 × lvl; soft drop +1/row, hard drop +2/row; word (300 + 50 × length) × min(streak, 6) ×
  recall bonus (×1.5 recall, ×1.25 partial, −15% per hint, floor ×0.5), rounded to 10; gem 250 × lvl each, ×2 for two or
  more at once (jackpot); combo 100 × (n−1) × lvl; defuse 300 × lvl; redemption 1000 × lvl; boss down 2000 × lvl;
  perfect clear 3000 × lvl (a strike needs ≥ 12 cells on the board first).
- Shake: sm 2px/0.22s (soft drops, short slams), md 5px (multi-line, words), lg 10px (quake, snare, boss down, game over).

## Feel rules

- **Telegraph stakes.** Dangerous things are visible before they bite (snare cells pulse while falling; danger ring + heartbeat before death).
- **Every reward has three channels**: picture (ghost/flash/popup) + sound + voice. Never voice-only or text-only.
- **One voice at a time.** Higher priority interrupts; don't stack callouts. Big moments (redemption, snare) ≥ 8.
- **Redemption must always be possible**: a word typed in danger always helps the board.
- **Words teach**: when a word clears, the voice pronounces the word (`thenWordId`).
- **Don't touch input timing** (move/rotate/drop) without testing desktop and phone; it is the most fragile part of feel.
- **Reduced motion**: every new animation class goes into the `prefers-reduced-motion` block.

## Ideas backlog (ranked by fun per hour)

Done in the full upgrade (2026-12-11): hold + 7-bag, hit-stop, boss words, gem jackpot, perfect clear, word fuse.
Next: slow-mo on redemption, music layer switch on combo ≥ 3, T-spin detection (+ a voiced "T-spin!"), a daily
challenge seed, a small 3D tile atlas (skill `engt-art-pipeline`) with the CSS tiles as fallback.
