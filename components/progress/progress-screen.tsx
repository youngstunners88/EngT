"use client"

/**
 * Progress (E8): the learner's own data, shown back to them. Desktop: a 2×3 grid on one screen. Phone: one panel at a
 * time under a tab bar. Both fit the window with no page scroll; only the grown-up tools scroll inside their panel.
 */
import { asset, pageHref } from "@/lib/static-build"
import { useState } from "react"
import { NavLink } from "@/components/nav-link"
import { ArrowLeft, Flame, Star as StarIcon, Sparkles } from "lucide-react"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { useProgress } from "@/hooks/use-progress"
import { Constellation } from "./constellation"
import { SoundRadar } from "./sound-radar"
import { GrowthChart } from "./growth-chart"
import { TeacherPanel } from "./teacher-panel"

type Panel = "stars" | "sounds" | "growth" | "why" | "grownups"
const TABS: { id: Panel; label: string }[] = [
  { id: "stars", label: "Stars" },
  { id: "sounds", label: "Sounds" },
  { id: "growth", label: "Growth" },
  { id: "why", label: "Why" },
  { id: "grownups", label: "Grown-ups" },
]

export function ProgressScreen({ learner }: { learner: UseLearnerReturn }) {
  const { view, download, importFile, addToLearningRun, reset } = useProgress(learner)
  const [panel, setPanelRaw] = useState<Panel>("stars")
  // A soft page-turn between views (EngT SFX, synthesised; see ~/creative-hub/sfx/engt/).
  const setPanel = (p: Panel) => {
    if (p !== panel && typeof Audio !== "undefined") {
      const a = new Audio(asset("/audio/sfx/page-turn.mp3"))
      a.volume = 0.35
      void a.play().catch(() => undefined)
    }
    setPanelRaw(p)
  }
  const grownups = panel === "grownups"
  const show = (p: Panel) => (panel === p ? "flex" : grownups ? "hidden" : "hidden md:flex")

  return (
    <main className="h-[100dvh] overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-950 text-white flex flex-col px-4 py-3 md:px-6 md:py-4 print:h-auto print:bg-white print:text-black">
      <header className="flex items-center gap-3 shrink-0 print:hidden">
        <NavLink href={pageHref("", "progress")} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-white/75 hover:text-white hover:bg-white/10" aria-label="Back to the menu">
          <ArrowLeft className="w-4 h-4" aria-hidden /> <span className="text-sm">Menu</span>
        </NavLink>
        <h1 className="text-lg md:text-xl font-bold bg-gradient-to-r from-amber-200 to-yellow-300 bg-clip-text text-transparent">Your progress</h1>
        <div className="ml-auto flex items-center gap-3 text-sm tabular-nums">
          <span className="inline-flex items-center gap-1 text-amber-200" title="Words you own">
            <StarIcon className="w-4 h-4 fill-amber-300 text-amber-300" aria-hidden /> {view?.ownedCount ?? 0}
            <span className="sr-only">words owned</span>
          </span>
          <span className="inline-flex items-center gap-1 text-violet-200" title={view?.bonus.recent.length ? `Words you found on your own: ${view.bonus.recent.join(", ")}` : "Words you found on your own"}>
            <Sparkles className="w-4 h-4" aria-hidden /> {view?.bonus.count ?? 0}
            <span className="sr-only">bonus words found</span>
          </span>
          <span className="inline-flex items-center gap-1 text-orange-200" title={`Best streak: ${view?.streak.best ?? 0} days`}>
            <Flame className="w-4 h-4" aria-hidden /> {view?.streak.current ?? 0}
            <span className="sr-only">day streak</span>
          </span>
        </div>
      </header>

      <nav role="tablist" aria-label="Progress views" className="flex gap-0.5 md:gap-1 mt-2 shrink-0 print:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={panel === t.id}
            onClick={() => setPanel(t.id)}
            className={`px-2.5 md:px-3 py-1.5 rounded-full text-[13px] md:text-sm font-medium whitespace-nowrap transition-colors ${t.id !== "grownups" ? "md:hidden" : ""} ${
              panel === t.id ? "bg-white/15 text-white" : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
          >
            {t.label}
          </button>
        ))}
        <button role="tab" aria-selected={!grownups} onClick={() => setPanel("stars")} className={`hidden md:inline-block order-first px-3 py-1.5 rounded-full text-sm font-medium ${!grownups ? "bg-white/15 text-white" : "text-white/60 hover:text-white hover:bg-white/5"}`}>
          My progress
        </button>
      </nav>

      {!view ? (
        <p className="m-auto text-white/60">Loading your progress…</p>
      ) : (
        <div className="flex-1 min-h-0 mt-3 grid gap-3 grid-cols-1 md:grid-cols-[1.35fr_1fr_1fr] md:grid-rows-2">
          <Card className={`${show("stars")} md:row-span-2`} title="Words you own" sub={`${view.ownedCount} owned · ${view.stars.length} met · grouped by first sound`}>
            <div className="flex w-full h-full flex-col min-h-0">
              <div className="flex-1 min-h-0">
                <Constellation stars={view.stars} />
              </div>
              {/* Medals rendered in Blender (scripts/art/trophies.py): bronze = learning (2–3), silver = owned (4), gold = mastered (5). */}
              <ul className="flex justify-center gap-4 pt-1 text-sm tabular-nums" aria-label="Medals">
                {([["bronze", 2, 3, "learning"], ["silver", 4, 4, "owned"], ["gold", 5, 5, "mastered"]] as const).map(([tier, lo, hi, label]) => (
                  <li key={tier} className="flex items-center gap-1.5" title={`${label}: mastery ${lo === hi ? lo : `${lo}–${hi}`} of 5`}>
                    <img src={asset(`/art/trophies/${tier}.webp`)} alt="" width={28} height={28} className="w-7 h-7" />
                    <span className="font-semibold">{view.stars.filter((s) => s.mastery >= lo && s.mastery <= hi).length}</span>
                    <span className="sr-only">{label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card className={show("sounds")} title="Your sound map" sub="How often each sound comes out right">
            <SoundRadar points={view.radar} />
          </Card>
          <Card className={show("growth")} title="Words nailed over time" sub={`Got right first try at least twice · best streak ${view.streak.best} day${view.streak.best === 1 ? "" : "s"}`}>
            <GrowthChart timeline={view.timeline} />
          </Card>
          <Card className={`${show("why")} md:col-span-2`} title="Why the game plays the way it does" sub="The game learns from you. Here is what it decided, and why.">
            <ul className="self-start w-full space-y-2 text-sm text-white/85 overflow-y-auto pr-1">
              {view.reasons.map((r) => (
                <li key={r} className="flex gap-2">
                  <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" aria-hidden />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </Card>
          {grownups && (
            <section className="flex flex-col min-h-0 md:col-span-3 md:row-span-2 rounded-2xl bg-white/[0.04] border border-white/10 p-3 md:p-4 print:border-0 print:bg-white print:p-0">
              <TeacherPanel
                week={view.week}
                customWords={learner.profile?.customWords ?? []}
                onSaveWords={(w) => void learner.setCustomWords(w)}
                onDownload={() => void download()}
                onImport={importFile}
                onDelete={() => void reset()}
                onAddToLearningRun={process.env.NODE_ENV !== "production" ? addToLearningRun : undefined}
              />
            </section>
          )}
        </div>
      )}
    </main>
  )
}

function Card({ title, sub, className = "", children }: { title: string; sub?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`flex-col min-h-0 rounded-2xl bg-white/[0.04] border border-white/10 p-3 ${className}`}>
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      {sub && <p className="text-xs text-white/55 mb-1">{sub}</p>}
      <div className="flex-1 min-h-0 flex items-center justify-center">{children}</div>
    </section>
  )
}
