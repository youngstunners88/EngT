"use client"

/**
 * On-screen controls for phones. Pointer events (touch, mouse, pen). Move and soft-drop repeat while held
 * (same 170 ms delay / 50 ms rate as the keyboard), so steering feels like an action game, not a form.
 *
 *   ┌──────┬────────┬──────┬──────┐
 *   │      │ Rotate │ Hold │      │
 *   │  ←   ├────────┼──────┤  →   │
 *   │      │  Soft  │ Slam │      │
 *   └──────┴────────┴──────┴──────┘
 */
import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { ArrowLeft, ArrowRight, ArrowDown, RotateCw, ChevronsDown, Repeat2 } from "lucide-react"
import { ARR_MS, DAS_MS } from "@/hooks/use-keyboard-controls"

function useHold(fn: (repeat: boolean) => void, repeats: boolean) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const i = useRef<ReturnType<typeof setInterval> | null>(null)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const stop = useCallback(() => {
    if (t.current) clearTimeout(t.current)
    if (i.current) clearInterval(i.current)
    t.current = i.current = null
  }, [])
  const start = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      stop()
      fnRef.current(false)
      if (repeats) t.current = setTimeout(() => (i.current = setInterval(() => fnRef.current(true), ARR_MS)), DAS_MS)
    },
    [repeats, stop],
  )
  useEffect(() => stop, [stop])
  return { onPointerDown: start, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop }
}

function Pad({
  label,
  onPress,
  repeats = false,
  disabled = false,
  className = "",
  children,
}: {
  label: string
  onPress: (repeat: boolean) => void
  repeats?: boolean
  disabled?: boolean
  className?: string
  children: ReactNode
}) {
  const hold = useHold(onPress, repeats)
  return (
    <button
      type="button"
      aria-label={label}
      {...hold}
      disabled={disabled}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-2xl border flex flex-col items-center justify-center gap-0.5 active:scale-95 active:brightness-125 transition disabled:opacity-35 ${className}`}
    >
      {children}
    </button>
  )
}

export function TouchPad({
  onLeft,
  onRight,
  onRotate,
  onSoft,
  onHard,
  onHold,
  holdUsed,
}: {
  onLeft: (repeat: boolean) => void
  onRight: (repeat: boolean) => void
  onRotate: () => void
  onSoft: (repeat: boolean) => void
  onHard: () => void
  onHold: () => void
  holdUsed: boolean
}) {
  const base = "bg-slate-800/80 border-white/15 text-white"
  const caption = "text-[9px] uppercase tracking-widest leading-none opacity-70"
  return (
    <div className="grid grid-cols-[1fr_1.15fr_1.15fr_1fr] grid-rows-2 gap-2 h-full">
      <Pad label="Move left" onPress={onLeft} repeats className={`${base} row-span-2`}>
        <ArrowLeft className="w-7 h-7" />
      </Pad>
      <Pad label="Rotate piece" onPress={onRotate} className="bg-violet-600/80 border-violet-300/40 text-white">
        <RotateCw className="w-6 h-6" />
      </Pad>
      <Pad label="Hold piece" onPress={onHold} disabled={holdUsed} className="bg-sky-700/70 border-sky-300/40 text-white">
        <Repeat2 className="w-5 h-5" />
        <span className={caption}>Hold</span>
      </Pad>
      <Pad label="Move right" onPress={onRight} repeats className={`${base} row-span-2`}>
        <ArrowRight className="w-7 h-7" />
      </Pad>
      <Pad label="Soft drop" onPress={onSoft} repeats className={base}>
        <ArrowDown className="w-6 h-6" />
      </Pad>
      <Pad label="Hard drop" onPress={onHard} className="bg-gradient-to-b from-amber-400 to-orange-600 border-amber-200/60 text-slate-950 font-black">
        <ChevronsDown className="w-7 h-7" />
      </Pad>
    </div>
  )
}
