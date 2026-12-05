# EngT

English-learning Tetris built to become a Layer 3 adaptive learning game.

## Mission

Keep the current game feel:
- polished visuals
- responsive controls
- mobile support
- sound and voice
- satisfying word-completion feedback

Then evolve it into a system that learns from the player:
- track mistakes
- track speed
- track hint usage
- track mastery per word
- review weak items more often
- adapt challenge in real time

## Core rule

Do not turn the game into a dashboard or spreadsheet.
Do not make the player wait on an AI call for core gameplay.

The playable loop must stay fast, local, and reliable.

## Current codebase facts

The code map and the five-layer separation of concerns live in one place: `../CLAUDE.md` (EngT root router).
Per-folder jobs live in each folder's `CONTEXT.md`. This pack holds product intent, not the code map.

## Non-negotiable security rules

- Never hard-code secrets in client code.
- Never expose API keys in the browser.
- Keep external API use optional and failure-tolerant.
- If an API is down, the game still works.

## Routing

Before editing anything, read the matching CONTEXT.md:

- Planning and product direction: `planning/CONTEXT.md`
- Game loop and UX: `gameplay/CONTEXT.md`
- Vocabulary and learning: `curriculum/CONTEXT.md`
- Telemetry and adaptation: `ai-learning-engine/CONTEXT.md`
- Code structure and implementation: `../CLAUDE.md` §2–3, then the folder's own `CONTEXT.md`
- Creative-hub tools and assets: `creative-tools/CONTEXT.md`
- Testing and release process: `docs/CONTEXT.md`
- Claude behavior rules for special tasks: `skills/*.md`

## Build priority

1. Preserve the current experience. ✅
2. Add persistence and telemetry. ✅ (localStorage + event log, wired 2026-12-05)
3. Build the mastery model. ✅ (`lib/mastery.ts`)
4. Add spaced repetition. ✅ (SM-2-lite review dates)
5. Make target word selection adaptive. ✅ (`useAdaptiveWordPicker`)
6. Only then expand into richer AI-assisted tooling. ← next (see `planning/layer3-roadmap.md` Phase 3–4)
