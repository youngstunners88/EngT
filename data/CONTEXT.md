# data/ — single job

Static content. No logic.

- `words.ts` — `WORD_LISTS` by difficulty (easy / medium / hard, 10 each). The learner profile stores progress **by word id**, so ids must be unique across all lists and never reused or renumbered.
- `pieces.ts` — Tetris piece templates (shape, spawn position, colour).

Adding words: follow `claude-pack/curriculum/word-selection.md`. For scanned word lists use the Tesseract lane in `claude-pack/creative-tools/CONTEXT.md`.

Layer 3 content (no logic):
- `drills.ts` — minimal pairs (`think / sink`) per confusion pattern; drill word ids **1000–1099**.
- `phonemes.ts` — hand-transcribed ARPAbet for every game and drill word (a test fails if one is missing).
- `words/proposed.json` → owner approval (`npm run words:approve`) → `words/approved.json`: generated words, ids **≥ 1100**, definitions from the licensed lexicon only.
- `lexicon/lexicon.json` — not committed yet: built by `scripts/build-lexicon.mjs` from a dictionary the owner downloads.
- `tuning.json` — word difficulty seeds from the last **approved** learning run (`tuning.proposed.json` is the unapproved proposal).
- `word-art.json` — illustration scene per word for the ComfyUI cards.
- `lexicon/blocklist.txt` — bonus-word content safety (children: fail closed). Exact words, `~roots`, `@both` (also block the reverse) / `@forward`. The owner reviews it; `npm run bonus-words` applies it at build time and regenerates `lib/blocklist.generated.ts` (hashes only) for the runtime check.
- `words/bonus-candidates.json` — written by the learning run: bonus words several players built on their own. A **proposal** only; `npm run words:propose` validates and queues them.
- Bonus-word dictionary (shipped, not here): `public/data/bonus-words.txt`, from **SCOWL 2020.12.07** levels 10–35 (3 letters: level 10; 4 letters: ≤ 20), 32,982 words, 272 KB (84 KB gzipped), by `scripts/build-bonus-words.mjs`. Licence in `LICENCES.md`.
