---
name: engt-learning-loop
description: Work on EngT's AI Layer 3, the game that learns each player - event capture (v3 events, IndexedDB log), the pronunciation profile (phonetics, confusions, minimal-pair drills), the learner model (Elo + SM-2 + player signals), the Director (knobs, reasons, flow zone), the measured coach (prompt versions, A/B, hook outcomes), simulated learners, and the offline learning run. Use when changing what the game records, how it adapts, the coach prompts, the sim, or the learning-run report.
---

# EngT learning loop

```
inner loop (per learner, on device): PLAY → capture → learner model → Director (word, knobs, drill) → PLAY
outer loop (offline, owner-approved):  export → npm run learning-run → tuning.proposed.json + report → --approve → seeds
```

## Where things live
| Piece | File | Test / check |
|---|---|---|
| Events (each field names its decision) | `types/learner.ts` | `lib/learner-store.test.ts` (v1, v2 → v3) |
| Capture | `hooks/use-learning-session.ts` (`noteSpoken`, `noteTypedError`, `resolved`, `session_summary`) | play with `?director`, read `localStorage["english-tetris.learner.v1"].recentEvents` |
| Long log | `lib/event-log.ts` (IndexedDB 5,000 + daily) | memory fallback test |
| Pronunciation | `lib/phonetics.ts`, `data/phonemes.ts`, `data/drills.ts` | `lib/phonetics.test.ts` (every drill pair must differ by its pattern) |
| Model | `lib/learner-model.ts` | `lib/learner-model.test.ts` |
| Director | `lib/adaptation.ts`, injected by `useDirector` | `lib/adaptation.test.ts`, `npm run sim` |
| Coach | `app/api/coach/prompts/v*.md`, `lib/coach-request.ts`, `lib/coach-outcomes.ts` | `lib/coach-*.test.ts`; live: POST the route with/without `GROQ_API_KEY` |
| Outer loop | `lib/recalibrate.ts`, `scripts/learning-run.mjs` | `npm run sim && npm run learning-run` → ρ vs truth in the report |

## Rules
- **Saved progress is sacred**: key `english-tetris.learner.v1`, word ids never reused. Any profile change → `migrateProfile` + a test with an old profile.
- **Engine stays pure**: never import the model into `lib/engine/*`; add knobs to `Deps.tune` / the game-state hook only.
- **Fair, not rigged**: one knob step per encounter, inside `DEFAULT_BOUNDS`, cooldown + hysteresis; every decision returns a reason sentence. If a playtest feels rigged, show the owner and propose gentler bounds.
- **Drills need evidence**: count ≥ 3 and ≥ 3 of the last ≤ 6 *unprompted* tries; a retry right after Lumen models the word doesn't count.
- **Coach**: a new prompt is a NEW file (`v3.md`) added to `PROMPT_ARMS`; never edit a version in place (outcomes are per version). The model must quote `ARTICULATION_TIPS`; the route drops focus words it wasn't sent. Promotion of a winning arm is the owner's call, from the learning-run report.
- **Privacy** (learners may be children): no audio stored anywhere; transcripts stay on device; telemetry only by an explicit press, dev-only sink, hashed ids, allowlisted fields.
- **Explainable over clever**: counts, Elo, SM-2. No fine-tuning.

## Verify
`npx tsc --noEmit`, `npm test`, `npm run sim` (all persona assertions), then play at 1024×768 and 375×667 with `?director` (skill `engt-playtest`, then shut everything down).
