"use client"

/**
 * The cast, hand-built SVG (original designs). Same rig names on every character so art can be upgraded
 * later (ComfyUI / Blender renders) without touching the animation: body · eyes · brows · mouth.
 *
 *   Lumen      warm orb-figure, the guide. Glows brighter while you speak.
 *   Snag       trickster gremlin with a hook tail, sets snares.
 *   Glint      tiny diamond sprite, loves treasure.
 *   Rumble     ancient stone face; speaks through the board frame.
 *   The Gloom  living tide of silence: fog with eyes; a full face on boss floors.
 */
import { type RigProps, useRig } from "./rig"

export function Lumen({ talking, level, mood, className, glow = 0 }: RigProps & { glow?: number }) {
  const ref = useRig(talking, level, mood)
  return (
    <svg ref={ref} viewBox="0 0 120 120" className={className} role="img" aria-label="Lumen">
      <defs>
        <radialGradient id="lumen-core" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#fffbea" />
          <stop offset="45%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
        <radialGradient id="lumen-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="58" r={46 + glow * 12} fill="url(#lumen-halo)" opacity={0.55 + glow * 0.45} />
      <g data-rig="body">
        {/* little flame wisps */}
        <path d="M60 8 C66 20 72 22 66 32 C64 24 58 24 60 8Z" fill="#fde68a" opacity="0.9" />
        <path d="M44 16 C48 24 52 26 48 32 C45 27 41 26 44 16Z" fill="#fcd34d" opacity="0.7" />
        <path d="M78 16 C76 24 72 26 74 32 C78 27 81 25 78 16Z" fill="#fcd34d" opacity="0.7" />
        <circle cx="60" cy="62" r="34" fill="url(#lumen-core)" stroke="#fff7d6" strokeWidth="2" />
        <ellipse cx="46" cy="72" rx="6" ry="3.5" fill="#fb923c" opacity="0.45" />
        <ellipse cx="74" cy="72" rx="6" ry="3.5" fill="#fb923c" opacity="0.45" />
        <g data-rig="brows" stroke="#92400e" strokeWidth="2.5" strokeLinecap="round">
          <path d="M43 49 Q48 45 53 48" fill="none" />
          <path d="M67 48 Q72 45 77 49" fill="none" />
        </g>
        <g data-rig="eyes" fill="#422006">
          <ellipse cx="49" cy="58" rx="4" ry="5.5" />
          <ellipse cx="71" cy="58" rx="4" ry="5.5" />
          <circle cx="50.5" cy="56" r="1.5" fill="#fff" />
          <circle cx="72.5" cy="56" r="1.5" fill="#fff" />
        </g>
        <g data-rig="mouth">
          <ellipse cx="60" cy="78" rx="9" ry="7" fill="#7c2d12" />
          <ellipse cx="60" cy="82" rx="5" ry="2.5" fill="#fb7185" />
        </g>
      </g>
    </svg>
  )
}

export function Snag({ talking, level, mood, className }: RigProps) {
  const ref = useRig(talking, level, mood)
  return (
    <svg ref={ref} viewBox="0 0 120 120" className={className} role="img" aria-label="Snag">
      <g data-rig="body">
        <path d="M84 96 C108 92 112 70 100 64 C96 76 90 80 84 80" fill="none" stroke="#7f1d1d" strokeWidth="5" strokeLinecap="round" />
        <path d="M98 60 l8 -4 l-2 9z" fill="#fca5a5" />
        <path d="M22 40 L8 18 L34 32Z" fill="#991b1b" />
        <path d="M98 40 L112 18 L86 32Z" fill="#991b1b" />
        <path d="M60 22 C88 22 98 46 96 68 C94 92 78 104 60 104 C42 104 26 92 24 68 C22 46 32 22 60 22Z" fill="#b91c1c" stroke="#450a0a" strokeWidth="3" />
        <path d="M40 92 C50 98 70 98 80 92" fill="none" stroke="#7f1d1d" strokeWidth="2" />
        <g data-rig="brows" stroke="#1c0505" strokeWidth="4" strokeLinecap="round">
          <path d="M36 46 L52 53" />
          <path d="M84 46 L68 53" />
        </g>
        <g data-rig="eyes">
          <ellipse cx="46" cy="60" rx="7" ry="6" fill="#fef08a" />
          <ellipse cx="74" cy="60" rx="7" ry="6" fill="#fef08a" />
          <ellipse cx="47" cy="60" rx="2" ry="5" fill="#1c0505" />
          <ellipse cx="73" cy="60" rx="2" ry="5" fill="#1c0505" />
        </g>
        <g data-rig="mouth">
          <path d="M40 76 Q60 96 80 76 Q60 86 40 76Z" fill="#1c0505" />
          <path d="M46 78 l3 6 l3 -5 M68 78 l3 6 l3 -5" fill="#fefce8" />
        </g>
      </g>
    </svg>
  )
}

export function Glint({ talking, level, mood, className }: RigProps) {
  const ref = useRig(talking, level, mood)
  return (
    <svg ref={ref} viewBox="0 0 120 120" className={className} role="img" aria-label="Glint">
      <g data-rig="body">
        <path d="M60 10 L96 44 L60 110 L24 44Z" fill="#22d3ee" stroke="#ecfeff" strokeWidth="3" />
        <path d="M24 44 L96 44 L60 10Z" fill="#a5f3fc" />
        <path d="M60 10 L46 44 L60 110 L74 44Z" fill="#67e8f9" opacity="0.6" />
        <path d="M14 22 l4 8 l8 4 l-8 4 l-4 8 l-4 -8 l-8 -4 l8 -4z" fill="#fef9c3" />
        <path d="M100 74 l3 6 l6 3 l-6 3 l-3 6 l-3 -6 l-6 -3 l6 -3z" fill="#fef9c3" />
        <g data-rig="brows" stroke="#0e7490" strokeWidth="2" strokeLinecap="round">
          <path d="M44 48 Q49 45 54 47" fill="none" />
          <path d="M66 47 Q71 45 76 48" fill="none" />
        </g>
        <g data-rig="eyes" fill="#083344">
          <circle cx="50" cy="56" r="5" />
          <circle cx="70" cy="56" r="5" />
          <circle cx="52" cy="54" r="2" fill="#fff" />
          <circle cx="72" cy="54" r="2" fill="#fff" />
        </g>
        <g data-rig="mouth">
          <ellipse cx="60" cy="70" rx="6" ry="5" fill="#083344" />
        </g>
      </g>
    </svg>
  )
}

export function Rumble({ talking, level, mood, className }: RigProps) {
  const ref = useRig(talking, level, mood)
  return (
    <svg ref={ref} viewBox="0 0 120 120" className={className} role="img" aria-label="Rumble">
      <g data-rig="body">
        <path d="M18 30 L40 12 L84 14 L104 36 L100 92 L76 108 L36 106 L16 86Z" fill="#57534e" stroke="#1c1917" strokeWidth="3" />
        <path d="M30 40 L44 52 L38 66 M88 30 L78 46 M70 96 L64 84 L72 74" stroke="#292524" strokeWidth="2" fill="none" />
        <path d="M40 12 L84 14 L74 24 L46 22Z" fill="#78716c" />
        <g data-rig="brows" fill="#292524">
          <path d="M30 44 L54 40 L54 48 L32 50Z" />
          <path d="M90 44 L66 40 L66 48 L88 50Z" />
        </g>
        <g data-rig="eyes" fill="#fb923c">
          <rect x="36" y="54" width="14" height="6" rx="2" />
          <rect x="70" y="54" width="14" height="6" rx="2" />
        </g>
        <g data-rig="mouth">
          <rect x="40" y="76" width="40" height="14" rx="3" fill="#1c1917" />
          <rect x="44" y="80" width="32" height="5" fill="#ea580c" opacity="0.8" />
        </g>
      </g>
    </svg>
  )
}

/**
 * The Gloom: a heap of living smoke under the board. `menace` (0..1) heats its eyes and bares its teeth; `look` (−1..1)
 * is where it watches: the falling piece.
 */
export function Gloom({ talking, level, mood, className, menace = 0.5, look = 0 }: RigProps & { menace?: number; look?: number }) {
  const ref = useRig(talking, level, mood)
  const iris = menace > 0.7 ? "#fb7185" : "#e879f9"
  const arm = "M8 112 C22 104 24 82 44 84 C58 86 60 98 76 100 L92 112Z"
  return (
    <svg ref={ref} viewBox="0 0 320 112" className={className} style={{ overflow: "visible" }} role="img" aria-label="The Gloom">
      <defs>
        <linearGradient id="gloom-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id="gloom-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4c1d95" />
          <stop offset="55%" stopColor="#1e0b3a" />
          <stop offset="100%" stopColor="#0b0518" />
        </linearGradient>
        <radialGradient id="gloom-eye">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="45%" stopColor={iris} />
          <stop offset="100%" stopColor={iris} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="gloom-arm">
        <path d={arm} fill="url(#gloom-body)" stroke="#8b5cf6" strokeOpacity="0.5" strokeWidth="1.5" />
      </g>
      <g transform="matrix(-1 0 0 1 320 0)">
        <g className="gloom-arm" style={{ animationDelay: "-1.3s" }}>
          <path d={arm} fill="url(#gloom-body)" stroke="#8b5cf6" strokeOpacity="0.5" strokeWidth="1.5" />
        </g>
      </g>
      <path className="gloom-smoke gloom-smoke-2" d="M60 112 C50 84 74 60 98 60 C100 26 134 8 160 20 C188 6 220 28 222 60 C248 60 270 84 260 112Z" fill="url(#gloom-back)" />
      <g data-rig="body">
        <path className="gloom-smoke" d="M78 112 C70 88 86 68 106 68 C106 38 136 22 160 30 C186 22 214 40 214 68 C234 68 250 88 242 112Z" fill="url(#gloom-body)" stroke="#a78bfa" strokeOpacity={0.35 + menace * 0.5} strokeWidth="1.8" />
        <path className="gloom-smoke gloom-smoke-3" d="M118 52 C122 40 138 34 150 37" fill="none" stroke="#ddd6fe" strokeOpacity="0.5" strokeWidth="2.5" strokeLinecap="round" />
        <g data-rig="eyes">
          <ellipse cx="136" cy="66" rx="25" ry="17" fill="url(#gloom-eye)" opacity={0.2 + menace * 0.35} />
          <ellipse cx="184" cy="66" rx="25" ry="17" fill="url(#gloom-eye)" opacity={0.2 + menace * 0.35} />
          <path d="M119 57 Q138 55 152 72 Q132 82 119 57Z" fill="#fdf4ff" />
          <path d="M201 57 Q182 55 168 72 Q188 82 201 57Z" fill="#fdf4ff" />
          <g style={{ transform: `translateX(${(look * 6).toFixed(1)}px)`, transition: "transform 180ms ease-out" }}>
            <ellipse cx="137" cy="66" rx="5.5" ry="7" fill={iris} />
            <ellipse cx="183" cy="66" rx="5.5" ry="7" fill={iris} />
            <ellipse cx="137" cy="66" rx="1.9" ry="6" fill="#1e0b3a" />
            <ellipse cx="183" cy="66" rx="1.9" ry="6" fill="#1e0b3a" />
          </g>
        </g>
        <g data-rig="brows" stroke="#c4b5fd" strokeWidth="4.5" strokeLinecap="round">
          <path d={`M114 ${52 - menace * 6} L150 ${60 + menace * 4}`} />
          <path d={`M206 ${52 - menace * 6} L170 ${60 + menace * 4}`} />
        </g>
        <g data-rig="mouth">
          <path d="M126 82 Q160 92 194 82 Q184 111 160 111 Q136 111 126 82Z" fill="#12041f" stroke="#a78bfa" strokeWidth="2" />
          <path d="M133 85 L139 95 L145 87 L152 98 L159 88 L166 98 L174 87 L180 95 L187 85 Q160 92 133 85Z" fill="#ede9fe" />
        </g>
      </g>
    </svg>
  )
}
