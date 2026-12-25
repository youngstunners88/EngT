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

## 2026-12-05 (night) — "Speak to Survive": the adventure build (branch `feat/adventure`)

**Why** — owner: "still boring and too similar to any other tetris game … the word is not even being spelled out …
no encouragement to speak … stakes too low … most of our work is gonna be in the animation." Brief: `NEXT-SESSION-ADVENTURE.md`.

**Owner answers (§3)** — Groq Whisper and Orpheus enabled; ElevenLabs **paid Starter** key added to `EngT/.env.local`,
≤ 6,000 characters approved for hero voices; design-skill installs not confirmed in this session.

**Change**
- **Engine** — `lib/engine/rules.ts` (new, pure, 15 tests): word encounters (`wordSeq`, `word-summoned`), the **fuse**
  (10 pieces, −1 per 2 floors, min 6; boss −2) → **Gloom Surge** (2 junk rows, −1 Courage, timeout miss, the word comes back after
  the next one), **Courage** (3 hearts; also lost to a snare in danger; regained by a gem blasted by voice, 5 spoken in a row,
  a boss win), **Voice Blast** (all the word's letters in the bottom half, ≥ 2×length cells, 800×streak, hit-stop 90 ms),
  **Spell-Cast**, **Hype** (speech only: +35 / +25 / +10 close / +10 loud) → **FEVER** 10 s (gravity −40%, ×2 points, "Hard"
  track), **boss floors** every 3rd floor (long next-tier word, snares ×2, voice −34%, word −12%, lines −5%; win bursts all junk,
  +1 Courage, new realm). Feel baseline: 7-bag, rotation in the piece box with wall kicks. `hooks/use-game-state.ts` is now
  timers only: `freeze(ms)` hit-stop, Summon slow-down (gravity ×0.5 while the word is spelled), Fever slow-mo.
- **Speech** — `lib/speech-match.ts` (pure, 6 tests: exact, close by edit distance or sound code, spelled letters incl.
  "eff eye ess aitch", noise). `app/api/speech/check` (Groq Whisper → ElevenLabs Scribe only if `ELEVENLABS_STT=1`; 1 MB cap
  enforced while streaming, 4 s timeout, target validated, nothing stored or logged). `hooks/use-speech-check.ts`:
  push-to-talk (hold Enter / the mic), MediaRecorder + Web Speech in parallel for a live caption, waveform, loudness.
- **Encounter** — `hooks/use-encounter.ts`: Lumen names every letter (Piper letter clips) with rising ticks, the word slams
  together and is said, then "Say it!". Close → "Again, slowly" + slow clip; wrong → what was heard + the word; silence → "Louder!".
- **Learner v2** — `spoken` event `{verdict, attempts, engine}`, `WordStat.spokenCorrect`, `flags.tutorialDone`; speaking =
  SM-2 quality 5 (mastery +2); `migrateProfile` keeps v1 profiles (test). Bridge records from `history` keyed by `wordSeq`
  (fixes D9: fuse timeouts are recorded as misses).
- **Animation** — `components/fx-canvas.tsx` (Pixi 8, lazy): pooled particles (cap 1,500 phone / 3,000 desktop, ×0.2 reduced
  motion), shockwave rings, Fever embers, letters arcing into the Word Book. GSAP: kinetic spell-out letters and slam, camera punch
  (`usePunch`), heart/boss-bar hits, cast moods. Tone.js **not** added: the WebAudio synth got letter ticks, slam, Fever riser,
  boss drums, crowd roar, heart crack and fuse fizz instead (one less 5 MB dependency).
- **Cast** — `components/cast/`: original SVG rigs (Lumen, Snag, Glint, Rumble, the Gloom) with body/eyes/brows/mouth groups,
  idle breathe + blink, moods (cheer, taunt, hurt, defeated), **lip-flap from the real voice amplitude** (AnalyserNode in
  `use-announcer.ts`). The Gloom is fog rising from the floor (blend: lighten, so cells stay readable), a full face on boss floors.
- **UI** — `encounter-banner.tsx` (fuse with spark, kinetic letters, mic, waveform, caption, coaching), `stakes-hud.tsx`
  (Courage, Hype/Fever, boss bar, Word Book), `tutorial.tsx` (5 voiced steps ≤ 30 s, skippable, mic explained before the
  browser prompt), `run-summary.tsx` (spoken / typed / missed, Fevers, bosses, **Say them again** round). Phone: the mic is in
  the touch pad, pause moved to the header. Title: **Word Tower**.
- **Voice** — 161 Piper clips (letters, slow words, 36 new lines). `scripts/render-voice-el.mjs` (`npm run voice:el`, dry run
  by default) renders hero voices to `public/audio/voice-el/` (2,296 characters); the announcer prefers them via its manifest
  and falls back to Piper. **Not rendered yet**: the auto-mode guard blocked spending credits on a peer session's relay of the
  approval — the owner runs `npm --prefix EngT run voice:el -- --yes`.
- **Tooling** — Vitest (`npm test`, 35 tests). `next.config.mjs` `distDir` from `NEXT_DIST_DIR` so a second dev server can run
  from this folder (`engt-adventure` launch config on :3130).

**Verified (browser, 1024×768 and 375×667)** — no scroll at both sizes; tutorial → summon spell-out → "Say it!"; simulated
speech (`window.__engtSay`) gives close → slow repeat (+10 Hype), loud correct → Voice Blast (11 cells), 11 spoken words →
streaks, Fever, level 3 boss (GARDEN), two more → "Gloom defeated!" + realm 1; not speaking → fuse warning → Gloom Surge →
"Courage lost" summary; review round records `spoken` events. Groq Whisper through the route heard "Fish.", "Beautiful.",
"Music." from Piper clips; oversize uploads → 413 (with and without content-length).

**Not verified** — a real microphone (no mic in the browser pane); 60 fps (the pane was hidden, so rAF was throttled — measure
on a phone); reduced-motion paths (code-reviewed only); ElevenLabs clips (not rendered); vosk-browser offline recogniser
(not built — next step for offline speech).

## 2026-12-06 — AI Layer 3: the game that learns you (branch `feat/layer3`, cut from `feat/adventure`)

**Owner decisions (asked at the start)** — PR #2 retargeted to `main` (owner merges). Telemetry: **local only**, export/import
files + a dev-only sink. **Children will play**: strictest rules (no audio anywhere, transcripts stay on device, telemetry only by
an explicit grown-up press, no camera features). Budgets: ElevenLabs ≤ 10,000 characters (none spent), ComfyUI long runs OK,
Blender MCP credits OK (none spent: Blender wasn't open; trophies were modelled headless for free). Teacher view: available to
everyone for now (not a "pro" gate).

**Built** (code layers unchanged: the engine still imports no model; knobs are injected)
- **E1 capture** — v3 events (`heard`, latency, hints, `typed_error`, `resolved` with stakes + first try, `session_summary`,
  `drill`, `hook_outcome`); every field names its decision. IndexedDB log (5,000 + daily aggregates) behind `LearnerStore`, memory
  fallback, backfilled for migrated players. v1/v2 profiles migrate (tested; also verified live with a seeded v2 profile).
- **E2 pronunciation** — `lib/phonetics.ts` + hand-transcribed ARPAbet (`data/phonemes.ts`), alignment, named confusions ("fesh" →
  `IH>EH`), 29 minimal pairs with Piper clips (ids 1000–1057), drills in play with "Sound drill: PATH, not PASS" and a foil-aware
  coach line.
- **E3 model** — Elo ability (overall + per skill) and learned word difficulty, phoneme/letter maps, speed, hints, success trend,
  frustration risk, engagement.
- **E4 Director** — word choice (SM-2 × flow fit at 80 % × weak-sound targeting × teacher's list), drills, knobs (fuse, word
  tier mix, snares, gravity: one step per encounter, cooldown 4, hysteresis), tone and hint level, a reason for everything.
  Debug overlay: `?director`.
- **E5 coach** — prompts as files (`v1`, `v2`), A/B arm per learner+session, hook outcomes measured before vs after, memory in
  the prompt, **vetted articulation tips the model must quote**, server drops focus words it wasn't sent (live test caught the
  model inventing "bark, cold, run" and giving the wrong TH tip — both fixed), zod-validated body, Groq error code + one retry.
- **E7 outer loop** — `npm run learning-run`: pooled Elo recalibration, charted report (validated dataviz palette),
  `tuning.proposed.json`, `--approve`. Dev sink `/api/telemetry` (404 in production).
- **E8 surfaces** — `/progress`: constellation by sound family (GSAP reveal ported from the hub's term_map), sound map, growth
  line, medals, reasons in plain words; grown-ups: printable weekly report, **word list from a photo** (local Tesseract, in memory)
  or typed, never invented; download / import / delete. Recap video template (`recap/`, HyperFrames, `npm run recap`).
- **E6 content** — `npm run words:propose` (Groq → licensed-lexicon gate → owner queue, ids ≥ 1100) and `words:approve`;
  fails closed until a lexicon is installed (`scripts/build-lexicon.mjs`, Open English WordNet CC BY 4.0, download needs the owner).
- **Creative hub** — Blender medals (headless Cycles, 2,576 tris), ffmpeg-synthesised SFX (mastery chime, drill ding, page turn;
  22 KB), mastery celebration in the Pixi layer (particles form the owned word; technique from the hub's gold-particles), ComfyUI
  word cards (data-ordered: hardest words first).
- **Playtest fixes** — migration kept real outcome windows (it had wiped them), *strength* lost its optional k (a false "dropping k" habit), larger constellation/radar labels after the design critique, no page scroll on all five phone tabs.

**Proof — simulated learners** (`npm run sim`, 8 sessions × 5 personas, real engine; director vs old picker):

| Persona | First try on / off | Timeouts on / off | Rage quits on / off | Mean frustration on / off |
|---|---|---|---|---|
| TH→S speaker | 79 % / 78 % (14 drills, detected at encounter 19) | 17 / 15 | 0 / 0 | 16 % / 4 % |
| slow typer, fast speaker | 80 % / 66 % | 10 / 23 | 0 / 0 | 9 % / 28 % |
| gives up after 2 surges | 59 % / 54 % | 28 / 19 | 5 / 7 | 45 % / 78 % |
| advanced, bored at easy | 90 % / 98 % | 16 / 1 | 0 / 0 | 24 % / 0 % |
| average learner | 75 % / 62 % | 24 / 34 | 0 / 0 | 23 % / 39 % |

Recalibration recovers the hidden word difficulties: Spearman ρ 0.86, MAE 69 Elo (32 words). Honest reading: the director helps the three
struggling personas a lot; it makes the game harder (more timeouts, some frustration) for the advanced player and drills the
TH→S speaker on purpose — **owner to decide** whether the "harder" ladder should be gentler (e.g. stop at fuse −1).

**"Will a provider ship this soon?"** — STT, TTS, LLM, OCR, image generation: yes → rented (Groq, Piper/ElevenLabs, Tesseract,
SD 1.5). Per-learner confusion data, the director, outcome tracking, the sim and the approval gates: no → built here.

**Found and fixed on the way** — noise drills (random vowel errors) → drills now need a systematic pattern; knob see-saw →
hysteresis; long words flooding the confusion window → per-phoneme window of unprompted tries; a frustration "regression" that
was a single end-of-run snapshot → mean over sessions; a leftover dev server from an earlier session holding 3 GB (stopped by the
owner/session, not by me — the kill was blocked).

**Not done / blocked** — ComfyUI on GPU: this PyTorch build has no kernels for the 920MX (CC 5.0); CPU renders take ~25 min a card,
so only the hardest words are drawn (`npm run art:words` continues the rest overnight; or install a CUDA 11.8 PyTorch, ~2.5 GB —
owner's call). Lexicon download, Earshot reinstall (GitHub code), Wiktionary etymologies (CC BY-SA → skipped, so no etymology
reveal), real-microphone playtest (no mic in the pane; owner with OBS), MediaPipe mouth-shape feedback (children: camera off).

## 2026-12-09 — "Find Every Word" + itch launch, Phase 1: "Say it!" fixed (branch `feat/itch-launch`, cut from `feat/layer3`)

**Root cause (reproduced, not guessed).** The dev-server log showed zero `POST /api/speech/check` in the owner's session,
so no recording ever finished. Two causes, both on the client: (1) in the owner's real Chrome the mic permission was still
`prompt` (never granted, one input device present) — the button was **hold-only** and opening the mic is async: a click
released before `getUserMedia` resolved, `stop()` returned early because `listeningRef` wasn't set yet, and on the first press
the permission prompt swallowed the release. Listening then started after the player had spoken and ended silently at 4 s.
(2) In the Claude app's browser pane the mic is hard-blocked (`NotAllowedError`), and the only sign was grey text under the
button. Groq was fine (`GET` → `{"engines":["groq"]}`).

**Fix.** `lib/talk-gesture.ts` — a pure press machine: tap (< 250 ms, or any press interrupted by the permission prompt) keeps
listening until end of speech (700 ms quiet after ≥ 120 ms of speech, from the analyser level), a second tap, or 5 s; hold stops
on release (4 s cap); a release during mic opening is remembered; a press after 6 s of "opening" (ignored prompt) retries.
The mic stream is now closed after every attempt (before, it stayed open after the first use). Clear mic states: denied (browser-
specific fix, or "Open in its own window" when framed, e.g. itch), no device, busy, unsupported — as a red banner, and the
disabled button says why ("Wait for GO", "Paused", …). Mic primed on the briefing screen (`components/mic-primer.tsx`) and in
the tutorial. `?mic` diagnostics panel (`components/mic-diagnostics.tsx`); `?mic=local` skips the server to test the itch chain.

**On-device recognition (owner chose on-device, 2026-12-09).** Measured in the browser on this laptop, 90 clips = 30 game words
× (Piper alba, alba + pink noise at 1.08×, Piper US male):

| Engine | Heard | False accepts (other word's audio) | Median time | Download |
|---|---|---|---|---|
| **Vosk small-en-us 0.15, grammar `[target, [unk]]`** | **86 / 90** | **0 / 90** | **243 ms** | 41 MB model + 5.8 MB lib |
| Vosk, free vocabulary | 72 / 90 | — | ~1 s | (same) |
| Whisper tiny.en q8 (transformers.js, wasm) | far fewer (dog→"Duck", moon→"Amen", book→"Check", bird→"Third") | — | several s per clip | 41 MB model + 14–28 MB runtime |

Chosen: Vosk with the grammar pass, plus a free pass only when the target isn't heard (gives "I heard …" text for coaching and
the confusion model). In game (fake mic fed the word clip, `?mic=local`): 4/4 tap/hold attempts correct, result ~0.4 s after
the player stops; model load 3.5–15 s first time (cached after). Chain: server → on-device → browser → type; in the static build
the browser recogniser (audio to Google/Apple) is used only if on-device can't load.

**Layer check.** Rent: STT engines (Groq, Vosk, Web Speech) behind `use-speech-check.ts` / `on-device-stt.ts`. Build: tap/hold,
priming, states, the chain. Learn: `spoken` events gain `mode` and `browser` (family only) → learning-run voice-reliability section.

**Not verified here:** a real-microphone run (the pane blocks the mic; the owner's Chrome needs the owner to click Allow and
speak) — target ≥ 8 / 10 heard, 5 taps + 5 holds.

## 2026-12-09 — Phase 2: the target word in any direction + a gentler "harder" ladder

**Change.** `findWordMatch` (`lib/engine/hazards.ts`) reads the target in all 8 directions and returns the cells in spelling
order plus the `direction`. Preference: normal reading (→, ↓) over reversed (←, ↑) over diagonals; within a kind, nearest the
bottom; a palindrome bursts once. Same base Word Burst score in every direction; reversed/diagonal finds add **Sharp Eyes**
(`SHARP_EYES_MULT` = ×1.25 in `adventure.ts`, owner-tunable) as its own `sharp-eyes` event and popup. Every Word Burst draws a
line along its cells (`WordSweep` in `game-board.tsx`, reduced-motion = a still line that fades). `direction` is recorded on
the history entry, the `resolved` learner event (`how: "board"`) and the sim's telemetry. Dev hook `window.__engtBoard(rows,
letter, col)` stages a board for playtests. Existing test changed on purpose: `findWordOnBoard(b, "tac")` used to be `null`;
it now reads CAT right→left (the owner's ask). Tests: one board per direction, palindrome, preference order (3 cases), runs off
the edge, diagonal wrap, Sharp Eyes scoring and direction in `rules.test.ts`.

**Director (acting on the 2026-12-06 sim findings).** Harder ladder: take help away first, then at most **two** pressure knobs
above neutral (`MAX_PRESSURE_KNOBS`), one step each (harder words, then fuse −1, then snares); no new pressure and no fuse
tightening for `DRILL_CALM` = 6 encounters after a drill; a reversal of direction waits 2× the cooldown (the average learner
see-sawed once bursts could read 8 ways). Sim report now has a **robustness table (mean over 20 seeds)** because the one-seed
table swung ±10 points on unrelated rule changes (board finds are ~2 % of resolutions; 8 directions added ~6 per 1,000).

| 20-seed means, director on | before (feat/layer3) | after | |
|---|---|---|---|
| TH→S speaker: frustration / timeouts | 13 % / 13.9 | **7 % / 11.4** | drill no longer tightens the fuse |
| advanced: frustration / timeouts | 8 % / 9.8 | **1 % / 3.0** | gentler ladder |
| average learner: frustration / timeouts / flip-flops | 24 % / 22.1 / 3.0 | 26 % / 22.1 / **2.5** | +2 pts frustration is within seed noise; timeouts identical |
| slow typer: frustration | 12 % | 12 % | unchanged |
| quitter: frustration / rage quits | 45 % / 5.3 | 44 % / 5.4 | unchanged |

**Layer check.** Rent: nothing. Build: 8-direction Word Burst, Sharp Eyes, the sweep. Learn: `resolved.direction` → the
learning-run directions section (Phase 3) can say who never finds reversed or diagonal words.

## 2026-12-09 — Phase 3: bonus words (real words the player builds that aren't the target)

**Rules (owner: 3+ letters, cells stay).** After each lock, `scanBonusWords` (`lib/engine/bonus-words.ts`, pure) reads every
row, column and diagonal through the new cells both ways; a dictionary word that uses ≥ 1 new cell and isn't the target is a
bonus. Longest first, normal reading first; a word wholly inside a longer find on the same line scores once (TENT, not TEN;
NIT, not also TIN). Max 2 per lock; once per run (a repeat → "again!", no score). Reward: letters × 10 × level, Hype +5 (one
visible notch; "+1" on a 0–100 meter is invisible), a violet sweep labelled with the word, a popup (+ the definition when the
game knows the word), the word spoken (its Piper clip if it has one, else an on-device browser voice) only when Lumen is quiet.
Cells stay, so the target's fuse / Courage / Fever balance is untouched; bonus words never feed the director's first-try
measure or SM-2/Elo. Building TEN on a NET-target board is a bonus **and**, read backwards, a Word Burst of NET (tested).

**Dictionary (layer 1, rented).** SCOWL 2020.12.07 (licence checked: permissive, notice kept; shipped as
`bonus-words.LICENCE.txt`). Owner approved the download. Open English WordNet was **not** downloaded (not in the approved list),
so popups show a definition only for words the game already has. Static file, loaded lazily after play starts.
**Frequency, measured in the sim before shipping:** SCOWL 10–35 gave **63 bonus words per 100 pieces**, 83 % of them 3 letters
(tee, err, rue, eon…). Now 3-letter words come from level 10 only and 4-letter from ≤ 20: **20–29 per 100 pieces** (one every
~4 pieces; a bonus-hunter persona 69). A 4-letter minimum would be ~6 per 100 — owner's call (asked below).

**Content safety.** `data/lexicon/blocklist.txt` (profanity, sexual, slurs, violence, drugs/alcohol/gambling, toilet; `~roots`;
`@both` blocks reverse readings for the strong sections only — "live" must survive "evil", "stop" must survive "pots").
Applied at build time and again at run time; the runtime ships **hashes only** (`lib/blocklist.generated.ts`), so the game's JS
never contains the words. Tests: every entry (and a word for every root), placed in all 8 directions with a dictionary that
wrongly *contains* them → zero bonus events; the shipped list contains no blocked word; the generated module holds no words.

**Learning loop (layer 3).** `bonus_word { word, length, direction, level }` (each field names its decision, `types/learner.ts`);
"Words you found" on the run summary; a count on Progress (tooltip lists recent ones). Coach: `bonusWordsFound` (≤ 5, regex +
server-side blocklist re-check) feeds a memory line ("Last time you found TIN, NET and TEN by yourself"); the rule-based
briefing moved to `lib/coach-fallback.ts` (the itch build calls it in the browser). New prompt arm **v3** with all five parts
(Identity, Task, Context, Constraints, Output format), measured by the existing A/B. Director: when the pressure cap is reached a
strong player gets **"find a 4-letter word in any direction"** instead of more pressure; meeting it replays the gold-word
celebration. Learning run: **Discovered vocabulary** (→ `data/words/bonus-candidates.json`), **Directions** (share per direction;
players who never find a diagonal), **Voice reliability** (engine × browser family) — each ends in a proposal. The sim plays
with bonus words on and reports bonus words / 100 pieces; persona trait `bonusHunter`.

## 2026-12-09 — Phase 4: three new songs

Owner confirmed the Suno **paid** plan for "Soft 3.1", "ZULU" and "Breathe" (LICENCES.md). Measured: existing tracks −14.9 /
−15.7 LUFS, new −15.8 / −13.3 / −14.5. Two-pass loudnorm to −16 (result −16.4 LUFS, true peak ≈ −4.5 dBTP), 128 kbps, tags
stripped → `track-8` (3.4 MB), `track-9`, `track-10` (3.5 MB). Originals untouched. Placement is data (`MUSIC` in
`use-background-music.ts`): ZULU joins the play rotation; "Breathe" is the new `calm` mode (sound drills, and 25 s after a lost
Courage point; Fever and boss tracks still win); "Soft 3.1" plays on menu / briefing / Progress (`MenuMusic`, starts on the
first tap when autoplay is blocked; hidden tab = silent). Music now streams (`preload="none"`). Verified in the browser:
menu → track-8, game → track-0, burnt fuse (Courage −1) → track-10; no 404s. **Not verified:** the songs' fit by ear (I can
measure loudness, not taste) — owner to listen. Layer: Layer 2 only (no decision needs which track was playing yet).

## 2026-12-09 — Phase 5: the itch.io release (static, no server)

**Build.** `npm run build:itch` (`scripts/build-itch.mjs`): rsync a staging copy **without `app/api`** (POST route handlers
can't be exported; chosen over a `pageExtensions` scheme because it renames nothing and leaves the dev/server build untouched),
`next build` with `ITCH=1` (`output: "export"`, `trailingSlash`) and `NEXT_PUBLIC_STATIC=1`, then post-process for itch's CDN
sub-folder: relative `_next/` and public paths per page depth (attributes and the inline RSC payload), CSS font URLs → `../media/`,
webpack public path derived from its own `<script>` URL, RSC `.txt` payloads dropped. Result: **502 files, 86 MB extracted,
80 MB zip** (itch limits: 1,000 files / 500 MB / 200 MB per file; largest = the 41 MB speech model).

**No server, every fallback kept.** All client `/api` calls check `IS_STATIC`: coach → `lib/coach-fallback.ts` in the browser
(still uses the learner's memory incl. bonus words), speech → on-device Vosk only (no browser recogniser unless on-device
fails), ElevenLabs TTS → pre-rendered clips, teacher lists → typed + `validateWords(…, null)` (photo OCR hidden), telemetry off.
**Vercel Analytics was loading in every production build — now off in the static build** (the page promises no tracking).
Bonus words are spoken only with an on-device browser voice. Every `public/` URL goes through `asset()`; page links name
`…/index.html` (itch answers 403 for folder URLs) via `pageHref` / `NavLink` (plain anchors in static).

**Proof (served at `http://localhost:4173/html/123456/index.html`, 403 on folders like itch).** Menu → briefing ("offline mode"
coach) → game (voice clips, letters, music, bonus dictionary all loaded from the sub-path) → game over → restart → Progress
(`…/progress/index.html`, fits 1024×768) → Menu: **zero 404 / 403 from the game** (the browser's own `/favicon.ico` probe at
the domain root is the only miss). At 375×667: no scroll; `?mic` engines = `on-device` only; tap "fish" and hold "tree" both
heard correctly from the fake mic. `npm run build` (server) still passes.

**Page.** `distribution/itch/` workspace (`CONTEXT.md`: platform rules, settings, copy for parents/teachers/players, privacy,
credits, checklist) + skill `engt-itch-release`. Media from `scripts/itch/capture.mjs` (Playwright + system Chromium, Chrome's
screencast → ffmpeg; stages moments with the dev-only `__engtBoard`) and `scripts/itch/trailer.sh` (ffmpeg, owner's "ZULU"):
cover 630×500, 6 screenshots (desktop + phone, menu / diagonal burst / bonus word / Progress), a GIF of a diagonal Word Burst
and a bonus word, a 24 s trailer. The trailer is ffmpeg rather than HyperFrames: same output, no extra toolchain.

**Not done here (owner's part):** itch account / slug, `butler login`, the upload, testing the mic inside itch's iframe, and
making the page public. Layer: rented hosting + page; built the static build; what learns stays the layer above (page copy).

## 2026-12-10 — Renamed to English Blox
- **Change:** the game is now **English Blox — Speak to Survive** (was "Word Tower" in the header and "Letter Tetris" on the
  menu). The tab title, menu, both shell headers, weekly report, export errors, itch cover, screenshots, GIF and trailer all
  changed; the itch page title too. The saved-progress key `english-tetris.learner.v1` and the itch address
  `youngstunners88.itch.io/english-tetris` are unchanged.
- **Why:** the owner chose the name; "Tetris" is a trademark that is enforced against games on itch.io.
- **Also:** `scripts/itch/trailer.sh` now builds the page GIF and cuts both from the capture marks (no fixed seconds), and
  the sim's report hook has a 3-minute limit (its 20-seed sweep outran vitest's 10 s default on a busy machine).
- **Files:** `app/layout.tsx`, `components/main-menu.tsx`, `components/tetris-game.tsx`, `components/mobile-tetris-game.tsx`,
  `components/progress/teacher-panel.tsx`, `hooks/use-progress.ts`, `scripts/recap.mjs`, `scripts/itch/trailer.sh`,
  `lib/sim/sim.spec.ts`, `distribution/itch/`, `CLAUDE.md`, `README.md`.


## 2026-12-21 — Speaking points, no punishment, only "buried" ends a run, the Gloom moves below, richer FX

**Change** (owner's playtest notes)
- **Speaking no longer clears the word.** Saying it (or spelling it aloud) banks *speaking points* (100 × letters; 60 for
  spelled) in a new Speaking bank on the side, fills Hype and hits a boss, but the word and its cells stay: it still has
  to be typed or built. Paid once per encounter. If the encounter ends without the word said, the points it was worth
  pop up ("Say it next time: +400 speaking") and are added to an "unspoken" tally, struck through. Never recoverable.
- **No punishment for not speaking.** The fuse running out is now `fuse-out`: no junk rows, no Courage lost. An unsaid
  word comes back later (comeback); a word that *was* said counts as learnt by voice (learner quality 5).
- **Only a buried stack ends a run.** Courage can no longer end the game (the bug where a run ended with room left:
  Gloom Surges cost hearts at timeout, snares cost hearts in danger). Courage hearts left the HUD (Speaking bank there now).
- **Accidental words are celebrated.** Bonus words now always get a callout ("You built HER! +90", "Congratulations!"),
  are said aloud (word clip, or an on-device browser voice), pay 3× more (30 × letters × floor) and their letters lift off
  the board, line up and fly to the Word Book.
- **The Gloom lives in a pit below the board** (16% of board width), no longer over the bottom rows.
- **FX:** Pixi particles use code-drawn textures (sparks stretched along velocity, twinkling stars, glow puffs, white-hot
  → tone colour); double shockwave rings with ease-out; flying letters get halos, comet trails and an arrival burst; spoken
  letters fly to the Speaking bank; callout titles flip in letter by letter (CSS port of the hub's `kineticChars`).
- 8 new lines (`speak-bank-*`, `bonus-*`, `timeup-*`) rendered with `npm run voice`.
- Sim: voice personas say then type; the "flow zone" check now averages 6 seeds (longer runs made one seed swing
  0.66–0.81; mean 0.74, band unchanged).

**Why ComfyUI wasn't used:** this machine's GPU is a 2 GB GeForce 920MX with SD 1.5: too weak for useful FX sprites, and
procedural textures are sharper and weigh nothing. Cloud generation (Runpod) is possible but costs credits; owner's call.

**Layer:** engine (rules/adventure), feedback (fx hook, Pixi canvas, cast), screens (HUD, banner, summary).

**Files:** `lib/engine/{rules,adventure,bonus-words}.ts` (+ tests), `types/game.ts`, `hooks/use-game-fx.ts`,
`hooks/use-learning-session.ts`, `lib/sim/{run.ts,sim.spec.ts}`, `components/{fx-canvas,board-fx,stakes-hud,encounter-banner,
run-summary,tetris-game,mobile-tetris-game}.tsx`, `components/cast/cast-stage.tsx`, `app/globals.css`, `data/announcer.json`,
`public/audio/voice/*`.


## 2026-12-22 — Blocks that move, a living Gloom, every short bonus word recorded

**Change**
- **Block motion** (`components/board-motion.tsx`): the live piece glides between steps; landing blocks squash and press on
  the blocks below; gaps close with a fall and a small bounce; snare rows push up from under the floor. The engine keeps a
  cell's object when it moves it, so this is worked out from the board alone: no rule, timing or input changed.
- **Line clears:** a blade of light down the row, then the cells shatter from the middle outwards.
- **The Gloom** redrawn: layered smoke, reaching arms, teeth; its eyes follow the falling piece.
- **Bonus words are heard on every device:** 1,054 clips (all 3-4 letter words, 98% of accidental words in the sim), Piper,
  packed in one 3.4 MB file because itch caps a build at 1,000 files. Longer words still use an on-device browser voice.
- **Fixed, from 2026-12-21:** Play again couldn't be tapped on phones (the summary overflowed the narrow board under the
  touch controls; it is now full-screen there); bursts whited out the board (now sized to the blocks, one light budget per
  batch); callout titles lost their spaces and broke mid-word; the bonus popup repeated its callout; a particle flashed in
  the screen's top-left corner.

**Layer:** feedback / screens only. **Files:** `components/{board-motion,game-board,fx-canvas,board-fx,run-summary}.tsx`,
`components/cast/*`, `hooks/{use-game-fx,use-announcer}.ts`, `lib/bonus-voice.ts`, `scripts/render-bonus-voice.mjs`,
`public/audio/bonus-words.{bin,json}`, `app/globals.css`.


## 2026-12-24 — Hold, lock delay, a safer voice route, type errors fail the build

**Why:** the owner kept this stack as the main line and asked for the parts of PR #6 (built on `main`, not on this stack)
that it lacked. The next piece was already shown in both shells, so nothing was added there.

**Change**
- **Hold** (tap Shift; the Hold box on desktop is also a button; a Hold button on the phone pad, showing the held piece):
  once per piece. The held piece keeps its letters, gems and snares and comes back at the top in its spawn orientation.
  Refused (nothing changes) if the piece coming in has no room. Burns no fuse. Shift counts only when released on its own,
  so typing a capital letter never holds.
- **Lock delay:** a piece that can't fall locks 500 ms of play after it touched down or after a move on the ground
  (≤ 15 restarts per depth; reaching a lower row gives them back). Space still locks at once; ↓ no longer locks a resting
  piece. The delay runs on an engine clock in `use-game-state.ts` that stops while paused or in hit-stop, and each move is
  stamped with the exact time: stamping with the last 50 ms tick let pieces lock ~150 ms early when the page was busy.
- **Voice route** (`/api/elevenlabs/speak`): the voice id was pasted into the ElevenLabs URL path, so a request could reach
  other ElevenLabs endpoints with the owner's key, and any length of text could spend paid characters. Now: zod
  validation, text 1–200 characters, body ≤ 2 KB, voice ids allowlisted (the game's voice + `ELEVENLABS_VOICE_IDS`),
  10 s timeout, upstream error bodies never echoed.
- **Build:** `typescript.ignoreBuildErrors` removed, so a type error fails `next build` (the itch build too). `npm run lint`
  (ESLint isn't installed) replaced by `npm run check` (typecheck + tests).
- **Fix:** duplicate React keys in the board fx overlay (a flash and a beam from the same event).

**Layer:** engine (rules, timers), screens (both shells, touch pad), feedback (hold sound), server boundary (TTS route).

**Files:** `lib/engine/rules.ts` (+ `hold-lock.test.ts`), `types/game.ts`, `hooks/{use-game-state,use-game-session,use-audio}.ts`,
`components/{tetris-game,mobile-tetris-game,touch-pad,arena-hud,board-fx}.tsx`, `app/api/elevenlabs/speak/route.ts`
(+ `route.test.ts`), `vitest.config.ts`, `next.config.mjs`, `package.json`, `.env.example`, `CLAUDE.md`, CONTEXT files,
skill `engt-game-feel`.

**Verified:** `npm run typecheck` 0 errors; `npm test` 139/139 (19 new); `npm run sim` 7/7 with the same numbers as
before (it drives `rules.ts` directly; only the report's date changed, not committed); `npm run build` passes with type
checking. The itch build's `next build` step (ITCH=1 on a copy without `app/api`, tests and `lib/sim`) also passes with
type checking; that copy was made with tar because `rsync` isn't installed here, so `npm run build:itch` itself wasn't
run. Scripted Playwright on the production build, repeated at 1280×800, 1024×768 and 375×667 (phone): hold puts the
piece aside, works once per piece, is available again for the next one; Shift + a letter doesn't hold; clicking Hold then
pressing Space doesn't hold again; a soft drop onto the stack locks 509–632 ms after the landing press (timed in the
page); sliding on the ground for ~1.8 s keeps the piece in play and it locks 497–550 ms after the last move; the game
screens don't scroll; buried → Play again starts with an empty hold. The only console error is the Vercel Analytics 404
outside Vercel.

**Not verified:** real phones and a real keyboard; how the hold sound sounds.

**Seen, not changed:** the menu is taller than the window at 1280×800 (914 px) and 375×667 (1,106 px).
