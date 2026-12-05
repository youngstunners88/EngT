---
name: engt-voice
description: The EngT announcer and character voices and word pronunciation - Piper TTS (offline) rendered to MP3 with ffmpeg character filters, plus the optional live Groq Orpheus TTS. Use when the game's voice is missing, quiet, wrong, needs new lines, a new character, a new word list pronounced, or when someone asks for AI voice, announcer, narrator, TTS or speech in EngT.
---

# EngT voice

**Principle:** play never waits on the network. All in-game speech is **pre-rendered files** in `public/audio/`. Live TTS is an
optional extra for dynamic text (coach), never for gameplay callouts.

## Pipeline

```
data/announcer.json  ──┐
data/words.ts (ids)  ──┴─> scripts/render-voice.mjs  (piper → ffmpeg character filter → loudnorm → mono 64k mp3)
                              └─> public/audio/voice/<lineId>.mp3, public/audio/words/<wordId>.mp3, voice/manifest.json
hooks/use-announcer.ts  plays them (priority, interrupt, music ducking via onSpeakingChange)
hooks/use-game-fx.ts    picks the line per event (cueFor) and shows the same text in the callout
```

Commands (from `EngT/`):

```bash
npm run voice            # render only missing clips (~1 s per clip on this CPU)
npm run voice -- --force # re-render all (after changing a filter or the model)
```

Verify loudness after changes: `ffmpeg -i public/audio/voice/go.mp3 -af volumedetect -f null - 2>&1 | grep mean_volume`
(target mean ≈ −15 to −19 dB, max ≤ −1.5 dB).

## Voice model and licence (check before changing)

- Default: `~/.local/share/piper/voices/en_GB-alba-medium.onnx`, dataset **CC BY 4.0** → attribution in `LICENCES.md`.
- On disk but **do not ship**: `en_US-hfc_male` (dataset CC BY-NC-SA), `en_US-lessac` (non-commercial dataset terms).
- New voice: read its `MODEL_CARD` at `huggingface.co/rhasspy/piper-voices/<lang>/<voice>/<quality>/MODEL_CARD` first; NC = no.
- Override for one run: `PIPER_MODEL=/path/voice.onnx npm run voice`.

## Characters = one voice, different filter chains (in `announcer.json`)

| Character | Idea | Key filters |
|---|---|---|
| announcer | punchy arena host | slight pitch down, faster, compressor, short echo |
| quake | huge, rumbling | `asetrate ×0.66`, long double echo |
| snare | sneering gremlin | `asetrate ×0.74`, `acrusher` bit-crush |
| gem | tiny sprite | `asetrate ×1.32`, short sparkle echo |
| light | calm, holy | slight up, three-tap long reverb |
| stack | ominous breath | `×0.78`, `tremolo`, `lowpass` |
| word | clean teacher voice | compressor only (learners must hear it clearly) |

`asetrate` changes pitch AND speed; `atempo` corrects speed. Keep word pronunciation unfiltered apart from level.

## Adding lines

Add `{ id, character, text }`. Ids ending `-N` form random pools (`linesWithPrefix("snare-")`). The callout shows `text`
exactly, so keep lines under ~6 words. Run `npm run voice`, then play the event.

## Live TTS (optional, server-side only)

Groq hosts `canopylabs/orpheus-v1-english` (`POST https://api.groq.com/openai/v1/audio/speech`, voices e.g. `troy`).
On this key it returns `model_terms_required` until the org admin accepts the terms at
`console.groq.com/playground?model=canopylabs%2Forpheus-v1-english`. Use it for the coach's spoken briefing through an
`app/api/*` route with `GROQ_API_KEY`, falling back silently. ElevenLabs (`/api/elevenlabs/speak`) is the paid alternative.
Never call either from client code with a key.

## Adventure additions (2026-12-05)

- Cast names: light = **Lumen**, snare = **Snag**, gem = **Glint**, quake = **Rumble**, stack = **The Gloom** (`characters.*.name`).
- `letters` map in `data/announcer.json` → `public/audio/letters/<a-z>.mp3` (Lumen). Every word also gets `words/<id>-slow.mp3`
  (`--length-scale 1.6`) for "close" attempts.
- **Hero voices:** `npm run voice:el` (dry run: character count) → `-- --yes` renders missing clips to `public/audio/voice-el/`
  with ElevenLabs premade voices (paid Starter key in `.env.local` only; ≤ 6,000 chars per cycle; never the free key in `~/.env`).
  `use-announcer.ts` prefers a clip listed in `voice-el/manifest.json`, else Piper. Add a line → run both scripts.
- Lip-flap reads the real clip amplitude, so keep clips trimmed (leading silence removed) or mouths open late.
