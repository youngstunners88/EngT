# Simulated learners — 2026-12-09

8 sessions per persona, real engine + model; Director (Layer 3) vs the old SM-2 picker with neutral knobs.

| Persona | First-try (director) | First-try (baseline) | Last 4 sessions (director) | Timeouts on / off | Rage quits on / off | Drills | Detected at | Final knobs | Mean frustration on / off |
|---|---|---|---|---|---|---|---|---|---|
| TH→S speaker | 80% | 78% | 84% | 13 / 15 | 0 / 0 | 12 | 19 | fuse +1, words harder, snares ×1, gravity ×1; 2 flip-flops | 22% / 4% |
| slow typer, fast speaker | 76% | 66% | 76% | 16 / 23 | 0 / 0 | 0 | — | fuse +1, words easier, snares ×0.8, gravity ×1; 3 flip-flops | 11% / 28% |
| gives up after 2 surges | 57% | 54% | 62% | 24 / 19 | 4 / 7 | 0 | — | fuse +2, words easier, snares ×0.6, gravity ×0.85; 1 flip-flops | 35% / 78% |
| advanced, bored at easy | 97% | 96% | 99% | 2 / 2 | 0 / 0 | 0 | — | fuse -1, words harder, snares ×1, gravity ×1; 0 flip-flops | 3% / 0% |
| average learner | 73% | 62% | 74% | 20 / 34 | 0 / 0 | 0 | — | fuse +2, words easier, snares ×0.6, gravity ×1; 1 flip-flops | 19% / 39% |

**Robustness: mean over 20 seeds** (judge tuning changes here; the table above is one seed).

| Persona | First-try on / off | Timeouts on / off | Rage quits on / off | Flip-flops (director) | Mean frustration on / off |
|---|---|---|---|---|---|
| TH→S speaker | 80% / 76% | 11.4 / 17.1 | 0.0 / 0.0 | 3.3 | 7% / 9% |
| slow typer, fast speaker | 76% / 65% | 14.1 / 24.6 | 0.0 / 0.0 | 2.8 | 12% / 26% |
| gives up after 2 surges | 61% / 51% | 25.3 / 22.6 | 5.4 / 6.3 | 1.8 | 44% / 64% |
| advanced, bored at easy | 95% / 97% | 3.0 / 1.1 | 0.0 / 0.0 | 0.3 | 1% / 0% |
| average learner | 73% / 64% | 22.1 / 29.4 | 0.0 / 0.0 | 2.5 | 26% / 37% |

**Robustness: mean over 20 seeds** (judge tuning changes here; the table above is one seed).

| Persona | First-try on / off | Timeouts on / off | Rage quits on / off | Flip-flops (director) | Mean frustration on / off |
|---|---|---|---|---|---|
| TH→S speaker | 80% / 76% | 11.4 / 17.1 | 0.0 / 0.0 | 3.3 | 7% / 9% |
| slow typer, fast speaker | 76% / 65% | 14.1 / 24.6 | 0.0 / 0.0 | 2.8 | 12% / 26% |
| gives up after 2 surges | 61% / 51% | 25.3 / 22.6 | 5.4 / 6.3 | 1.8 | 44% / 64% |
| advanced, bored at easy | 95% / 97% | 3.0 / 1.1 | 0.0 / 0.0 | 0.3 | 1% / 0% |
| average learner | 73% / 64% | 22.1 / 29.4 | 0.0 / 0.0 | 2.5 | 26% / 37% |

Recalibrated 31 words; Spearman ρ vs hidden truth = 0.86.

Example director reasons:
- Some harder words mixed in because you got 86% first try lately: time for a little more challenge.
- Fuse −1 piece because you got 92% first try lately: time for a little more challenge.
- Fuse +1 piece because you've had a rough patch (frustration risk 75%).
