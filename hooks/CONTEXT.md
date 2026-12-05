# hooks/ — single job

Stateful logic that screens use. Each hook belongs to one layer (see the layer table in `../CLAUDE.md`).

| Hook | Layer | Job |
|---|---|---|
| `use-game-state.ts` | Engine | Board, pieces, gravity, clears, scoring, pause. Takes `{ isPaused, pickWord }`; never imports the learner model |
| `use-learner.ts` | Learner model | React surface over `lib/learner-store` + `lib/mastery`. All writes go through **one serial queue** and start from a fresh `store.load()` |
| `use-learning-session.ts` | Bridge | `useAdaptiveWordPicker` (SM-2 choice for the engine) and `useLearningSession` (records shown / completed / missed and session start / end) |
| `use-audio.ts` | Feedback | Synthesised SFX (WebAudio; no files) |
| `use-background-music.ts` | Feedback | Streams music tracks (currently remote URLs; see `claude-pack/creative-tools/CONTEXT.md`) |
| `use-speech.ts`, `use-elevenlabs-voice.ts` | Feedback | Voice; ElevenLabs via `/api`, browser speech as fallback |
| `use-touch-controls.ts`, `use-mobile.tsx`, `use-toast.ts` | Input / UI utility | — |

Rules
- Game-loop timing, clearing, scoring and input feel are protected. Change them only for a measured reason, and test on desktop and mobile.
- Effects that record learner events must be safe under React StrictMode (dev runs effects twice): guard with refs and keys, as `use-learning-session.ts` does.
