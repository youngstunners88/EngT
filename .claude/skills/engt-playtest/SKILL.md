---
name: engt-playtest
description: Verify EngT changes the way a player experiences them - start the dev server, play scripted sessions in the browser pane at desktop and phone sizes, prove no scrolling, capture callouts, voice clips and music, run hazard-rule assertions, and screenshot the result. Use before telling the user any EngT gameplay, UI, audio or layout change is done.
---

# EngT playtest

"It compiles" is not done. Done = a player at **1024×768** and **375×667** sees it fit, hears it, and the event fires.

## 1. Gates

```bash
npm run check             # tsc --noEmit (0 errors) + vitest run
npm run build             # stop the dev server first: both use .next/ (type errors fail the build)
```

## 2. Rule assertions (pure engine)

Vitest covers the engine (`lib/engine/core.test.ts`, `hazards.test.ts`: rotation and kicks, 7-bag, hold, lock delay,
scoring, fuse, boss, jackpot, perfect clear, burst/strike rules), the learner model (`lib/mastery.test.ts`: grading,
scheduling, selection, scaffolds, migration, vocabulary checks) and the API input checks (`app/api/routes.test.ts`).
Add a case there for any new rule; seed randomness with the `seeded()` helper.

## 3. Play it (browser pane)

`preview_start { name: "engt-dev" }`, then in `javascript_tool` (no browser pane, e.g. in a cloud session? Drive the
pre-installed Playwright Chromium against `npm run dev -- -p 3123` or `npm run start -- -p 3123` with the same steps):
- Menu → briefing → game: click the button whose text matches `/Start Learning/`, then `/Begin session/`.
- Desktop input: `window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))` (arrows, letters, Escape).
- Phone input: buttons by `aria-label` (`Move left`, `Hard drop`, ...) with `pointerdown` + `pointerup`.
- **Fit check:** `document.documentElement.scrollHeight === innerHeight` and `scrollWidth === innerWidth`.
- **Callouts:** a `MutationObserver` collecting `.fx-callout` text.
- **Voice:** wrap `HTMLMediaElement.prototype.play` and log `src` → expect `/audio/voice/*.mp3` and `/audio/words/*.mp3`.
- **Danger / redemption:** hard-drop until `.fx-danger` exists, then type the target word
  (`.target-letters` text; a fresh profile shows every letter) → expect a `Redemption` callout and `.fx-beam`.
- **Fuse:** spread ~15 hard drops across the columns → expect a `Missed: WORD` callout and a `word_missed` event with
  `reason: "timeout"`.
- **Report:** after game over the report card shows (`Play again`); click it and expect `.fx-gameover` to be gone.
- **Returning player / review:** seed `localStorage["english-tetris.learner.v1"]` with due words (`nextDueAt` in the past)
  → the menu shows `Review N words`; in the run, recall words show `·` blanks and `Reveal the next letter` reveals one.
- **Learning record:** `recentEvents` (the profile's event list) has one `word_shown` per target and one
  `word_completed` / `word_missed` per resolved word, each with `quality` and `scaffold`.
- `resize_window` to `{ width: 375, height: 667 }`, reload, repeat; reset to `desktop` when done.

## 4. Proof

Screenshot both sizes mid-action (callout or danger visible). Report what you could **not** verify (e.g. the audio's sound
quality itself; you can measure loudness with ffmpeg `volumedetect`, not taste). Add a build-log entry.
