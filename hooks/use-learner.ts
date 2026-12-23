"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createLearnerStore, type LearnerStore } from "@/lib/learner-store"
import {
  applyAttempt,
  applyExposure,
  difficultyOf,
  ensureWordStat,
  gradeAttempt,
  playedToday,
  summarize,
} from "@/lib/mastery"
import type { WordData } from "@/types/game"
import type {
  CoachBriefing,
  Difficulty,
  LearnerProfile,
  LearnerSummary,
  Scaffold,
  SessionMode,
  WordAttempt,
} from "@/types/learner"

/** What the game reports when a session closes. */
export interface SessionResult {
  mode: SessionMode
  wordsCompleted: number
  durationMs: number
  bestStreak: number
  score: number
  lines: number
  level: number
}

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
  const enqueue = useCallback((op: (store: LearnerStore) => Promise<LearnerProfile>): Promise<LearnerProfile | undefined> => {
    const run = queueRef.current
      .catch(() => undefined)
      .then(() => op(storeRef.current!))
      .then((final) => {
        setProfile({ ...final })
        return final
      })
      .catch((error) => {
        console.error("[learner] write failed:", error)
        return undefined
      })
    queueRef.current = run
    return run
  }, [])

  const recordWordShown = useCallback(
    (word: WordData, difficulty: Difficulty, scaffold: Scaffold) =>
      enqueue(async (store) => {
        const now = Date.now()
        const stat = ensureWordStat(await store.load(), word, difficultyOf(word.id) ?? difficulty, now)
        await store.upsertWordStat(applyExposure(stat, now))
        return store.appendEvent({ type: "word_shown", at: now, wordId: word.id, word: word.word, scaffold })
      }),
    [enqueue],
  )

  /** Grade and record one attempt (completed, timed out or left at game over). Resolves to the updated profile. */
  const recordAttempt = useCallback(
    (word: WordData, difficulty: Difficulty, attempt: WordAttempt) =>
      enqueue(async (store) => {
        const now = Date.now()
        const stat = ensureWordStat(await store.load(), word, difficultyOf(word.id) ?? difficulty, now)
        const quality = gradeAttempt(attempt, word.word.length)
        await store.upsertWordStat(applyAttempt(stat, attempt, now))
        const common = { at: now, wordId: word.id, word: word.word, quality, hints: attempt.hints, typos: attempt.typos, scaffold: attempt.scaffold, boss: attempt.boss }
        if (attempt.outcome === "burst" || attempt.outcome === "strike") {
          const final = await store.appendEvent({
            type: "word_completed",
            ...common,
            timeToCompleteMs: Math.round(attempt.ms),
            how: attempt.outcome,
            listens: attempt.listens,
          })
          final.totalWordsCompleted += 1
          await store.save(final)
          return final
        }
        return store.appendEvent({ type: "word_missed", ...common, reason: attempt.outcome })
      }),
    [enqueue],
  )

  const recordSessionStarted = useCallback(
    (difficulty: Difficulty, mode: SessionMode) =>
      enqueue(async (store) => {
        const now = Date.now()
        const final = await store.appendEvent({ type: "session_started", at: now, difficulty, mode })
        final.totalSessions += 1
        Object.assign(final, playedToday(final, now))
        await store.save(final)
        return final
      }),
    [enqueue],
  )

  const recordSessionEnded = useCallback(
    (difficulty: Difficulty, result: SessionResult) =>
      enqueue(async (store) => {
        const final = await store.appendEvent({
          type: "session_ended",
          at: Date.now(),
          difficulty,
          wordsCompleted: result.wordsCompleted,
          durationMs: result.durationMs,
          mode: result.mode,
          score: result.score,
          lines: result.lines,
          level: result.level,
        })
        final.bestStreak = Math.max(final.bestStreak, result.bestStreak)
        const key = result.mode === "review" ? "review" : difficulty
        final.bestScores = { ...final.bestScores, [key]: Math.max(final.bestScores[key] ?? 0, result.score) }
        final.totalPlayMs += Math.max(0, result.durationMs)
        await store.save(final)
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
    recordAttempt,
    recordSessionStarted,
    recordSessionEnded,
    setBriefing,
    resetProfile,
  }
}

export type UseLearnerReturn = ReturnType<typeof useLearner>
