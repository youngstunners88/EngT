"use client"

/**
 * "Words you own" as a night sky: each word the learner has met is a star, grouped by its first sound (lib/progress.ts
 * families) and joined by constellation lines. Owned words (mastery ≥ 4) are gold; learning words are dimmer.
 * The staggered reveal (scale 0.8 → 1 with a fade) is ported from the hub's konva/term_map technique, in GSAP.
 */
import { useEffect, useMemo, useRef } from "react"
import gsap from "gsap"
import { FAMILIES, type Family, type Star } from "@/lib/progress"
import { useReducedMotion } from "@/hooks/use-reduced-motion"

const CENTRES: Record<Family, [number, number]> = { pop: [0.25, 0.3], hiss: [0.73, 0.28], hum: [0.27, 0.74], open: [0.74, 0.74] }

/** Deterministic spiral placement inside a family's region (stable between visits). */
function layout(stars: Star[], w: number, h: number) {
  const byFam = new Map<Family, Star[]>()
  for (const s of stars) byFam.set(s.family, [...(byFam.get(s.family) ?? []), s])
  const out: (Star & { x: number; y: number; r: number })[] = []
  for (const [fam, list] of byFam) {
    const [cx, cy] = CENTRES[fam]
    list.forEach((s, i) => {
      const a = i * 2.39996 // golden angle
      const d = 10 + 15 * Math.sqrt(i)
      out.push({ ...s, x: cx * w + Math.cos(a) * d * (w / 320), y: cy * h + Math.sin(a) * d * (h / 260), r: s.owned ? 3.2 + s.mastery * 0.5 : 1.6 + s.mastery * 0.4 })
    })
  }
  return out
}

export function Constellation({ stars, compact = false }: { stars: Star[]; compact?: boolean }) {
  const W = 320
  const H = 260
  const placed = useMemo(() => layout(stars.slice(0, 80), W, H), [stars])
  const ref = useRef<SVGSVGElement>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!ref.current || reduced) return
    const ctx = gsap.context(() => {
      gsap.from("[data-star]", { opacity: 0, scale: 0.8, transformOrigin: "center", duration: 0.5, stagger: 0.035, ease: "back.out(2)" })
      gsap.from("[data-line]", { opacity: 0, duration: 0.8, delay: 0.3, stagger: 0.02 })
    }, ref)
    return () => ctx.revert()
  }, [placed, reduced])

  const lines: [number, number, number, number, boolean][] = []
  for (const fam of Object.keys(CENTRES) as Family[]) {
    const owned = placed.filter((s) => s.family === fam && s.owned)
    for (let i = 1; i < owned.length; i++) lines.push([owned[i - 1].x, owned[i - 1].y, owned[i].x, owned[i].y, true])
  }

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label={`Your word sky: ${stars.filter((s) => s.owned).length} words owned of ${stars.length} met`}>
      <defs>
        <radialGradient id="star-glow">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      {(Object.keys(CENTRES) as Family[]).map((fam) => (
        <text key={fam} x={CENTRES[fam][0] * W} y={CENTRES[fam][1] * H - (compact ? 40 : 52)} textAnchor="middle" className="fill-white/45" style={{ font: "700 9.5px system-ui", letterSpacing: "0.08em" }}>
          {FAMILIES[fam].label.toUpperCase()}
        </text>
      ))}
      {lines.map(([x1, y1, x2, y2], i) => (
        <line key={i} data-line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fcd34d" strokeOpacity="0.28" strokeWidth="0.8" />
      ))}
      {placed.map((s) => (
        <g key={s.id} data-star>
          <title>{`${s.word}: ${s.owned ? "owned" : `learning (${s.mastery}/5)`}`}</title>
          {s.owned && <circle cx={s.x} cy={s.y} r={s.r * 3} fill="url(#star-glow)" />}
          <circle cx={s.x} cy={s.y} r={s.r} fill={s.owned ? "#fde68a" : "#a5b4fc"} fillOpacity={s.owned ? 1 : 0.55} />
          {(s.owned || !compact) && (
            <text x={s.x + s.r + 2} y={s.y + 3} className={s.owned ? "fill-amber-100" : "fill-indigo-100/80"} style={{ font: `${s.owned ? 700 : 500} ${s.owned ? 10 : 9}px system-ui` }}>
              {s.word}
            </text>
          )}
        </g>
      ))}
      {placed.length === 0 && (
        <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-white/60" style={{ font: "13px system-ui" }}>
          Play a round: every word you meet becomes a star.
        </text>
      )}
    </svg>
  )
}
