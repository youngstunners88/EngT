# data/ — single job

Static content. No logic.

- `words.ts` — `WORD_LISTS` by difficulty: 50 words each (easy 3–4 letters, medium 5–6, hard 6–9), each with a definition, an example sentence that uses the word, and a topic. The learner profile stores progress **by word id**, so ids must be unique across all lists and never reused or renumbered (ids 1–30 are the originals; 31–150 were added in the full upgrade). Keep `id` and `word` adjacent: `scripts/render-voice.mjs` reads them with a regex. `lib/mastery.test.ts` checks ids, lengths and examples.
- `pieces.ts` — piece templates (shape, rotation box, spawn position, tile colour class).
- `announcer.json` — announcer and character lines; render clips with `npm run voice`.

Adding words: follow `claude-pack/curriculum/word-selection.md`, then `npm run voice` for the new pronunciations. For scanned word lists use the Tesseract lane in `claude-pack/creative-tools/CONTEXT.md`.
