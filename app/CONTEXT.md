# app/ — single job

Next.js App Router entry: the page that switches screens, the root layout, global CSS, and the server API routes.

- `page.tsx` — the **screen router**: `menu → briefing → game`. Owns the one `useLearner()` instance and passes it down. Picks the mobile or desktop shell (UA or width ≤ 768px). No game or learning logic here.
- `layout.tsx` — fonts, metadata, analytics (production only). The font `<style>` uses `dangerouslySetInnerHTML` to avoid a hydration mismatch; keep it that way.
- `globals.css` — Tailwind layers and the shared `glass` / animation utility classes.
- `api/` — server-only boundary. See `api/CONTEXT.md`.
