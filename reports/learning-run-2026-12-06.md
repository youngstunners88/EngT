# Learning run — 2026-12-06

Input: 8151 events, 10 learners (ids hashed), 80 sessions, from .telemetry/sim.jsonl.

## Proposed changes (owner approves before anything ships)

- [ ] Re-seed 14 word difficulties (|Δ| ≥ 60 Elo), e.g. moon 900→994, tree 900→961, bird 900→1008, home 900→816, friend 1050→920.
- [ ] Fuse 4: 46% of words burn out (n=46). Consider raising the floor in fuseFor() or the director's easier ladder.
- [ ] Only 25% of sessions land in the 75–85% band: review director bounds (cooldown 4, fuse -2…2).

Approve with `npm run learning-run -- --approve` (copies `data/tuning.proposed.json` to `data/tuning.json`, which seeds every learner's word difficulties).

## Word difficulty

![First-try success per word](learning-run-2026-12-06/words.svg)

| Word | Encounters | First try | Timeouts | Close calls | Seed Elo | Learned Elo | Truth |
|---|---|---|---|---|---|---|---|
| strength | 49 | 31% | 5 | 40 | 1200 | 1423 | 1262 |
| peaceful | 63 | 52% | 18 | 28 | 1200 | 1354 | 1333 |
| ocean | 73 | 64% | 9 | 21 | 1050 | 1082 | 1185 |
| music | 101 | 65% | 16 | 25 | 1050 | 1101 | 1165 |
| travel | 82 | 70% | 10 | 19 | 1050 | 1067 | 1161 |
| adventure | 87 | 70% | 15 | 24 | 1200 | 1201 | 1191 |
| happy | 78 | 72% | 6 | 17 | 1050 | 1020 | 1092 |
| beautiful | 63 | 73% | 11 | 13 | 1200 | 1221 | 1118 |
| freedom | 46 | 74% | 6 | 13 | 1200 | 1272 | 1266 |
| creative | 73 | 74% | 10 | 19 | 1200 | 1156 | 1189 |
| garden | 93 | 74% | 12 | 17 | 1050 | 1068 | 1094 |
| water | 78 | 76% | 10 | 15 | 1050 | 1045 | 948 |
| mystery | 39 | 79% | 2 | 13 | 1200 | 1181 | 1185 |
| wisdom | 46 | 80% | 3 | 10 | 1200 | 1196 | 1045 |
| nature | 88 | 82% | 8 | 20 | 1050 | 980 | 944 |

Recalibration vs ground truth (simulated data): Spearman ρ = 0.91, mean absolute error 65 Elo over 31 words.

## Sound confusions

![Sound confusion heatmap](learning-run-2026-12-06/confusions.svg)

`K>∅` ×40 · `TH>S` ×35 · `CH>T` ×35 · `Z>S` ×35 · `AH>IH` ×30 · `AH>EH` ×25 · `AH>AA` ×25 · `Y>∅` ×25

## Success vs the 75–85 % target

![First-try success per session](learning-run-2026-12-06/sessions.svg)

20 of 80 sessions (25%) landed in the band; median 77%.

Timeouts by fuse size: 4 pieces 46% (n=46), 5 pieces 14% (n=63), 6 pieces 23% (n=192), 7 pieces 13% (n=357), 8 pieces 7% (n=350), 9 pieces 6% (n=347), 10 pieces 4% (n=382), 11 pieces 3% (n=112), 12 pieces 2% (n=105)

## Coach prompt versions

![Prompt-version outcomes](learning-run-2026-12-06/prompts.svg)

| Version | Hook outcomes | Mean first-try after | Sessions | Words per session |
|---|---|---|---|---|

## Speech engines

| Engine | Attempts | Correct | Close | Wrong (heard) | Nothing heard |
|---|---|---|---|---|---|
| sim | 1771 | 79% | 21% | 0% | 0% |

Whisper-vs-Web-Speech agreement needs both engines on the same attempt; the client sends one engine's result per attempt today, so this table compares engines across attempts only.

## Sessions

Median length 161 s; ended by game_over 29, quit 51; median Courage lost 2.
