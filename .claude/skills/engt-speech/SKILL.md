---
name: engt-speech
description: Work on EngT's "Say it!" mechanic - speech recognition chain (Groq Whisper server route, Web Speech fallback), matching what the player said against the word (correct / close / spelled / wrong), push-to-talk UX, mic permission, the encounter spell-out, and testing speech without a microphone. Use for anything about speaking, the mic, pronunciation checks, "it didn't hear me", Voice Blast, or adding an offline recogniser.
---

# EngT speech ("Say it!")

Speaking is the strongest move in the game. It must be **fair** (close attempts coach, never punish), **private** (mic only while
held, nothing stored) and **optional** (mic denied = game fully playable by typing / spelling).

## Where things live

| Job | File |
|---|---|
| Did they say it? (pure, tested) | `lib/speech-match.ts` → `matchSpeech(target, heard \| heard[])` |
| Server STT (keys stay here) | `app/api/speech/check/route.ts` — GET lists engines, POST multipart `{audio, target}` |
| Push-to-talk, engines, waveform | `hooks/use-speech-check.ts` |
| The scene around it (spell-out, "Say it!", replies) | `hooks/use-encounter.ts` |
| What a verdict does in the game | `lib/engine/rules.ts` `speak` / `speakClose`, wired in `hooks/use-game-session.ts` `onSpeech` |
| Learner signal | `spoken` event + `recordWordCompleted(..., quality 5)` |

## Engine chain (first that works wins)

1. **Groq Whisper** `whisper-large-v3-turbo` via the route (prompted with the target word). Verified 2026-12-05 on Piper clips.
2. **Browser Web Speech** (runs in parallel while the button is held → live caption; fallback when the route says 503).
   Often unavailable on Linux Chromium/Electron ("network" error) — that's expected.
3. ElevenLabs Scribe only with `ELEVENLABS_STT=1` (spends credits; ask first).
4. **Planned:** `vosk-browser` (Apache-2.0) with a grammar of `[target, its letters, "[unk]"]`, lazy-loaded small English model
   — check the model's licence and add it to `LICENCES.md`.

## Matching rules (change with tests)

exact or inside a short phrase → `correct` · letter names in sequence ("f i s h", "eff eye ess aitch", "double you") → `spelled` ·
edit distance ≤1 (≤5 letters) / ≤2 (longer) or same sound code → `close` · else `wrong`. Loud = mic peak ≥ 0.45 (+10 Hype).

## Test without a mic

- Unit: `npm test` (`lib/speech-match.test.ts`).
- Route: `curl -F "audio=@public/audio/words/7.mp3;type=audio/mpeg" --form-string target=fish localhost:<port>/api/speech/check`.
- In game (dev only): `window.__engtSay("fish")` (UPPERCASE = loud); in the summary review round `window.__engtReviewSay("moon")`.

## Rules

- Mic opens only on hold (Enter / mic button) and stops at 4 s. Never auto-record. Explain before the browser prompt (tutorial).
- Route: ≤ 1 MB (capped while streaming), target `[a-z]{1,24}`, 4 s timeout, never log audio or keys, 503 when no engine.
- Always show what was heard. "Close" is coaching: slow clip, no cost.
