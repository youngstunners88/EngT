"use client"

/**
 * End of a run: the Word Book. Words spoken / spelled / typed / burst / missed, Fevers, bosses beaten,
 * and a "Say them again" rapid-fire round over the words that weren't spoken (speaking practice that feeds SM-2).
 */
import { createPortal } from "react-dom"
import { asset } from "@/lib/static-build"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { GameState, WordData } from "@/types/game"
import type { AnnouncerApi } from "@/hooks/use-announcer"
import { type SpeechOutcome, useSpeechCheck } from "@/hooks/use-speech-check"
import { WORD_LISTS } from "@/data/words"
import { Mic, RotateCcw, Volume2, Check, X, Skull, Flame, BookOpen } from "lucide-react"

const ALL = new Map(Object.values(WORD_LISTS).flat().map((w) => [w.id, w]))

interface Props {
  gameState: GameState
  announcer: AnnouncerApi
  onRestart: () => void
  /** A review attempt: record it (spoken event; correct → completion with quality 5). */
  onReview: (word: WordData, r: SpeechOutcome, attempts: number) => void
  compact?: boolean
}

export function RunSummary({ gameState, announcer, onRestart, onReview, compact = false }: Props) {
  const h = gameState.history
  const count = (how: string) => h.filter((x) => x.how === how).length
  const review = useMemo(() => {
    const seen = new Set<string>()
    const list: WordData[] = []
    for (const x of h) {
      if ((x.how === "missed" || x.how === "typed" || x.how === "burst") && !seen.has(x.wordId)) {
        seen.add(x.wordId)
        list.push(ALL.get(x.wordId) ?? { id: x.wordId, word: x.word, definition: "" })
      }
    }
    if (!seen.has(gameState.targetWord.id)) list.push(gameState.targetWord)
    return list.slice(0, 6)
  }, [h, gameState.targetWord])

  const [mode, setMode] = useState<"summary" | "review">("summary")
  const [idx, setIdx] = useState(0)
  const [results, setResults] = useState<Record<string, "correct" | "close" | "wrong">>({})
  const [attempts, setAttempts] = useState(0)
  const current = review[idx]

  const onResult = useCallback(
    (r: SpeechOutcome) => {
      if (!current) return
      const n = attempts + 1
      setAttempts(n)
      onReview(current, r, n)
      const v = r.verdict === "correct" || r.verdict === "spelled" ? "correct" : r.verdict === "close" ? "close" : "wrong"
      setResults((m) => ({ ...m, [current.id]: v }))
      if (v === "correct") {
        announcer.say("perfect-2", { priority: 9 })
        setTimeout(() => {
          setAttempts(0)
          setIdx((i) => i + 1)
        }, 900)
      } else announcer.say(v === "close" ? "again-slow" : "wrong-1", { priority: 9, thenWordId: current.id, slowWord: v === "close" })
    },
    [current, attempts, onReview, announcer],
  )
  const speech = useSpeechCheck(current?.word ?? "", onResult)
  const done = mode === "review" && idx >= review.length

  // Dev / playtest: window.__engtReviewSay("moon") pretends the mic heard it during the review round.
  const { simulate } = speech
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || mode !== "review") return
    const w = window as unknown as { __engtReviewSay?: (t: string) => void }
    w.__engtReviewSay = simulate
    return () => void delete w.__engtReviewSay
  }, [mode, simulate])

  const headline = "Buried"
  const found = gameState.bonusFinds.filter((f) => !f.repeat).map((f) => f.word)

  // Phones: the board is only ~150 px wide, so the summary takes the whole screen (a portal, because the board is a CSS
  // size container and would trap `fixed`). Otherwise its buttons slide under the touch controls and can't be tapped.
  const panel = (
    <div className={`${compact ? "fixed z-50 bg-slate-950/90 overflow-y-auto" : "absolute z-30 bg-black/80 rounded-2xl"} inset-0 flex items-center justify-center backdrop-blur-sm p-3`}>
      <div className={`w-full ${compact ? "max-w-sm m-auto" : "max-w-[92%]"} text-center fx-gameover`}>
        {mode === "summary" || done ? (
          <>
            <div className="text-rose-400 font-black tracking-widest text-[clamp(1.4rem,8cqw,2.6rem)] leading-none uppercase">{done ? "Well spoken!" : headline}</div>
            <div className="mt-2 text-white/80 text-sm">
              <span className="text-amber-300 font-bold text-lg">{gameState.score.toLocaleString()}</span> points
            </div>
            {found.length > 0 && (
              <div className="mt-2 text-[clamp(10px,3.2cqw,13px)] text-violet-200" aria-label="Words you found">
                <span className="uppercase tracking-wider text-white/45 text-[0.85em]">Words you found </span>
                <span className="font-bold">{found.slice(0, 6).map((w) => w.toUpperCase()).join(" · ")}</span>
                {found.length > 6 && <span className="text-white/45"> +{found.length - 6}</span>}
              </div>
            )}
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-[clamp(10px,3.2cqw,13px)]">
              <Tile label="Spoken" value={h.filter((x) => x.how === "spoken" || x.how === "spelled" || x.said).length} tone="text-amber-300" icon={<Mic className="w-3.5 h-3.5" />} />
              <Tile label="Typed / burst" value={count("typed") + count("burst")} tone="text-sky-300" icon={<BookOpen className="w-3.5 h-3.5" />} />
              <Tile label="Missed" value={count("missed")} tone="text-rose-300" icon={<X className="w-3.5 h-3.5" />} />
              <Tile label="Fevers" value={gameState.fevers} tone="text-fuchsia-300" icon={<Flame className="w-3.5 h-3.5" />} />
              <Tile label="Bosses" value={gameState.realm} tone="text-rose-200" icon={<Skull className="w-3.5 h-3.5" />} />
              <Tile label="Floor" value={gameState.level} tone="text-violet-200" />
              <Tile label="Speaking pts" value={gameState.speakPoints} tone="text-amber-200" icon={<Mic className="w-3.5 h-3.5" />} />
              <Tile label="Unspoken pts" value={gameState.speakMissed} tone="text-white/40" />
            </div>
            <div className="mt-4 flex flex-col gap-2 items-center">
              {!done && review.length > 0 && (
                <button
                  onClick={() => setMode("review")}
                  className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-300 to-orange-500 text-slate-950 font-black uppercase tracking-wider px-5 py-2.5 rounded-xl shadow-[0_0_30px_rgba(251,191,36,0.5)] active:scale-95"
                >
                  <Mic className="w-5 h-5" /> Say them again ({review.length})
                </button>
              )}
              <button onClick={onRestart} className="inline-flex items-center gap-2 border border-white/30 bg-white/10 text-white font-black uppercase tracking-wider px-5 py-2.5 rounded-xl active:scale-95">
                <RotateCcw className="w-5 h-5" /> Play again
              </button>
              <div className="text-[11px] text-white/40">or press Enter</div>
            </div>
          </>
        ) : (
          current && (
            <>
              <div className="text-[10px] uppercase tracking-[0.3em] text-amber-200/70 font-bold">Say them again · {idx + 1}/{review.length}</div>
              <WordCard key={current.id} id={current.id} />
              <div className="mt-2 text-[clamp(1.8rem,11cqw,3.4rem)] font-black tracking-[0.12em] text-white">{current.word.toUpperCase()}</div>
              <div className="text-xs text-white/60">{current.definition}</div>
              <div className="mt-4 flex items-center justify-center gap-3">
                <button onClick={() => announcer.sayWord(current.id, 9)} aria-label="Hear it" className="h-11 w-11 rounded-full border border-amber-300/40 bg-amber-300/15 text-amber-200 flex items-center justify-center active:scale-95">
                  <Volume2 className="w-5 h-5" />
                </button>
                <button
                  onPointerDown={(e) => {
                    e.preventDefault()
                    announcer.hush()
                    speech.press()
                  }}
                  onPointerUp={speech.release}
                  onPointerLeave={speech.release}
                  onPointerCancel={speech.release}
                  aria-label={speech.status === "listening" ? "Listening: tap to stop" : "Tap or hold to say it"}
                  className={`h-16 w-16 rounded-full border-2 flex items-center justify-center active:scale-95 ${speech.status === "listening" ? "bg-rose-500 border-rose-200 text-white mic-live" : "bg-gradient-to-b from-amber-300 to-orange-500 border-amber-100 text-slate-950 mic-call"}`}
                >
                  <Mic className="w-7 h-7" />
                </button>
                <button onClick={() => { setAttempts(0); setIdx((i) => i + 1) }} className="h-11 px-3 rounded-full border border-white/20 text-white/70 text-xs active:scale-95">Skip</button>
              </div>
              <div className="mt-2 text-xs text-white/60 h-4">
                {speech.status === "listening" ? speech.caption || "Listening…" : speech.advice ? speech.advice : speech.last?.heard ? `Heard: “${speech.last.heard}”` : "Tap the mic and say it"}
              </div>
              <div className="mt-3 flex justify-center gap-1.5">
                {review.map((w) => (
                  <span key={w.id} className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] ${results[w.id] === "correct" ? "bg-emerald-500 text-white" : results[w.id] ? "bg-rose-500/70 text-white" : "bg-white/10 text-white/40"}`}>
                    {results[w.id] === "correct" ? <Check className="w-3.5 h-3.5" /> : w.word[0].toUpperCase()}
                  </span>
                ))}
              </div>
            </>
          )
        )}
      </div>
    </div>
  )
  return compact ? createPortal(panel, document.body) : panel
}

function Tile({ label, value, tone, icon }: { label: string; value: number; tone: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-1 py-1.5">
      <div className={`flex items-center justify-center gap-1 font-black text-[1.4em] leading-none ${tone}`}>{icon}{value}</div>
      <div className="mt-0.5 uppercase tracking-wider text-white/45 text-[0.75em]">{label}</div>
    </div>
  )
}

/** The word's illustration card (ComfyUI, public/art/words/<id>.webp), shown only once it has loaded: most words have none yet. */
function WordCard({ id }: { id: string }) {
  const [ok, setOk] = useState(false)
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={asset(`/art/words/${id}.webp`)}
      alt=""
      width={72}
      height={72}
      onLoad={() => setOk(true)}
      className={ok ? "mx-auto mt-2 h-[72px] w-[72px] rounded-2xl object-cover shadow-lg shadow-black/40" : "hidden"}
    />
  )
}
