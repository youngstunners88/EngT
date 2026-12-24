# app/api/ — single job

The **only** place secrets and third-party AI/TTS calls live. Every route must degrade gracefully: the game is fully playable with no keys.

| Route | Env var | Without the key |
|---|---|---|
| `POST /api/wordlist` | none (local `tesseract` binary; lexicon file optional) | Photo (≤ 4 MB, png/jpeg/webp, in memory, never stored) or typed text → validated candidates. No Tesseract → 503 and the screen offers typing |
| `POST /api/telemetry` | none | **Dev only** (404 in production). Explicit press only; hashed learner id, allowlisted fields → git-ignored `.telemetry/*.jsonl` for `npm run learning-run` |
| `POST /api/coach/briefing` | Prompts are files: `coach/prompts/v1.md`, `v2.md` (A/B arms, allowlisted). Body validated with zod (caps, clamps); only focus words that were sent come back. Chain: `GROQ_API_KEY` (+ optional `GROQ_MODEL`, default `qwen/qwen3.8-27b`) → `AI_GATEWAY_API_KEY` (model `openai/gpt-5-mini`); 8 s timeout each | Returns a deterministic, stats-based briefing with `source: "fallback"` (UI shows "Offline mode") |
| `GET/POST /api/speech/check` | `GROQ_API_KEY` (Whisper `whisper-large-v3-turbo`, override `GROQ_STT_MODEL`); `ELEVENLABS_API_KEY` + `ELEVENLABS_STT=1` for Scribe (spends credits). Audio ≤ 1 MB (capped while streaming), target `[a-z]{1,24}`, 4 s timeout, nothing stored or logged; engines that return 4xx are skipped for 10 min | 503 → the client uses the browser's Web Speech recogniser; the game stays playable by typing / spelling |
| `POST /api/elevenlabs/speak` | `ELEVENLABS_API_KEY`; extra voices in `ELEVENLABS_VOICE_IDS` (comma-separated). Body ≤ 2 KB, text 1–200 characters (zod), voice ids allowlisted (the game's default + that list; an id goes into the upstream URL path), 10 s timeout, upstream error bodies never echoed. Tests: `elevenlabs/speak/route.test.ts` | 500 → `hooks/use-elevenlabs-voice.ts` falls back to browser speech |

Rules
- The client sends only the learner's own play summary. No personal data goes to a model.
- Never return or log a key. The fallback is expected, so log it with `console.warn`, not a stack trace.
- Policy: `claude-pack/planning/security-and-api-policy.md`.
