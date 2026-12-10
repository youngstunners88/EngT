"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createLearnerStore, type LearnerStore } from "@/lib/learner-store"
import { applyCompletion, applyExposure, applyMiss, ensureWordStat, summarize } from "@/lib/mastery"
import type { WordData } from "@/types/game"
import { measureHookOutcomes } from "@/lib/coach-outcomes"
import type { LearnerExport } from "@/lib/learner-store"
import type { CoachBriefing, Difficulty, LearnerEvent, LearnerProfile, LearnerSummary } from "@/types/learner"

/**
 * The React surface for the learner data layer.
 *
 * Components call into this hook; they never touch localStorage or Supabase directly.
 * That keeps the storage layer swappable (Layer 2 abstraction).
 */
export function useLearner() {
  const storeRef = useRef<LearnerStore | null>(null)
  const [profile, setProfile] = useState<LearnerProfile | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)

  if (storeRef.current === null) {
    storeRef.current = createLearnerStore()
  }

  useEffect(() => {
    let cancelled = false
    storeRef.current!.load().then((p) => {
      if (!cancelled) {
        setProfile(p)
        setIsLoaded(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const summary: LearnerSummary | null = useMemo(() => {
    if (!profile) return null
    return summarize(profile)
  }, [profile])

  /**
   * All writes go through one serial queue and always start from a fresh
   * store.load(). Without this, two records fired in the same render (e.g.
   * "word completed" + "next word shown") race and the later save overwrites
   * the earlier one's counts.
   */
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const enqueue = useCallback((op: (store: LearnerStore) => Promise<LearnerProfile>) => {
    const run = queueRef.current
      .catch(() => undefined)
      .then(() => op(storeRef.current!))
      .then((final) => {
        setProfile({ ...final })
        return final
      })
      .catch((error) => {
        console.error("[learner] write failed:", error)
      })
    queueRef.current = run
    return run
  }, [])

  const recordWordShown = useCallback(
    (word: WordData, difficulty: Difficulty) =>
      enqueue(async (store) => {
        const now = Date.now()
        const stat = ensureWordStat(await store.load(), word, difficulty, now)
        await store.upsertWordStat(applyExposure(stat, now))
        return store.appendEvent({ type: "word_shown", at: now, wordId: word.id, word: word.word })
      }),
    [enqueue],
  )

  const recordWordCompleted = useCallback(
    (word: WordData, difficulty: Difficulty, timeToCompleteMs: number, quality: 4 | 5 = 4) =>
      enqueue(async (store) => {
        const now = Date.now()
        const stat = ensureWordStat(await store.load(), word, difficulty, now)
        await store.upsertWordStat(applyCompletion(stat, timeToCompleteMs, now, quality))
        const final = await store.appendEvent({
          type: "word_completed",
          at: now,
          wordId: word.id,
          word: word.word,
          timeToCompleteMs,
        })
        final.totalWordsCompleted += 1
        await store.save(final)
        return final
      }),
    [enqueue],
  )

  const recordWordMissed = useCallback(
    (word: WordData, difficulty: Difficulty, reason: "timeout" | "game_over" | "skipped") =>
      enqueue(async (store) => {
        const now = Date.now()
        const stat = ensureWordStat(await store.load(), word, difficulty, now)
        await store.upsertWordStat(applyMiss(stat, now))
        return store.appendEvent({ type: "word_missed", at: now, wordId: word.id, word: word.word, reason })
      }),
    [enqueue],
  )

  /** A "Say it!" attempt (any verdict). Mastery changes come from recordWordCompleted / Missed. */
  const recordSpoken = useCallback(
    (
      word: WordData,
      verdict: "correct" | "close" | "spelled" | "wrong",
      attempts: number,
      engine: string,
      extra: { heard?: string; latencyMs?: number; loud?: boolean; hintsBefore?: number; mode?: "tap" | "hold"; browser?: string } = {},
    ) =>
      enqueue((store) =>
        store.appendEvent({
          type: "spoken", at: Date.now(), wordId: word.id, word: word.word, verdict, attempts, engine,
          // Transcript text only (never audio), trimmed and capped: it is the target attempt, nothing else.
          heard: extra.heard ? extra.heard.slice(0, 60) : undefined,
          latencyMs: extra.latencyMs, loud: extra.loud, attemptIndex: attempts, hintsBefore: extra.hintsBefore,
          mode: extra.mode, browser: extra.browser,
        }),
      ),
    [enqueue],
  )

  /** Any v3 event that needs no stat change (resolved, typed_error, drill). */
  const recordEvent = useCallback((event: LearnerEvent) => enqueue((store) => store.appendEvent(event)), [enqueue])

  /** End of a run: the summary, then measure any coach briefing whose focus words have been played since (E5). */
  const recordSessionSummary = useCallback(
    (event: Extract<LearnerEvent, { type: "session_summary" }>) =>
      enqueue(async (store) => {
        let p = await store.appendEvent(event)
        const events = await store.allEvents()
        for (const rec of p.briefings ?? []) {
          if (rec.measured) continue
          const r = measureHookOutcomes(rec, events, Date.now())
          for (const o of r.outcomes) p = await store.appendEvent(o)
          if (r.done) p = await store.markBriefingMeasured(rec.at)
        }
        return p
      }),
    [enqueue],
  )

  const recordBriefing = useCallback(
    (briefing: CoachBriefing) =>
      enqueue((store) =>
        store.recordBriefing({ at: briefing.generatedAt, promptVersion: briefing.promptVersion ?? "v1", focusWords: briefing.focusWords.map((f) => f.word.toLowerCase()) }),
      ),
    [enqueue],
  )

  const setCustomWords = useCallback(
    (words: NonNullable<LearnerProfile["customWords"]>) => enqueue((store) => store.setCustomWords(words)),
    [enqueue],
  )

  const exportData = useCallback(() => storeRef.current!.exportData(), [])
  const allEvents = useCallback(() => storeRef.current!.allEvents(), [])
  const daily = useCallback(() => storeRef.current!.daily(), [])
  const importData = useCallback((data: LearnerExport) => enqueue((store) => store.importData(data)), [enqueue])

  const setFlag = useCallback(
    (flag: "tutorialDone" | "micExplained", value = true) => enqueue((store) => store.setFlag(flag, value)),
    [enqueue],
  )

  const recordSessionStarted = useCallback(
    (difficulty: Difficulty, promptVersion?: string) =>
      enqueue(async (store) => {
        const final = await store.appendEvent({ type: "session_started", at: Date.now(), difficulty, promptVersion })
        final.totalSessions += 1
        await store.save(final)
        return final
      }),
    [enqueue],
  )

  const recordSessionEnded = useCallback(
    (difficulty: Difficulty, wordsCompleted: number, durationMs: number, bestStreakInSession: number) =>
      enqueue(async (store) => {
        const final = await store.appendEvent({
          type: "session_ended",
          at: Date.now(),
          difficulty,
          wordsCompleted,
          durationMs,
        })
        if (bestStreakInSession > final.bestStreak) {
          final.bestStreak = bestStreakInSession
          await store.save(final)
        }
        return final
      }),
    [enqueue],
  )

  const setBriefing = useCallback(
    (briefing: CoachBriefing | null) => enqueue((store) => store.setBriefing(briefing)),
    [enqueue],
  )

  const resetProfile = useCallback(() => enqueue((store) => store.reset()), [enqueue])

  return {
    profile,
    summary,
    isLoaded,
    recordWordShown,
    recordWordCompleted,
    recordWordMissed,
    recordSpoken,
    recordEvent,
    recordSessionSummary,
    recordBriefing,
    exportData,
    importData,
    setCustomWords,
    allEvents,
    daily,
    setFlag,
    recordSessionStarted,
    recordSessionEnded,
    setBriefing,
    resetProfile,
  }
}

export type UseLearnerReturn = ReturnType<typeof useLearner>
