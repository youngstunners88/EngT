# Simulated learners — 2026-12-21

8 sessions per persona, real engine + model; Director (Layer 3) vs the old SM-2 picker with neutral knobs.

| Persona | First-try (director) | First-try (baseline) | Last 4 sessions (director) | Timeouts on / off | Rage quits on / off | Drills | Detected at | Final knobs | Mean frustration on / off |
|---|---|---|---|---|---|---|---|---|---|
| TH→S speaker | 78% | 75% | 74% | 19 / 21 | 0 / 0 | 9 | 34 | fuse +1, words easier, snares ×0.8, gravity ×1; 1 flip-flops | 6% / 19% |
| slow typer, fast speaker | 74% | 63% | 81% | 19 / 44 | 0 / 0 | 0 | — | fuse +1, words easier, snares ×0.6, gravity ×1; 3 flip-flops | 10% / 37% |
| gives up after 2 surges | 59% | 52% | 57% | 28 / 26 | 6 / 8 | 0 | — | fuse +2, words easier, snares ×0.6, gravity ×0.85; 1 flip-flops | 45% / 60% |
| advanced, bored at easy | 93% | 96% | 98% | 1 / 3 | 0 / 0 | 0 | — | fuse -1, words harder, snares ×1, gravity ×1; 0 flip-flops | 0% / 5% |
| average learner | 70% | 55% | 66% | 36 / 69 | 0 / 0 | 0 | — | fuse +2, words easier, snares ×0.6, gravity ×0.95; 3 flip-flops | 34% / 79% |

**Robustness: mean over 20 seeds** (judge tuning changes here; the table above is one seed).

| Persona | First-try on / off | Timeouts on / off | Rage quits on / off | Flip-flops (director) | Mean frustration on / off | Bonus words / 100 pieces |
|---|---|---|---|---|---|---|
| TH→S speaker | 78% / 73% | 16.1 / 22.9 | 0.0 / 0.0 | 2.0 | 10% / 21% | 30.9 |
| slow typer, fast speaker | 75% / 63% | 16.7 / 40.5 | 0.0 / 0.0 | 2.9 | 12% / 37% | 33.6 |
| gives up after 2 surges | 61% / 49% | 26.9 / 25.9 | 6.5 / 7.8 | 2.0 | 47% / 76% | 32.3 |
| advanced, bored at easy | 94% / 96% | 2.9 / 0.8 | 0.0 / 0.0 | 0.1 | 1% / 0% | 30.7 |
| average learner | 72% / 53% | 29.4 / 73.8 | 0.0 / 0.0 | 2.2 | 17% / 78% | 33.2 |
| average learner + bonus hunter | 72% / 62% | 15.6 / 27.6 | 0.0 / 0.0 | 1.8 | 11% / 28% | 79.6 |

Recalibrated 30 words; Spearman ρ vs hidden truth = 0.91.

Example director reasons:
- Some harder words mixed in because you got 88% first try lately: time for a little more challenge.
- Fuse −1 piece because you got 92% first try lately: time for a little more challenge.
- Challenge: find a 4-letter word in any direction, because you got 92% first try lately: time for a little more challenge.
