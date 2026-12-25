"use client"

/**
 * Shared rig driver for the SVG cast. Each character is an SVG with named groups:
 *   [data-rig="body"]  [data-rig="eyes"]  [data-rig="brows"]  [data-rig="mouth"]  (+ optional extras)
 * GSAP plays a state machine on them: idle (loop) · talk · cheer · taunt · hurt · defeated · alarm.
 * Lip-flap: while this character is the one speaking, the mouth opens with the voice's real amplitude
 * (announcer.level(), a WebAudio AnalyserNode) — set straight on the DOM every frame, no React re-render.
 */
import { useEffect, useRef } from "react"
import gsap from "gsap"
import type { CastKey } from "@/hooks/use-announcer"
import type { CastMood } from "@/hooks/use-game-fx"
import { prefersReducedMotion } from "@/hooks/use-reduced-motion"

export interface RigProps {
  /** Is this character talking right now? */
  talking: boolean
  /** Voice amplitude getter (0..1). */
  level: () => number
  /** Latest mood cue for this character (keyed so it replays). */
  mood: { key: number; mood: CastMood } | null
  className?: string
}

export function useRig(talking: boolean, level: () => number, mood: RigProps["mood"]) {
  const ref = useRef<SVGSVGElement>(null)
  const talkingRef = useRef(talking)
  talkingRef.current = talking
  const levelRef = useRef(level)
  levelRef.current = level

  // Idle loop: breathe + blink.
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    const q = (n: string) => el.querySelector(`[data-rig="${n}"]`)
    const ctx = gsap.context(() => {
      const body = q("body")
      if (body) gsap.to(body, { y: -3, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: -1, transformOrigin: "50% 100%" })
      const eyes = q("eyes")
      if (eyes) gsap.timeline({ repeat: -1, repeatDelay: 2.6 }).to(eyes, { scaleY: 0.1, duration: 0.07, transformOrigin: "50% 50%" }).to(eyes, { scaleY: 1, duration: 0.09 })
    }, el)
    return () => ctx.revert()
  }, [])

  // Lip-flap from the real voice amplitude.
  useEffect(() => {
    const el = ref.current
    const mouth = el?.querySelector<SVGGElement>(`[data-rig="mouth"]`)
    if (!mouth) return
    let raf = 0
    let open = 0.15
    const tick = () => {
      const target = talkingRef.current ? 0.15 + Math.min(1, levelRef.current() * 2.2) * 0.85 : 0.15
      open += (target - open) * 0.45
      mouth.style.transform = `scaleY(${open.toFixed(3)})`
      raf = requestAnimationFrame(tick)
    }
    mouth.style.transformBox = "fill-box"
    mouth.style.transformOrigin = "50% 30%"
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // Mood state machine.
  useEffect(() => {
    const el = ref.current
    if (!el || !mood) return
    const reduced = prefersReducedMotion()
    const body = el.querySelector(`[data-rig="body"]`)
    const brows = el.querySelector(`[data-rig="brows"]`)
    const tl = gsap.timeline()
    switch (mood.mood) {
      case "cheer":
        tl.to(el, { y: reduced ? 0 : -14, scale: 1.12, duration: 0.18, ease: "power2.out" }).to(el, { y: 0, scale: 1, duration: 0.5, ease: "bounce.out" })
        if (brows) tl.fromTo(brows, { y: -4 }, { y: 0, duration: 0.6 }, 0)
        break
      case "taunt":
        tl.to(el, { rotate: -8, duration: 0.12 }).to(el, { rotate: 8, duration: 0.12, repeat: 3, yoyo: true }).to(el, { rotate: 0, duration: 0.2 })
        if (brows) tl.fromTo(brows, { rotate: 0 }, { rotate: -12, duration: 0.2, yoyo: true, repeat: 1, transformOrigin: "50% 50%" }, 0)
        break
      case "hurt":
        if (!reduced) tl.to(el, { x: -6, duration: 0.05, repeat: 5, yoyo: true }).to(el, { x: 0, duration: 0.05 })
        if (body) tl.to(body, { fill: "#f43f5e", duration: 0.1, yoyo: true, repeat: 1 }, 0)
        break
      case "defeated":
        tl.to(el, { y: 30, scale: 0.7, opacity: 0.3, rotate: 12, duration: 0.9, ease: "power2.in" }).to(el, { y: 0, scale: 1, opacity: 1, rotate: 0, duration: 0.6, delay: 1.2 })
        break
      case "alarm":
      case "talk":
        tl.fromTo(el, { scale: 1 }, { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1 })
        break
    }
    return () => {
      tl.progress(1).kill()
    }
  }, [mood])

  return ref
}

/** Small helper so stage components can pick the mood for one character. */
export function moodFor(cast: CastKey, mood: { key: number; cast: CastKey; mood: CastMood } | null) {
  return mood && mood.cast === cast ? { key: mood.key, mood: mood.mood } : null
}
