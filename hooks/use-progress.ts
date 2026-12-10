"use client"

/**
 * Bridge for the Progress and grown-up screens (E8): reads the event log through useLearner (components never touch
 * storage) and turns it into the view model from lib/progress.ts. Also the data controls: export, import, delete,
 * and the dev-only "add to the learning run" press.
 */
import { useCallback, useEffect, useState } from "react"
import type { UseLearnerReturn } from "./use-learner"
import { type ProgressView, computeProgress } from "@/lib/progress"
import type { LearnerExport } from "@/lib/learner-store"
import type { LearnerEvent } from "@/types/learner"

export function useProgress(learner: UseLearnerReturn) {
  const [view, setView] = useState<ProgressView | null>(null)
  const [events, setEvents] = useState<LearnerEvent[]>([])
  const { profile, allEvents, daily } = learner

  useEffect(() => {
    if (!profile) return
    let cancelled = false
    void Promise.all([allEvents(), daily()]).then(([ev, d]) => {
      if (cancelled) return
      // The long log may be empty (new device, private mode): fall back to the profile's recent events.
      const list = ev.length ? ev : profile.recentEvents
      setEvents(list)
      setView(computeProgress(profile, list, d))
    })
    return () => {
      cancelled = true
    }
  }, [profile, allEvents, daily])

  /** "Download my data": a JSON file the learner keeps. No audio exists; transcripts are included (it's their data). */
  const download = useCallback(async () => {
    const data = await learner.exportData()
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `word-tower-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [learner])

  const importFile = useCallback(
    async (file: File) => {
      if (file.size > 10_000_000) throw new Error("That file is too big to be an English Blox export.")
      const data = JSON.parse(await file.text()) as LearnerExport
      await learner.importData(data)
    },
    [learner],
  )

  /** Dev only: send this learner's events to the local learning-run sink (owner's machine). Explicit press only. */
  const addToLearningRun = useCallback(async () => {
    const res = await fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ learner: profile?.id ?? "unknown", events }),
    })
    if (!res.ok) throw new Error(`Sink answered ${res.status}`)
    return ((await res.json()) as { stored: number }).stored
  }, [profile?.id, events])

  return { view, events, download, importFile, addToLearningRun, reset: learner.resetProfile }
}
