"use client"

/**
 * Physical keyboard for both shells (desktop, and tablets with a keyboard).
 *
 *   ← →       move (held: repeats after 170 ms, then every 50 ms — the same feel as the touch pad)
 *   ↓         soft drop (held: repeats; a fresh tap on the ground locks)
 *   ↑         rotate          Space   hard drop        Shift (tap)  hold
 *   Esc       pause           Enter   hear the word (restart after game over)
 *   / or ?    hint            A–Z     type the target word
 *
 * Letters are reserved for typing (CLAUDE.md §5), so no letter is ever a hotkey. Ctrl/⌘/Alt combinations
 * are left to the browser. Key repeat is generated here, not by the OS, so it feels the same everywhere.
 */
import { type RefObject, useEffect, useRef } from "react"

export const DAS_MS = 170
export const ARR_MS = 50

export interface KeyboardHandlers {
  left: (repeat: boolean) => void
  right: (repeat: boolean) => void
  soft: (repeat: boolean) => void
  rotate: () => void
  hard: () => void
  hold: () => void
  pause: () => void
  hint: () => void
  listen: () => void
  restart: () => void
  type: (letter: string) => void
}

interface Options {
  gameOver: boolean
  paused: boolean
  /**
   * The phone's hidden text input: it handles its own typing (soft keyboards rarely send real key events),
   * so from it only the arrows and Esc are taken — never Space or Enter, which a thumb hits while typing.
   */
  ignore?: RefObject<HTMLElement | null>
}

const FROM_INPUT = new Set<string>(["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "Escape"])

type Repeatable = "ArrowLeft" | "ArrowRight" | "ArrowDown"
const REPEATABLE = new Set<string>(["ArrowLeft", "ArrowRight", "ArrowDown"])

export function useKeyboardControls(handlers: KeyboardHandlers, options: Options) {
  const h = useRef(handlers)
  h.current = handlers
  const o = useRef(options)
  o.current = options

  useEffect(() => {
    let held: Repeatable | null = null
    let delay: ReturnType<typeof setTimeout> | null = null
    let repeat: ReturnType<typeof setInterval> | null = null
    let shiftAlone = false

    const fire = (key: Repeatable, isRepeat: boolean) => {
      if (key === "ArrowLeft") h.current.left(isRepeat)
      else if (key === "ArrowRight") h.current.right(isRepeat)
      else h.current.soft(isRepeat)
    }
    const stopRepeat = () => {
      if (delay) clearTimeout(delay)
      if (repeat) clearInterval(repeat)
      delay = repeat = null
      held = null
    }
    const startRepeat = (key: Repeatable) => {
      stopRepeat()
      held = key
      fire(key, false)
      delay = setTimeout(() => {
        repeat = setInterval(() => fire(key, true), ARR_MS)
      }, DAS_MS)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (o.current.ignore?.current && e.target === o.current.ignore.current && !FROM_INPUT.has(e.key)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === "Shift") {
        if (!e.repeat) shiftAlone = true
        return
      }
      shiftAlone = false

      if (o.current.gameOver) {
        if (e.key === "Enter") {
          e.preventDefault()
          h.current.restart()
        }
        return
      }
      if (e.key === "Escape") {
        e.preventDefault()
        stopRepeat()
        h.current.pause()
        return
      }
      if (o.current.paused) return

      if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
        e.preventDefault()
        h.current.type(e.key)
        return
      }
      if (REPEATABLE.has(e.key)) {
        e.preventDefault()
        if (!e.repeat && held !== e.key) startRepeat(e.key as Repeatable)
        return
      }
      switch (e.key) {
        case "ArrowUp":
          e.preventDefault()
          if (!e.repeat) h.current.rotate()
          break
        case " ":
          e.preventDefault()
          if (!e.repeat) h.current.hard()
          break
        case "Enter":
          e.preventDefault()
          if (!e.repeat) h.current.listen()
          break
        case "/":
        case "?":
          e.preventDefault()
          if (!e.repeat) h.current.hint()
          break
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        if (shiftAlone && !o.current.gameOver && !o.current.paused) h.current.hold()
        shiftAlone = false
        return
      }
      if (e.key === held) stopRepeat()
    }

    const onBlur = () => {
      stopRepeat()
      shiftAlone = false
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", onBlur)
    return () => {
      stopRepeat()
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", onBlur)
    }
  }, [])
}
