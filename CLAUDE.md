# EngT — router for Claude Code

**English Blox — Speak to Survive.** English-vocabulary falling blocks. Every word is an encounter: Lumen spells it aloud letter by
letter, then the player **says it** (Voice Blast, the strongest move), types it (Letter Strike) or spells it on the board (Word Burst)
before its fuse burns out. Courage, Hype → Fever and boss floors raise the stakes.
An SM-2 learner model decides which word comes next; a coach briefs the player before each session.

**This file is the front door.** Read it, pick a row in §3, read only the `CONTEXT.md` files that row names, then work.
Folder structure is the architecture: every folder below has a `CONTEXT.md` that says its single job.

## 1. Run and verify

```bash
npm install          # React 18 is pinned on purpose: Next 14 requires it
npm run dev          # http://localhost:3000  (Claude Browser preview: "engt-dev" on :3123)
npm run typecheck    # must be 0 errors (the build also fails on a type error)
npm run build
npm run check        # typecheck + tests in one go
npm test             # Vitest: engine rules, speech matching, profile migration, Layer 3 model / director / phonetics
npm run sim          # simulated learners on the real engine: proof the game adapts (writes reports/sim/latest.md)
npm run learning-run # outer loop over .telemetry/ → data/tuning.proposed.json + charted report; `-- --approve` ships it
npm run voice        # re-render announcer, letter and word clips (Piper, offline) after editing data/announcer.json or words
npm run voice:bonus  # one packed file of clips for the 1,054 bonus words of 3-4 letters; re-run after npm run bonus-words
npm run voice:el     # ElevenLabs hero voices: dry run + character count; `-- --yes` spends credits (ask the owner first)
npm run bonus-words  # rebuild public/data/bonus-words.txt (SCOWL + blocklist) and lib/blocklist.generated.ts
npm run speech-model # fetch the on-device speech model into public/models/ (41 MB, not committed)
npm run build:itch   # static itch.io build → out-itch/ + dist-itch/engt-itch.zip (distribution/itch/CONTEXT.md)
```

No env vars are needed to play. `.env.example` lists the optional ones (coach AI, ElevenLabs).

**Done means:** typecheck clean, build passes, and the flow menu → briefing → game → game over → restart
works in the browser at **desktop width and at 375px mobile**. Check learning changes by reading
`localStorage["english-tetris.learner.v1"]` (events, wordStats) after playing.

## 2. Separation of concerns — the five layers

Dependencies point **down only**. A layer never imports from a layer above it.

| # | Layer | Lives in | Owns | Must never |
|---|---|---|---|---|
| 5 | **Screens** | `app/page.tsx`, `components/*` | Layout, which screen is showing, wiring hooks to UI, input events | Hold game rules, mastery math, storage calls or fetches to third parties |
| 4 | **Bridge** | `hooks/use-learning-session.ts` | Turning game events into learner events; giving the engine an SM-2 word picker | Render anything; know board geometry |
| 3 | **Learner model** | `hooks/use-learner.ts`, `lib/mastery.ts`, `lib/learner-store.ts`, `types/learner.ts` | Mastery, review scheduling, profile persistence (the only code that touches localStorage) | Know about pieces, boards or React UI |
| 2 | **Game engine** | `lib/engine/*` (pure rules), `hooks/use-game-state.ts` (timers), `data/pieces.ts`, `types/game.ts` | Board, pieces, gravity, clears, scoring, pause | Import the learner model, play sound, call the network. Word choice is **injected** via `pickWord` |
| 1 | **Content** | `data/words.ts` | The vocabulary lists | Contain logic |
| — | **Feedback** (side layer) | `hooks/use-audio.ts`, `use-background-music.ts`, `use-speech.ts`, `use-elevenlabs-voice.ts`, `components/particle-effects.tsx` | Sound, voice, particles | Change game state |
| — | **Server boundary** | `app/api/*` | All secrets and all third-party AI/TTS calls | Be required for play — every route has a working fallback |

Assets made with creative-hub tools enter **only** through `public/` (see §4).

## 3. Routing table — task → what to read → where to work

| If the task is about… | Read first | Touch | Use | Done when |
|---|---|---|---|---|
| Falling, rotation, clears, scoring, speed, pause, hold, lock delay | `hooks/CONTEXT.md`, `claude-pack/gameplay/core-loop.md` | `lib/engine/rules.ts` (moves, `settle`, `hold`; tests `hold-lock.test.ts`), `hooks/use-game-state.ts` | skill `claude-pack/skills/game-designer-skill.md` | Feel unchanged unless intended; tested desktop **and** mobile |
| Keyboard / touch / typing input | `components/CONTEXT.md`, `claude-pack/gameplay/controls-and-accessibility.md` | the two shells, `touch-pad.tsx`, `hooks/use-touch-controls.ts` | — | Letters still type; Esc pauses; phone keyboard opens on tap |
| Which word appears next, review timing, mastery | `lib/CONTEXT.md`, `claude-pack/curriculum/` | `lib/mastery.ts` | skill `claude-pack/skills/adaptive-learning-skill.md` | Existing localStorage profiles still load |
| What gets recorded, events, telemetry | `hooks/CONTEXT.md`, `claude-pack/ai-learning-engine/telemetry.md` | `hooks/use-learning-session.ts`, `types/learner.ts` | skill `claude-pack/skills/telemetry-architect-skill.md` | Each word is counted once (no StrictMode doubles) |
| Coach briefing text / AI | `app/api/CONTEXT.md`, `claude-pack/planning/security-and-api-policy.md` | `app/api/coach/briefing/route.ts`, `components/learner-briefing.tsx` | `claude-api` skill for model/SDK questions | Works with **no** key (fallback) and with a key |
| Voice / TTS | `app/api/CONTEXT.md` | `app/api/elevenlabs/speak/route.ts`, `hooks/use-elevenlabs-voice.ts` | — | Browser speech takes over when the API fails |
| Adding or changing words | `data/CONTEXT.md`, `claude-pack/curriculum/word-selection.md` | `data/words.ts` | skill `claude-pack/skills/curriculum-designer-skill.md`; Tesseract lane (§4) for scanned lists | Ids stay unique and are never reused |
| Game feel: stakes, hazards, combos, juice, events, fuse, Courage, Fever, bosses | skill `engt-game-feel` | `lib/engine/rules.ts`, `lib/engine/adventure.ts`, `hooks/use-game-fx.ts` | skills `engt-game-feel`, `engt-playtest` | `npm test` green; event fires with picture + sound + voice at both sizes |
| "Say it!": speech recognition, matching, mic UX | skill `engt-speech` | `lib/talk-gesture.ts` (tap/hold), `lib/speech-match.ts`, `hooks/use-speech-check.ts`, `hooks/on-device-stt.ts`, `app/api/speech/check/route.ts`, `hooks/use-encounter.ts` | skill `engt-speech`, `security-review`; `?mic` panel | Tap **and** hold work first try; works with the mic denied; route caps size, logs nothing |
| Animation: canvas FX, GSAP timelines, the cast | `components/CONTEXT.md` | `components/fx-canvas.tsx`, `components/cast/*`, `components/encounter-banner.tsx` | skill `engt-game-feel` | Reduced motion respected; no scroll at both sizes |
| Announcer / character voices / word pronunciation | skill `engt-voice` | `data/announcer.json` → `npm run voice` | skill `engt-voice` | Clip plays in-game; licence in `LICENCES.md` |
| Music, SFX | skill `engt-music-sfx` | `hooks/use-background-music.ts`, `hooks/use-audio.ts` | skill `engt-music-sfx` | Audible at session start; voice stays on top of the mix |
| Look, layout, animation, polish | `components/CONTEXT.md`, `claude-pack/gameplay/feedback-and-polish.md` | `components/*`, `app/globals.css`, `tailwind.config.ts` | `frontend-design` + `impeccable` per root CLAUDE.md (**not installed yet** — until then `design:design-critique`, `design:accessibility-review`) | Screenshots at 375px and desktop look right |
| Icons, art, music files, trailer, any media | `claude-pack/creative-tools/CONTEXT.md`, skill `engt-art-pipeline` | `public/` only | creative-hub tools (§4), ComfyUI, Blender | File lands in `public/`, is referenced by path, and is small |
| Performance | `claude-pack/skills/performance-skill.md` | as needed | — | No dropped frames during play on mobile |
| Secrets, API keys, security | `claude-pack/planning/security-and-api-policy.md` | `app/api/*` | `security-review` skill | No key reaches client code |
| **AI Layer 3**: what's recorded, the learner model, the Director, drills, the coach that learns, the sim, the learning run | `lib/CONTEXT.md` (Layer 3 block) | `lib/learner-model.ts`, `lib/adaptation.ts`, `lib/phonetics.ts`, `hooks/use-learning-session.ts`, `app/api/coach/prompts/` | skill `engt-learning-loop` | `npm test` + `npm run sim` green; old profiles migrate; `?director` shows reasons in play |
| Progress screen, weekly report, teacher word lists, data export/import | `components/CONTEXT.md` | `components/progress/*`, `lib/progress.ts`, `hooks/use-progress.ts`, `app/api/wordlist` | `dataviz` for charts; `design:design-critique` | Fits 1024×768 and 375×667 with no page scroll |
| Generated / imported words, word cards, medals, SFX, recap video | `data/CONTEXT.md` | `data/words/`, `scripts/*`, `recap/` | skill `engt-content-pipeline` | Validated against the lexicon, licence in `LICENCES.md`, owner approved |
| Product direction / what to build next | `claude-pack/planning/CONTEXT.md`, `claude-pack/planning/layer3-roadmap.md` | `claude-pack/docs/build-log.md` | — | Decision recorded in the build log |
| **itch.io release**: static build (no server), sub-path test, page media, butler upload | `distribution/itch/CONTEXT.md` | `scripts/build-itch.mjs`, `lib/static-build.ts`, `scripts/itch/*` | skill `engt-itch-release`, `security-review` | `npm run build:itch` under the limits; plays from `…/html/123456/index.html` with zero 404s at both sizes; page stays Draft until the owner says public |
| Board words: target in 8 directions (Sharp Eyes), **bonus words**, the blocklist | `lib/CONTEXT.md` | `lib/engine/hazards.ts` (`findWordMatch`), `lib/engine/bonus-words.ts`, `lib/bonus-dictionary.ts`, `data/lexicon/blocklist.txt` → `npm run bonus-words` | skills `engt-game-feel`, `engt-learning-loop` | `npm test` green incl. the 8-direction blocklist test; sim reports bonus words / 100 pieces |
| **Which layer to build at** (any new feature: rent / build / learn) | `claude-pack/planning/coach-lessons.md` (the layer test) | — | — | Build log names the layer; commodity parts sit behind an interface; the feature emits an event with a `learning-run` path |

## 4. Creative-hub tools (`~/creative-hub`)

The hub holds Blender, ImageMagick, libvips, ffmpeg, Tesseract, ComfyUI, OBS, Kdenlive and three/anime/konva sketches.
Which tool serves which game need, and the rules, are in **`claude-pack/creative-tools/CONTEXT.md`**. The short version:

- Hub tools **produce files**; the game **consumes files from `public/`**. App code never imports from `~/creative-hub`.
- Hub JS sketches (three, anime.js, konva) are **references**, not dependencies. Port the idea; don't add the library without asking.
- Hub content made for other projects (Quiet Money branding, Maxwell research, `assets/faces`, GM-GAME, mocap) is **out of lane** for EngT.

## 5. Rules that are easy to break

- **Never leave a game running.** Before ending a turn, close every browser tab you opened and **stop every dev / preview
  server you started**. Don't keep a server up for a playtest link: in a cloud session it can't be reached from the
  owner's computer. Instead give the owner the commands to play the branch locally
  (`git fetch origin <branch> && git checkout <branch> && npm install && npm run dev`) (skill `engt-playtest` §4).
  A hidden tab pauses itself and goes silent (`use-game-session.ts`); keep it that way.

- **Letters are reserved for typing.** Never bind a letter key as a hotkey while a game is running (pause = Esc).
- **Play never waits on the network.** AI and TTS are optional; every call has a fallback.
- **Never rename `english-tetris.learner.v1`** or change `WordStat` fields without a migration in `lib/learner-store.ts` — that is the player's saved progress.
- **Mobile and desktop shells must stay in step.** Shared logic goes in hooks, not duplicated in both shells.
- `components/ui/*` is shadcn-generated. Don't hand-edit it; add or regenerate through shadcn.
- **Say it! = tap or hold** (the mic button or Enter): a tap listens until the player stops talking, a hold until release
  (`lib/talk-gesture.ts`). The mic is opened per attempt and closed right after; never record otherwise.
- **The engine never imports Pixi, GSAP, audio or the learner model.** Fx react to events.
- Log meaningful changes in `claude-pack/docs/build-log.md` (date, change, reason, files).
- **Commit, push, merge and ship without asking when it's right** (owner's standing rule, 2026-12-10). Don't end a turn
  with "shall I commit / push / merge / upload?". Do it, then report what you did and where.
  - **Commit + push** when finished work passes the "Done means" gate (§1). Use a feature branch, never commit
    straight to `main`, and never commit secrets (`.env*`).
  - **Ship** means `npm run build:itch` and then `butler push out-itch youngstunners88/english-tetris:html5`, once the
    release checklist in `distribution/itch/CONTEXT.md` passes (sub-path test at both sizes, zero 404s). butler only
    updates the build. The page's **visibility (Draft → Public) stays the owner's switch** in the itch dashboard,
    because the audience includes children.
  - **Merge** when a PR is clear, meaning **all** of these hold:
    1. GitHub says it is open, not a draft, `MERGEABLE` / `CLEAN` (no conflicts), and any CI checks pass.
    2. On the PR's head: `npm run typecheck`, `npm test` and `npm run sim` are green and `npm run build` passes.
    3. Its base is `main`, or the PR below it in the stack was merged first. Merge bottom-up, then retarget the next
       PR to `main` (`gh pr edit N --base main`) and check it again.
    4. Its body has no unticked box that verifies the PR's own change (e.g. "real-microphone test"). Release steps
       and owner decisions that don't change the code (itch upload, approving tuning) don't block.

    Use a merge commit (`gh pr merge N --merge`), the same way #1 was merged.
  - **Never:** force-push, merge a red or conflicted PR, use admin bypass, or flip the itch page to Public.
