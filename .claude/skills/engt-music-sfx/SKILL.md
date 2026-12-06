---
name: engt-music-sfx
description: EngT music and sound effects - the background playlist, danger tension, ducking under the voice, synthesized WebAudio SFX, and making new SFX or loudness-normalized local music with ffmpeg. Use when music is missing, silent, too loud or quiet, should react to gameplay, when adding a music track, or when adding or improving a sound effect in EngT.
---

# EngT music and SFX

## Music (`hooks/use-background-music.ts`)

- Starts with the session (`useBackgroundMusic(0.35, { autoPlay: true })` in `hooks/use-game-session.ts`). The "Begin session"
  click is the user gesture browsers require; if autoplay is still blocked it logs `Music autoplay blocked` and the ♪ button works.
- `setTense(true)` in danger: `playbackRate 1.08` with `preservesPitch = false` (faster + higher = panic).
- `setDucked(true)` while the announcer talks (volume × 0.35). Wired through `useAnnouncer(music.setDucked)`.
- Tracks: the owner's own 8 songs in `public/audio/music/track-0..7.mp3` (−16 LUFS, 128 kbps; recorded in `LICENCES.md`).
  `MUSIC_TRACKS` is generated from the count. To add one:

```bash
ffmpeg -i new.mp3 -map_metadata -1 -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 44100 -ac 2 -b:a 128k public/audio/music/track-8.mp3
```

  then change `length: 8` to 9. Keep each ≤ 3.5 MB. Any track that isn't the owner's needs a licence row first.
- Better tension (next step): two stems per track (calm / intense) cross-faded by `gameState.danger` and combo, via WebAudio
  `MediaElementAudioSourceNode` (needs same-origin files, so local tracks first).

## SFX (`hooks/use-audio.ts`, all synthesized, zero files)

| Method | Used for |
|---|---|
| `playCrash(intensity)` | hard drop impact, line clears (noise burst + sub thump) |
| `playSnare()` | snare springs (descending saw + rumble) |
| `playGem()` | gems, snare defused |
| `playBurst(intensity)` | word burst, letter strike, combo |
| `playRedemption()` | the light (two major chords + shimmer) |
| `playHeartbeat()` | every 900 ms while in danger (`use-game-fx.ts`) |

Add a sound: write it with `playTone` / `playChord` / `playNoise`, add it to the `AudioFunctions` interface, call it from the
event switch in `use-game-fx.ts` inside `sfx(() => ...)` so the mute button works.

## Sample-based SFX (when synthesis isn't enough)

- Generate with Earshot (skill `ep2-earshot-sfx`, MIT, CPU) or record, then:
  `ffmpeg -i in.wav -af "silenceremove=start_periods=1:start_threshold=-50dB,loudnorm=I=-14:TP=-1" -ac 1 -b:a 96k public/audio/sfx/<name>.mp3`
- Budget: ≤ 40 KB per SFX, ≤ 400 KB total. Preload them like `use-announcer.ts` does.
- `~/creative-hub/sfx/` is empty today: put reusable sources there, ship only the encoded copy in `public/`.

## Mix targets

Music −16 LUFS at volume 0.35, voice −15 LUFS (loudest thing), SFX peaks below the voice. If players can't hear words, lower SFX
first, never the word clips.
