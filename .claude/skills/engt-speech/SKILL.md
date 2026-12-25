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

## Press handling (`lib/talk-gesture.ts`, pure, tested)

Tap (< 250 ms, or any press the permission prompt interrupted) = listen until end of speech (700 ms quiet after speech), a
second tap, or 5 s. Hold = until release (4 s cap). A release during mic opening is remembered; a press after 6 s of an
ignored prompt retries. The mic stream is closed after every attempt. Enter behaves the same (keydown = press, keyup = release).
Root cause of "it never works" (2026-12-09): hold-only + async `getUserMedia` dropped quick clicks.

## Engine chain (first that works wins)

1. **Groq Whisper** `whisper-large-v3-turbo` via the route (prompted with the target word). Skipped in the static build.
2. **On-device Vosk** (`hooks/on-device-stt.ts`, vosk-browser + `vosk-model-small-en-us-0.15`, Apache-2.0, 41 MB from
   `public/models/` via `npm run speech-model`): grammar `[target, "[unk]"]` first (~250 ms; 86/90 heard, 0/90 false accepts in
   the 2026-12-09 eval), then a free pass for "I heard …" only when the target wasn't heard. Loads after the mic is allowed,
   only where there is no server engine. No audio leaves the device.
3. **Browser Web Speech**: live caption alongside a server engine; in the static build only if on-device can't load (it sends
   audio to Google / Apple). Often unavailable on Linux Chromium/Electron ("network").
4. Type it. ElevenLabs Scribe only with `ELEVENLABS_STT=1` (spends credits; ask first).

Mic states (`micAdvice`): denied (browser-specific fix; in an iframe → "Open in its own window"), no device, busy,
unsupported — a red banner, never grey text. The disabled button says why (`speakBlocked`). Primed on the briefing screen.

## Matching rules (change with tests)

exact or inside a short phrase → `correct` · letter names in sequence ("f i s h", "eff eye ess aitch", "double you") → `spelled` ·
edit distance ≤1 (≤5 letters) / ≤2 (longer) or same sound code → `close` · else `wrong`. Loud = mic peak ≥ 0.45 (+10 Hype).

## Test without a mic

- Unit: `npm test` (`lib/speech-match.test.ts`).
- Route: `curl -F "audio=@public/audio/words/7.mp3;type=audio/mpeg" --form-string target=fish localhost:<port>/api/speech/check`.
- In game (dev only): `window.__engtSay("fish")` (UPPERCASE = loud); in the summary review round `window.__engtReviewSay("moon")`.
- `?mic` = diagnostics panel (permission, device, level, engines, last result). `?mic=local` skips the server so the dev
  build runs the itch chain (on-device).
- End to end without a mic: stub `navigator.mediaDevices.getUserMedia` to return a `MediaStreamAudioDestinationNode` stream
  playing `/audio/words/<id>.mp3` (needs a real click first for AudioContext), then dispatch pointerdown / pointerup on the
  mic button (90 ms = tap, 1.9 s = hold). The Claude app's browser pane blocks the real mic (NotAllowedError).

## Rules

- Mic opens only for an attempt (tap or hold) and closes right after. Never auto-record. Explain before the browser prompt.
- Route: ≤ 1 MB (capped while streaming), target `[a-z]{1,24}`, 4 s timeout, never log audio or keys, 503 when no engine.
- Always show what was heard. "Close" is coaching: slow clip, no cost.
