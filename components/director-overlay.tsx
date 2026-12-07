"use client"

/**
 * Debug overlay (E4): why this word, what the director changed, and the live knobs. Off by default; shown when the
 * URL has `?director` (playtests, teacher demos). Read-only: it never changes the game.
 */
import { useEffect, useState } from "react"
import type { GameSession } from "@/hooks/use-game-session"

export function DirectorOverlay({ g }: { g: GameSession }) {
  const [on, setOn] = useState(false)
  useEffect(() => setOn(new URLSearchParams(window.location.search).has("director")), [])
  if (!on) return null
  const snap = g.director.snapshot()
  const t = snap.tune
  const reasons = g.about?.reasons ?? []
  return (
    <aside
      data-director-overlay
      aria-label="Director reasons"
      className="pointer-events-none absolute left-2 bottom-2 z-40 max-w-[min(22rem,calc(100vw-1rem))] rounded-xl bg-slate-950/85 border border-indigo-300/30 px-3 py-2 text-[11px] leading-snug text-indigo-50 shadow-xl"
    >
      <div className="font-semibold text-indigo-200 mb-1">Director{g.about?.drill ? ` · drill ${g.about.drill.pattern}` : ""}</div>
      {reasons.map((r) => (
        <p key={r.text}>{r.text}</p>
      ))}
      <p className="mt-1 text-indigo-200/80 tabular-nums">
        fuse {t.fuseDelta >= 0 ? "+" : ""}
        {t.fuseDelta} · words {t.tierShift < 0 ? "easier" : t.tierShift > 0 ? "harder" : "own tier"} · snares ×{t.snareMult} · gravity ×{t.gravityScale} · tone {g.director.style.tone} · hints {g.director.style.hints}
      </p>
    </aside>
  )
}
