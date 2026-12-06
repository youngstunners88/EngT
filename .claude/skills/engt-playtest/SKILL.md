---
name: engt-playtest
description: Verify EngT changes the way a player experiences them - start the dev server, play scripted sessions in the browser pane at desktop and phone sizes, prove no scrolling, capture callouts, voice clips and music, run hazard-rule assertions, and screenshot the result. Use before telling the user any EngT gameplay, UI, audio or layout change is done.
---

# EngT playtest

"It compiles" is not done. Done = a player at **1024×768** and **375×667** sees it fit, hears it, and the event fires.

## 1. Gates

```bash
npx tsc --noEmit          # 0 errors
npm run build             # stop the dev server first: both use .next/
```

## 2. Rule assertions (pure engine)

Node 26 runs TS directly: write a scratch file that imports `lib/engine/hazards.ts` by absolute path and asserts
`findWordOnBoard`, `removeCellsWithGravity`, `pickStrikeCells`, `riseJunkRow`, `stackHeight`, `decoratePiece`, `landingRow`:

```bash
node --experimental-strip-types --no-warnings <scratchpad>/hz.test.ts
```

(Move these into Vitest when Phase 0 lands.)

## 3. Play it (browser pane)

`preview_start { name: "engt-dev" }`, then in `javascript_tool`:
- Menu → briefing → game: click the button whose text matches `/Start Learning/`, then `/Begin session/`.
- Desktop input: `window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))` (arrows, letters, Escape).
- Phone input: buttons by `aria-label` (`Move left`, `Hard drop`, ...) with `pointerdown` + `pointerup`.
- **Fit check:** `document.documentElement.scrollHeight === innerHeight` and `scrollWidth === innerWidth`.
- **Callouts:** a `MutationObserver` collecting `.fx-callout` text.
- **Voice:** wrap `HTMLMediaElement.prototype.play` and log `src` → expect `/audio/voice/*.mp3` and `/audio/words/*.mp3`.
- **Danger / redemption:** hard-drop until `.fx-danger` exists, then type the target word
  (`.tracking-\[0\.12em\]` text) → expect a `Redemption` callout and `.fx-beam`.
- `resize_window` to `{ width: 375, height: 667 }`, reload, repeat; reset to `desktop` when done.

## 4. Proof

Screenshot both sizes mid-action (callout or danger visible). Report what you could **not** verify (e.g. the audio's sound
quality itself; you can measure loudness with ffmpeg `volumedetect`, not taste). Add a build-log entry.
