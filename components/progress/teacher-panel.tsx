"use client"

/**
 * For grown-ups (E8): a printable weekly report, a word-list import from a photo (local Tesseract OCR, validated, never
 * invented) or typed text, and the learner's data controls (download, import, delete; dev-only learning-run press).
 * Available to everyone for now (owner's call: not gated as a "pro" feature yet).
 */
import { IS_STATIC } from "@/lib/static-build"
import { useRef, useState } from "react"
import { Camera, Download, FileUp, Printer, Trash2, Send, Check, X } from "lucide-react"
import type { WeekReport } from "@/lib/progress"
import { type Candidate, type CustomWord, parseWordList, toCustomWord, validateWords } from "@/lib/word-list"

interface Props {
  week: WeekReport
  customWords: CustomWord[]
  onSaveWords: (words: CustomWord[]) => void
  onDownload: () => void
  onImport: (file: File) => Promise<void>
  onDelete: () => void
  onAddToLearningRun?: () => Promise<number>
}

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`)

export function TeacherPanel({ week, customWords, onSaveWords, onDownload, onImport, onDelete, onAddToLearningRun }: Props) {
  const [section, setSection] = useState<"report" | "words" | "data">("report")
  return (
    <div className="flex flex-col h-full min-h-0">
      <div role="tablist" aria-label="Grown-up tools" className="flex gap-1 mb-3 print:hidden">
        {(["report", "words", "data"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={section === s}
            onClick={() => setSection(s)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${section === s ? "bg-white/15 text-white" : "text-white/60 hover:text-white hover:bg-white/5"}`}
          >
            {s === "report" ? "Weekly report" : s === "words" ? "Word list" : "Data"}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {section === "report" && <Report week={week} />}
        {section === "words" && <WordListImport existing={customWords} onSave={onSaveWords} />}
        {section === "data" && <DataControls onDownload={onDownload} onImport={onImport} onDelete={onDelete} onAddToLearningRun={onAddToLearningRun} />}
      </div>
    </div>
  )
}

function Report({ week }: { week: WeekReport }) {
  const trend =
    week.firstTryRate !== null && week.previousFirstTryRate !== null
      ? week.firstTryRate - week.previousFirstTryRate >= 0.05
        ? "up from"
        : week.firstTryRate - week.previousFirstTryRate <= -0.05
          ? "down from"
          : "steady with"
      : null
  return (
    <article className="text-white/85 text-sm leading-relaxed print:text-black print:text-[12pt]" id="weekly-report">
      <header className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-semibold text-white print:text-black">English Blox: weekly report</h3>
          <p className="text-white/55 print:text-black/60 text-xs">
            {week.from} to {week.to}
          </p>
        </div>
        <button onClick={() => window.print()} className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium">
          <Printer className="w-3.5 h-3.5" aria-hidden /> Print
        </button>
      </header>
      <dl className="grid grid-cols-3 gap-2 mb-3">
        <Fact label="Days played" value={String(week.daysPlayed)} />
        <Fact label="Minutes" value={String(week.minutes)} />
        <Fact label="First try" value={pct(week.firstTryRate)} />
      </dl>
      {trend && (
        <p className="mb-2">
          First-try success was {pct(week.firstTryRate)} this week, {trend} {pct(week.previousFirstTryRate)} the week before.
        </p>
      )}
      <p className="mb-2">
        <strong className="text-white print:text-black">New words owned:</strong> {week.newlyOwned.length ? week.newlyOwned.join(", ") : "none yet this week"}.
      </p>
      <p className="mb-2">
        <strong className="text-white print:text-black">Worth practising:</strong> {week.practise.length ? week.practise.join(", ") : "nothing stands out"}.
      </p>
      {week.soundHabits.length > 0 && (
        <p className="mb-2">
          <strong className="text-white print:text-black">Sound habits heard:</strong> {week.soundHabits.join("; ")}. The game adds short sound drills for these.
        </p>
      )}
      {week.drills.length > 0 && (
        <p className="mb-2">
          <strong className="text-white print:text-black">Sound drills:</strong> {week.drills.map((d) => `${d.label} (${d.correct}/${d.tries} right)`).join("; ")}.
        </p>
      )}
      {week.weakLetters.length > 0 && (
        <p className="mb-2">
          <strong className="text-white print:text-black">Letters that trip typing:</strong> {week.weakLetters.join(", ")}.
        </p>
      )}
      <p className="text-white/50 print:text-black/60 text-xs mt-3">Everything here comes from play on this device. No recordings are kept.</p>
    </article>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/5 print:bg-transparent print:border print:border-black/20 px-2 py-1.5">
      <dt className="text-[11px] text-white/55 print:text-black/60">{label}</dt>
      <dd className="text-lg font-semibold text-white print:text-black tabular-nums">{value}</dd>
    </div>
  )
}

function WordListImport({ existing, onSave }: { existing: CustomWord[]; onSave: (w: CustomWord[]) => void }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<Candidate[] | null>(null)
  const [defs, setDefs] = useState<Record<string, string>>({})
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const fileRef = useRef<HTMLInputElement>(null)

  const send = async (body: FormData | string) => {
    setBusy(true)
    setError(null)
    try {
      let data: { candidates?: Candidate[]; error?: string }
      if (IS_STATIC) {
        // No server (itch): typed lists are checked here; without a lexicon every new word needs a grown-up's definition.
        if (typeof body !== "string") throw new Error("Photo reading isn't available here: type the words instead.")
        data = { candidates: validateWords(parseWordList(body), null) }
      } else {
        const res = await fetch("/api/wordlist", typeof body === "string" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: body }) } : { method: "POST", body })
        data = (await res.json()) as { candidates?: Candidate[]; error?: string }
        if (!res.ok) throw new Error(data.error ?? "Couldn't read that list.")
      }
      if (!data.candidates) throw new Error(data.error ?? "Couldn't read that list.")
      setCandidates(data.candidates)
      setPicked(Object.fromEntries(data.candidates.filter((c) => c.status === "game" || c.status === "lexicon").map((c) => [c.word, true])))
      if (data.candidates.length === 0) setError("No words found. Try a sharper photo, or type them.")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    const now = Date.now()
    const chosen = (candidates ?? [])
      .filter((c) => picked[c.word])
      .map((c) => toCustomWord(c, now, defs[c.word]))
      .filter((w): w is CustomWord => w !== null)
    const merged = [...existing.filter((e) => !chosen.some((c) => c.id === e.id)), ...chosen]
    onSave(merged)
    setCandidates(null)
    setText("")
  }

  return (
    <div className="text-sm text-white/85 space-y-3">
      <p className="text-white/65 text-xs">{IS_STATIC ? "Type the words of a spelling list." : "Snap a photo of a spelling list or type the words."} Each word is checked before it can appear in the game; nothing is made up.</p>
      <div className="flex gap-2">
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" className="sr-only" aria-label="Photo of a word list"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            const form = new FormData()
            form.set("image", f)
            void send(form)
            e.target.value = ""
          }}
        />
        {/* Photo reading needs the local OCR server: hidden in the static (itch) build; typed lists always work. */}
        {!IS_STATIC && (
          <button disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-slate-950 font-semibold disabled:opacity-50">
            <Camera className="w-4 h-4" aria-hidden /> {busy ? "Reading…" : "Photo of a list"}
          </button>
        )}
      </div>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="typed-list">Type words, one per line or separated by commas</label>
        <textarea id="typed-list" value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={IS_STATIC ? "think, mouth, three…" : "or type: think, mouth, three…"} className="flex-1 rounded-lg bg-white/5 border border-white/10 px-2 py-1.5 text-white placeholder:text-white/35 resize-none" />
        <button disabled={busy || !text.trim()} onClick={() => void send(text)} className="px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium disabled:opacity-40">Check</button>
      </div>
      {error && <p role="alert" className="text-amber-200 text-xs">{error}</p>}
      {candidates && candidates.length > 0 && (
        <div className="space-y-1.5">
          {candidates.map((c) => (
            <div key={c.word} className="flex items-start gap-2 rounded-lg bg-white/5 px-2 py-1.5">
              <input type="checkbox" aria-label={`Use ${c.word}`} disabled={c.status === "rejected" || (c.status === "needs-definition" && !defs[c.word]?.trim())}
                checked={!!picked[c.word]} onChange={(e) => setPicked({ ...picked, [c.word]: e.target.checked })} className="mt-1 accent-amber-400" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">{c.word}</span>
                  <span className={`text-[10px] uppercase tracking-wide ${c.status === "rejected" ? "text-rose-300" : c.status === "needs-definition" ? "text-amber-200" : "text-emerald-300"}`}>
                    {c.status === "game" ? "game word" : c.status === "lexicon" ? "dictionary" : c.status === "rejected" ? "skipped" : "needs a definition"}
                  </span>
                </div>
                {c.definition && <p className="text-white/60 text-xs truncate">{c.definition}</p>}
                {c.reason && c.status === "rejected" && <p className="text-white/45 text-xs">{c.reason}</p>}
                {c.status === "needs-definition" && (
                  <input value={defs[c.word] ?? ""} maxLength={140} placeholder="Type a short definition to use it"
                    onChange={(e) => {
                      setDefs({ ...defs, [c.word]: e.target.value })
                      setPicked({ ...picked, [c.word]: e.target.value.trim().length > 0 })
                    }}
                    aria-label={`Definition for ${c.word}`} className="mt-1 w-full rounded bg-white/5 border border-white/10 px-2 py-1 text-xs text-white placeholder:text-white/35" />
                )}
              </div>
            </div>
          ))}
          <button onClick={save} disabled={!Object.values(picked).some(Boolean)} className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-500/90 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-40">
            <Check className="w-4 h-4" aria-hidden /> Add {Object.values(picked).filter(Boolean).length} to the game
          </button>
        </div>
      )}
      {existing.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-white/70 mb-1">In the game now ({existing.length})</h4>
          <div className="flex flex-wrap gap-1.5">
            {existing.map((w) => (
              <span key={w.id} className="inline-flex items-center gap-1 rounded-full bg-white/10 pl-2.5 pr-1 py-0.5 text-xs">
                {w.word}
                <button aria-label={`Remove ${w.word}`} onClick={() => onSave(existing.filter((e) => e.id !== w.id))} className="rounded-full p-0.5 hover:bg-white/15">
                  <X className="w-3 h-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DataControls({ onDownload, onImport, onDelete, onAddToLearningRun }: Pick<Props, "onDownload" | "onImport" | "onDelete" | "onAddToLearningRun">) {
  const [msg, setMsg] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div className="space-y-2 text-sm">
      <p className="text-white/65 text-xs">Progress lives on this device only. No recordings are ever kept.</p>
      <button onClick={onDownload} className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium">
        <Download className="w-4 h-4" aria-hidden /> Download my data
      </button>
      <input ref={fileRef} type="file" accept="application/json" className="sr-only" aria-label="Progress file to import"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (!f) return
          if (!window.confirm("Replace the progress on this device with the file's progress?")) return
          try {
            await onImport(f)
            setMsg("Imported.")
          } catch (err) {
            setMsg((err as Error).message)
          }
        }}
      />
      <button onClick={() => fileRef.current?.click()} className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium">
        <FileUp className="w-4 h-4" aria-hidden /> Import a progress file
      </button>
      {onAddToLearningRun && (
        <button
          onClick={async () => {
            try {
              setMsg(`Added ${await onAddToLearningRun()} events to the learning run on this computer.`)
            } catch (err) {
              setMsg((err as Error).message)
            }
          }}
          className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-100 font-medium"
        >
          <Send className="w-4 h-4" aria-hidden /> Add to the learning run (dev, this computer)
        </button>
      )}
      {!confirmDelete ? (
        <button onClick={() => setConfirmDelete(true)} className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 font-medium">
          <Trash2 className="w-4 h-4" aria-hidden /> Delete all progress
        </button>
      ) : (
        <div className="rounded-lg bg-rose-500/15 p-2 text-rose-100">
          <p className="text-xs mb-2">This deletes every word, star and setting on this device. It can't be undone unless you downloaded your data.</p>
          <div className="flex gap-2">
            <button onClick={() => { onDelete(); setConfirmDelete(false); setMsg("Deleted.") }} className="flex-1 py-1.5 rounded bg-rose-500 text-white font-semibold">Delete</button>
            <button onClick={() => setConfirmDelete(false)} className="flex-1 py-1.5 rounded bg-white/10 text-white">Keep it</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className="text-xs text-white/70">{msg}</p>}
    </div>
  )
}
