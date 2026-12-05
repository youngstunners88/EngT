"use client"

import { useCallback, useEffect, useRef } from "react"
import { selectNextWord } from "@/lib/mastery"
import type { GameState, WordData } from "@/types/game"
import type { Difficulty } from "@/types/learner"
import type { UseLearnerReturn } from "./use-learner"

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

  const runRef = useRef(0)
  const sessionStartRef = useRef(0)
  const sessionOpenRef = useRef(false)
  const bestStreakRef = useRef(0)
  const shownKeyRef = useRef<string | null>(null)
  const shownAtRef = useRef(Date.now())
  const lastTargetRef = useRef<WordData>(gameState.targetWord)
  const lastCompletedRef = useRef(gameState.wordsCompleted)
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
    runRef.current += 1
    lastCompletedRef.current = 0
    startSession()
  }, [endSession, startSession])

  // Session start on mount. The ref guard keeps React StrictMode's double effect from counting twice.
  useEffect(() => {
    startSession()
  }, [startSession])

  // Track best streak within this session.
  useEffect(() => {
    if (gameState.streak > bestStreakRef.current) bestStreakRef.current = gameState.streak
  }, [gameState.streak])

  // Word completed → record against the word that WAS the target.
  useEffect(() => {
    if (gameState.wordsCompleted > lastCompletedRef.current) {
      void recordWordCompleted(lastTargetRef.current, difficulty, Date.now() - shownAtRef.current)
    }
    lastCompletedRef.current = gameState.wordsCompleted
  }, [gameState.wordsCompleted, difficulty, recordWordCompleted])

  // New target shown. Keyed by run + completion count so each target is counted exactly once.
  useEffect(() => {
    const key = `${runRef.current}:${gameState.wordsCompleted}`
    lastTargetRef.current = gameState.targetWord
    if (shownKeyRef.current === key || gameState.gameOver) return
    shownKeyRef.current = key
    shownAtRef.current = Date.now()
    void recordWordShown(gameState.targetWord, difficulty)
  }, [gameState.targetWord, gameState.wordsCompleted, gameState.gameOver, difficulty, recordWordShown])

  // Game over → the open target counts as a miss, then close the session.
  useEffect(() => {
    if (!gameState.gameOver || !sessionOpenRef.current) return
    void recordWordMissed(gameState.targetWord, difficulty, "game_over")
    endSession()
  }, [gameState.gameOver, gameState.targetWord, difficulty, recordWordMissed, endSession])

  return { endSession, restartSession }
}
