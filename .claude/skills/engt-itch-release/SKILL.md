---
name: engt-itch-release
description: Ship EngT to itch.io as a static HTML5 game with no server - build out-itch with npm run build:itch, test it under a deep sub-path (itch's CDN folder, 403 on folder URLs), capture the page media (screenshots, GIF, trailer), push with butler (the owner logs in), and check the draft page before the owner makes it public. Use for any itch.io release, re-upload, page copy, page media, or "it 404s on itch" problem.
---

# EngT itch.io release

Workspace: `distribution/itch/` (its `CONTEXT.md` holds the platform rules, page copy, settings and checklist — read it).

## 1. Build

```bash
npm run build:itch     # staging copy without app/api → next export (ITCH=1, NEXT_PUBLIC_STATIC=1) → relative paths
```
- Fails loudly if Next's webpack public-path pattern changes (`scripts/build-itch.mjs` step 3): update the regex there.
- Client code must never use a root-absolute `public/` URL: use `asset()`; page links use `pageHref()` / `NavLink`.
- Every client `fetch("/api/…")` must check `IS_STATIC` and use its local fallback (coach → `lib/coach-fallback.ts`, speech →
  on-device, TTS → clips, word lists → typed + `validateWords(…, null)`, telemetry → off). `grep -rn '"/api' hooks components lib`.
- No analytics in the static build (`app/layout.tsx`).

## 2. Test under a sub-path (before every upload)

`preview_start { name: "itch-preview" }` → `http://localhost:4173/html/123456/index.html` (`?mic` for the mic panel).
Play menu → briefing ("offline mode" coach) → game → game over → restart → Your progress (`…/progress/index.html`) → Menu,
at 1024×768 and 375×667. `preview_logs` must show no 404 / 403 from the game (the browser's own `/favicon.ico` probe at
the domain root is not ours). The `?mic` panel's engines must read `on-device` only. Stop the server afterwards.

## 3. Media

Needs a running dev server (dev-only `window.__engtBoard` stages a diagonal burst and a bonus word):
`node scripts/itch/capture.mjs http://localhost:<port>` then `bash scripts/itch/trailer.sh`. Check the shots by eye; the
burst lands ~1.5 s after its mark in `raw/desktop.marks.json`.

## 4. Upload (owner's account — never handle the password or API key)

- butler is itch's official CLI (MIT): download only from `https://broth.itch.zone/butler/linux-amd64/LATEST/archive/default`
  (itch docs), after asking the owner. The owner runs `butler login` themselves.
- `butler push out-itch youngstunners88/english-tetris:html5 --userversion <x.y.z>`; then on itch: kind **HTML**, tag the upload
  "Playable in browser". Or upload `dist-itch/engt-itch.zip` in the web UI.
- Keep the page **Draft**. Test the mic inside itch's iframe; if blocked, the in-game "Open in its own window" link is the
  fallback. Public **only** on the owner's explicit word.
