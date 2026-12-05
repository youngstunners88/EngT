---
name: engt-art-pipeline
description: Produce EngT visual assets with the machine's creative tools - ComfyUI (SD 1.5, low VRAM) backgrounds and key art, Blender letter tiles and logo renders, ImageMagick/libvips atlases, icons and WebP compression, anime.js motion ideas ported to CSS. Use when EngT needs art, backgrounds, a logo, icons, tile textures, a sprite atlas, or visual polish beyond CSS.
---

# EngT art pipeline

Hub tools **make files**; the game **reads files from `public/`**. App code never imports from `~/creative-hub` or `~/ComfyUI`.
Full tool lanes and size budgets: `claude-pack/creative-tools/CONTEXT.md`.

## Machine limits (plan around them)

7 GB RAM (often ~1 GB free with the dev server up), GeForce 920MX **2 GB VRAM**. Stop the Next dev server before heavy renders.
One job at a time, run in the background, say how long it will take.

## ComfyUI: backgrounds and key art

- Checkpoint on disk: `~/ComfyUI/models/checkpoints/v1-5-pruned-emaonly.safetensors` (SD 1.5). No LoRAs.
- Start (low VRAM):

```bash
cd ~/ComfyUI && .venv/bin/python main.py --lowvram --listen 127.0.0.1 --port 8188   # run_in_background
```

- Queue via `POST http://127.0.0.1:8188/prompt` with an API-format workflow (export one from the UI with "Save (API)").
  512×768 portrait, 20-25 steps, `euler_a`, CFG 6.5. Expect minutes per image on this GPU.
- Prompts for EngT: abstract, no text, no people, e.g. "neon arcade void, purple and amber light trails, floating glowing
  letter tiles, depth of field, cinematic". Negative: "text, watermark, people, face, logo".
- Post: `magick in.png -resize 1600x -quality 78 public/art/bg-<name>.webp` (≤ 250 KB). Use as a `bg-[url(...)]` layer under
  `EvolvingBackground` with low opacity so tiles stay readable.

## Blender: 3D letter tiles and logo

Skills: `blender-core` first, then `blender-pbr-materials`, `blender-lighting-lookdev`, `blender-rendering` (EEVEE or Cycles CPU
low samples), and `blender-asset-qa` before calling it done. Render 26 bevelled tiles at 128 px, transparent PNG, then:

```bash
magick montage public/tiles/raw/*.png -tile 13x2 -geometry +0+0 -background none public/tiles/atlas.png
vips copy public/tiles/atlas.png public/tiles/atlas.webp[Q=82]   # ≤ 200 KB
```

Board cells keep the CSS tile as fallback (`.cell-locked` in `app/globals.css`).

## Icons and logo

From one 1024 px master: `magick master.png -resize 512x512 public/icon-512.png` (and 192, 180 apple-touch, 32 favicon);
replace every `public/placeholder*`. Maskable icons need a 20% safe margin.

## Motion

`~/creative-hub/anime/motion-presets.js` (`kineticChars`, `staggerIn`, `counter`) is a **reference**: port the idea to CSS
keyframes in `app/globals.css` (as done for `fx-callout`, `fx-popup`, `fx-countdown`). Don't add anime.js without asking.

## Out of lane

Quiet Money branding, Maxwell renders, `~/creative-hub/assets/faces`, GM-GAME and mocap material belong to other projects.
