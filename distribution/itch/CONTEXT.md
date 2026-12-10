# distribution/itch/ — single job

Project: **https://youngstunners88.itch.io/english-tetris** (butler target `youngstunners88/english-tetris:html5`; edit page
`https://itch.io/game/edit/5569874`). Page settings below were filled in 2026-12-10, plus the AI disclosure (graphics, sound,
text, code: Suno, ElevenLabs/Piper, Stable Diffusion, Claude) and **comments off**. Status: **Draft**.

Everything needed to put EngT on **itch.io** as a free HTML5 game that runs with **no server**: platform rules, the page
copy, the page settings, the media, and the release checklist. Skill: `engt-itch-release` (`.claude/skills/`).

**Layer (owner's coach, `claude-pack/planning/coach-lessons.md`):** the falling-block word game is the *book layer*; give it
away to bring players and teachers in. The value we keep building is the layer above: the game that learns each child
(director, drills, coach memory, discovered vocabulary) and the grown-up tools. The page sells *that*.

## Platform rules (checked 2026-12-09 on itch.io/docs/creators/html5 — re-check before each release)

- Upload: a ZIP with `index.html` at its root. Limits: **≤ 1,000 files**, **≤ 500 MB extracted**, **≤ 200 MB per file**,
  path ≤ 240 chars, case-sensitive names. (Ours: ~502 files, ~86 MB, largest 41 MB — the speech model.)
- Served in an **iframe from a sub-folder of itch's HTML CDN**: root-absolute URLs (`/…`) break, and a URL that names a folder
  (ends in `/`) answers **403**. So: every asset goes through `asset()` (`lib/static-build.ts`), page links name
  `…/index.html` (`pageHref`), and the build rewrites Next's `/_next/` paths (`scripts/build-itch.mjs`).
- Microphone: itch's embed iframe (`html-classic.itch.zone`) carries `allow="… microphone …"` (seen on our draft,
  2026-12-10), so the browser asks the player as normal. Still **test a real mic in the draft**. If a browser blocks it, the game already shows
  "Open the game in its own window to use your voice" with a link (`lib/talk-gesture.ts` `micAdvice`, framed case). Typing
  always works.
- itch gzips html/js/css/wasm automatically. External resources must be HTTPS (we have none).
- Storage: progress is in this browser's localStorage + IndexedDB *inside the itch frame*; some browsers partition or clear
  third-party storage. Keep the Progress screen's export / import buttons, and say so on the page.

## Build and test

```bash
npm run build:itch                       # → out-itch/ + dist-itch/engt-itch.zip (prints files / size vs the limits)
```
Local itch-like test (403 on folders, game under a deep path): Claude Browser preview **`itch-preview`** (`.claude/launch.json`,
`.stt-eval/serve_itch.py`, serves `out-itch` at `http://localhost:4173/html/123456/index.html`). Play menu → briefing → game →
game over → restart → Progress at **1024×768 and 375×667**; the server log must show no 404 / 403 from the game.

Media: `node scripts/itch/capture.mjs http://localhost:<dev port>` (needs a dev server: it stages moments with the dev-only
`window.__engtBoard`), then `bash scripts/itch/trailer.sh`. Output in `assets/` (raw recordings are git-ignored).

## Page settings to set (owner publishes)

| Setting | Value |
|---|---|
| Kind of project | **HTML** (upload `dist-itch/engt-itch.zip`, tick "This file will be played in the browser") |
| Embed | Embed in page, **1024 × 768**; **Mobile friendly** on (phones get fullscreen launch); **Fullscreen button** on; Click to play on (it is the gesture that lets music start) |
| Classification | Games · Genre **Educational** (secondary: Puzzle) |
| Tags | `educational`, `english`, `vocabulary`, `word-game`, `spelling`, `esl`, `kids`, `speech-recognition`, `falling-blocks`, `singleplayer` |
| Pricing | **Free, pay what you want** — "No payments" off, suggested $0 (owner chose 2026-12-09) |
| Visibility | **Draft / Restricted** until the owner says public |
| Age / audience | Made for learners of English, children (about 6+) and adults; no chat, no accounts, no ads |
| Cover / media | `assets/cover-630x500.png`; screenshots `assets/shot-*.png`; GIF `assets/gif-diagonal-burst-and-bonus-word.gif`; trailer `assets/trailer-25s.mp4` (upload to YouTube/Vimeo for the page's video field, or add as a screenshot-row video) |

## Page copy

**Short description (≤ 140 chars):** Say it, spell it, find every word. A falling-block English word game that learns each player.

**Description:**

> **English Blox — Speak to Survive** is a falling-block word game for learners of English, from children to adults.
>
> Lumen spells a word letter by letter. Then you defeat it three ways:
> - **Say it!** Tap the mic and say the word — the strongest move. (Optional: no mic? Type it.)
> - **Type it** to strike its letters from the board.
> - **Spell it on the board** with the falling letters — forwards, backwards, up, down or **diagonally** ("Sharp Eyes!").
>
> Build other real words on your own and they score too: **bonus words**. The game remembers every word you discover.
>
> **It learns you.** Words you miss come back at the right moment. If you keep saying "sink" for "think", Lumen slips in a
> short sound drill. If it's too easy, it gives you a challenge instead of more pressure. Before each session the coach tells
> you what it noticed last time.
>
> **For parents and teachers:** the Progress screen shows the words a player owns, their sound map and a printable weekly
> report. You can type in your own spelling list (each word is checked; nothing is made up).
>
> **Privacy — made for children:**
> - No accounts, no ads, no tracking, no chat.
> - Progress is saved **in this browser only** (export / import it from the Progress screen; clearing browser data erases it).
> - **Voice:** speech is recognised **on your device** (a one-time ~41 MB download the first time you allow the mic). No audio
>   leaves your device. Only if your browser can't run the on-device recogniser does the game fall back to the browser's own
>   speech service (Chrome / Edge / Safari), which sends the audio of that one word to Google or Apple. Typing always works.
> - The microphone is only on while you are saying the word.
>
> **Controls:** ← → move · ↑ rotate · ↓ soft drop · Space hard drop · Enter (tap or hold) or the mic button = Say it · type
> letters to strike · Esc pause. On phones: on-screen pad and mic.
>
> **Credits:** game, music and characters by the creator. Voices: Piper "en_GB-alba" (University of Edinburgh dataset, CC BY
> 4.0) and ElevenLabs. Word list: SCOWL © 2000–2018 Kevin Atkinson. On-device speech: Vosk (Alpha Cephei, Apache-2.0). Word
> illustrations made with Stable Diffusion 1.5 (CreativeML OpenRAIL-M). Full list: `LICENCES.md` in the source.

## Release checklist

1. `npm run typecheck`, `npm test`, `npm run sim` green; `npm run build` passes.
2. `npm run build:itch`; the printed counts are under the limits.
3. Sub-path test in `itch-preview` at both sizes (flow above), mic chain via `?mic` (on-device engine only), no 404 / 403.
4. Owner: `butler login` (owner types it; Claude never sees the key), then
   `butler push out-itch youngstunners88/english-tetris:html5` — or upload `dist-itch/engt-itch.zip` in the web UI.
5. Edit game: kind HTML, tag the upload "Playable in browser", settings from the table, media, copy. **Keep it Draft.**
6. Open the draft: game, mic (or the "own window" fallback), both sizes, Progress, music. Show the owner.
7. **Public only on the owner's word.**
