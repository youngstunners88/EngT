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

## 4. Shut it down (mandatory, every time)

The owner found several EngT games playing music in the background on 2026-12-05 because test tabs and dev servers were
left running. Before you end ANY turn in which you opened the game:

1. `tabs_context`, then `tabs_close` every tab you opened (closing the last one closes the pane). Music comes from open
   game tabs, so no game tab may stay open.
2. **Stop every server you started** (`preview_list` → `preview_stop`, or the background task). Leave none running:
   in a cloud session a server can't be reached from the owner's computer. End the report with the commands to play the
   branch locally: `git fetch origin <branch> && git checkout <branch> && npm install && npm run dev`, then
   `http://localhost:3000/` (add `?director` for the reasons overlay, `/progress` for the Progress screen).
3. Confirm: `ps -eo pid,args | grep -E "next dev|next-server" | grep -v grep` shows no server you started, and
   `wpctl status` shows no un-paused EngT/Chromium stream.
4. One dev server at a time. Reuse the running one (`preview_start` reuses by name) instead of starting another port.
   **Never start a second `next dev` on the same `.next/`** (2026-12-09: `preview_start engt-dev` fell back to :3124 while the
   owner's :3123 was up; both wrote `.next/` and :3123 started serving 404s). If you need your own server, use
   `engt-claude` (`NEXT_DIST_DIR=.next-claude`, :3125). Gate builds: `NEXT_DIST_DIR=.next-gate npx next build`.
5. When handing work to another session, tell it to do the same.

The game itself also guards this: `hooks/use-game-session.ts` pauses the game (music and voice follow) whenever the tab is
hidden, and music never autoplays in a hidden tab. Don't remove that.

## 4b. The static (itch) build

`npm run build:itch`, then `preview_start { name: "itch-preview" }` → `http://localhost:4173/html/123456/index.html`
(serves `out-itch` under a deep path; 403 for folder URLs like itch). Same flow at both sizes; `preview_logs` must show no
404 / 403 from the game. Skill `engt-itch-release`.

## 5. Proof

Screenshot both sizes mid-action (callout or danger visible). Report what you could **not** verify (e.g. the audio's sound
quality itself; you can measure loudness with ffmpeg `volumedetect`, not taste). Add a build-log entry.
