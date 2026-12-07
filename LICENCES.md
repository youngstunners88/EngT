# Third-party content and licences

| What | Where | Source | Licence | Attribution |
|---|---|---|---|---|
| Announcer and word voice clips | `public/audio/voice/`, `public/audio/words/` | Generated locally with [Piper](https://github.com/rhasspy/piper) using the `en_GB-alba-medium` voice ([model card](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/alba/medium)); dataset: [Alba, University of Edinburgh](https://datashare.ed.ac.uk/handle/10283/3270) | CC BY 4.0 | "Voice: Piper en_GB-alba (dataset © University of Edinburgh, CC BY 4.0), processed with ffmpeg." |
| Background music (8 tracks) | `public/audio/music/track-0..7.mp3` | The project owner's own tracks (EngTet 2-6, lit 1, Hard, Recording Apr5), confirmed by the owner 2026-12-05; copied from their Vercel Blob and loudness-normalised with ffmpeg | Owner's own work | — |
| Letter names, slow word clips, new cast lines | `public/audio/letters/`, `public/audio/words/*-slow.mp3`, `public/audio/voice/` | Piper `en_GB-alba-medium` (as above) | CC BY 4.0 | as above |
| Hero voices (when rendered) | `public/audio/voice-el/` | [ElevenLabs](https://elevenlabs.io) TTS, premade voices Jessica, Callum, Laura, Brian, David, Charlie; rendered by `npm run voice:el` | ElevenLabs **paid Starter plan** (owner's key, confirmed 2026-12-05): commercial use allowed, no attribution required. Do **not** render with the free-tier key in `~/.env` (non-commercial). | — |
| Speech recognition (runtime, not shipped) | `app/api/speech/check` | Groq `whisper-large-v3-turbo` (server-side); browser Web Speech API fallback | Groq API terms; nothing stored | — |
| Drill word voice clips (58) | `public/audio/words/1000..1057*.mp3` | Piper `en_GB-alba-medium` (as above), `npm run voice` | CC BY 4.0 | as above |
| Pronunciations (ARPAbet) | `data/phonemes.ts` | Hand-transcribed for this project; **no** pronouncing dictionary (CMUdict etc.) is bundled | Project's own | — |
| Minimal pairs, word scenes, articulation tips | `data/drills.ts`, `data/word-art.json`, `lib/phonetics.ts` | Written for this project | Project's own | — |
| EngT SFX: mastery chime, drill ding, page turn | `public/audio/sfx/`; sources `~/creative-hub/sfx/engt/make-engt-sfx.sh` | Synthesised with ffmpeg (`aevalsrc`, `anoisesrc`); no samples | Project's own | — |
| Mastery medals (bronze / silver / gold) | `public/art/trophies/` | Modelled and rendered headless in Blender 5.2 (`scripts/art/trophies.py`), Cycles | Project's own | — |
| Word illustration cards | `public/art/words/` | Generated locally with ComfyUI + Stable Diffusion 1.5 (`v1-5-pruned-emaonly`), `scripts/art/word-cards.mjs` | CreativeML OpenRAIL-M (commercial use allowed; use restrictions in the licence's Attachment A — no harmful uses) | — |
| Recap video template | `recap/` | HyperFrames composition written for this project; music = owner's track; GSAP bundled | Project's own (+ GSAP as below) | — |
| OCR (runtime, not shipped) | `app/api/wordlist` | Tesseract (local binary) | Apache-2.0 | — |
| Lexicon (not yet installed) | `data/lexicon/lexicon.json` | Planned: Open English WordNet 2024 via `scripts/build-lexicon.mjs`, after the owner approves the download | CC BY 4.0 | "Definitions: Open English WordNet (CC BY 4.0), en-word.net" — add to the credits when installed |
| Coach / word suggestions (runtime) | `app/api/coach`, `scripts/propose-words.mjs` | Groq `qwen/qwen3.8-27b`; only play data is sent; suggestions are validated against the lexicon, never shipped as-is | Groq API terms | — |
| `pixi.js` 8.x | npm | pixijs.com | MIT | — |
| `gsap` 3.x | npm | gsap.com | GSAP Standard "no charge" licence (commercial use OK) | — |
| `vitest` (dev only) | npm | vitest.dev | MIT | — |

Not used (licence): Wiktionary etymologies (CC BY-SA would make the data share-alike), so the etymology reveal is not built; Earshot (MIT) is installed in `~/tools/venv-earshot` but the install failed and re-installing pulls code from GitHub (owner to approve).

Rules: check every new model, voice or dataset licence before shipping (non-commercial = no). Record it here.
