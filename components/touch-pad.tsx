"use client"

/**
 * On-screen controls for phones. Pointer events (touch, mouse, pen). Move and soft-drop repeat while held
 * (170 ms delay, then every 50 ms) so steering feels like an action game, not a form.
 */
import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { ArrowLeft, ArrowRight, ArrowDown, RotateCw, ChevronsDown, Mic, MicOff } from "lucide-react"
import type { Piece } from "@/types/game"
import { NextPiece } from "./arena-hud"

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

/** Tap to talk (listens until you stop speaking) or hold to talk (until you let go). See lib/talk-gesture.ts. */
function MicPad({ onStart, onStop, live, opening, calling, disabled, blocked }: { onStart: () => void; onStop: () => void; live: boolean; opening: boolean; calling: boolean; disabled: boolean; blocked: string | null }) {
  return (
    <button
      aria-label={disabled ? `Mic: ${blocked ?? "not ready"}` : live ? "Listening: tap to stop" : "Tap or hold to say the word"}
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault()
        onStart()
      }}
      onPointerUp={onStop}
      onPointerLeave={onStop}
      onPointerCancel={onStop}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-2xl border-2 flex flex-col items-center justify-center font-black text-[10px] uppercase tracking-wider active:scale-95 transition-transform disabled:opacity-50 ${
        live ? "bg-rose-500 border-rose-200 text-white mic-live" : opening ? "bg-rose-400/70 border-rose-200 text-white" : calling ? "bg-gradient-to-b from-amber-300 to-orange-500 border-amber-100 text-slate-950 mic-call" : "bg-amber-400/20 border-amber-300/50 text-amber-100"
      }`}
    >
      {disabled && blocked ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
      <span className="leading-tight text-center px-0.5">{disabled && blocked ? blocked : live ? "Listening" : opening ? "Opening" : "Say it"}</span>
    </button>
  )
}

/** Hold: tap to put the falling piece aside or swap it with the held one (once per piece). Shows what is held. */
function HoldPad({ onPress, piece, used }: { onPress: () => void; piece: Piece | null; used: boolean }) {
  return (
    <button
      aria-label={piece ? "Hold: swap the falling piece with the held one" : "Hold: put the falling piece aside"}
      disabled={used}
      onPointerDown={(e) => {
        e.preventDefault()
        onPress()
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="touch-none select-none rounded-2xl border bg-sky-700/50 border-sky-300/40 text-white flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform disabled:opacity-60"
    >
      {piece ? <NextPiece piece={piece} size={8} dim={used} /> : null}
      <span className="font-black text-[10px] uppercase tracking-wider leading-none">Hold</span>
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
  holdPiece,
  holdUsed,
  onMicStart,
  onMicStop,
  micLive,
  micOpening = false,
  micCalling,
  micDisabled,
  micBlocked = null,
}: {
  onLeft: () => void
  onRight: () => void
  onRotate: () => void
  onSoft: () => void
  onHard: () => void
  onHold: () => void
  holdPiece: Piece | null
  holdUsed: boolean
  onMicStart: () => void
  onMicStop: () => void
  micLive: boolean
  micOpening?: boolean
  micCalling: boolean
  micDisabled: boolean
  micBlocked?: string | null
}) {
  const base = "bg-slate-800/80 border-white/15 text-white"
  return (
    <div className="grid grid-cols-5 grid-rows-2 gap-2 h-full">
      <Pad label="Move left" onPress={onLeft} repeat className={`${base} row-span-2`}>
        <ArrowLeft className="w-7 h-7" />
      </Pad>
      <Pad label="Rotate piece" onPress={onRotate} className="bg-violet-600/80 border-violet-300/40 text-white">
        <RotateCw className="w-6 h-6" />
      </Pad>
      <HoldPad onPress={onHold} piece={holdPiece} used={holdUsed} />
      <MicPad onStart={onMicStart} onStop={onMicStop} live={micLive} opening={micOpening} calling={micCalling} disabled={micDisabled} blocked={micBlocked} />
      <Pad label="Move right" onPress={onRight} repeat className={`${base} row-span-2`}>
        <ArrowRight className="w-7 h-7" />
      </Pad>
      <Pad label="Soft drop" onPress={onSoft} repeat className={base}>
        <ArrowDown className="w-6 h-6" />
      </Pad>
      <Pad label="Hard drop" onPress={onHard} className="col-span-2 bg-gradient-to-b from-amber-400 to-orange-600 border-amber-200/60 text-slate-950 font-black">
        <ChevronsDown className="w-7 h-7" />
      </Pad>
    </div>
  )
}
