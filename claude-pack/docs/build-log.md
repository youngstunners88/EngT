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
