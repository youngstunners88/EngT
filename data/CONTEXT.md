# data/ — single job

Static content. No logic.

- `words.ts` — `WORD_LISTS` by difficulty (easy / medium / hard, 10 each). The learner profile stores progress **by word id**, so ids must be unique across all lists and never reused or renumbered.
- `pieces.ts` — Tetris piece templates (shape, spawn position, colour).

Adding words: follow `claude-pack/curriculum/word-selection.md`. For scanned word lists use the Tesseract lane in `claude-pack/creative-tools/CONTEXT.md`.
