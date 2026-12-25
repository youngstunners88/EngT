"use client"

/** How reliably the learner says each sound (lib/progress.ts radar). Single series, so no legend: the title names it. */
import type { RadarPoint } from "@/lib/progress"

export function SoundRadar({ points }: { points: RadarPoint[] }) {
  const W = 260
  const H = 220
  const cx = W / 2
  const cy = H / 2 + 4
  const R = 74
  if (points.length === 0)
    return <p className="text-sm text-white/60 p-4">Say more words out loud (hold Enter or the mic): your sound map fills in as the game hears you.</p>
  // Too few sounds for a radar: a plain bar per sound (4px rounded end), labelled.
  if (points.length < 3)
    return (
      <ul className="w-full space-y-3 px-2" aria-label="Sound map">
        {points.map((p) => (
          <li key={p.phoneme}>
            <div className="flex justify-between text-xs mb-1">
              <span className={p.accuracy < 0.6 ? "text-amber-200 font-semibold" : "text-white/80"}>{p.label}</span>
              <span className="text-white/55 tabular-nums">{Math.round(p.accuracy * 100)}% of {p.attempts}</span>
            </div>
            <div className="h-2.5 rounded-r bg-white/10">
              <div className="h-full rounded-r bg-[#3987e5]" style={{ width: `${Math.max(2, p.accuracy * 100)}%` }} />
            </div>
          </li>
        ))}
        <li className="text-xs text-white/50">More sounds appear as the game hears you.</li>
      </ul>
    )
  const n = points.length
  const at = (i: number, r: number) => [cx + Math.sin((i / n) * 2 * Math.PI) * r, cy - Math.cos((i / n) * 2 * Math.PI) * r] as const
  const poly = points.map((p, i) => at(i, Math.max(0.04, p.accuracy) * R).join(",")).join(" ")
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label={`Sound map: ${points.map((p) => `${p.label} ${Math.round(p.accuracy * 100)}%`).join(", ")}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={points.map((_, i) => at(i, f * R).join(",")).join(" ")} fill="none" stroke="white" strokeOpacity={f === 1 ? 0.18 : 0.08} />
      ))}
      {points.map((_, i) => {
        const [x, y] = at(i, R)
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="white" strokeOpacity="0.08" />
      })}
      <polygon points={poly} fill="#3987e5" fillOpacity="0.28" stroke="#3987e5" strokeWidth="2" strokeLinejoin="round" />
      {points.map((p, i) => {
        const [x, y] = at(i, Math.max(0.04, p.accuracy) * R)
        const [lx, ly] = at(i, R + 20)
        const weak = p.accuracy < 0.6
        return (
          <g key={p.phoneme}>
            <circle cx={x} cy={y} r="4" fill="#3987e5" stroke="#0f172a" strokeWidth="2">
              <title>{`${p.label}: said right ${Math.round(p.accuracy * 100)}% of ${p.attempts} tries`}</title>
            </circle>
            <text x={lx} y={ly - 2} textAnchor="middle" className={weak ? "fill-amber-200" : "fill-white/80"} style={{ font: `${weak ? 700 : 600} 11px system-ui` }}>
              {p.label}
            </text>
            <text x={lx} y={ly + 10} textAnchor="middle" className="fill-white/65" style={{ font: "10px system-ui" }}>
              {Math.round(p.accuracy * 100)}%
            </text>
          </g>
        )
      })}
    </svg>
  )
}
