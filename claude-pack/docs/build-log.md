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

## 2026-12-05 — Groq coach + the living board (stakes, hazards, redemption)

**Change**
- Coach briefing provider chain: Groq (`GROQ_API_KEY`, default model `qwen/qwen3.8-27b`, strict JSON schema, 8 s timeout) → Vercel AI Gateway → deterministic rules. Briefing UI shows "Live coach · Groq". The gpt-oss models are blocked at project level on this Groq key; override with `GROQ_MODEL` once enabled.
- Words now change the board (partial fix of D1/D3/D7): **Word Burst** (target spelled left→right or top→bottom bursts those cells, gravity per column) and **Letter Strike** (typing the word removes up to N cells carrying its letters, lowest first). Words also advance the level (`(lines + words×2)/10`).
- Hazards and rewards: **Snare** blocks (5% rising to 16% by level) push a junk row up from the floor and break the streak unless their line clears in the same drop; **Gems** (8%) pay 250×level when cleared; **Danger** at stack height 14 (red heartbeat ring + heartbeat SFX); **Redemption**: finishing a word in danger also wipes the bottom 2 rows (+1000×level) with a falling light beam.
- Feedback: engine emits `GameState.events`; `hooks/use-game-fx.ts` dramatises them (shake scaled to drop distance / lines, flashes, burst ghosts, haptics, callouts from named characters; voice line on snare/redemption). Reduced-motion respected.
- Fixed: Tailwind never scanned `data/`, so piece colours were purged and locked blocks were colourless.

**Reason** — user asked for a game that feels alive with higher stakes: shakes, crashes, snares, surprise gems, light, redemption, personified through effects and events.

**Files** — `app/api/coach/briefing/route.ts`, `types/game.ts`, `types/learner.ts`, `lib/engine/hazards.ts` (new), `hooks/use-game-state.ts`, `hooks/use-game-fx.ts` (new), `hooks/use-audio.ts`, `components/board-fx.tsx` (new), both boards and shells, `components/learner-briefing.tsx`, `game-hud.tsx`, `main-menu.tsx`, `app/globals.css`, `tailwind.config.ts`, `.env.example`, CONTEXT files.

**Verified** — typecheck 0 errors, `npm run build` passes, 11 rule assertions on `hazards.ts` pass; in the browser at desktop and 375px: snare → junk row + "Snared!" callout, gems render and pay, danger ring, typing the word in danger → Letter Strike + redemption beam (62 → 46 cells).

**Follow-up** — tune snare/gem rates with real play; move the hazard assertions into Vitest (Phase 0); line-clear ghosts are hidden when rows shift down (draw them as an absolute overlay later).

## 2026-12-05 (later) — Voice, music, fit-to-window, action pass, EngT skills

**Why** — playtest feedback: didn't fit the window, no music, no voice, not fun.

**Change**
- **Voice:** 69 clips rendered offline with Piper (`en_GB-alba`, CC BY 4.0) + ffmpeg character chains: Announcer, Quake, Snare, Gem, Light, Stack, plus every word pronounced. `data/announcer.json` → `npm run voice` → `public/audio/`. `hooks/use-announcer.ts` plays them with priority/interrupt and ducks the music. Every callout is spoken; word clears pronounce the word. (Browser speech had no voices on this Linux box; ElevenLabs has no key; Groq Orpheus TTS needs terms accepted in the Groq console.)
- **Music:** auto-starts with the session, speeds/pitches up in danger, ducks under the voice.
- **Fit:** one `GameBoard` sized by container queries; desktop is a 3-column arena in `h-dvh`, phone is header · word bar · stats · board · touch pad. Verified: no scroll at 1024×768 and 375×667.
- **Action:** 3-2-1-GO countdown (voiced), ghost piece, hard-drop trails, floating score pop-ups, combos (back-to-back clearing drops), snare defuse bonus, level-up and streak call-outs, game-over panel with Play Again, faster gravity (800/650/500 ms, −60/level), hold-to-repeat touch buttons.
- **D10:** both shells now share `hooks/use-game-session.ts`; `mobile-game-board.tsx`, `mobile-controls.tsx`, `game-hud.tsx` removed.
- **Skills** (`.claude/skills/`): `engt-game-feel`, `engt-voice`, `engt-music-sfx`, `engt-art-pipeline` (ComfyUI / Blender / magick lanes), `engt-playtest`. Routed from `CLAUDE.md` §3. `LICENCES.md` added.

**Not done** — ComfyUI/Blender art not generated yet (7 GB RAM, 2 GB VRAM: run with the dev server stopped); hold piece / 7-bag / SRS still Phase 1.

## 2026-12-05 — Music moved off Vercel Blob

The owner confirmed the 8 tracks are theirs. Downloaded, stripped metadata, loudness-normalised to −16 LUFS (all within ~1 dB),
encoded 128 kbps → `public/audio/music/track-0..7.mp3` (21 MB, was 29 MB). `hooks/use-background-music.ts` now serves them
locally: music works offline and no longer depends on Vercel. Files: hook, `LICENCES.md`, `claude-pack/creative-tools/CONTEXT.md`,
skill `engt-music-sfx`, `hooks/CONTEXT.md`.

## 2026-12-11 — Full upgrade: modern engine, recall-based learning, review and progress screens, hardening

**Why** — the owner asked for a full upgrade of the game. Scope came from the open follow-ups above, the `engt-game-feel`
backlog and `planning/layer3-roadmap.md` (hints, timing, timeouts, review).

**Change**
- **Engine** (`lib/engine/core.ts`, new, pure; `hooks/use-game-state.ts` is now a thin clock around it): SRS rotation with
  wall kicks, 7-bag, hold (Shift / Hold button), 3-piece preview, lock delay 500 ms with 15 move resets, hit-stop spawn
  delays, soft/hard drop points, guideline line table, an engine clock that stops while paused or counting down.
  The frame loop only sets React state when the engine has something due (spawn, gravity, lock), not every frame.
- **Word rules**: a fuse per word (10 + length pieces) → `word-timeout`; boss word every 5 levels (longest words a tier
  up, snare rain, 3-row wipe); gem jackpot; perfect clear; word points scale with length, streak and a recall bonus;
  recent targets are not repeated; queued pieces are re-lettered when the target changes.
- **Learning**: 150 words (was 30) with examples and topics, all pronounced; SM-2 graded attempts (quality 0-5 from
  outcome, hints, typos, listening, speed); recall scaffolds (full → partial → recall) with hints and auto-reveal after
  3 typos (typos no longer wipe the typed word); review mode across lists; new-word pacing; day streaks and best scores;
  a game over only counts against a word the player had ≥ 3 pieces for. Old saves load through `migrateProfile`;
  an unreadable save is backed up before reset.
- **Screens**: redesigned menu (player card, review run, level progress, best scores), word collection, end-of-run report
  card, word panel with Listen / Hint / fuse / blanked example, hold and next boxes, a phone layout with side columns
  (board 209×419 px at 375×667, was ~158×316), a shared keyboard hook with its own key repeat (DAS 170 / ARR 50 ms,
  same as the touch pad), saved sound / music / voice switches, auto-pause when the tab is hidden.
- **Feel**: coloured pieces, burst ghosts on their own layer (fixes the hidden line-clear ghosts), boss frame, typo
  shake, fuse tick and warning, new SFX (hold, lock, typo, letter ticks, hint, boss, jackpot, perfect, timeout),
  16 new voiced lines (boss, boss down, timeout, fuse, jackpot, perfect, new best, review intro) + 120 word clips.
- **Hardening**: both API routes validate and cap input with zod — the coach only lets the game's own words reach the
  prompt (server-side definitions), the TTS route takes ≤ 200 characters and allowlisted voice ids (an id used to be
  pasted into the upstream URL path) and no longer echoes upstream errors; type errors now fail the build; the broken
  `lint` script (ESLint not installed) is replaced by `npm run check`; the background fades phases with CSS instead of
  per-frame React state; duplicate React keys in the fx overlay fixed; restart clears the old game's callouts.
- **Tests**: Vitest added — 75 tests: engine (27), hazards (16), mastery / scaffolds / migration / vocabulary (25),
  API input checks (7).
- **Icons**: the v0 logo and `placeholder*` files replaced by an EngT icon (letter tiles ENG / T) rendered from one SVG
  master to favicon, apple-touch, 192, 512 and maskable PNGs; `app/manifest.ts`; `viewport-fit=cover` so the phone
  shell's safe-area padding works.

**Files** — `lib/engine/core.ts` (+ tests), `lib/engine/hazards.ts` (+ tests), `lib/mastery.ts` (+ tests),
`lib/scaffold.ts`, `lib/learner-store.ts`, `types/game.ts`, `types/learner.ts`, `data/words.ts`, `data/pieces.ts`,
`data/announcer.json`, hooks `use-announcer`, `use-audio`, `use-game-fx`, `use-game-session`, `use-game-state`,
`use-learner`, `use-learning-session` (new: `use-keyboard-controls`, `use-settings`), `components/arena-hud.tsx`, `game-board.tsx`, `board-fx.tsx`, `touch-pad.tsx`, both shells,
`main-menu.tsx`, `evolving-background.tsx`, new `session-report.tsx` and `word-collection.tsx`, `app/page.tsx`,
`app/layout.tsx`, `app/manifest.ts`, `app/globals.css`, both API routes (+ `app/api/routes.test.ts`), `next.config.mjs`,
`package.json`, `vitest.config.ts`, `public/` (icons, 136 clips), README, LICENCES, CLAUDE.md, CONTEXT files, skills
`engt-game-feel` and `engt-playtest`.

**Verified** — `npm run typecheck` 0 errors; `npm test` 75/75; `npm run build` passes. Scripted Playwright runs on the
production build at 1280×800, 1024×768 and 375×667: menu → briefing → game → strike → hold (typo / hint / listen by
keyboard on desktop) → buried → report → play again; no page scroll on any game screen or the report (the phone menu
scrolls, its buttons are above the fold); `recentEvents` hold one shown + one graded attempt per word with `quality` and
`scaffold`; voice clips requested in order (countdown, strike + word, danger, game over, new best). On the dev server:
review run from a seeded profile (recall blanks, hint reveal, day streak 3 → 4), word collection and word card, fuse
timeout ("Missed: <word>" callout + `word_missed` timeout event), danger, redemption beam, pause overlay. API input
checks with curl against the dev server (400 / 413 cases); one live ElevenLabs call returned audio.

**Not verified** — how the new clips and SFX sound (ffmpeg only: the 16 new lines measure mean −15.4 to −19.6 dB, peaks
≤ −1.6 dB); real phones (emulated viewport only); the boss word in a live run (covered by engine tests, too slow to reach
by script); the coach with a live AI key.

**Follow-up** — slow-mo on redemption, combo music layer, T-spins, daily challenge seed; the coach could read the new
attempt data (hints, typos, timeouts); `@vercel/analytics` 404s under `next start` outside Vercel (harmless).
