# public/ — single job

Static files served at `/`. This is the **only** entry point for assets made with creative-hub tools.

- `icon.svg` — the icon master (letter tiles spelling ENG / T; glyphs from Inter Black, SIL OFL 1.1). `favicon.ico` and `icons/*.png` (32, 180 apple-touch, 192, 512, maskable 512) are rendered from it; `app/manifest.ts` and `app/layout.tsx` point at them.
- `audio/voice/`, `audio/words/` — Piper clips (`npm run voice`); `audio/music/` — the owner's tracks.

How assets are produced, plus size budgets: `../claude-pack/creative-tools/CONTEXT.md`.
