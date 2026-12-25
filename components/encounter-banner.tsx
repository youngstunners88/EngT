"use client"

/**
 * The word encounter, on screen. Replaces the old "target word" panel.
 *   - the fuse burning along the top (pieces left), sparking faster near the end
 *   - kinetic letters: each one drops in as Lumen names it, then the word slams together (GSAP)
 *   - definition, typed-progress colouring
 *   - the mic moment: "Say it!", hold-to-talk button (Enter on desktop), live waveform, what was heard, coaching
 * Presentational only; the session hook owns the logic.
 */
import { useEffect, useLayoutEffect, useRef } from "react"
import gsap from "gsap"
import type { GameState } from "@/types/game"
import type { EncounterState } from "@/hooks/use-encounter"
import type { SpeechCheckApi } from "@/hooks/use-speech-check"
import { fuseWarnAt, speakPointsFor } from "@/lib/engine/adventure"
import { prefersReducedMotion } from "@/hooks/use-reduced-motion"
import { Mic, MicOff, Volume2, Skull } from "lucide-react"

interface Props {
  gameState: GameState
  encounter: EncounterState
  typedWord: string
  speech: SpeechCheckApi
  canSpeak: boolean
  /** Why the mic is disabled right now (a disabled control must say why). */
  speakBlocked?: string | null
  /** An open director challenge ("find a 4-letter word in any direction"). */
  challenge?: string | null
  onListen: () => void
  onTalkStart: () => void
  onTalkStop: () => void
  compact?: boolean
}

export function EncounterBanner({ gameState, encounter, typedWord, speech, canSpeak, speakBlocked = null, challenge = null, onListen, onTalkStart, onTalkStop, compact = false }: Props) {
  const word = gameState.targetWord.word.toUpperCase()
  const lettersRef = useRef<HTMLDivElement>(null)
  const boss = gameState.boss !== null
  const { fuse } = gameState
  const warn = fuse.left <= fuseWarnAt(fuse.total)
  const listening = speech.status === "listening"
  const opening = speech.status === "opening"

  // Kinetic letters: each revealed letter drops in.
  useLayoutEffect(() => {
    const el = lettersRef.current
    if (!el) return
    const spans = el.querySelectorAll<HTMLSpanElement>("[data-letter]")
    spans.forEach((s, i) => {
      if (i < encounter.revealed) return
      gsap.set(s, { opacity: 0, y: -40, scale: 1.6 })
    })
  }, [encounter.key, word])

  useEffect(() => {
    const el = lettersRef.current
    if (!el || encounter.revealed === 0) return
    const s = el.querySelectorAll<HTMLSpanElement>("[data-letter]")[encounter.revealed - 1]
    if (!s) return
    const reduced = prefersReducedMotion()
    gsap.fromTo(
      s,
      { opacity: 0, y: reduced ? 0 : -44, scale: reduced ? 1 : 1.8, rotate: reduced ? 0 : (Math.random() - 0.5) * 40 },
      { opacity: 1, y: 0, scale: 1, rotate: 0, duration: 0.34, ease: "back.out(3)" },
    )
  }, [encounter.revealed, encounter.key])

  // The slam: all letters punch together.
  useEffect(() => {
    const el = lettersRef.current
    if (!el || encounter.phase !== "slam") return
    const spans = el.querySelectorAll<HTMLSpanElement>("[data-letter]")
    gsap.set(spans, { opacity: 1, y: 0, rotate: 0 })
    if (prefersReducedMotion()) return
    gsap.fromTo(el, { scale: 1.35, letterSpacing: "0.4em" }, { scale: 1, letterSpacing: "0.12em", duration: 0.55, ease: "elastic.out(1, 0.45)" })
  }, [encounter.phase, encounter.key])

  // If the summon was skipped / held, or the run ended mid-spell, show every letter.
  useEffect(() => {
    if (encounter.phase === "summon" && !gameState.gameOver) return
    const el = lettersRef.current
    if (el) gsap.set(el.querySelectorAll("[data-letter]"), { opacity: 1, y: 0, scale: 1 })
  }, [encounter.phase, encounter.key, gameState.gameOver])

  const heard = speech.last && speech.last.heard ? speech.last.heard : null
  const coach = encounter.coach

  return (
    <div
      className={`relative rounded-2xl border overflow-hidden ${
        boss
          ? "border-rose-400/80 shadow-[0_0_40px_rgba(244,63,94,0.45)]"
          : gameState.fever
            ? "border-fuchsia-300/80 shadow-[0_0_40px_rgba(217,70,239,0.5)]"
            : gameState.danger
              ? "border-rose-400/70 shadow-[0_0_30px_rgba(244,63,94,0.35)]"
              : "border-amber-300/40 shadow-[0_0_30px_rgba(251,191,36,0.15)]"
      } bg-slate-950/75 backdrop-blur-md ${compact ? "px-3 pt-2.5 pb-1.5" : "p-5 pt-6"}`}
    >
      {/* The fuse */}
      <div className="absolute inset-x-0 top-0 h-1.5 bg-white/10" aria-label={`Fuse: ${fuse.left} of ${fuse.total} pieces left`} role="progressbar" aria-valuenow={fuse.left} aria-valuemax={fuse.total}>
        <div
          className={`relative h-full transition-[width] duration-500 ease-out ${warn ? "bg-gradient-to-r from-rose-600 to-orange-400" : "bg-gradient-to-r from-amber-500 to-yellow-200"}`}
          style={{ width: `${(fuse.left / fuse.total) * 100}%` }}
        >
          <span className={`fuse-spark ${warn ? "fuse-spark-hot" : ""}`} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className={`uppercase tracking-[0.22em] font-bold flex items-center gap-1.5 ${compact ? "text-[9px]" : "text-[11px]"} ${boss ? "text-rose-300" : warn ? "text-rose-300 animate-pulse" : "text-amber-300/80"}`}>
          {boss && <Skull className="w-3.5 h-3.5" />}
          {boss ? (gameState.boss && gameState.events.some((e) => e.type === "boss-spawn" && e.wordId === gameState.targetWord.id) ? "Boss word" : "Boss floor") : encounter.phase === "say" ? "Say it!" : "Listen…"}
          <span className="text-white/40 normal-case tracking-normal font-medium whitespace-nowrap">· fuse {fuse.left}</span>
        </div>
        <button
          onClick={onListen}
          aria-label="Hear the word again"
          className={`shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-300/15 hover:bg-amber-300/30 active:scale-95 text-amber-200 border border-amber-300/40 transition ${
            compact ? "h-7 w-7 justify-center" : "px-3 py-1.5 text-xs font-semibold"
          }`}
        >
          <Volume2 className="w-4 h-4" />
          {!compact && "Again"}
        </button>
      </div>

      <div
        ref={lettersRef}
        className={`flex justify-center font-black tracking-[0.12em] origin-center ${compact ? (word.length > 7 ? "text-2xl" : "text-3xl") + " my-0.5" : word.length > 7 ? "text-4xl xl:text-5xl my-3" : "text-5xl xl:text-6xl my-3"}`}
        aria-label={word}
      >
        {word.split("").map((ch, i) => {
          const done = i < typedWord.length
          const next = i === typedWord.length && typedWord.length > 0
          return (
            <span
              key={`${encounter.key}-${i}`}
              data-letter
              className={`inline-block ${
                done
                  ? "text-emerald-300 drop-shadow-[0_0_12px_rgba(110,231,183,0.9)]"
                  : next
                    ? "text-white drop-shadow-[0_0_14px_rgba(253,224,71,0.8)]"
                    : encounter.phase === "say"
                      ? "text-amber-100 drop-shadow-[0_0_18px_rgba(253,224,71,0.55)]"
                      : "text-white"
              }`}
            >
              {ch}
            </span>
          )
        })}
      </div>

      <p className={`text-center ${coach ? "text-amber-200" : "text-white/70"} ${compact ? "text-[11px] truncate" : "text-sm leading-snug min-h-[2.5em]"}`}>
        {coach ?? gameState.targetWord.definition}
      </p>
      {challenge && (
        <p className={`text-center text-violet-200 font-semibold ${compact ? "text-[10px] truncate" : "text-xs mt-1"}`} data-challenge>
          ✦ {challenge}
        </p>
      )}

      {/* The mic moment (desktop: in the banner; phone: the mic lives in the touch pad) */}
      {!compact && (
        <div className="mt-4 flex items-center gap-3">
          <button
            onPointerDown={(e) => {
              e.preventDefault()
              onTalkStart()
            }}
            onPointerUp={onTalkStop}
            onPointerLeave={onTalkStop}
            onPointerCancel={onTalkStop}
            onContextMenu={(e) => e.preventDefault()}
            disabled={!canSpeak}
            aria-label={canSpeak ? (listening ? "Listening: tap to stop" : "Tap or hold to say the word") : `Mic: ${speakBlocked ?? "not ready"}`}
            title={canSpeak ? undefined : speakBlocked ?? undefined}
            className={`touch-none select-none relative shrink-0 h-16 w-16 rounded-full flex items-center justify-center border-2 transition active:scale-95 disabled:opacity-40 ${
              listening
                ? "bg-rose-500 border-rose-200 text-white mic-live"
                : opening
                  ? "bg-rose-400/70 border-rose-200 text-white"
                  : speech.advice
                    ? "bg-white/10 border-rose-300/60 text-rose-200"
                    : encounter.phase === "say"
                      ? "bg-gradient-to-b from-amber-300 to-orange-500 border-amber-100 text-slate-950 mic-call"
                      : "bg-white/10 border-white/30 text-white"
            }`}
          >
            {speech.advice ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
          </button>
          <div className="flex-1 min-w-0">
            {listening ? <Waveform level={speech.level} /> : (
              <div className="text-sm font-black uppercase tracking-wider text-amber-200">
                {!canSpeak && speakBlocked ? speakBlocked : opening ? "Opening the mic…" : encounter.phase === "say" ? "Say it! Tap or hold Enter" : "Tap the mic or hold Enter"}
              </div>
            )}
            <div className="text-xs text-white/55 truncate">
              {listening
                ? speech.caption || (speech.mode === "hold" ? "Listening… let go when you're done" : "Listening… say the word")
                : speech.status === "checking"
                  ? "Checking…"
                  : heard
                    ? `Heard: “${heard}”`
                    : speech.permission === "unknown" && canSpeak
                      ? "The first time, your browser asks to use the mic: click Allow"
                      : gameState.said
                        ? "Speaking points banked! Now type it or build it on the board"
                        : `Say it for +${speakPointsFor(gameState.targetWord.word)} speaking points · then type it or build it`}
            </div>
          </div>
        </div>
      )}
      {/* Mic problems are impossible to miss: a clear banner, not grey text (denied / no device / busy / unsupported). */}
      {speech.advice && (
        <div role="status" className={`mt-2 flex items-start gap-2 rounded-xl border border-rose-300/50 bg-rose-950/70 text-rose-100 ${compact ? "px-2 py-1 text-[10px] leading-tight" : "px-3 py-2 text-xs"}`}>
          <MicOff className={compact ? "w-3.5 h-3.5 shrink-0 mt-px" : "w-4 h-4 shrink-0 mt-px"} />
          <span className="min-w-0">
            {speech.advice}
            {speech.diag.framed && speech.permission === "denied" && (
              <>
                {" "}
                <a href={typeof window !== "undefined" ? window.location.href : "#"} target="_blank" rel="noopener" className="underline font-bold text-white">
                  Open in its own window
                </a>
              </>
            )}
          </span>
        </div>
      )}
      {compact && !speech.advice && (listening || opening || heard || speech.status === "checking") && (
        <div className="mt-0.5 flex items-center gap-2 h-4">
          {listening ? <Waveform level={speech.level} small /> : null}
          <span className="text-[10px] text-white/60 truncate">{listening ? speech.caption || (speech.mode === "hold" ? "Listening… let go when done" : "Listening… say it") : opening ? "Opening the mic… (click Allow if asked)" : speech.status === "checking" ? "Checking…" : `Heard: “${heard}”`}</span>
        </div>
      )}
    </div>
  )
}

/** Live mic waveform (bars), drawn on a canvas from the analyser every frame. */
function Waveform({ level, small = false }: { level: () => number; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const g = c.getContext("2d")
    if (!g) return
    const hist: number[] = Array(32).fill(0)
    let raf = 0
    const draw = () => {
      hist.push(level())
      hist.shift()
      const w = c.width
      const h = c.height
      g.clearRect(0, 0, w, h)
      const bw = w / hist.length
      hist.forEach((v, i) => {
        const bh = Math.max(2, v * h)
        g.fillStyle = v > 0.45 ? "#fde047" : "#fb7185"
        g.fillRect(i * bw + 1, (h - bh) / 2, bw - 2, bh)
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [level])
  return <canvas ref={ref} width={small ? 64 : 220} height={small ? 14 : 28} className={small ? "w-16 h-3.5" : "w-full h-7"} aria-hidden />
}
