"use client"

/**
 * Briefing-screen mic check: ask for the microphone *before* play, with the reason first, so the first in-game
 * "Say it!" press is never interrupted by the browser's permission prompt. Optional: typing always works.
 */
import { useEffect, useState } from "react"
import { Check, Mic, MicOff } from "lucide-react"
import { primeMicrophone } from "@/hooks/use-speech-check"
import { micAdvice, type MicPermission } from "@/lib/talk-gesture"

export function MicPrimer() {
  const [perm, setPerm] = useState<MicPermission | "checking">("checking")
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) return setPerm("unsupported")
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => setPerm(s.state === "granted" ? "granted" : s.state === "denied" ? "denied" : "unknown"))
      .catch(() => setPerm("unknown"))
    if (!navigator.permissions) setPerm("unknown")
  }, [])
  if (perm === "checking") return <div className="h-10" />
  if (perm === "granted")
    return (
      <p className="flex items-center justify-center gap-1.5 text-sm text-emerald-300">
        <Check className="w-4 h-4" /> Mic ready: tap the mic in the game and say the word.
      </p>
    )
  if (perm === "unknown")
    return (
      <div className="flex flex-col items-center gap-1.5 text-center">
        <button
          onClick={async () => setPerm(await primeMicrophone())}
          className="inline-flex items-center gap-2 rounded-full border border-amber-300/50 bg-amber-300/15 px-4 py-2 text-sm font-bold text-amber-100 hover:bg-amber-300/25 active:scale-95"
        >
          <Mic className="w-4 h-4" /> Allow the microphone
        </button>
        <p className="text-xs text-white/55 max-w-sm">Saying the word is your strongest move. The mic only listens while you say it, and nothing is kept.</p>
      </div>
    )
  const advice = micAdvice(perm, navigator.userAgent, window.self !== window.top)
  return (
    <p role="status" className="flex items-start justify-center gap-1.5 text-sm text-rose-200 max-w-md mx-auto text-center">
      <MicOff className="w-4 h-4 shrink-0 mt-0.5" /> {advice}
    </p>
  )
}
