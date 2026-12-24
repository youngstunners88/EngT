"use client"

/**
 * Read-only HUD pieces shared by both shells. Each piece takes only what it shows.
 */
import type { GameState, Piece } from "@/types/game"
import { Volume2, Flame, Zap } from "lucide-react"
import { kindClass } from "./board-fx"

/** The target word with live typing progress. `compact` = phone. */
export function WordPanel({
  gameState,
  typedWord,
  onListen,
  compact = false,
}: {
  gameState: GameState
  typedWord: string
  onListen: () => void
  compact?: boolean
}) {
  const word = gameState.targetWord.word.toUpperCase()
  return (
    <div
      className={`relative rounded-2xl border ${
        gameState.danger ? "border-rose-400/70 shadow-[0_0_30px_rgba(244,63,94,0.35)]" : "border-amber-300/40 shadow-[0_0_30px_rgba(251,191,36,0.15)]"
      } bg-slate-950/70 backdrop-blur-md ${compact ? "px-3 py-2" : "p-5"} transition-colors`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`uppercase tracking-[0.25em] font-bold ${compact ? "text-[9px]" : "text-[11px]"} ${gameState.danger ? "text-rose-300 animate-pulse" : "text-amber-300/80"}`}>
          {gameState.danger ? "Danger · finish it for the light" : "Target word"}
        </div>
        <button
          onClick={onListen}
          aria-label="Hear the target word"
          className={`shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-300/15 hover:bg-amber-300/30 active:scale-95 text-amber-200 border border-amber-300/40 transition ${
            compact ? "h-8 w-8 justify-center" : "px-3 py-1.5 text-xs font-semibold"
          }`}
        >
          <Volume2 className="w-4 h-4" />
          {!compact && "Listen"}
        </button>
      </div>
      <div className={`flex justify-center font-black tracking-[0.12em] ${compact ? "text-3xl my-0.5" : "text-5xl xl:text-6xl my-3"}`}>
        {word.split("").map((ch, i) => {
          const done = i < typedWord.length
          const next = i === typedWord.length
          return (
            <span
              key={`${word}-${i}`}
              className={`inline-block transition-all duration-150 ${
                done
                  ? "text-emerald-300 -translate-y-1 drop-shadow-[0_0_12px_rgba(110,231,183,0.9)]"
                  : next
                    ? "text-white drop-shadow-[0_0_14px_rgba(253,224,71,0.8)]"
                    : "text-white/45"
              }`}
            >
              {ch}
            </span>
          )
        })}
      </div>
      <p className={`text-center text-white/70 ${compact ? "text-[11px] truncate" : "text-sm leading-snug"}`}>{gameState.targetWord.definition}</p>
      {!compact && (
        <p className="mt-3 text-center text-[11px] text-white/40">
          Type it to <b className="text-cyan-300">strike</b> its letters · spell it →/↓ on the board to <b className="text-amber-300">burst</b> it
        </p>
      )}
    </div>
  )
}

/** A small preview of a piece (Next, Hold). `dim`: shown greyed out, e.g. Hold already used for this piece. */
export function NextPiece({ piece, size = 22, dim = false }: { piece: Piece | null; size?: number; dim?: boolean }) {
  if (!piece) return null
  const rows = Math.max(...piece.blocks.map((b) => b.row)) + 1
  const cols = Math.max(...piece.blocks.map((b) => b.col)) + 1
  return (
    <div
      className={`grid gap-[3px] transition-opacity${dim ? " opacity-35 grayscale" : ""}`}
      style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, gridTemplateRows: `repeat(${rows}, ${size}px)` }}
    >
      {Array.from({ length: rows * cols }, (_, i) => {
        const b = piece.blocks.find((x) => x.row === Math.floor(i / cols) && x.col === i % cols)
        return (
          <div
            key={i}
            className={b ? `cell-locked ${piece.color} rounded-[4px] flex items-center justify-center font-bold${kindClass(b.kind)}` : ""}
            style={{ fontSize: size * 0.5 }}
          >
            {b?.letter}
          </div>
        )
      })}
    </div>
  )
}

/** Combo + streak: the two things that should make you greedy. */
export function HeatMeter({ gameState, compact = false }: { gameState: GameState; compact?: boolean }) {
  const { combo, streak } = gameState
  return (
    <div className={`flex ${compact ? "gap-1.5" : "gap-3"}`}>
      <div
        className={`flex-1 rounded-xl border text-center transition-all ${compact ? "px-2 py-1" : "p-3"} ${
          combo >= 2 ? "border-violet-400/70 bg-violet-500/20 combo-hot" : "border-white/10 bg-white/5"
        }`}
      >
        <div className={`flex items-center justify-center gap-1 font-black ${compact ? "text-base" : "text-3xl"} ${combo >= 2 ? "text-violet-200" : "text-white/40"}`}>
          <Zap className={compact ? "w-3.5 h-3.5" : "w-5 h-5"} />×{Math.max(combo, 0)}
        </div>
        <div className={`uppercase tracking-widest text-white/50 ${compact ? "text-[8px]" : "text-[10px]"}`}>Combo</div>
      </div>
      <div
        className={`flex-1 rounded-xl border text-center transition-all ${compact ? "px-2 py-1" : "p-3"} ${
          streak >= 3 ? "border-orange-400/70 bg-orange-500/20" : "border-white/10 bg-white/5"
        }`}
      >
        <div className={`flex items-center justify-center gap-1 font-black ${compact ? "text-base" : "text-3xl"} ${streak >= 3 ? "text-orange-200" : streak > 0 ? "text-amber-200" : "text-white/40"}`}>
          <Flame className={`${compact ? "w-3.5 h-3.5" : "w-5 h-5"} ${streak >= 3 ? "animate-pulse" : ""}`} />
          {streak}
        </div>
        <div className={`uppercase tracking-widest text-white/50 ${compact ? "text-[8px]" : "text-[10px]"}`}>Word streak</div>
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
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded cell-gem shrink-0" /><span><b className="text-amber-200">Gem</b>: clear it, get paid</span></p>
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded cell-snare shrink-0" /><span><b className="text-rose-300">Snare</b>: raises the floor unless its line clears</span></p>
      <p className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-white shrink-0 shadow-[0_0_8px_white]" /><span><b className="text-white">Light</b>: a word in danger wipes the floor</span></p>
    </div>
  )
}
