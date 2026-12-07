# Learning run — 2026-12-06

Input: 8137 events, 10 learners (ids hashed), 80 sessions, from .telemetry/sim.jsonl.

## Proposed changes (owner approves before anything ships)

- [ ] Re-seed 14 word difficulties (|Δ| ≥ 60 Elo), e.g. moon 900→986, bird 900→1001, home 900→808, friend 1050→928, school 1050→952.
- [ ] Fuse 4: 45% of words burn out (n=53). Consider raising the floor in fuseFor() or the director's easier ladder.
- [ ] Only 24% of sessions land in the 75–85% band: review director bounds (cooldown 4, fuse -2…2).

Approve with `npm run learning-run -- --approve` (copies `data/tuning.proposed.json` to `data/tuning.json`, which seeds every learner's word difficulties).

## Word difficulty

![First-try success per word](learning-run-2026-12-06/words.svg)

| Word | Encounters | First try | Timeouts | Close calls | Seed Elo | Learned Elo | Truth |
|---|---|---|---|---|---|---|---|
| strength | 42 | 26% | 6 | 37 | 1200 | 1448 | 1262 |
| thin | 5 | 40% | 0 | 4 | 900 | 1062 | 753 |
| peaceful | 63 | 54% | 17 | 26 | 1200 | 1336 | 1333 |
| music | 101 | 64% | 16 | 26 | 1050 | 1099 | 1165 |
| ocean | 74 | 65% | 9 | 21 | 1050 | 1075 | 1185 |
| adventure | 86 | 69% | 16 | 24 | 1200 | 1208 | 1191 |
| travel | 81 | 69% | 10 | 19 | 1050 | 1062 | 1161 |
| happy | 77 | 71% | 6 | 17 | 1050 | 1014 | 1092 |
| freedom | 41 | 73% | 7 | 10 | 1200 | 1293 | 1266 |
| creative | 78 | 74% | 13 | 20 | 1200 | 1175 | 1189 |
| water | 78 | 74% | 10 | 17 | 1050 | 1044 | 948 |
| garden | 95 | 75% | 12 | 17 | 1050 | 1061 | 1094 |
| beautiful | 59 | 78% | 8 | 7 | 1200 | 1164 | 1118 |
| mystery | 39 | 79% | 2 | 11 | 1200 | 1177 | 1185 |
| nature | 89 | 82% | 8 | 20 | 1050 | 973 | 944 |

Recalibration vs ground truth (simulated data): Spearman ρ = 0.86, mean absolute error 69 Elo over 32 words.

## Sound confusions

![Sound confusion heatmap](learning-run-2026-12-06/confusions.svg)

`Z>S` ×36 · `CH>T` ×35 · `TH>S` ×32 · `Y>∅` ×26 · `AH>IH` ×23 · `AH>AA` ×22 · `AH>EH` ×22 · `UW>AH` ×20

## Success vs the 75–85 % target

![First-try success per session](learning-run-2026-12-06/sessions.svg)

19 of 80 sessions (24%) landed in the band; median 77%.

Timeouts by fuse size: 4 pieces 45% (n=53), 5 pieces 16% (n=80), 6 pieces 21% (n=189), 7 pieces 12% (n=378), 8 pieces 7% (n=333), 9 pieces 6% (n=351), 10 pieces 4% (n=375), 11 pieces 2% (n=90), 12 pieces 2% (n=105)

## Coach prompt versions

![Prompt-version outcomes](learning-run-2026-12-06/prompts.svg)

| Version | Hook outcomes | Mean first-try after | Sessions | Words per session |
|---|---|---|---|---|

## Speech engines

| Engine | Attempts | Correct | Close | Wrong (heard) | Nothing heard |
|---|---|---|---|---|---|
| sim | 1765 | 80% | 20% | 0% | 0% |

Whisper-vs-Web-Speech agreement needs both engines on the same attempt; the client sends one engine's result per attempt today, so this table compares engines across attempts only.

## Sessions

Median length 156 s; ended by game_over 29, quit 51; median Courage lost 2.
