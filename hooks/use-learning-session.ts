"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { selectNextWord, selectReviewWord } from "@/lib/mastery"
import { scaffoldFor } from "@/lib/scaffold"
import type { GameState, WordData } from "@/types/game"
import type { AttemptOutcome, Difficulty, Scaffold, SessionMode, WordAttempt } from "@/types/learner"
import type { UseLearnerReturn } from "./use-learner"

/**
 * Bridge between the game engine (use-game-state) and the learner model (use-learner).
 *
 * - The engine knows nothing about mastery or storage; it just calls `pickWord` and reports `wordResult`.
 * - The learner model knows nothing about boards or pieces; it just receives graded attempts.
 * - This hook is the ONLY place that translates one into the other.
 *
 * Both desktop and mobile shells use it, so the learning loop can't drift between them.
 */

/** A game over only counts against a word the player had time for. */
const GAME_OVER_MIN_PIECES = 3

/** Step 1: give the engine a word picker driven by SM-2 mastery data. */
export function useAdaptiveWordPicker(difficulty: Difficulty, mode: SessionMode, learner: UseLearnerReturn) {
  const profileRef = useRef(learner.profile)
  profileRef.current = learner.profile

  return useCallback(
    (exclude: WordData[], opts: { boss: boolean }): WordData | undefined => {
      const profile = profileRef.current
      // No profile yet → let the engine fall back to random selection.
      if (!profile) return undefined
      const ids = exclude.map((w) => w.id)
      return mode === "review" ? selectReviewWord(profile, ids, opts) : selectNextWord(difficulty, profile, ids, opts)
    },
    [difficulty, mode],
  )
}

/** One word of the run, for the end-of-run report. */
export interface RunWord {
  key: string
  word: WordData
  outcome: AttemptOutcome
  quality: number | null
  masteryBefore: number
  masteryAfter: number
  /** First time this word was ever completed. */
  firstWin: boolean
  scaffold: Scaffold
}

interface Counters {
  key: string
  shownAt: number
  hints: number
  typos: number
  listens: number
  scaffold: Scaffold
}

/**
 * Step 2: observe the running game and record learner events.
 * `runKey` changes on every restart; `clock` is the engine clock (pauses excluded), used to time each word.
 */
export function useLearningSession(
  difficulty: Difficulty,
  mode: SessionMode,
  gameState: GameState,
  learner: UseLearnerReturn,
  runKey: number,
  clock: () => number,
) {
  const { recordSessionStarted, recordSessionEnded, recordWordShown, recordAttempt } = learner
  const profileRef = useRef(learner.profile)
  profileRef.current = learner.profile
  const stateRef = useRef(gameState)
  stateRef.current = gameState
  const clockRef = useRef(clock)
  clockRef.current = clock

  const sessionStartRef = useRef(0)
  const sessionOpenRef = useRef(false)
  const shownKeyRef = useRef<string | null>(null)
  const resultKeyRef = useRef<string | null>(null)
  const countersRef = useRef<Counters>({ key: "", shownAt: 0, hints: 0, typos: 0, listens: 0, scaffold: "full" })

  const [runLog, setRunLog] = useState<RunWord[]>([])
  const [best, setBest] = useState<{ previous: number; isNew: boolean } | null>(null)

  // The current target and how much of it is shown. Fixed for the target's lifetime (the key changes with it).
  const seq = gameState.wordResult?.seq ?? 0
  const targetKey = `${runKey}:${seq}`
  const targetId = gameState.targetWord.id
  // Read from the ref on purpose: recomputed when the target changes, not on every profile write.
  const scaffold = useMemo(() => scaffoldFor(profileRef.current?.wordStats[targetId]), [targetKey, targetId])

  const startSession = useCallback(() => {
    if (sessionOpenRef.current) return
    sessionOpenRef.current = true
    sessionStartRef.current = Date.now()
    void recordSessionStarted(difficulty, mode)
  }, [difficulty, mode, recordSessionStarted])

  /** Close the session once. Safe to call from game over, restart and "back to menu". */
  const endSession = useCallback(() => {
    if (!sessionOpenRef.current) return
    sessionOpenRef.current = false
    const s = stateRef.current
    void recordSessionEnded(difficulty, {
      mode,
      wordsCompleted: s.wordsCompleted,
      durationMs: Date.now() - sessionStartRef.current,
      bestStreak: s.stats.maxStreak,
      score: s.score,
      lines: s.lines,
      level: s.level,
    })
  }, [difficulty, mode, recordSessionEnded])

  /** Call right before the engine's resetGame(). A voluntary restart is not the word's fault: no miss recorded. */
  const restartSession = useCallback(() => {
    endSession()
    setRunLog([])
    setBest(null)
    startSession()
  }, [endSession, startSession])

  // Session start on mount. The ref guard keeps React StrictMode's double effect from counting twice.
  useEffect(() => {
    startSession()
  }, [startSession])

  const record = useCallback(
    (word: WordData, outcome: AttemptOutcome, boss: boolean, key: string) => {
      const c = countersRef.current
      const attempt: WordAttempt = {
        outcome,
        ms: Math.max(0, clockRef.current() - c.shownAt),
        hints: c.hints,
        typos: c.typos,
        listens: c.listens,
        scaffold: c.scaffold,
        boss,
      }
      const before = profileRef.current?.wordStats[word.id]
      void recordAttempt(word, difficulty, attempt).then((final) => {
        const after = final?.wordStats[word.id]
        const entry: RunWord = {
          key,
          word,
          outcome,
          quality: after?.lastQuality ?? null,
          masteryBefore: before?.mastery ?? 0,
          masteryAfter: after?.mastery ?? before?.mastery ?? 0,
          firstWin: (outcome === "burst" || outcome === "strike") && !(before?.completes ?? 0),
          scaffold: c.scaffold,
        }
        setRunLog((log) => (log.some((x) => x.key === key) ? log : [...log, entry]))
      })
    },
    [difficulty, recordAttempt],
  )

  // 1. A target resolved (burst, strike or timeout) → grade it. Runs before effect 2 resets the counters.
  useEffect(() => {
    const r = gameState.wordResult
    if (!r) return
    const key = `${runKey}:${r.seq}`
    if (resultKeyRef.current === key) return
    resultKeyRef.current = key
    record(r.word, r.how, r.boss, key)
  }, [gameState.wordResult, runKey, record])

  // 2. A new target is on screen → count the exposure and start its counters.
  useEffect(() => {
    if (gameState.gameOver || shownKeyRef.current === targetKey) return
    shownKeyRef.current = targetKey
    countersRef.current = { key: targetKey, shownAt: clockRef.current(), hints: 0, typos: 0, listens: 0, scaffold }
    void recordWordShown(gameState.targetWord, difficulty, scaffold)
  }, [targetKey, scaffold, gameState.targetWord, gameState.gameOver, difficulty, recordWordShown])

  // 3. Game over → the open target counts as a (soft) miss if the player had time for it; close the session.
  useEffect(() => {
    if (!gameState.gameOver || !sessionOpenRef.current) return
    const s = stateRef.current
    if (s.fuseMax - s.fuse >= GAME_OVER_MIN_PIECES) record(s.targetWord, "game_over", s.boss, `${targetKey}:over`)
    const key = mode === "review" ? "review" : difficulty
    const previous = profileRef.current?.bestScores[key] ?? 0
    setBest({ previous, isNew: s.score > previous && s.score > 0 })
    endSession()
  }, [gameState.gameOver, targetKey, mode, difficulty, record, endSession])

  /** Input observations for the current target (the shells' typing, hint and listen buttons). */
  const noteTypo = useCallback(() => {
    countersRef.current.typos += 1
  }, [])
  const noteHint = useCallback(() => {
    countersRef.current.hints += 1
  }, [])
  const noteListen = useCallback(() => {
    countersRef.current.listens += 1
  }, [])

  return { endSession, restartSession, scaffold, targetKey, runLog, best, noteTypo, noteHint, noteListen }
}
