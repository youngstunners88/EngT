# English Learning Tetris (EngT)

> Learn English vocabulary with falling letter blocks. Every piece carries letters of a target word: spell it on the
> board to **burst** it, or type it to **strike** its letters away — before the fuse runs out or the stack buries you.
> An SM-2 learner model decides which word comes next, how much of it you see, and when it comes back.

[![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)](https://reactjs.org)
[![Next.js](https://img.shields.io/badge/Next.js-000000?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Tailwind](https://img.shields.io/badge/Tailwind-06B6D4?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)

---

## Features

### The game
- Modern block-stacking rules: rotation with wall kicks, 7-bag randomiser, hold, a 3-piece preview, lock delay, ghost piece.
- **Word Burst**: spell the target left→right or top→bottom on the board. **Letter Strike**: type it.
- **Word fuse**: each word lasts 10 + its length pieces. Miss it and it comes back sooner.
- A living board: gems (two at once = jackpot), snares that raise the floor, danger at height 14, and **redemption** —
  finish a word in danger and the light wipes the floor. Every 5 levels a **boss word** brings snare rain until spelled.
- Combos, streaks, perfect clears, hit-stop, shakes, particles, a voiced announcer and characters, and music that
  tenses up in danger.

### The learning
- **150 words** in three levels (Beginner 3–4 letters, Intermediate 5–6, Advanced 6–9), each with a definition,
  an example sentence and a recorded pronunciation.
- **Graded attempts (SM-2)**: how you finished a word — burst or strike, hints, typos, listening, speed — sets when it
  comes back.
- **Recall scaffolding**: new words show every letter; as you learn them, letters disappear until you spell from the
  definition alone. Hints reveal a letter (and cost a little score); three wrong guesses reveal it for you.
- **Review runs**: the words that are due or giving you trouble, from every level, at an easy pace.
- **Word collection**: every word with its status, mastery and next review; tap one to hear it.
- **Run report**: what happened to each word this run and how its mastery moved; best scores and a day streak.
- **Coach briefing** before each session (optional AI; a rules-based briefing works offline).

Progress is saved in the browser (`localStorage`); old saves are migrated, never reset.

---

## Quick start

```bash
npm install          # React 18 is pinned on purpose: Next 14 requires it
npm run dev          # http://localhost:3000
```

No environment variables are needed to play. `.env.example` lists the optional ones:

| Variable | Used by | Without it |
|---|---|---|
| `GROQ_API_KEY` (+ optional `GROQ_MODEL`) | Coach briefing | Falls through to the next provider |
| `AI_GATEWAY_API_KEY` | Coach briefing (Vercel AI Gateway) | Rules-based briefing ("Offline mode") |
| `ELEVENLABS_API_KEY` (+ optional `ELEVENLABS_VOICE_IDS`) | Live TTS route (not used in play) | Browser speech |

Keys are read only on the server (`app/api/*`); every route has a fallback, and play never waits on the network.

### Checks

```bash
npm run typecheck    # TypeScript, 0 errors (the build also fails on type errors)
npm test             # Vitest: engine rules, learner model, save migration, API input checks
npm run check        # both
npm run build
npm run voice        # re-render announcer + word clips (Piper, offline) after editing data/announcer.json or words
```

---

## Controls

| Keyboard | Phone | Action |
|---|---|---|
| `←` `→` (hold to repeat) | ← → buttons, swipe | Move |
| `↑` | Rotate button, tap the board | Rotate |
| `↓` (hold to repeat) | ↓ button, swipe down | Soft drop |
| `Space` | ⤓ button, fast swipe down | Hard drop |
| `Shift` | Hold button | Hold the piece |
| `A`–`Z` | Tap the word, then type | Type the target word |
| `Enter` | 🔊 button | Hear the word (restart after game over) |
| `/` | 💡 button | Reveal the next hidden letter |
| `Esc` | ⏸ button | Pause / resume (also pauses when you leave the tab) |

Letters are reserved for typing, so no letter is ever a hotkey.

---

## How it is built

Five layers; dependencies point down only (details and the task router: [`CLAUDE.md`](./CLAUDE.md)).

| Layer | Lives in |
|---|---|
| Screens | `app/page.tsx`, `components/*` (desktop and phone shells share one session hook) |
| Bridge | `hooks/use-learning-session.ts` (game events → graded learner events) |
| Learner model | `lib/mastery.ts`, `lib/scaffold.ts`, `lib/learner-store.ts`, `hooks/use-learner.ts` |
| Game engine | `lib/engine/*` (pure, tested), `hooks/use-game-state.ts` |
| Content | `data/words.ts`, `data/announcer.json`, `public/audio/*` |

Tech: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS + shadcn/ui, Vitest, WebAudio SFX, Piper voice clips.

---

## Licences

Voice clips: Piper `en_GB-alba-medium` (CC BY 4.0). Music: the project owner's own tracks. Details in
[`LICENCES.md`](./LICENCES.md).

MIT © 2026 English Learning Tetris
