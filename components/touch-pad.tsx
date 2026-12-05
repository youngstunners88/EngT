"use client"

/**
 * On-screen controls for phones. Pointer events (touch, mouse, pen). Move and soft-drop repeat while held
 * (170 ms delay, then every 50 ms) so steering feels like an action game, not a form.
 */
import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { ArrowLeft, ArrowRight, ArrowDown, RotateCw, ChevronsDown, Mic } from "lucide-react"

function useHold(fn: () => void, repeat: boolean) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  const i = useRef<ReturnType<typeof setInterval> | null>(null)
  const stop = useCallback(() => {
    if (t.current) clearTimeout(t.current)
    if (i.current) clearInterval(i.current)
    t.current = i.current = null
  }, [])
  const start = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      stop()
      fn()
      if (repeat) t.current = setTimeout(() => (i.current = setInterval(fn, 50)), 170)
    },
    [fn, repeat, stop],
  )
  useEffect(() => stop, [stop])
  return { onPointerDown: start, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop }
}

function Pad({ label, onPress, repeat = false, className = "", children }: { label: string; onPress: () => void; repeat?: boolean; className?: string; children: ReactNode }) {
  const hold = useHold(onPress, repeat)
  return (
    <button
      aria-label={label}
      {...hold}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-2xl border flex items-center justify-center active:scale-95 active:brightness-125 transition-transform ${className}`}
    >
      {children}
    </button>
  )
}

/** Hold-to-talk: open the mic on press, check on release. */
function MicPad({ onStart, onStop, live, calling, disabled }: { onStart: () => void; onStop: () => void; live: boolean; calling: boolean; disabled: boolean }) {
  return (
    <button
      aria-label="Hold to say the word"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault()
        onStart()
      }}
      onPointerUp={onStop}
      onPointerLeave={onStop}
      onPointerCancel={onStop}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-2xl border-2 flex flex-col items-center justify-center font-black text-[10px] uppercase tracking-wider active:scale-95 transition-transform disabled:opacity-40 ${
        live ? "bg-rose-500 border-rose-200 text-white mic-live" : calling ? "bg-gradient-to-b from-amber-300 to-orange-500 border-amber-100 text-slate-950 mic-call" : "bg-amber-400/20 border-amber-300/50 text-amber-100"
      }`}
    >
      <Mic className="w-6 h-6" />
      {live ? "Listening" : "Say it"}
    </button>
  )
}

export function TouchPad({
  onLeft,
  onRight,
  onRotate,
  onSoft,
  onHard,
  onMicStart,
  onMicStop,
  micLive,
  micCalling,
  micDisabled,
}: {
  onLeft: () => void
  onRight: () => void
  onRotate: () => void
  onSoft: () => void
  onHard: () => void
  onMicStart: () => void
  onMicStop: () => void
  micLive: boolean
  micCalling: boolean
  micDisabled: boolean
}) {
  const base = "bg-slate-800/80 border-white/15 text-white"
  return (
    <div className="grid grid-cols-4 grid-rows-2 gap-2 h-full">
      <Pad label="Move left" onPress={onLeft} repeat className={`${base} row-span-2`}>
        <ArrowLeft className="w-7 h-7" />
      </Pad>
      <Pad label="Rotate piece" onPress={onRotate} className="bg-violet-600/80 border-violet-300/40 text-white">
        <RotateCw className="w-6 h-6" />
      </Pad>
      <MicPad onStart={onMicStart} onStop={onMicStop} live={micLive} calling={micCalling} disabled={micDisabled} />
      <Pad label="Move right" onPress={onRight} repeat className={`${base} row-span-2`}>
        <ArrowRight className="w-7 h-7" />
      </Pad>
      <Pad label="Soft drop" onPress={onSoft} repeat className={base}>
        <ArrowDown className="w-6 h-6" />
      </Pad>
      <Pad label="Hard drop" onPress={onHard} className="bg-gradient-to-b from-amber-400 to-orange-600 border-amber-200/60 text-slate-950 font-black">
        <ChevronsDown className="w-7 h-7" />
      </Pad>
    </div>
  )
}
