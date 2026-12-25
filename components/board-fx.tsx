"use client"

/**
 * Presentational pieces of the living board, shared by the desktop and mobile boards:
 * the shake wrapper, the flash / light-beam overlay, the character callouts, and special-cell styling.
 * Driven entirely by hooks/use-game-fx.ts; no game rules here.
 */
import { Fragment, useEffect, useRef, type ReactNode, type RefObject } from "react"
import gsap from "gsap"
import { prefersReducedMotion } from "@/hooks/use-reduced-motion"
import type { CellKind } from "@/types/game"
import type { Callout, FxState, FxTone } from "@/hooks/use-game-fx"

export function kindClass(kind?: CellKind): string {
  if (kind === "gem") return " cell-gem"
  if (kind === "snare") return " cell-snare"
  if (kind === "junk") return " cell-junk"
  return ""
}

export function ghostClass(tone: FxTone): string {
  return ` fx-ghost fx-ghost-${tone}`
}

/**
 * Wraps the board and replays a shake on each new shake key without remounting the board
 * (a remount would drop an in-progress touch gesture on mobile).
 */
export function ShakeFrame({ fx, danger, className = "", children }: { fx?: FxState; danger?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const shake = fx?.shake
  useEffect(() => {
    const el = ref.current
    if (!el || !shake) return
    el.classList.remove("fx-shake-sm", "fx-shake-md", "fx-shake-lg")
    void el.offsetWidth // restart the animation
    el.classList.add(`fx-shake-${shake.level}`)
  }, [shake])
  return (
    <div ref={ref} className={`${className}${danger ? " fx-danger" : ""}`}>
      {children}
    </div>
  )
}

const TONE_STYLE: Record<FxTone, string> = {
  gold: "from-amber-300 via-yellow-200 to-amber-400 text-amber-950 border-amber-100",
  red: "from-rose-700 via-red-600 to-rose-800 text-rose-50 border-rose-300",
  white: "from-white via-amber-50 to-white text-slate-900 border-white",
  cyan: "from-cyan-300 via-sky-200 to-cyan-400 text-cyan-950 border-cyan-100",
  violet: "from-violet-600 via-fuchsia-600 to-violet-700 text-violet-50 border-violet-300",
}

/** Flash, light beam and the speaking character. Sits absolutely over the board. */
export function BoardFxOverlay({ fx }: { fx?: FxState }) {
  if (!fx) return null
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-[4cqw]">
      {/* Flash and beam can come from the same event id: prefix the keys so siblings never collide. */}
      {fx.flash && <div key={`flash-${fx.flash.key}`} className={`absolute inset-0 fx-flash fx-flash-${fx.flash.tone}`} />}
      {fx.beamKey !== null && <div key={`beam-${fx.beamKey}`} className="fx-beam" />}
      {fx.callout && <CalloutCard callout={fx.callout} />}
    </div>
  )
}

function CalloutCard({ callout }: { callout: Callout }) {
  const long = callout.tone === "white" && callout.title.startsWith("Redemption")
  return (
    <div className="absolute inset-x-0 top-[18%] flex justify-center px-2" role="status" aria-live="polite">
      <div
        key={callout.key}
        className={`fx-callout bg-gradient-to-r ${TONE_STYLE[callout.tone]} border shadow-2xl rounded-xl text-center px-[4cqw] py-[2cqw] max-w-[92%]`}
        style={{ ["--fx-callout-ms" as string]: long ? "2.2s" : "1.6s" }}
      >
        <div className="uppercase tracking-[0.18em] opacity-70 font-semibold text-[clamp(8px,2.6cqw,12px)]">
          {callout.speaker}
        </div>
        <div className="font-black uppercase leading-tight text-[clamp(15px,7cqw,30px)] fx-kinetic" aria-label={callout.title}>
          {/* Kinetic type (after the hub's anime.js kineticChars preset, in CSS): each letter flips up into place. */}
          {/* Letters are grouped by word so a line only ever breaks at a space. */}
          {callout.title.split(" ").map((word, w, all) => {
            const before = all.slice(0, w).join(" ").length
            return (
              <Fragment key={w}>
                {w > 0 && " "}
                <span className="inline-block whitespace-nowrap" aria-hidden>
                  {word.split("").map((ch, i) => (
                    <i key={i} style={{ animationDelay: `${(before + i) * 22}ms` }}>
                      {ch}
                    </i>
                  ))}
                </span>
              </Fragment>
            )
          })}
        </div>
        <div className="italic leading-snug text-[clamp(10px,3.4cqw,15px)]">{callout.line}</div>
      </div>
    </div>
  )
}

/** Camera punch: the arena wrapper kicks toward the viewer and settles (GSAP). Skipped for reduced motion. */
export function usePunch(ref: RefObject<HTMLElement | null>, punch: FxState["punch"] | undefined) {
  useEffect(() => {
    const el = ref.current
    if (!el || !punch || prefersReducedMotion()) return
    const p = punch.power
    gsap.timeline()
      .to(el, { scale: 1 - 0.015 * p, duration: 0.06, ease: "power1.in" })
      .to(el, { scale: 1 + 0.035 * p, rotate: (Math.random() - 0.5) * 1.6 * p, duration: 0.09, ease: "power3.out" })
      .to(el, { scale: 1, rotate: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" })
  }, [ref, punch])
}
