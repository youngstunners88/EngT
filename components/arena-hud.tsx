"use client"

/**
 * Read-only HUD pieces shared by both shells. Each piece takes only what it shows.
 */
import type { GameState, Piece } from "@/types/game"
import type { Difficulty, Scaffold, SessionMode } from "@/types/learner"
import { blankExample } from "@/lib/scaffold"
import { Volume2, Flame, Zap, Lightbulb } from "lucide-react"
import { kindClass } from "./board-fx"

export interface AttemptView {
  typed: string
  revealed: number[]
  scaffold: Scaffold
  /** Letters the scaffold shows before any typing or hints. */
  shown: boolean[]
  canHint: boolean
  /** Wrong guesses on the current letter (drives the shake). */
  typoCount: number
}

const SCAFFOLD_LABEL: Record<Scaffold, string> = { full: "", partial: "Fill the gaps", recall: "From memory" }

const LEVEL_LABEL: Record<Difficulty, string> = { easy: "Beginner", medium: "Intermediate", hard: "Advanced" }

/** "Beginner", "Intermediate", "Advanced" or "Review" for headers. */
export function sessionLabel(difficulty: Difficulty, mode: SessionMode): string {
  return mode === "review" ? "Review" : LEVEL_LABEL[difficulty]
}

/** The target word with live typing progress, hidden letters, the fuse, and Listen / Hint. `compact` = phone. */
export function WordPanel({
  gameState,
  attempt,
  onListen,
  onHint,
  compact = false,
}: {
  gameState: GameState
  attempt: AttemptView
  onListen: () => void
  onHint: () => void
  compact?: boolean
}) {
  const { targetWord, danger, boss, fuse, fuseMax } = gameState
  const word = targetWord.word.toUpperCase()
  const fuseLow = fuse <= 3 && !gameState.gameOver
  const example = attempt.scaffold === "full" ? undefined : blankExample(targetWord.example, targetWord.word)
  const label = boss ? "Boss word" : danger ? "Danger · finish it for the light" : SCAFFOLD_LABEL[attempt.scaffold] || "Target word"
  const border = boss
    ? "border-fuchsia-400/80 boss-glow"
    : danger
      ? "border-rose-400/70 shadow-[0_0_30px_rgba(244,63,94,0.35)]"
      : "border-amber-300/40 shadow-[0_0_30px_rgba(251,191,36,0.15)]"
  const labelTone = boss ? "text-fuchsia-300" : danger ? "text-rose-300 animate-pulse" : "text-amber-300/80"

  // Letters scale with the panel's width (container units), so a 10-letter word never overflows.
  const perLetter = (100 / (word.length * 0.95)).toFixed(2)
  const fontSize = compact ? `min(1.9rem, ${perLetter}cqw)` : `min(3.5rem, ${perLetter}cqw)`
  const letters = (
    <div style={{ containerType: "inline-size" }}>
    <div
      key={attempt.typoCount > 0 ? `typo-${attempt.typoCount}` : "steady"}
      className={`target-letters flex justify-center font-black leading-none ${attempt.typoCount > 0 ? "fx-typo" : ""} ${compact ? "gap-[0.08em]" : "gap-[0.1em] my-4"}`}
      style={{ fontSize }}
      aria-hidden
    >
      {word.split("").map((ch, i) => {
        const done = i < attempt.typed.length
        const next = i === attempt.typed.length
        const visible = done || attempt.shown[i] || attempt.revealed.includes(i)
        const hinted = !done && attempt.revealed.includes(i)
        return (
          <span
            key={`${word}-${i}`}
            className={`relative inline-flex justify-center min-w-[0.72em] transition-all duration-150 ${
              done
                ? "text-emerald-300 -translate-y-0.5 drop-shadow-[0_0_12px_rgba(110,231,183,0.9)]"
                : !visible
                  ? "text-transparent"
                  : hinted
                    ? "text-sky-200"
                    : next
                      ? "text-white drop-shadow-[0_0_14px_rgba(253,224,71,0.8)]"
                      : "text-white/50"
            }`}
          >
            {visible ? ch : "·"}
            {!visible && <span className={`absolute inset-x-[8%] bottom-[0.06em] h-[0.09em] rounded-full ${next ? "bg-amber-300" : "bg-white/35"}`} />}
            {visible && next && !done && <span className="absolute inset-x-[8%] -bottom-[0.08em] h-[0.06em] rounded-full bg-amber-300/80" />}
          </span>
        )
      })}
    </div>
    </div>
  )

  const fuseBar = (
    <div
      className={`h-1 rounded-full bg-white/10 overflow-hidden ${compact ? "mt-1" : "mt-3"}`}
      role="meter"
      aria-label="Pieces left before the word times out"
      aria-valuemin={0}
      aria-valuemax={fuseMax}
      aria-valuenow={fuse}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${fuseLow ? "bg-rose-500 fuse-low" : boss ? "bg-fuchsia-400" : "bg-amber-300"}`}
        style={{ width: `${Math.max(0, Math.min(1, fuse / Math.max(1, fuseMax))) * 100}%` }}
      />
    </div>
  )

  const buttonBase = "shrink-0 inline-flex items-center justify-center gap-1 rounded-full border transition active:scale-95"
  const listenBtn = (
    <button
      type="button"
      onClick={onListen}
      aria-label="Hear the target word"
      title="Hear it (Enter)"
      className={`${buttonBase} bg-amber-300/15 hover:bg-amber-300/30 text-amber-200 border-amber-300/40 ${compact ? "h-9 w-9" : "px-3 py-1.5 text-xs font-semibold"}`}
    >
      <Volume2 className="w-4 h-4" />
      {!compact && "Listen"}
    </button>
  )
  const hintBtn = (
    <button
      type="button"
      onClick={onHint}
      disabled={!attempt.canHint}
      aria-label="Reveal the next letter"
      title="Reveal a letter (/)"
      className={`${buttonBase} bg-sky-300/10 hover:bg-sky-300/25 text-sky-200 border-sky-300/40 disabled:opacity-30 disabled:pointer-events-none ${
        compact ? "h-9 w-9" : "px-3 py-1.5 text-xs font-semibold"
      }`}
    >
      <Lightbulb className="w-4 h-4" />
      {!compact && "Hint"}
    </button>
  )

  if (compact) {
    return (
      <div className={`relative rounded-2xl border ${border} bg-slate-950/75 backdrop-blur-md px-2.5 py-1.5 transition-colors`}>
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            {letters}
            <p className="mt-1 text-[11px] leading-tight text-white/75 truncate">
              {(boss || danger || attempt.scaffold !== "full") && <b className={`mr-1 uppercase tracking-wider text-[9px] ${labelTone}`}>{boss ? "Boss" : danger ? "Danger" : SCAFFOLD_LABEL[attempt.scaffold]} ·</b>}
              {targetWord.definition}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            {listenBtn}
            {attempt.scaffold !== "full" && hintBtn}
          </div>
        </div>
        {fuseBar}
        <span className="sr-only" aria-live="polite">
          {attempt.typed.length} of {word.length} letters typed
        </span>
      </div>
    )
  }

  return (
    <div className={`relative rounded-2xl border ${border} bg-slate-950/70 backdrop-blur-md p-5 transition-colors`}>
      <div className="flex items-center justify-between gap-2">
        <div className={`uppercase tracking-[0.25em] font-bold text-[11px] ${labelTone}`}>{label}</div>
        <div className="flex gap-1.5">
          {attempt.scaffold !== "full" && hintBtn}
          {listenBtn}
        </div>
      </div>
      {letters}
      <p className="text-center text-white/75 text-sm leading-snug">{targetWord.definition}</p>
      {example && <p className="mt-1.5 text-center text-white/50 text-xs italic leading-snug">&ldquo;{example}&rdquo;</p>}
      {fuseBar}
      <div className="mt-1.5 flex items-baseline justify-between gap-2 whitespace-nowrap text-[10px] uppercase tracking-wider text-white/40">
        <span className={fuseLow ? "text-rose-300 font-bold" : ""}>
          {fuse} piece{fuse === 1 ? "" : "s"} left
        </span>
        <span className="truncate">
          Type → <b className="text-cyan-300">strike</b> · spell → <b className="text-amber-300">burst</b>
        </span>
      </div>
      <span className="sr-only" aria-live="polite">
        {attempt.typed.length} of {word.length} letters typed
      </span>
    </div>
  )
}

/** A piece drawn at its true shape (blocks normalised to their bounding box). `dim` = the hold is spent. */
export function PiecePreview({ piece, size = 22, dim = false }: { piece: Piece | null; size?: number; dim?: boolean }) {
  if (!piece) return <div style={{ height: size * 2 + 3 }} />
  const minRow = Math.min(...piece.blocks.map((b) => b.row))
  const minCol = Math.min(...piece.blocks.map((b) => b.col))
  const rows = Math.max(...piece.blocks.map((b) => b.row)) - minRow + 1
  const cols = Math.max(...piece.blocks.map((b) => b.col)) - minCol + 1
  const gap = Math.max(2, Math.round(size / 8))
  return (
    <div
      className={`grid transition-opacity ${dim ? "opacity-35 grayscale" : ""}`}
      style={{ gap, gridTemplateColumns: `repeat(${cols}, ${size}px)`, gridTemplateRows: `repeat(${rows}, ${size}px)` }}
      aria-label={`${piece.shape} piece`}
      role="img"
    >
      {Array.from({ length: rows * cols }, (_, i) => {
        const r = Math.floor(i / cols) + minRow
        const c = (i % cols) + minCol
        const b = piece.blocks.find((x) => x.row === r && x.col === c)
        return (
          <div
            key={i}
            className={b ? `cell-locked ${piece.color} rounded-[3px] flex items-center justify-center font-bold leading-none${kindClass(b.kind)}` : ""}
            style={{ fontSize: Math.round(size * 0.55) }}
          >
            {b?.letter}
          </div>
        )
      })}
    </div>
  )
}

/** Hold slot. */
export function HoldBox({ piece, used, size = 18, compact = false }: { piece: Piece | null; used: boolean; size?: number; compact?: boolean }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md flex flex-col items-center ${compact ? "p-1.5 gap-1" : "p-3 gap-2"}`}>
      <span className={`uppercase tracking-widest text-white/45 ${compact ? "text-[8px]" : "text-[10px]"}`}>{compact ? "Hold" : "Hold · Shift"}</span>
      <div className="flex items-center justify-center" style={{ minHeight: size * 2 + 4 }}>
        {piece ? <PiecePreview piece={piece} size={size} dim={used} /> : <span className={`text-white/25 ${compact ? "text-[9px]" : "text-[11px]"}`}>empty</span>}
      </div>
    </div>
  )
}

/** The next pieces, nearest first. */
export function QueueBox({ pieces, size = 16, compact = false }: { pieces: Piece[]; size?: number; compact?: boolean }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md flex flex-col items-center ${compact ? "p-1.5 gap-1.5" : "p-3 gap-3"}`}>
      <span className={`uppercase tracking-widest text-white/45 ${compact ? "text-[8px]" : "text-[10px]"}`}>Next</span>
      {pieces.map((p, i) => (
        <div key={i} className={i === 0 ? "" : "opacity-60 scale-90"}>
          <PiecePreview piece={p} size={i === 0 ? size : Math.round(size * 0.85)} />
        </div>
      ))}
    </div>
  )
}

/** Combo + streak: the two things that should make you greedy. `vertical` = phone side column. */
export function HeatMeter({ gameState, compact = false, vertical = false }: { gameState: GameState; compact?: boolean; vertical?: boolean }) {
  const { combo, streak } = gameState
  const box = compact ? "px-1.5 py-1" : "p-3"
  return (
    <div className={`flex ${vertical ? "flex-col" : ""} ${compact ? "gap-1.5" : "gap-3"}`}>
      <div className={`flex-1 rounded-xl border text-center transition-all ${box} ${combo >= 2 ? "border-violet-400/70 bg-violet-500/20 combo-hot" : "border-white/10 bg-white/5"}`}>
        <div className={`flex items-center justify-center gap-0.5 font-black ${compact ? "text-sm" : "text-3xl"} ${combo >= 2 ? "text-violet-200" : "text-white/40"}`}>
          <Zap className={compact ? "w-3 h-3" : "w-5 h-5"} />×{Math.max(combo, 0)}
        </div>
        <div className={`uppercase tracking-widest text-white/50 ${compact ? "text-[7px]" : "text-[10px]"}`}>Combo</div>
      </div>
      <div className={`flex-1 rounded-xl border text-center transition-all ${box} ${streak >= 3 ? "border-orange-400/70 bg-orange-500/20" : "border-white/10 bg-white/5"}`}>
        <div className={`flex items-center justify-center gap-0.5 font-black ${compact ? "text-sm" : "text-3xl"} ${streak >= 3 ? "text-orange-200" : streak > 0 ? "text-amber-200" : "text-white/40"}`}>
          <Flame className={`${compact ? "w-3 h-3" : "w-5 h-5"} ${streak >= 3 ? "animate-pulse" : ""}`} />
          {streak}
        </div>
        <div className={`uppercase tracking-widest text-white/50 ${compact ? "text-[7px]" : "text-[10px]"}`}>Streak</div>
      </div>
    </div>
  )
}

export function Stat({ label, value, tone = "text-white", big = false }: { label: string; value: string | number; tone?: string; big?: boolean }) {
  return (
    <div className="text-center">
      <div className={`font-black tabular-nums leading-none ${tone} ${big ? "text-4xl" : "text-2xl"}`}>{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-widest text-white/45">{label}</div>
    </div>
  )
}

export function Legend() {
  return (
    <div className="space-y-2 text-xs text-white/60">
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded cell-gem shrink-0" /><span><b className="text-amber-200">Gem</b>: clear it, get paid (two at once: jackpot)</span></p>
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded cell-snare shrink-0" /><span><b className="text-rose-300">Snare</b>: raises the floor unless its line clears</span></p>
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-white shrink-0 shadow-[0_0_8px_white]" /><span><b className="text-white">Light</b>: a word in danger wipes the floor</span></p>
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-fuchsia-500 shrink-0 shadow-[0_0_8px_rgba(217,70,239,0.9)]" /><span><b className="text-fuchsia-300">Boss</b>: every 5 levels a long word — spell it for 3 rows of light</span></p>
    </div>
  )
}
