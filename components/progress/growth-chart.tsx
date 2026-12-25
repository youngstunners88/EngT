"use client"

/** Words owned over time (cumulative), one series: a 2px line over a light area, recessive grid, last value labelled. */
import type { ProgressView } from "@/lib/progress"

export function GrowthChart({ timeline }: { timeline: ProgressView["timeline"] }) {
  const W = 300
  const H = 150
  const L = 26
  const B = H - 20
  const T = 14
  if (timeline.length < 2) return <p className="text-sm text-white/60 p-4">Come back on another day: your growth line starts with your second day of play.</p>
  const max = Math.max(4, ...timeline.map((t) => t.owned))
  const x = (i: number) => L + (i / (timeline.length - 1)) * (W - L - 34)
  const y = (v: number) => B - (v / max) * (B - T)
  const line = timeline.map((t, i) => `${i ? "L" : "M"}${x(i)},${y(t.owned)}`).join(" ")
  const last = timeline[timeline.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label={`Words owned: ${last.owned} after ${timeline.length} days of play`}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={L} x2={W - 30} y1={y(f * max)} y2={y(f * max)} stroke="white" strokeOpacity="0.08" />
          <text x={L - 6} y={y(f * max) + 3} textAnchor="end" className="fill-white/45" style={{ font: "9px system-ui" }}>
            {Math.round(f * max)}
          </text>
        </g>
      ))}
      <path d={`${line} L${x(timeline.length - 1)},${B} L${x(0)},${B} Z`} fill="#3987e5" fillOpacity="0.14" />
      <path d={line} fill="none" stroke="#3987e5" strokeWidth="2" strokeLinejoin="round" />
      {timeline.map((t, i) => (
        <circle key={t.day} cx={x(i)} cy={y(t.owned)} r="5" fill="transparent">
          <title>{`${t.day}: ${t.owned} words owned${t.firstTry !== null ? `, ${Math.round(t.firstTry * 100)}% first try that day` : ""}`}</title>
        </circle>
      ))}
      <circle cx={x(timeline.length - 1)} cy={y(last.owned)} r="4" fill="#3987e5" stroke="#0f172a" strokeWidth="2" />
      <text x={x(timeline.length - 1) + 7} y={y(last.owned) + 4} className="fill-white" style={{ font: "600 11px system-ui" }}>
        {last.owned}
      </text>
      <text x={L} y={H - 4} className="fill-white/45" style={{ font: "9px system-ui" }}>
        {timeline[0].day.slice(5)}
      </text>
      <text x={W - 30} y={H - 4} textAnchor="end" className="fill-white/45" style={{ font: "9px system-ui" }}>
        {last.day.slice(5)}
      </text>
    </svg>
  )
}
