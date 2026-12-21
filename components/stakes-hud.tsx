"use client"

/**
 * The stakes, always visible: Courage hearts, the Hype meter (→ FEVER), the boss's health, and the Word Book
 * (where resolved words fly to). Read-only.
 */
import { useEffect, useRef } from "react"
import gsap from "gsap"
import type { GameState, WordHow } from "@/types/game"
import { MAX_COURAGE } from "@/lib/engine/adventure"
import { Heart, Mic, BookOpen, Keyboard, Grid3x3, X, Sparkles, Skull, Flame, Zap } from "lucide-react"

export function CourageHearts({ courage, compact = false }: { courage: number; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const prev = useRef(courage)
  useEffect(() => {
    const el = ref.current
    if (!el || courage === prev.current) return
    const idx = courage < prev.current ? courage : courage - 1
    const heart = el.children[idx]
    if (heart) {
      if (courage < prev.current) gsap.fromTo(heart, { scale: 1.8, rotate: -25 }, { scale: 1, rotate: 0, duration: 0.6, ease: "elastic.out(1, 0.4)" })
      else gsap.fromTo(heart, { scale: 0 }, { scale: 1, duration: 0.5, ease: "back.out(3)" })
    }
    prev.current = courage
  }, [courage])
  const size = compact ? "w-4 h-4" : "w-6 h-6"
  return (
    <div ref={ref} className="flex gap-1" role="img" aria-label={`Courage ${courage} of ${MAX_COURAGE}`}>
      {Array.from({ length: MAX_COURAGE }, (_, i) => (
        <Heart
          key={i}
          className={`${size} transition-colors ${i < courage ? "fill-rose-500 text-rose-300 drop-shadow-[0_0_8px_rgba(244,63,94,0.8)]" : "text-white/20"} ${courage === 1 && i === 0 ? "animate-pulse" : ""}`}
        />
      ))}
    </div>
  )
}

/**
 * Speaking points: a side bank that fills when the word is said aloud. What slipped away (words never said) shows
 * underneath, struck through: never taken from the player, just visible.
 */
export function SpeakBank({ gameState, compact = false }: { gameState: GameState; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const prev = useRef(gameState.speakPoints)
  useEffect(() => {
    const el = ref.current
    if (!el || gameState.speakPoints === prev.current) return
    if (gameState.speakPoints > prev.current) {
      gsap.fromTo(el, { scale: 1.35, filter: "brightness(2)" }, { scale: 1, filter: "brightness(1)", duration: 0.7, ease: "elastic.out(1, 0.45)" })
    }
    prev.current = gameState.speakPoints
  }, [gameState.speakPoints])
  const saidNow = gameState.said !== null
  return (
    <div ref={ref} data-speakbank className={`flex items-center ${compact ? "gap-1" : "gap-2"}`} aria-label={`Speaking points ${gameState.speakPoints}, missed ${gameState.speakMissed}`}>
      <span className={`grid place-items-center rounded-full ${compact ? "w-5 h-5" : "w-7 h-7"} ${saidNow ? "bg-amber-300 text-slate-900 shadow-[0_0_14px_rgba(252,211,77,0.9)]" : "bg-amber-300/15 text-amber-200"}`}>
        <Mic className={compact ? "w-3 h-3" : "w-4 h-4"} />
      </span>
      <div className="leading-none">
        <div className={`font-black tabular-nums text-amber-200 ${compact ? "text-xs" : "text-lg"}`}>{gameState.speakPoints.toLocaleString()}</div>
        {gameState.speakMissed > 0 && (
          <div className={`tabular-nums text-white/35 line-through ${compact ? "text-[7px]" : "text-[10px]"}`}>{gameState.speakMissed.toLocaleString()}</div>
        )}
      </div>
    </div>
  )
}

export function HypeMeter({ hype, fever, compact = false }: { hype: number; fever: boolean; compact?: boolean }) {
  return (
    <div className={`relative ${compact ? "h-3.5" : "h-5"} rounded-full overflow-hidden border ${fever ? "border-fuchsia-200 hype-fever" : "border-white/15"} bg-black/40`} role="progressbar" aria-label="Hype" aria-valuenow={fever ? 100 : hype} aria-valuemax={100}>
      <div
        className={`h-full transition-[width] duration-500 ease-out ${fever ? "bg-gradient-to-r from-fuchsia-500 via-amber-300 to-fuchsia-500 hype-fever-fill" : "bg-gradient-to-r from-violet-600 to-fuchsia-400"}`}
        style={{ width: `${fever ? 100 : hype}%` }}
      />
      <div className={`absolute inset-0 flex items-center justify-center font-black uppercase tracking-[0.2em] ${compact ? "text-[8px]" : "text-[10px]"} text-white drop-shadow`}>
        {fever ? "FEVER ×2" : <span className="flex items-center gap-1"><Mic className={compact ? "w-2.5 h-2.5" : "w-3 h-3"} />Hype</span>}
      </div>
    </div>
  )
}

export function BossBar({ gameState, compact = false }: { gameState: GameState; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const hp = gameState.boss?.hp ?? 0
  useEffect(() => {
    if (ref.current && gameState.boss) gsap.fromTo(ref.current, { x: -6 }, { x: 0, duration: 0.4, ease: "elastic.out(1, 0.3)" })
  }, [hp, gameState.boss])
  if (!gameState.boss) return null
  return (
    <div ref={ref} className={`rounded-xl border border-rose-400/70 bg-rose-950/70 backdrop-blur ${compact ? "px-2 py-1" : "p-3"} shadow-[0_0_30px_rgba(244,63,94,0.4)]`}>
      <div className={`flex items-center justify-between font-black uppercase tracking-widest text-rose-200 ${compact ? "text-[8px]" : "text-[11px]"}`}>
        <span className="flex items-center gap-1"><Skull className="w-3.5 h-3.5" />The Gloom · floor {gameState.boss.floor}</span>
        <span>{hp}%</span>
      </div>
      <div className={`mt-1 ${compact ? "h-1.5" : "h-3"} rounded-full bg-black/50 overflow-hidden`}>
        <div className="h-full bg-gradient-to-r from-rose-700 via-rose-500 to-orange-400 transition-[width] duration-500" style={{ width: `${hp}%` }} />
      </div>
      {!compact && <div className="mt-1 text-[10px] text-rose-200/70">Say the word: −34% · type / burst: −12% · lines: −5%</div>}
    </div>
  )
}

const HOW: Record<WordHow, { icon: typeof Mic; label: string; tone: string }> = {
  spoken: { icon: Mic, label: "Spoken", tone: "text-amber-300" },
  spelled: { icon: Sparkles, label: "Spelled aloud", tone: "text-cyan-300" },
  typed: { icon: Keyboard, label: "Typed", tone: "text-sky-300" },
  burst: { icon: Grid3x3, label: "Burst", tone: "text-emerald-300" },
  missed: { icon: X, label: "Missed", tone: "text-rose-400" },
}

/** The Word Book: resolved words land here (letters fly to `data-wordbook`). */
export function WordBook({ gameState, compact = false }: { gameState: GameState; compact?: boolean }) {
  const recent = gameState.history.slice(-6).reverse()
  const spoken = gameState.history.filter((h) => h.how === "spoken" || h.how === "spelled" || h.said).length
  if (compact) {
    return (
      <div data-wordbook className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-1.5 py-0.5 text-amber-200" aria-label={`Word Book: ${gameState.wordsCompleted} words`}>
        <BookOpen className="w-3.5 h-3.5" />
        <span className="text-xs font-black tabular-nums">{gameState.wordsCompleted}</span>
      </div>
    )
  }
  return (
    <div data-wordbook className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4 min-h-0 overflow-hidden flex flex-col">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-white/50">
        <span className="flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5 text-amber-300" />Word Book</span>
        <span className="text-amber-200/80">{spoken} spoken</span>
      </div>
      <ul className="mt-2 space-y-1 min-h-0 overflow-hidden">
        {recent.length === 0 && <li className="text-xs text-white/35">Words you win land here.</li>}
        {recent.map((h) => {
          const m = HOW[h.how]
          const Icon = m.icon
          return (
            <li key={h.seq + h.how} className="flex items-center gap-2 text-sm wordbook-in">
              {h.said && h.how !== "spoken" && h.how !== "spelled" ? <Mic className="w-3.5 h-3.5 text-amber-300" /> : <Icon className={`w-3.5 h-3.5 ${m.tone}`} />}
              <span className={`font-bold uppercase tracking-wider ${h.how === "missed" ? "text-white/40 line-through" : "text-white"}`}>{h.word}</span>
              <span className="ml-auto text-[10px] text-white/40">{h.said && h.how !== "spoken" && h.how !== "spelled" ? `Said + ${m.label.toLowerCase()}` : m.label}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Combo + streaks compact row. */
export function Heat({ gameState, compact = false }: { gameState: GameState; compact?: boolean }) {
  const { combo, streak } = gameState
  const c = compact ? "text-xs" : "text-lg"
  return (
    <div className={`flex items-center justify-around font-black ${c}`}>
      <span className={`flex items-center gap-1 ${combo >= 2 ? "text-violet-200" : "text-white/35"}`} title="Combo"><Zap className="w-4 h-4" />×{combo}</span>
      <span className={`flex items-center gap-1 ${streak >= 3 ? "text-orange-200" : streak > 0 ? "text-amber-200" : "text-white/35"}`} title="Word streak"><Flame className="w-4 h-4" />{streak}</span>
    </div>
  )
}
