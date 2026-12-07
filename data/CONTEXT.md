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
