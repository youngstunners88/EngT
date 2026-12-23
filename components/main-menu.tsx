"use client"

/**
 * Main menu: who you are as a learner (day streak, words mastered, best score), the way into a review run
 * when words are waiting, the three levels with their progress, and the word collection.
 * Presentational: everything shown comes from the learner summary.
 */
import type { Difficulty, LearnerSummary } from "@/types/learner"
import { Sparkles, BookOpen, Zap, Crown, Flame, Trophy, RotateCcw, Library, Keyboard, Hand } from "lucide-react"

interface MainMenuProps {
  summary: LearnerSummary | null
  onStartGame: (difficulty: Difficulty) => void
  onReview: () => void
  onCollection: () => void
}

/** A review run needs enough words to be worth it. */
const REVIEW_MIN = 3

const LEVELS: {
  id: Difficulty
  title: string
  blurb: string
  cta: string
  icon: typeof BookOpen
  tone: { border: string; icon: string; title: string; bar: string; button: string }
}[] = [
  {
    id: "easy",
    title: "Beginner",
    blurb: "3–4 letter words, gentle pace",
    cta: "Start Learning",
    icon: BookOpen,
    tone: {
      border: "border-emerald-500/30 hover:border-emerald-400/60",
      icon: "bg-emerald-500/20 text-emerald-300",
      title: "text-emerald-200",
      bar: "bg-emerald-400",
      button: "from-emerald-600 to-teal-600 group-hover:from-emerald-500 group-hover:to-teal-500 shadow-emerald-900/30",
    },
  },
  {
    id: "medium",
    title: "Intermediate",
    blurb: "5–6 letter words, steady challenge",
    cta: "Start Challenge",
    icon: Zap,
    tone: {
      border: "border-amber-500/30 hover:border-amber-400/60",
      icon: "bg-amber-500/20 text-amber-300",
      title: "text-amber-200",
      bar: "bg-amber-400",
      button: "from-amber-600 to-orange-600 group-hover:from-amber-500 group-hover:to-orange-500 shadow-amber-900/30",
    },
  },
  {
    id: "hard",
    title: "Advanced",
    blurb: "6–9 letter words for word masters",
    cta: "Start Mastery",
    icon: Crown,
    tone: {
      border: "border-rose-500/30 hover:border-rose-400/60",
      icon: "bg-rose-500/20 text-rose-300",
      title: "text-rose-200",
      bar: "bg-rose-400",
      button: "from-rose-600 to-pink-600 group-hover:from-rose-500 group-hover:to-pink-500 shadow-rose-900/30",
    },
  },
]

export function MainMenu({ summary, onStartGame, onReview, onCollection }: MainMenuProps) {
  const returning = !!summary && summary.totalSessions > 0
  const bestOverall = summary ? Math.max(0, ...Object.values(summary.bestScores).map((n) => n ?? 0)) : 0
  const canReview = !!summary && summary.reviewCount >= REVIEW_MIN

  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 flex items-center justify-center px-4 py-6 sm:py-8 overflow-hidden relative text-white">
      {/* Ambient background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl animate-float" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl animate-float" style={{ animationDelay: "-1.5s" }} />
      </div>

      <div className="max-w-3xl w-full relative z-10">
        {/* Title */}
        <div className="text-center mb-5 sm:mb-6">
          <div className="inline-flex items-center gap-2 sm:gap-3">
            <Sparkles className="w-7 h-7 sm:w-10 sm:h-10 text-amber-400 animate-subtle-bounce" />
            <h1 className="text-4xl sm:text-6xl font-black bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-200 bg-clip-text text-transparent drop-shadow-lg">
              Letter Tetris
            </h1>
            <Sparkles className="w-7 h-7 sm:w-10 sm:h-10 text-amber-400 animate-subtle-bounce" style={{ animationDelay: "-1s" }} />
          </div>
          <p className="mt-2 text-base sm:text-xl text-purple-200/80 font-light tracking-wide">Learn English words with falling letters</p>
        </div>

        <div className={`grid gap-3 ${returning && canReview ? "md:grid-cols-2" : ""} ${returning || canReview ? "mb-3" : ""}`}>
        {/* Player card */}
        {returning && summary && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-md">
            <div className="text-center">
              <div className={`flex items-center justify-center gap-1 text-2xl font-black tabular-nums ${summary.dayStreak > 0 ? "text-orange-300" : "text-white/40"}`}>
                <Flame className={`w-5 h-5 ${summary.dayStreak > 0 ? "text-orange-400" : ""}`} />
                {summary.dayStreak}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/45">Day streak</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-black tabular-nums text-emerald-300">
                {summary.masteredCount}
                <span className="text-sm text-white/35">/{summary.totalWords}</span>
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/45">Mastered</div>
            </div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-1 text-2xl font-black tabular-nums text-amber-300">
                <Trophy className="w-4 h-4" />
                {bestOverall.toLocaleString()}
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/45">Best score</div>
            </div>
          </div>
        )}

        {/* Review run */}
        {canReview && summary && (
          <button
            type="button"
            onClick={onReview}
            className="group w-full flex items-center gap-3 rounded-2xl border border-sky-400/40 bg-gradient-to-r from-sky-500/20 to-violet-500/20 px-4 py-3 text-left transition hover:border-sky-300/70 hover:from-sky-500/30 hover:to-violet-500/30 active:scale-[0.99]"
          >
            <span className="p-2 rounded-xl bg-sky-400/20 text-sky-200">
              <RotateCcw className="w-5 h-5" />
            </span>
            <span className="flex-1">
              <span className="block font-bold text-sky-100">Review {summary.reviewCount} words</span>
              <span className="block text-xs text-sky-100/60">Due or tricky words, at an easy pace</span>
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-200/80 group-hover:text-sky-100">Go</span>
          </button>
        )}
        </div>

        {/* Levels */}
        <div className="grid gap-3 md:grid-cols-3">
          {LEVELS.map((lvl) => {
            const p = summary?.byDifficulty[lvl.id]
            const best = summary?.bestScores[lvl.id]
            const Icon = lvl.icon
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onStartGame(lvl.id)}
                className={`group w-full text-left rounded-2xl border bg-slate-950/40 backdrop-blur-md p-4 transition flex flex-col ${lvl.tone.border}`}
              >
                <div className="flex items-center md:items-start gap-3">
                  <span className={`p-2.5 rounded-xl ${lvl.tone.icon}`}>
                    <Icon className="w-6 h-6" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-lg font-bold ${lvl.tone.title}`}>{lvl.title}</span>
                    <span className="block text-sm text-white/55">{lvl.blurb}</span>
                  </span>
                </div>
                {best ? (
                  <div className="mt-2 flex items-center gap-1 text-xs text-white/55">
                    <Trophy className="w-3.5 h-3.5 text-amber-300/80" /> Best <b className="tabular-nums text-white/85">{best.toLocaleString()}</b>
                  </div>
                ) : null}
                <span className="hidden md:block md:flex-1 md:min-h-3" aria-hidden />
                {p && p.seen > 0 && (
                  <div className="mt-2.5">
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden flex">
                      <div className={`h-full ${lvl.tone.bar}`} style={{ width: `${(p.mastered / p.total) * 100}%` }} />
                      <div className={`h-full ${lvl.tone.bar} opacity-35`} style={{ width: `${((p.seen - p.mastered) / p.total) * 100}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-white/45">
                      <span>
                        {p.mastered} mastered · {p.seen} met · {p.total} words
                      </span>
                      {p.due > 0 && <span className="text-violet-300">{p.due} due</span>}
                    </div>
                  </div>
                )}
                <span
                  className={`mt-3 flex w-full items-center justify-center rounded-xl bg-gradient-to-r py-2.5 text-sm font-semibold text-white shadow-lg transition ${lvl.tone.button}`}
                >
                  {lvl.cta}
                </span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onCollection}
          className="mt-3 w-full flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] py-3 text-sm font-semibold text-white/85 transition hover:bg-white/[0.12] active:scale-[0.99]"
        >
          <Library className="w-4 h-4 text-amber-300" /> Word collection
        </button>

        {/* How to play */}
        <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-purple-100/75">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-white/90">
            <Sparkles className="w-4 h-4 text-amber-400" /> How to play
          </h2>
          <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
            <li>• Falling pieces carry the target word&apos;s letters.</li>
            <li>
              • Spell it across or down on the board to <b className="text-amber-300">burst</b> it.
            </li>
            <li>
              • Or type it to <b className="text-cyan-300">strike</b> its letters away.
            </li>
            <li>• Beat the fuse. Stuck? Listen, or take a hint.</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" /> ← → ↓ move · ↑ rotate · Space drop · Shift hold · Enter hear · Esc pause
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Hand className="w-3.5 h-3.5" /> Phone: tap the word to type
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
