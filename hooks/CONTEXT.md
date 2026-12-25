# hooks/ — single job

Stateful logic that screens use. Each hook belongs to one layer (see the layer table in `../CLAUDE.md`).

| Hook | Layer | Job |
|---|---|---|
| `use-game-state.ts` | Engine | Timers around the pure rules in `lib/engine/rules.ts`: gravity, hit-stop (`freeze`), Summon slow-down, Fever slow-mo and timer, and the engine clock the lock delay runs on (ms of play; stops while paused or frozen; moves are stamped with `clockNow()`, not the last tick). Actions: move/rotate/drop, `holdPiece`, `completeTargetWord` (typed), `completeBySpeech`, `speechClose`. Takes `{ isPaused, pickWord, tune }` (director knobs, injected); never imports the learner model |
| `use-learner.ts` | Learner model | React surface over `lib/learner-store` + `lib/mastery`. All writes go through **one serial queue** and start from a fresh `store.load()` |
| `use-learning-session.ts` | Bridge | `useDirector` (the Layer 3 director: `pickWord`, `tune` knobs, reasons per word, drill pairs) and `useLearningSession` (shown per `wordSeq`; `resolved` with stakes and first-try, from `history`; `noteSpoken` with heard / latency / hints and drill results; `noteTypedError`; `session_summary` at game over / restart / quit) |
| `use-progress.ts` | Bridge (screens) | Event log → `lib/progress.ts` view model; download / import / delete; dev-only "add to the learning run" |
| `use-audio.ts` | Feedback | Synthesised SFX (WebAudio; no files), incl. crash / snare / gem / burst / redemption / heartbeat |
| `use-game-session.ts` | Shell core | One session for both shells: picker → engine → learning bridge, music (autoplay, danger tension, ducking), announcer, 3-2-1-GO countdown, fx, typing, restart |
| `use-announcer.ts` | Feedback | Plays pre-rendered clips: lines, words (normal / slow), Lumen's letters; prefers ElevenLabs `voice-el/` via its manifest, else Piper. Priority + interrupt; ducks music; `speaker` + `level()` (AnalyserNode) drive the cast's lip-flap |
| `use-encounter.ts` | Feedback | The word encounter scene: letter-by-letter spell-out → slam → "Say it!"; Lumen's replies to each speech attempt |
| `use-speech-check.ts` | Input / feedback | Push-to-talk "Say it!": `/api/speech/check` (Groq Whisper) → Web Speech fallback; waveform level, caption, loudness; `simulate()` for playtests |
| `use-reduced-motion.ts` | UI utility | `prefers-reduced-motion` for canvas / GSAP |
| `use-game-fx.ts` | Feedback | Turns `GameState.events` into shakes, flashes, burst ghosts, the redemption beam, the danger heartbeat, haptics, character callouts, canvas `bursts`, camera `punch`, Word Book `fly` and cast `mood`. Also `useCountdown`. Used by both shells |
| `use-background-music.ts` | Feedback | Music playlist (owner's 8 tracks in `public/audio/music`); `autoPlay`, `setTense` (danger), `setDucked` (voice), `setMode` (Fever = track-6 "Hard", boss = track-7) |
| `use-speech.ts`, `use-elevenlabs-voice.ts` | Feedback (unused in play) | Live TTS via `/api` with browser-speech fallback; kept for a future spoken coach. In-game voice is `use-announcer.ts` |
| `use-touch-controls.ts`, `use-mobile.tsx`, `use-toast.ts` | Input / UI utility | — |

Rules
- Game-loop timing, clearing, scoring and input feel are protected. Change them only for a measured reason, and test on desktop and mobile.
- Effects that record learner events must be safe under React StrictMode (dev runs effects twice): guard with refs and keys, as `use-learning-session.ts` does.
