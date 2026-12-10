"use client"

/**
 * First run (≤ 30 s, skippable): Lumen introduces herself, spells a word, explains Say it! and asks for the mic
 * with a friendly reason first; Snag shows up with his snare; then the game starts. Lines are voiced; each step
 * advances when its line ends (or after a short fallback timer). No text walls.
 */
import { useEffect, useRef, useState } from "react"
import gsap from "gsap"
import type { AnnouncerApi } from "@/hooks/use-announcer"
import type { AudioFunctions } from "@/hooks/use-audio"
import { Lumen, Snag } from "./cast/characters"
import { Mic, SkipForward, Check } from "lucide-react"
import { primeMicrophone } from "@/hooks/use-speech-check"

const STEPS = [
  { line: "tut-1", text: "Words spoken aloud are light. The Gloom hates light.", ms: 5200 },
  { line: "tut-2", text: "Listen: I spell it, then you say it.", ms: 4600, demo: "CAT" },
  { line: "tut-3", text: "Tap the mic (or hold Enter) and SAY IT. Speaking hits hardest.", ms: 5600, mic: true },
  { line: "tut-4", text: "Snag sets snares. Clear their line before they spring.", ms: 5600, snag: true },
  { line: "tut-5", text: "No mic? Type it, or spell it on the board. Go!", ms: 4200 },
] as const

export function Tutorial({ announcer, audio, onDone, onPrimeMic }: { announcer: AnnouncerApi; audio: AudioFunctions; onDone: () => void; onPrimeMic?: () => Promise<string> }) {
  const [step, setStep] = useState(0)
  const [mic, setMic] = useState<"idle" | "ok" | "denied">("idle")
  const [demo, setDemo] = useState(0)
  const cardRef = useRef<HTMLDivElement>(null)
  const s = STEPS[step]

  useEffect(() => {
    announcer.say(s.line, { priority: 10 })
    if (cardRef.current) gsap.fromTo(cardRef.current, { y: 30, opacity: 0, scale: 0.94 }, { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" })
    const timers: ReturnType<typeof setTimeout>[] = []
    if ("demo" in s) {
      setDemo(0)
      s.demo.split("").forEach((ch, i) =>
        timers.push(setTimeout(() => {
          announcer.sayLetter(ch)
          audio.playLetterTick(i, s.demo.length)
          setDemo(i + 1)
        }, 2000 + i * 420)),
      )
      timers.push(setTimeout(() => {
        audio.playSlam()
        announcer.sayWord("1", 9)
      }, 2000 + s.demo.length * 420 + 250))
    }
    timers.push(setTimeout(() => (step + 1 < STEPS.length ? setStep(step + 1) : onDone()), s.ms))
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        announcer.hush()
        onDone()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [announcer, onDone])

  const askMic = async () => {
    const p = onPrimeMic ? await onPrimeMic() : await primeMicrophone()
    setMic(p === "granted" ? "ok" : "denied")
  }

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" role="dialog" aria-label="How to play">
      <div ref={cardRef} className="relative w-full max-w-md rounded-3xl border border-amber-200/40 bg-gradient-to-b from-slate-900/95 to-indigo-950/95 p-5 text-center shadow-[0_0_60px_rgba(251,191,36,0.25)]">
        <div className="flex justify-center gap-2 -mt-14">
          <Lumen talking={announcer.speaker === "light"} level={announcer.level} mood={null} glow={0.8} className="w-28 h-28" />
          {"snag" in s && <Snag talking={announcer.speaker === "snare"} level={announcer.level} mood={null} className="w-24 h-24 snag-pop" />}
        </div>
        <div className="text-[10px] uppercase tracking-[0.3em] text-amber-200/70 font-bold">{"snag" in s ? "Snag" : "Lumen"} · {step + 1}/{STEPS.length}</div>
        <p className="mt-2 text-lg font-bold text-white leading-snug">{s.text}</p>
        {"demo" in s && (
          <div className="mt-3 text-5xl font-black tracking-[0.2em] text-amber-200 h-14" aria-label="CAT">
            {s.demo.slice(0, demo)}
          </div>
        )}
        {"mic" in s && (
          <div className="mt-3">
            <p className="text-xs text-white/60">Your browser will ask for the microphone. It only listens while you are saying the word. Nothing is recorded or kept.</p>
            <button onClick={askMic} className="mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-amber-300 to-orange-500 px-5 py-2.5 font-black text-slate-950 active:scale-95">
              {mic === "ok" ? <Check className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              {mic === "ok" ? "Mic ready" : mic === "denied" ? "Mic blocked: type instead" : "Allow mic"}
            </button>
          </div>
        )}
        <div className="mt-5 flex items-center justify-between">
          <div className="flex gap-1">
            {STEPS.map((_, i) => <span key={i} className={`h-1.5 w-6 rounded-full ${i <= step ? "bg-amber-300" : "bg-white/15"}`} />)}
          </div>
          <button
            onClick={() => {
              announcer.hush()
              onDone()
            }}
            className="inline-flex items-center gap-1 text-sm text-white/70 hover:text-white"
          >
            Skip <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
