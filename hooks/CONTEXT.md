# hooks/ — single job

Stateful logic that screens use. Each hook belongs to one layer (see the layer table in `../CLAUDE.md`).

| Hook | Layer | Job |
|---|---|---|
| `use-game-state.ts` | Engine | React clock around the pure engine in `lib/engine/core.ts`: one rAF loop on an engine clock that stops while paused (or counting down). Takes `{ isPaused, pickWord, wordBonus }`; returns `{ gameState, actions, clock }`. Never imports the learner model |
| `use-learner.ts` | Learner model | React surface over `lib/learner-store` + `lib/mastery`. `recordWordShown`, `recordAttempt` (graded), `recordSessionStarted/Ended`. All writes go through **one serial queue** and start from a fresh `store.load()` |
| `use-learning-session.ts` | Bridge | `useAdaptiveWordPicker` (SM-2 choice; review mode pulls due/struggling words from every list) and `useLearningSession`: picks each target's scaffold, counts hints/typos/listens, times the word on the engine clock, records each attempt exactly once (keyed `runKey:seq`), and keeps the run log + best score for the report |
| `use-game-session.ts` | Shell core | One session for both shells: picker → engine → learning bridge, saved settings, music (autoplay, danger tension, ducking), announcer, countdown (review intro), fx, the typing model (typos keep progress, 3 misses reveal a letter, hints, listen), restart, the report card's timing, tab-hidden auto-pause |
| `use-keyboard-controls.ts` | Input | The physical key map for both shells, with its own key repeat (170 ms delay, 50 ms rate — same as the touch pad). ← → ↓ move, ↑ rotate, Space hard drop, Shift tap hold, Enter hear the word (restart after game over), `/` hint, Esc pause, letters type. Never binds a letter |
| `use-settings.ts` | Screen state | Sound / music / voice switches, saved through `lib/learner-store` |
| `use-audio.ts` | Feedback | Synthesised SFX (WebAudio; no files): crash, snare, gem, burst, redemption, heartbeat, plus hold, lock, typo, rising letter ticks, hint, fuse tick, boss, jackpot, perfect, timeout |
| `use-announcer.ts` | Feedback | Plays pre-rendered voice clips (`public/audio/voice`, `public/audio/words`); priority + interrupt; ducks music. `useAnnouncer(onSpeaking, { initialEnabled, preload })` |
| `use-game-fx.ts` | Feedback | Turns `GameState.events` into shakes, flashes, burst ghosts, the light beam, the danger heartbeat, the fuse tick, haptics and character callouts (Quake, Snare, Gem, Light, Stack, Boss, Jackpot, Perfect, Missed). Clears itself on restart. `useCountdown` runs 3-2-1-GO with an optional intro line |
| `use-background-music.ts` | Feedback | Music playlist (owner's 8 tracks in `public/audio/music`); `autoPlay`, `setTense` (danger), `setDucked` (voice) |
| `use-speech.ts`, `use-elevenlabs-voice.ts` | Feedback (unused in play) | Live TTS via `/api` with browser-speech fallback; kept for a future spoken coach. In-game voice is `use-announcer.ts` |
| `use-touch-controls.ts`, `use-mobile.tsx`, `use-toast.ts` | Input / UI utility | Board swipes and taps on the phone; viewport check; toasts |

Rules
- Game-loop timing, clearing, scoring and input feel are protected. Change them only for a measured reason, test on desktop and mobile, and keep `lib/engine/core.test.ts` green.
- Effects that record learner events must be safe under React StrictMode (dev runs effects twice): guard with refs and keys, as `use-learning-session.ts` does.
