# Creative tools — single job

Decide **which `~/creative-hub` tool makes which EngT asset**, and how that asset gets into the game safely.
The hub manifest (versions, real paths, do-not-break rules) is `~/creative-hub/AGENTS.md`. This file covers only what EngT needs.

## The contract

```
~/creative-hub tool  ──produces──▶  working files (scratchpad / ~/renders, never committed)
                                        │ optimise (vips / magick / ffmpeg)
                                        ▼
                         EngT/public/<kind>/<name>.<ext>  ──referenced by path──▶  components / hooks
```

1. **One way in:** assets enter the game only as files under `public/` (`public/audio/`, `public/art/`, `public/icons/`, …).
2. **No imports from the hub.** Next.js cannot bundle files outside the project, and a deploy would not have them.
3. **Hub JS is reference, not dependency.** `three`, `animejs`, `konva` are installed in the hub, not in EngT. Port the idea to CSS/canvas, or ask before adding a dependency.
4. **Budgets:** images ≤ 200 KB (WebP/AVIF), SFX ≤ 50 KB, music loops ≤ 1.5 MB (Opus/MP3 128k). The game must stay quick on a phone.
5. **Licence check before using any generated or downloaded asset.** EngT may ship publicly.

## Lanes — need → tool

| Game need | Hub tool | How | Lands in |
|---|---|---|---|
| App icons, favicon, apple-touch, social preview image | ImageMagick `~/creative-hub/apps/magick`, libvips `apps/vips` | Render from one SVG master: `magick icon.svg -resize 180x180 apple-icon.png`; `vips copy in.png out.webp[Q=80]` | `public/` (replaces the v0 `placeholder*` files) |
| Title logo or 3D letter-block renders (hero art, menu) | Blender 5.2 `apps/blender` (+ live `blender` MCP) | Skills `blender-core` → `blender-rendering` / `blender-lighting-lookdev`. Pattern reference: `~/creative-hub/blender/logo-reveal.py` (Quiet Money gold; re-theme it, don't reuse the brand) | `public/art/` as WebP |
| Background illustrations, word-card art | ComfyUI `~/creative-hub/bridges/comfyui` (has its own AGENTS.md) | Generate → curate → `vips` to WebP. Never real people's likenesses | `public/art/` |
| Music | ffmpeg `apps/ffmpeg` | Done 2026-12-05: the owner's 8 tracks live in `public/audio/music/track-N.mp3` (−16 LUFS, 128 kbps, 21 MB). New track: `ffmpeg -i in.mp3 -map_metadata -1 -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 44100 -ac 2 -b:a 128k public/audio/music/track-N.mp3`, then raise the count in `hooks/use-background-music.ts` | `public/audio/music/` |
| New sound effects as files | ffmpeg; Earshot via the `ep2-earshot-sfx` skill (its generation steps are general, its wiring is GM-GAME's — ignore that part) | Only if a sound can't be synthesised. Current SFX are synthesised in code by `hooks/use-audio.ts` (WebAudio), so no files exist yet | `public/audio/sfx/` |
| Word-completion "kinetic type" animation | anime.js sketches `~/creative-hub/anime/motion-presets.js` (`kineticChars`, `staggerIn`) | Re-create as CSS keyframes / Tailwind `animate-*` in `components/`. No new dependency | `app/globals.css`, `tailwind.config.ts` |
| Particle bursts (streak, level-up) | `~/creative-hub/threejs/gold-particles.js` | Reference only. The 2D canvas in `components/particle-effects.tsx` is the right weight for this game | `components/particle-effects.tsx` |
| Mastery map / word-relationship view (roadmap Phase 4) | `~/creative-hub/konva/term_map.js` | Layout reference. Build with SVG/canvas in a component | `components/` |
| Import a word list from a scanned textbook page | Tesseract `apps/tesseract` | `tesseract page.png - | …` → clean by hand → add to `data/words.ts` with new unique ids | `data/words.ts` |
| Trailer, store video, explainer | `hyperframes` skill (HTML→video), OBS `apps/obs` for gameplay capture, Kdenlive `apps/kdenlive`, ffmpeg | Capture → edit → export. Outside the app | outside `EngT/` |

## Out of lane for EngT

Godot engines, GM-GAME workspaces, mocap tools, `~/creative-hub/research/*`, `scripts/maxwell_*`, `assets/faces/` (real people),
and Quiet Money brand pieces (`papercraft/logo-fold.js`, `ffmpeg/glitch-ending.sh`). They belong to other projects.

## Check

- The file is in `public/`, within budget, and the game references it by `/path`.
- `npm run build` passes and the asset loads in the browser preview at desktop and 375px widths.
