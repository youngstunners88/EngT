# Third-party content and licences

| What | Where | Source | Licence | Attribution |
|---|---|---|---|---|
| Announcer and word voice clips | `public/audio/voice/`, `public/audio/words/` | Generated locally with [Piper](https://github.com/rhasspy/piper) using the `en_GB-alba-medium` voice ([model card](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/alba/medium)); dataset: [Alba, University of Edinburgh](https://datashare.ed.ac.uk/handle/10283/3270) | CC BY 4.0 | "Voice: Piper en_GB-alba (dataset © University of Edinburgh, CC BY 4.0), processed with ffmpeg." |
| Background music (8 tracks) | `public/audio/music/track-0..7.mp3` | The project owner's own tracks (EngTet 2-6, lit 1, Hard, Recording Apr5), confirmed by the owner 2026-12-05; copied from their Vercel Blob and loudness-normalised with ffmpeg | Owner's own work | — |
| Background music (3 more tracks) | `public/audio/music/track-8.mp3` ("Soft 3.1"), `track-9.mp3` ("ZULU"), `track-10.mp3` ("Breathe") | The project owner's own songs (artist "cashmoney"), made with Suno on the owner's **paid** plan — confirmed by the owner 2026-12-09 (paid plan = the owner holds commercial rights; OK for the itch release). Loudness-normalised to −16 LUFS, 128 kbps, ID3 tags stripped (ffmpeg); originals in `~/Downloads` untouched | Owner's own work | — |
| Letter names, slow word clips, new cast lines | `public/audio/letters/`, `public/audio/words/*-slow.mp3`, `public/audio/voice/` | Piper `en_GB-alba-medium` (as above) | CC BY 4.0 | as above |
| Hero voices (when rendered) | `public/audio/voice-el/` | [ElevenLabs](https://elevenlabs.io) TTS, premade voices Jessica, Callum, Laura, Brian, David, Charlie; rendered by `npm run voice:el` | ElevenLabs **paid Starter plan** (owner's key, confirmed 2026-12-05): commercial use allowed, no attribution required. Do **not** render with the free-tier key in `~/.env` (non-commercial). | — |
| Speech recognition (runtime, not shipped) | `app/api/speech/check` | Groq `whisper-large-v3-turbo` (server-side); browser Web Speech API fallback | Groq API terms; nothing stored | — |
| Drill word voice clips (58) | `public/audio/words/1000..1057*.mp3` | Piper `en_GB-alba-medium` (as above), `npm run voice` | CC BY 4.0 | as above |
| Bonus word voice clips (1,054) | `public/audio/bonus-words.bin` (+ `.json` index) | Piper `en_GB-alba-medium` (as above), `npm run voice:bonus` | CC BY 4.0 | as above |
| Pronunciations (ARPAbet) | `data/phonemes.ts` | Hand-transcribed for this project; **no** pronouncing dictionary (CMUdict etc.) is bundled | Project's own | — |
| Minimal pairs, word scenes, articulation tips | `data/drills.ts`, `data/word-art.json`, `lib/phonetics.ts` | Written for this project | Project's own | — |
| EngT SFX: mastery chime, drill ding, page turn | `public/audio/sfx/`; sources `~/creative-hub/sfx/engt/make-engt-sfx.sh` | Synthesised with ffmpeg (`aevalsrc`, `anoisesrc`); no samples | Project's own | — |
| Mastery medals (bronze / silver / gold) | `public/art/trophies/` | Modelled and rendered headless in Blender 5.2 (`scripts/art/trophies.py`), Cycles | Project's own | — |
| Word illustration cards | `public/art/words/` | Generated locally with ComfyUI + Stable Diffusion 1.5 (`v1-5-pruned-emaonly`), `scripts/art/word-cards.mjs` | CreativeML OpenRAIL-M (commercial use allowed; use restrictions in the licence's Attachment A — no harmful uses) | — |
| Recap video template | `recap/` | HyperFrames composition written for this project; music = owner's track; GSAP bundled | Project's own (+ GSAP as below) | — |
| On-device speech recognition (shipped in the itch build) | `hooks/on-device-stt.ts`, `public/models/vosk-model-small-en-us-0.15.tar.gz` (fetched by `npm run speech-model`, not committed) | [`vosk-browser`](https://github.com/ccoreilly/vosk-browser) 0.0.8 (npm) running [Vosk](https://alphacephei.com/vosk/) / Kaldi in WebAssembly; model `vosk-model-small-en-us-0.15` from [alphacephei.com/vosk/models](https://alphacephei.com/vosk/models) (© 2020 Alpha Cephei Inc) | Apache-2.0 (library and model). Commercial use OK. Audio never leaves the device | "Speech recognition: Vosk (Alpha Cephei, Apache-2.0)" in the itch credits |
| Bonus-word dictionary | `public/data/bonus-words.txt` (+ `bonus-words.LICENCE.txt` shipped beside it), built by `npm run bonus-words` | [SCOWL](http://wordlist.aspell.net/) 2020.12.07 by Kevin Atkinson, levels 10–35 (3-letter words level 10 only, 4-letter ≤ 20), english + american + british; official tarball from SourceForge; filtered by `data/lexicon/blocklist.txt` (written for this project) | SCOWL licence: permissive, keep the copyright and permission notice (commercial use OK). Levels 10–35 draw on public-domain sources (Moby Words II, Kelk's UK list, 12Dicts) and WordNet (permissive) | "Word list: SCOWL © 2000–2018 Kevin Atkinson" in the itch credits |
| OCR (runtime, not shipped) | `app/api/wordlist` | Tesseract (local binary) | Apache-2.0 | — |
| Lexicon (not yet installed) | `data/lexicon/lexicon.json` | Planned: Open English WordNet 2024 via `scripts/build-lexicon.mjs`, after the owner approves the download | CC BY 4.0 | "Definitions: Open English WordNet (CC BY 4.0), en-word.net" — add to the credits when installed |
| Coach / word suggestions (runtime) | `app/api/coach`, `scripts/propose-words.mjs` | Groq `qwen/qwen3.8-27b`; only play data is sent; suggestions are validated against the lexicon, never shipped as-is | Groq API terms | — |
| `pixi.js` 8.x | npm | pixijs.com | MIT | — |
| `gsap` 3.x | npm | gsap.com | GSAP Standard "no charge" licence (commercial use OK) | — |
| `vitest` (dev only) | npm | vitest.dev | MIT | — |

Evaluated, not adopted (2026-12-09): Whisper tiny.en via transformers.js (`onnx-community/whisper-tiny.en`, Apache-2.0 / MIT) — licence fine, but slower and less accurate on single words (build log).

Not used (licence): Wiktionary etymologies (CC BY-SA would make the data share-alike), so the etymology reveal is not built; Earshot (MIT) is installed in `~/tools/venv-earshot` but the install failed and re-installing pulls code from GitHub (owner to approve).

Rules: check every new model, voice or dataset licence before shipping (non-commercial = no). Record it here.
