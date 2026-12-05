"use client"

import { useCallback, useEffect, useRef } from "react"
import { selectNextWord } from "@/lib/mastery"
import type { GameState, WordData } from "@/types/game"
import type { Difficulty } from "@/types/learner"
import type { UseLearnerReturn } from "./use-learner"
import { WORD_LISTS } from "@/data/words"

const ALL_WORDS = new Map(Object.values(WORD_LISTS).flat().map((w) => [w.id, w]))

/**
 * Bridge between the game engine (use-game-state) and the learner model (use-learner).
 *
 * - The engine knows nothing about mastery or storage; it just calls `pickWord`.
 * - The learner model knows nothing about boards or pieces; it just receives events.
 * - This hook is the ONLY place that translates one into the other.
 *
 * Both desktop and mobile shells use it, so the learning loop can't drift between them.
 */

/** Step 1: give the engine a word picker driven by SM-2 mastery data. */
export function useAdaptiveWordPicker(difficulty: Difficulty, learner: UseLearnerReturn) {
  const profileRef = useRef(learner.profile)
  profileRef.current = learner.profile

  return useCallback(
    (exclude: WordData[]): WordData | undefined => {
      const profile = profileRef.current
      // No profile yet → let the engine fall back to random selection.
      if (!profile) return undefined
      return selectNextWord(difficulty, profile, exclude.map((w) => w.id))
    },
    [difficulty],
  )
}

/** Step 2: observe the running game and record learner events. */
export function useLearningSession(difficulty: Difficulty, gameState: GameState, learner: UseLearnerReturn) {
  const { recordSessionStarted, recordSessionEnded, recordWordShown, recordWordCompleted, recordWordMissed } = learner

  const sessionStartRef = useRef(0)
  const sessionOpenRef = useRef(false)
  const bestStreakRef = useRef(0)
  /** Highest encounter seq already recorded as shown, and history length already recorded. Reset on restart. */
  const shownSeqRef = useRef(0)
  const historySeenRef = useRef(0)
  const shownAtRef = useRef(Date.now())
  const stateRef = useRef(gameState)
  stateRef.current = gameState

  const startSession = useCallback(() => {
    if (sessionOpenRef.current) return
    sessionOpenRef.current = true
    sessionStartRef.current = Date.now()
    bestStreakRef.current = 0
    void recordSessionStarted(difficulty)
  }, [difficulty, recordSessionStarted])

  /** Close the session once. Safe to call from game over, restart and "back to menu". */
  const endSession = useCallback(() => {
    if (!sessionOpenRef.current) return
    sessionOpenRef.current = false
    const s = stateRef.current
    void recordSessionEnded(difficulty, s.wordsCompleted, Date.now() - sessionStartRef.current, bestStreakRef.current)
  }, [difficulty, recordSessionEnded])

  /** Call right before the engine's resetGame(). */
  const restartSession = useCallback(() => {
    // A voluntary restart is not the word's fault, so it is not recorded as a miss.
    endSession()
    shownSeqRef.current = 0
    historySeenRef.current = 0
    startSession()
  }, [endSession, startSession])

  useEffect(() => {
    startSession()
  }, [startSession])

  useEffect(() => {
    if (gameState.streak > bestStreakRef.current) bestStreakRef.current = gameState.streak
  }, [gameState.streak])

  // Each resolved / missed encounter, once (history only grows within a run).
  useEffect(() => {
    const fresh = gameState.history.slice(historySeenRef.current)
    if (fresh.length === 0) return
    historySeenRef.current = gameState.history.length
    for (const h of fresh) {
      const full = ALL_WORDS.get(h.wordId) ?? { id: h.wordId, word: h.word, definition: "" }
      if (h.how === "missed") void recordWordMissed(full, difficulty, "timeout")
      else void recordWordCompleted(full, difficulty, Math.max(0, h.at - shownAtRef.current), h.how === "spoken" ? 5 : 4)
    }
  }, [gameState.history, difficulty, recordWordCompleted, recordWordMissed])

  // New encounter shown, keyed by wordSeq so each one counts exactly once (StrictMode-safe).
  useEffect(() => {
    if (gameState.gameOver || gameState.wordSeq <= shownSeqRef.current) return
    shownSeqRef.current = gameState.wordSeq
    shownAtRef.current = Date.now()
    void recordWordShown(gameState.targetWord, difficulty)
  }, [gameState.wordSeq, gameState.targetWord, gameState.gameOver, difficulty, recordWordShown])

  // Game over → the open target counts as a miss, then close the session.
  useEffect(() => {
    if (!gameState.gameOver || !sessionOpenRef.current) return
    void recordWordMissed(gameState.targetWord, difficulty, "game_over")
    endSession()
  }, [gameState.gameOver, gameState.targetWord, difficulty, recordWordMissed, endSession])

  return { endSession, restartSession }
}
