---
name: engt-content-pipeline
description: Add or generate EngT content safely - new words (Groq proposals validated against a licensed lexicon, owner approval queue, ids >= 1100), teacher word lists (photo OCR via Tesseract or typed), drill pairs, voice clips (Piper / ElevenLabs), word illustration cards (ComfyUI, data-ordered), mastery medals (Blender headless), SFX, and the personal "week in words" recap video (HyperFrames). Use when content, media or a generated asset is needed for EngT.
---

# EngT content pipeline

Hub tools make files; the game reads `public/` only. Record every source in `LICENCES.md`.

| Need | Command | Gate |
|---|---|---|
| Words for a sound habit | `npm run words:propose -- TH>S` → review `data/words/proposed.json` → `npm run words:approve -- <ids>` | Needs `data/lexicon/lexicon.json` (fails closed). The lexicon's definition is used, never the model's. Children's blocklist. |
| Build the lexicon | `node scripts/build-lexicon.mjs --oewn <file> [--freq <tsv>]` | Owner downloads the dictionary first (Open English WordNet, CC BY 4.0: attribution) |
| Teacher list | Progress → Grown-ups → Word list (photo or typed) | `/api/wordlist`: in-memory OCR, never stored; unknown words need a human definition |
| Drill pair | add to `data/drills.ts` (ids 1000–1099) + `data/phonemes.ts`, then `npm run voice` | `lib/phonetics.test.ts` checks the pair differs by its pattern |
| Voices | `npm run voice` (Piper, free); `npm run voice:el` dry run first | ElevenLabs: print characters, owner's cap this cycle **10,000** |
| Word cards | ComfyUI CPU (`--cpu --disable-dynamic-vram`; this PyTorch has no 920MX kernels), `npm run art:words -- --limit N` | Hardest words first (learning run). ≤ 60 KB WebP. Review `reports/art/word-cards-contact.png` before committing. ~25 min/card on CPU |
| Medals | `blender -b --factory-startup -P scripts/art/trophies.py -- <out>` then WebP | Look at the contact sheet |
| SFX | `~/creative-hub/sfx/engt/make-engt-sfx.sh` | ≤ 40 KB each, loudness-normalised |
| Recap video | `npm run recap -- <exported progress .json>` | Template `recap/` (`hyperframes check` clean); output `public/recaps/` is git-ignored, per learner, never committed |

Ask before spending: ElevenLabs characters, Blender MCP generation, any paid tool, any download.
