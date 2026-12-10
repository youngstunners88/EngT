"use client"

/**
 * `?mic` diagnostics panel (playtests and support, like `?director`): permission, device, a live level meter, the
 * engines alive, and the last engine / heard text / verdict. Read-only. It logs and keeps no audio.
 */
import { useEffect, useRef, useState } from "react"
import type { SpeechCheckApi } from "@/hooks/use-speech-check"

export function MicDiagnostics({ speech }: { speech: SpeechCheckApi }) {
  const [on, setOn] = useState(false)
  useEffect(() => setOn(new URLSearchParams(window.location.search).has("mic")), [])
  if (!on) return null
  const d = speech.diag
  return (
    <aside
      data-mic-diagnostics
      aria-label="Microphone diagnostics"
      className="pointer-events-none absolute right-2 bottom-2 z-40 w-[min(17rem,calc(100vw-1rem))] rounded-xl bg-slate-950/90 border border-emerald-300/30 px-3 py-2 text-[11px] leading-snug text-emerald-50 shadow-xl"
    >
      <div className="font-semibold text-emerald-200 mb-1">Mic · {d.browser}{d.framed ? " · in a frame" : ""}</div>
      <Row k="permission" v={speech.permission + (d.errorName ? ` (${d.errorName})` : "")} />
      <Row k="device" v={d.deviceLabel || "—"} />
      <Row k="state" v={`${speech.status}${speech.mode ? ` · ${speech.mode}` : ""}`} />
      <div className="flex items-center gap-2">
        <span className="text-emerald-200/70 w-20 shrink-0">level</span>
        <Meter level={speech.level} />
      </div>
      <Row k="engines" v={speech.engines.join(" → ") || "none"} />
      <Row k="on-device" v={`${d.onDevice.status}${d.onDevice.loadMs ? ` · ${d.onDevice.loadMs} ms` : ""}${d.onDevice.error ? ` · ${d.onDevice.error}` : ""}`} />
      <Row k="last" v={d.lastEngine ? `${d.lastEngine} · “${d.lastHeard ?? ""}” · ${d.lastVerdict}${d.lastMs ? ` · ${d.lastMs} ms` : ""}` : "—"} />
    </aside>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <span className="text-emerald-200/70 w-20 shrink-0">{k}</span>
      <span className="min-w-0 break-words">{v}</span>
    </div>
  )
}

function Meter({ level }: { level: () => number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      if (ref.current) ref.current.style.width = `${Math.round(level() * 100)}%`
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [level])
  return (
    <div className="h-2 flex-1 rounded bg-white/10 overflow-hidden">
      <div ref={ref} className="h-full bg-emerald-400 transition-[width] duration-75" />
    </div>
  )
}
