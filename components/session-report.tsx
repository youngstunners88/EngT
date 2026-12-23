"use client"

/**
 * End-of-run report card, for both shells: the score (and whether it is a record), what the run did,
 * and what happened to every word — how it was won or lost and how its mastery moved. Read-only:
 * the session hook decides when it shows, the shell decides what the buttons do.
 */
import type { GameState } from "@/types/game"
import type { AttemptOutcome } from "@/types/learner"
import type { RunWord } from "@/hooks/use-learning-session"
import { Sparkles, Zap, Clock, Skull, Flame, Trophy, RotateCcw, Home } from "lucide-react"

const OUTCOME: Record<AttemptOutcome, { label: string; icon: typeof Sparkles; tone: string }> = {
  burst: { label: "Burst", icon: Sparkles, tone: "text-amber-300" },
  strike: { label: "Strike", icon: Zap, tone: "text-cyan-300" },
  timeout: { label: "Timed out", icon: Clock, tone: "text-rose-300" },
  game_over: { label: "Buried", icon: Skull, tone: "text-white/50" },
}

function MasteryBar({ before, after }: { before: number; after: number }) {
  return (
    <span className="inline-flex gap-[3px]" aria-label={`Mastery ${before} to ${after} of 5`} role="img">
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < after
        const gained = filled && i >= before
        const lost = !filled && i < before
        return (
          <span
            key={i}
            className={`h-2 w-3 rounded-sm ${gained ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : filled ? "bg-white/70" : lost ? "bg-rose-500/60" : "bg-white/15"}`}
          />
        )
      })}
    </span>
  )
}

export function SessionReport({
  gameState,
  runLog,
  best,
  dayStreak,
  isReview,
  onRestart,
  onMenu,
}: {
  gameState: GameState
  runLog: RunWord[]
  best: { previous: number; isNew: boolean } | null
  dayStreak: number
  isReview: boolean
  onRestart: () => void
  onMenu: () => void
}) {
  const { stats } = gameState
  const chips: [string, number | string][] = [
    ["Level", gameState.level],
    ["Lines", gameState.lines],
    ["Words", gameState.wordsCompleted],
    ["Best streak", stats.maxStreak],
  ]
  if (stats.maxCombo > 1) chips.push(["Best combo", `×${stats.maxCombo}`])
  if (stats.gems) chips.push(["Gems", stats.gems])
  if (stats.bosses) chips.push(["Bosses", stats.bosses])
  if (stats.perfects) chips.push(["Perfect clears", stats.perfects])
  if (stats.redemptions) chips.push(["Rescues", stats.redemptions])

  const won = runLog.filter((w) => w.outcome === "burst" || w.outcome === "strike").length
  const firstWins = runLog.filter((w) => w.firstWin).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="fx-report w-full max-w-md max-h-full flex flex-col rounded-3xl border border-white/15 bg-slate-900/95 shadow-[0_30px_80px_rgba(0,0,0,0.6)] overflow-hidden">
        {/* Score */}
        <div className="shrink-0 px-5 pt-5 pb-4 text-center bg-gradient-to-b from-amber-400/10 to-transparent">
          <h2 id="report-title" className="text-[11px] uppercase tracking-[0.3em] text-white/50">
            {isReview ? "Review run" : "Run report"}
          </h2>
          <div className="mt-1 text-5xl font-black tabular-nums text-amber-300 leading-none">{gameState.score.toLocaleString()}</div>
          {best?.isNew ? (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-300 text-slate-950 px-3 py-1 text-xs font-black uppercase tracking-wider">
              <Trophy className="w-3.5 h-3.5" /> New best
              {best.previous > 0 && <span className="font-semibold normal-case tracking-normal">(was {best.previous.toLocaleString()})</span>}
            </div>
          ) : best && best.previous > 0 ? (
            <div className="mt-2 text-xs text-white/50">Best: {best.previous.toLocaleString()}</div>
          ) : null}
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {chips.map(([label, value]) => (
              <span key={label} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/60">
                {label} <b className="text-white tabular-nums">{value}</b>
              </span>
            ))}
          </div>
        </div>

        {/* Words */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-2">
          <div className="flex items-baseline justify-between px-1 pb-1.5 text-[10px] uppercase tracking-widest text-white/40">
            <span>
              Words · {won}/{runLog.length} won{firstWins > 0 ? ` · ${firstWins} new` : ""}
            </span>
            <span>Mastery</span>
          </div>
          {runLog.length === 0 ? (
            <p className="py-4 text-center text-sm text-white/45">No words finished this run. Spell one on the board or type it to strike.</p>
          ) : (
            <ul className="space-y-1">
              {runLog.map((w) => {
                const o = OUTCOME[w.outcome]
                const Icon = o.icon
                return (
                  <li key={w.key} className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-2.5 py-1.5">
                    <Icon className={`w-4 h-4 shrink-0 ${o.tone}`} aria-label={o.label} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold tracking-wide text-white uppercase text-sm">{w.word.word}</span>
                        {w.firstWin && <span className="rounded bg-emerald-400/20 text-emerald-300 px-1 text-[9px] font-bold uppercase tracking-wider">First win</span>}
                      </div>
                      <div className="text-[11px] text-white/45 truncate">{w.word.definition}</div>
                    </div>
                    <MasteryBar before={w.masteryBefore} after={w.masteryAfter} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Way back in */}
        <div className="shrink-0 px-4 pt-2 pb-4 border-t border-white/10">
          {dayStreak > 0 && (
            <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs text-orange-200/80">
              <Flame className="w-3.5 h-3.5 text-orange-400" /> {dayStreak}-day streak — come back tomorrow to keep it
            </p>
          )}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              autoFocus
              onClick={onRestart}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-3 font-black text-slate-950 shadow-lg shadow-orange-900/40 active:scale-[0.98] transition"
            >
              <RotateCcw className="w-4 h-4" /> Play again <span className="hidden sm:inline text-[10px] font-semibold opacity-70">Enter</span>
            </button>
            <button
              type="button"
              onClick={onMenu}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 font-semibold text-white hover:bg-white/20 active:scale-[0.98] transition"
            >
              <Home className="w-4 h-4" /> Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
