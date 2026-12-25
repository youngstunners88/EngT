# Learning run — 2026-12-09

Input: 10112 events, 10 learners (ids hashed), 80 sessions, from .telemetry/sim.jsonl.

## Proposed changes (owner approves before anything ships)

- [ ] Re-seed 12 word difficulties (|Δ| ≥ 60 Elo), e.g. bird 900→1009, friend 1050→938, school 1050→955, family 1050→974, nature 1050→985.
- [ ] Fuse 5: 27% of words burn out (n=59). Consider raising the floor in fuseFor() or the director's easier ladder.
- [ ] Only 26% of sessions land in the 75–85% band: review director bounds (cooldown 4, fuse -2…2).
- [ ] Discovered vocabulary: 10 words players keep building on their own (THOU, LATE, NEAT, EDGE, EARN, DOSE…) → candidates in data/words/bonus-candidates.json; promote the useful, child-safe ones with `npm run words:propose` (needs the licensed lexicon for definitions).
- [ ] Voice reliability: not enough real attempts per engine yet to propose an order (need ≥ 20 for 2+ engines).

Approve with `npm run learning-run -- --approve` (copies `data/tuning.proposed.json` to `data/tuning.json`, which seeds every learner's word difficulties).

## Word difficulty

![First-try success per word](learning-run-2026-12-09/words.svg)

| Word | Encounters | First try | Timeouts | Close calls | Seed Elo | Learned Elo | Truth |
|---|---|---|---|---|---|---|---|
| strength | 44 | 34% | 5 | 36 | 1200 | 1405 | 1262 |
| mouth | 5 | 40% | 1 | 4 | 900 | 1133 | 899 |
| peaceful | 67 | 57% | 13 | 24 | 1200 | 1270 | 1333 |
| adventure | 81 | 62% | 19 | 34 | 1200 | 1275 | 1191 |
| ocean | 82 | 63% | 9 | 30 | 1050 | 1090 | 1185 |
| music | 92 | 66% | 14 | 21 | 1050 | 1092 | 1165 |
| travel | 82 | 70% | 8 | 19 | 1050 | 1058 | 1161 |
| happy | 76 | 70% | 4 | 19 | 1050 | 1015 | 1092 |
| creative | 78 | 71% | 13 | 22 | 1200 | 1206 | 1189 |
| garden | 84 | 75% | 12 | 11 | 1050 | 1071 | 1094 |
| water | 74 | 77% | 8 | 11 | 1050 | 1024 | 948 |
| freedom | 43 | 79% | 5 | 8 | 1200 | 1222 | 1266 |
| family | 74 | 80% | 4 | 9 | 1050 | 974 | 950 |
| nature | 95 | 82% | 8 | 18 | 1050 | 985 | 944 |
| wisdom | 47 | 83% | 3 | 10 | 1200 | 1167 | 1045 |

Recalibration vs ground truth (simulated data): Spearman ρ = 0.86, mean absolute error 74 Elo over 31 words.

## Sound confusions

![Sound confusion heatmap](learning-run-2026-12-09/confusions.svg)

`CH>T` ×44 · `TH>S` ×31 · `Z>S` ×31 · `Y>∅` ×21 · `AH>AA` ×21 · `AH>IH` ×20 · `UW>AH` ×15 · `AH>EH` ×15

## Success vs the 75–85 % target

![First-try success per session](learning-run-2026-12-09/sessions.svg)

21 of 80 sessions (26%) landed in the band; median 75%.

Timeouts by fuse size: 4 pieces 60% (n=10), 5 pieces 27% (n=59), 6 pieces 16% (n=192), 7 pieces 13% (n=378), 8 pieces 7% (n=327), 9 pieces 4% (n=362), 10 pieces 4% (n=417), 11 pieces 4% (n=105), 12 pieces 7% (n=81)

## Coach prompt versions

![Prompt-version outcomes](learning-run-2026-12-09/prompts.svg)

| Version | Hook outcomes | Mean first-try after | Sessions | Words per session |
|---|---|---|---|---|

## Speech engines

| Engine | Attempts | Correct | Close | Wrong (heard) | Nothing heard |
|---|---|---|---|---|---|
| sim | 1748 | 80% | 20% | 0% | 0% |

Whisper-vs-Web-Speech agreement needs both engines on the same attempt; the client sends one engine's result per attempt today, so this table compares engines across attempts only.

## Discovered vocabulary (bonus words)

2064 bonus-word finds, 506 distinct words. Most-found (players · finds): err (10 · 35), see (10 · 26), can (10 · 26), cat (10 · 24), odd (10 · 24), doe (10 · 21), lot (10 · 15), art (9 · 25), tea (9 · 23), are (9 · 23), all (9 · 21), red (9 · 20), add (9 · 19), rid (9 · 18), act (9 · 16).

Word-list candidates (4+ letters, not yet game words): thou, late, neat, edge, earn, dose, vend, soil, peer, hard.

## Directions

| Direction | Finds | Share |
|---|---|---|
| right | 414 | 20% |
| down | 292 | 14% |
| left | 378 | 18% |
| up | 273 | 13% |
| down-right | 191 | 9% |
| down-left | 189 | 9% |
| up-right | 169 | 8% |
| up-left | 187 | 9% |

Players with ≥ 10 finds and no diagonal yet: 0.

## Voice reliability (engine × browser family)

No real (non-simulated) speech attempts yet.

## Sessions

Median length 158 s; ended by game_over 28, quit 52; median Courage lost 2.
