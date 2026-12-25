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
| State transitions + event emission (lock, speak, typed, fuse, Courage, Fever, boss; moves, lock delay, Hold) | `lib/engine/rules.ts` (+ numbers in `adventure.ts`) | Pure, `Deps` injected, tested in `rules.test.ts` and `hold-lock.test.ts` |
| Timers: gravity, hit-stop, slow-mo, the lock-delay clock | `hooks/use-game-state.ts` | Events with `freezeMs` hold gravity and the lock clock |
| Canvas FX / camera punch / Word Book flight | `components/fx-canvas.tsx`, `usePunch` in `board-fx.tsx` | Driven by `fx.bursts`, `fx.punch`, `fx.fly` |
| The cast reacting | `components/cast/*` | Driven by `fx.mood` + `announcer.speaker/level` |
| Event types | `types/game.ts` `GameEventType` | Add the type here first |
| Event → shake / flash / ghost / trail / popup / voice / haptics | `hooks/use-game-fx.ts` | `PRIORITY` decides the one callout per batch |
| Visual pieces | `components/board-fx.tsx`, `components/game-board.tsx`, `app/globals.css` (`fx-*`, `cell-*`) | CSS keyframes, reduced-motion block at the end |
| Spoken lines (shown == spoken) | `data/announcer.json` → `npm run voice` | See skill `engt-voice` |
| SFX | `hooks/use-audio.ts` (`playCrash`, `playSnare`, ...) | See skill `engt-music-sfx` |
| Session wiring for both shells | `hooks/use-game-session.ts` | Shells are layout + input only |

## Recipe: add a new mechanic in 6 steps

1. Rule as a pure function in `hazards.ts` / `adventure.ts` + a Vitest case.
2. New `GameEventType` with a one-line comment.
3. Emit it in `lib/engine/rules.ts` with `intensity` 0..1, `points`, `cells` (snapshot **before** removal), `word`/`wordId` if a word is involved.
4. In `use-game-fx.ts`: add to `PRIORITY`, the switch (shake level, flash tone, sfx, vibrate, ghosts), and `cueFor` (title + line id).
5. Add 2-3 voiced lines to `data/announcer.json` under a character, run `npm run voice`.
6. Play it (skill `engt-playtest`) at 1024×768 and 375×667.

## Tuning numbers (current, change with evidence)

- Gravity ms: easy 800, medium 650, hard 500; −60 per level, floor 90.
- Lock delay 500 ms of play after touch-down or a move on the ground (≤ 15 restarts per depth; a lower row gives them back). Space locks at once; ↓ never locks. Hold (tap Shift / Hold button): once per piece, keeps its letters and gems, comes back in spawn orientation, refused if there is no room, burns no fuse.
- Snare chance 5% +1.2%/level, cap 16%. Gem 8%. Danger at stack height 14. Redemption wipes 2 rows.
- Scores: line 100×lvl, typed/burst 500×streak, spell-cast 650×streak, **voice blast 800×streak**, gem 250×lvl, combo 100×(n−1)×lvl, defuse 300×lvl, redemption 1000×lvl; Fever ×2.
- Fuse 10 pieces, −1 per 2 floors, min 6, boss −2 (min 4); warn at 30%. Fuse out = no penalty: `fuse-out` + `speak-missed` (the unspoken points shown, gone); an unsaid word comes back later. Only a buried stack ends a run (never Courage, never a timeout).
- Speaking points: said whole = 100 × letters, spelled aloud = 60 × letters, once per encounter; nothing leaves the board. Bonus words (accidental real words) = 30 × letters × floor, congratulated and said aloud.
- Courage 3 (cosmetic: never lost). Hype: say +35, spell aloud +25, close +10, loud +10 → Fever 10 s (gravity ×0.6). Boss every 3rd floor: voice −34, word −12, lines −5.
- Hit-stop: voice 90 ms, quake 70 ms, boss 120 ms (×2 on defeat). Summon: gravity ×0.5 for 600 + 420×letters + 1200 ms.
- Shake: sm 2px/0.22s (soft drops, short slams), md 5px (multi-line, words), lg 10px (quake, snare, game over).

## Feel rules

- **Telegraph stakes.** Dangerous things are visible before they bite (snare cells pulse while falling; danger ring + heartbeat before death).
- **Every reward has three channels**: picture (ghost/flash/popup) + sound + voice. Never voice-only or text-only.
- **One voice at a time.** Higher priority interrupts; don't stack callouts. Big moments (redemption, snare) ≥ 8.
- **Redemption must always be possible**: a word typed in danger always helps the board.
- **Words teach**: when a word clears, the voice pronounces the word (`thenWordId`).
- **Don't touch input timing** (move/rotate/drop) without testing desktop and phone; it is the most fragile part of feel.
- **Reduced motion**: every new animation class goes into the `prefers-reduced-motion` block.

## Ideas backlog (ranked by fun per hour)

Wager ("Double": bet the streak on a first-try say), Snag's per-realm tricks (a "mute" snare hiding one banner letter),
gem chain jackpot, ComfyUI realm backgrounds, crowd SFX bed that swells with Hype (Earshot).
