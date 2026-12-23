"use client"

/**
 * Word collection: every word in the game, by level, and what the learner model knows about each one —
 * where it is in the cycle, its mastery, when it comes back, how it has gone. Read-only over the profile.
 * Tap a word for its card (definition, example, history, and its pronunciation).
 */
import { useEffect, useState } from "react"
import { WORD_LISTS } from "@/data/words"
import { describeDue, wordStatus } from "@/lib/mastery"
import { useAnnouncer } from "@/hooks/use-announcer"
import type { WordData } from "@/types/game"
import { bucketOf, type Difficulty, type LearnerProfile, type WordStat, type WordStatus } from "@/types/learner"
import { ArrowLeft, Volume2, X, BookOpen } from "lucide-react"

const STATUS: Record<WordStatus, { label: string; chip: string; dot: string }> = {
  new: { label: "New", chip: "border-white/10 bg-white/[0.04] text-white/55", dot: "bg-white/25" },
  learning: { label: "Learning", chip: "border-sky-400/30 bg-sky-400/10 text-sky-50", dot: "bg-sky-400" },
  due: { label: "Due", chip: "border-violet-400/40 bg-violet-400/15 text-violet-50", dot: "bg-violet-400" },
  struggling: { label: "Tricky", chip: "border-rose-400/40 bg-rose-400/15 text-rose-50", dot: "bg-rose-400" },
  mastered: { label: "Mastered", chip: "border-emerald-400/40 bg-emerald-400/15 text-emerald-50", dot: "bg-emerald-400" },
}
const ORDER: WordStatus[] = ["due", "struggling", "learning", "mastered", "new"]

const TABS: { id: Difficulty; label: string }[] = [
  { id: "easy", label: "Beginner" },
  { id: "medium", label: "Intermediate" },
  { id: "hard", label: "Advanced" },
]

function Bars({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`inline-flex gap-[2px] ${className}`} aria-label={`Mastery ${value} of 5`} role="img">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={`h-1.5 w-2 rounded-[2px] ${i < value ? "bg-emerald-400" : "bg-white/15"}`} />
      ))}
    </span>
  )
}

function seconds(ms: number) {
  return `${(ms / 1000).toFixed(1)} s`
}

/** The example sentence with the word itself picked out. */
function Example({ text, word }: { text: string; word: string }) {
  const parts = text.split(new RegExp(`(\\b${word}[a-z]*)`, "i"))
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <b key={i} className="text-amber-200 not-italic">
            {p}
          </b>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  )
}

function WordCard({ word, stat, now, onClose, onListen }: { word: WordData; stat?: WordStat; now: number; onClose: () => void; onListen: () => void }) {
  const status = wordStatus(stat, now)
  const s = STATUS[status]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const rows: [string, string][] = stat
    ? [
        ["Seen", String(stat.exposures)],
        ["Won", String(stat.completes)],
        ["Missed", String(stat.misses)],
        ["Fastest", stat.bestMs ? seconds(stat.bestMs) : "—"],
        ["Hints used", String(stat.hints ?? 0)],
        ["Comes back", stat.exposures ? describeDue(stat, now) : "—"],
      ]
    : []

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="word-card-title"
        className="fx-report w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/95 p-5 shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="word-card-title" className="text-4xl font-black tracking-wide text-white uppercase">
              {word.word}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.chip}`}>{s.label}</span>
              {word.topic && <span className="rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-white/50">{word.topic}</span>}
              <Bars value={stat?.mastery ?? 0} className="ml-1" />
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              autoFocus
              onClick={onListen}
              className="h-10 w-10 inline-flex items-center justify-center rounded-full border border-amber-300/40 bg-amber-300/15 text-amber-200 hover:bg-amber-300/30 active:scale-95"
              aria-label={`Hear "${word.word}"`}
            >
              <Volume2 className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 w-10 inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70 hover:bg-white/15 active:scale-95"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <p className="mt-4 text-white/85 leading-snug">{word.definition}</p>
        {word.example && (
          <p className="mt-2 text-sm italic text-white/55 leading-snug">
            &ldquo;
            <Example text={word.example} word={word.word} />
            &rdquo;
          </p>
        )}
        {stat && stat.exposures > 0 ? (
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {rows.map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white/[0.05] px-2.5 py-2">
                <dt className="text-[10px] uppercase tracking-widest text-white/40">{k}</dt>
                <dd className="text-sm font-bold text-white tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-sm text-white/45">Not met yet — it will fall in a game soon.</p>
        )}
      </div>
    </div>
  )
}

export function WordCollection({ profile, onBack }: { profile: LearnerProfile | null; onBack: () => void }) {
  const [tab, setTab] = useState<Difficulty>("easy")
  const [filter, setFilter] = useState<WordStatus | "all">("all")
  const [open, setOpen] = useState<WordData | null>(null)
  const [now] = useState(() => Date.now())
  const announcer = useAnnouncer(undefined, { preload: false })

  const stats = profile?.wordStats ?? {}
  const all = WORD_LISTS[tab]
  const statusOf = (w: WordData) => wordStatus(stats[w.id], now)
  const counts = ORDER.reduce<Record<WordStatus, number>>(
    (acc, st) => ({ ...acc, [st]: all.filter((w) => statusOf(w) === st).length }),
    { new: 0, learning: 0, due: 0, struggling: 0, mastered: 0 },
  )
  const shown = (filter === "all" ? all : all.filter((w) => statusOf(w) === filter))
    .slice()
    .sort((a, b) => ORDER.indexOf(statusOf(a)) - ORDER.indexOf(statusOf(b)))

  // Same count as the menu: a mastered word that comes due for review is still mastered.
  const total = Object.values(WORD_LISTS).reduce((n, l) => n + l.length, 0)
  const mastered = Object.values(WORD_LISTS)
    .flat()
    .filter((w) => bucketOf(stats[w.id]) === "mastered").length

  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 text-white">
      <div className="mx-auto max-w-4xl px-3 sm:px-6 pt-4 pb-10">
        <header className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 active:scale-95"
            aria-label="Back to menu"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-amber-300" /> Word collection
            </h1>
            <p className="text-xs sm:text-sm text-white/55">
              {mastered} of {total} mastered · tap a word to hear it
            </p>
          </div>
        </header>

        <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-black/30 p-1" role="tablist" aria-label="Level">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id)
                setFilter("all")
              }}
              className={`rounded-xl py-2 text-sm font-semibold transition ${tab === t.id ? "bg-white/15 text-white shadow" : "text-white/50 hover:text-white/80"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Filter by status">
          <button
            type="button"
            onClick={() => setFilter("all")}
            aria-pressed={filter === "all"}
            className={`rounded-full border px-3 py-1 text-xs transition ${filter === "all" ? "border-white/40 bg-white/15 text-white" : "border-white/10 text-white/55"}`}
          >
            All {all.length}
          </button>
          {ORDER.filter((st) => counts[st] > 0).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(filter === st ? "all" : st)}
              aria-pressed={filter === st}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${filter === st ? STATUS[st].chip + " ring-1 ring-white/30" : "border-white/10 text-white/55"}`}
            >
              <span className={`h-2 w-2 rounded-full ${STATUS[st].dot}`} />
              {STATUS[st].label} {counts[st]}
            </button>
          ))}
        </div>

        <ul className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {shown.map((w) => {
            const st = statusOf(w)
            const stat = stats[w.id]
            return (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(w)
                    announcer.sayWord(w.id, 9)
                  }}
                  className={`w-full text-left rounded-2xl border px-3 py-2.5 transition hover:brightness-125 active:scale-[0.98] ${STATUS[st].chip}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wide text-[15px] truncate">{w.word}</span>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS[st].dot}`} aria-label={STATUS[st].label} />
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider opacity-70">
                    <span className="truncate">{st === "new" ? "New" : st === "due" ? "Due now" : stat ? describeDue(stat, now) : ""}</span>
                    <Bars value={stat?.mastery ?? 0} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {open && (
        <WordCard word={open} stat={stats[open.id]} now={now} onClose={() => setOpen(null)} onListen={() => announcer.sayWord(open.id, 9)} />
      )}
    </div>
  )
}
