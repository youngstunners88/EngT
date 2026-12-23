# app/api/ — single job

The **only** place secrets and third-party AI/TTS calls live. Every route must degrade gracefully: the game is fully playable with no keys.

| Route | Env var | Without the key |
|---|---|---|
| `POST /api/coach/briefing` | Chain: `GROQ_API_KEY` (+ optional `GROQ_MODEL`, default `qwen/qwen3.8-27b`) → `AI_GATEWAY_API_KEY` (model `openai/gpt-5-mini`); 8 s timeout each | Returns a deterministic, stats-based briefing with `source: "fallback"` (UI shows "Offline mode") |
| `POST /api/elevenlabs/speak` | `ELEVENLABS_API_KEY` | 500 → `hooks/use-elevenlabs-voice.ts` falls back to browser speech |

Rules
- The client sends only the learner's own play summary. No personal data goes to a model.
- Validate every body with zod and cap its size before doing anything else. The coach keeps only words from `data/words.ts` and uses the server's own definitions, so no client text reaches the prompt; the TTS route takes ≤ 200 characters and only allowlisted voice ids (`ELEVENLABS_VOICE_IDS` adds more), because the id goes into the upstream URL path.
- Never echo upstream error bodies to the client. `app/api/routes.test.ts` covers all of this with no network.
- Never return or log a key. The fallback is expected, so log it with `console.warn`, not a stack trace.
- Policy: `claude-pack/planning/security-and-api-policy.md`.
