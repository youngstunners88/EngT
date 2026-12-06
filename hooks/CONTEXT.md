# hooks/ — single job

Stateful logic that screens use. Each hook belongs to one layer (see the layer table in `../CLAUDE.md`).

| Hook | Layer | Job |
|---|---|---|
| `use-game-state.ts` | Engine | Board, pieces, gravity, clears, scoring, pause. Takes `{ isPaused, pickWord }`; never imports the learner model |
| `use-learner.ts` | Learner model | React surface over `lib/learner-store` + `lib/mastery`. All writes go through **one serial queue** and start from a fresh `store.load()` |
| `use-learning-session.ts` | Bridge | `useAdaptiveWordPicker` (SM-2 choice for the engine) and `useLearningSession` (records shown / completed / missed and session start / end) |
| `use-audio.ts` | Feedback | Synthesised SFX (WebAudio; no files), incl. crash / snare / gem / burst / redemption / heartbeat |
| `use-game-session.ts` | Shell core | One session for both shells: picker → engine → learning bridge, music (autoplay, danger tension, ducking), announcer, 3-2-1-GO countdown, fx, typing, restart |
| `use-announcer.ts` | Feedback | Plays pre-rendered voice clips (`public/audio/voice`, `public/audio/words`); priority + interrupt; ducks music |
| `use-game-fx.ts` | Feedback | Turns `GameState.events` into shakes, flashes, burst ghosts, the redemption beam, the danger heartbeat, haptics and character callouts (the Quake, the Snare, the Gem, the Light, the Stack). Used by both shells |
| `use-background-music.ts` | Feedback | Music playlist (owner's 8 tracks in `public/audio/music`); `autoPlay`, `setTense` (danger), `setDucked` (voice) |
| `use-speech.ts`, `use-elevenlabs-voice.ts` | Feedback (unused in play) | Live TTS via `/api` with browser-speech fallback; kept for a future spoken coach. In-game voice is `use-announcer.ts` |
| `use-touch-controls.ts`, `use-mobile.tsx`, `use-toast.ts` | Input / UI utility | — |

Rules
- Game-loop timing, clearing, scoring and input feel are protected. Change them only for a measured reason, and test on desktop and mobile.
- Effects that record learner events must be safe under React StrictMode (dev runs effects twice): guard with refs and keys, as `use-learning-session.ts` does.
