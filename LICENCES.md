# Third-party content and licences

| What | Where | Source | Licence | Attribution |
|---|---|---|---|---|
| Announcer and word voice clips | `public/audio/voice/`, `public/audio/words/` | Generated locally with [Piper](https://github.com/rhasspy/piper) using the `en_GB-alba-medium` voice ([model card](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/alba/medium)); dataset: [Alba, University of Edinburgh](https://datashare.ed.ac.uk/handle/10283/3270) | CC BY 4.0 | "Voice: Piper en_GB-alba (dataset © University of Edinburgh, CC BY 4.0), processed with ffmpeg." |
| Background music (8 tracks) | `public/audio/music/track-0..7.mp3` | The project owner's own tracks (EngTet 2-6, lit 1, Hard, Recording Apr5), confirmed by the owner 2026-12-05; copied from their Vercel Blob and loudness-normalised with ffmpeg | Owner's own work | — |
| Letter names, slow word clips, new cast lines | `public/audio/letters/`, `public/audio/words/*-slow.mp3`, `public/audio/voice/` | Piper `en_GB-alba-medium` (as above) | CC BY 4.0 | as above |
| Hero voices (when rendered) | `public/audio/voice-el/` | [ElevenLabs](https://elevenlabs.io) TTS, premade voices Jessica, Callum, Laura, Brian, David, Charlie; rendered by `npm run voice:el` | ElevenLabs **paid Starter plan** (owner's key, confirmed 2026-12-05): commercial use allowed, no attribution required. Do **not** render with the free-tier key in `~/.env` (non-commercial). | — |
| Speech recognition (runtime, not shipped) | `app/api/speech/check` | Groq `whisper-large-v3-turbo` (server-side); browser Web Speech API fallback | Groq API terms; nothing stored | — |
| `pixi.js` 8.x | npm | pixijs.com | MIT | — |
| `gsap` 3.x | npm | gsap.com | GSAP Standard "no charge" licence (commercial use OK) | — |
| `vitest` (dev only) | npm | vitest.dev | MIT | — |

Rules: check every new model, voice or dataset licence before shipping (non-commercial = no). Record it here.
