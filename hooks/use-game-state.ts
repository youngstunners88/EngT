"use client"

/**
 * React surface for the engine (lib/engine/core.ts). Holds the state, runs the frame loop on an engine clock that
 * stops while paused (so pause and the countdown freeze time instead of fighting timers), and exposes the
 * player's actions. No rules live here. Layer 2: never imports the learner model — word choice is injected.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { GameDifficulty, GameState, WordData } from "@/types/game"
import { WORD_LISTS } from "@/data/words"
import {
  type EngineCtx,
  completeTypedWord,
  createGame,
  hardDrop,
  holdPiece,
  move,
  nextDeadline,
  rotate,
  softDrop,
  tick,
} from "@/lib/engine/core"

export interface UseGameStateOptions {
  /** When true the clock stops: no gravity, no lock timer, no player actions. */
  isPaused?: boolean
  /**
   * Chooses the next target word. Injected by the learning layer (hooks/use-learning-session.ts).
   * Returning undefined means "no opinion" → random pick.
   */
  pickWord?: (exclude: WordData[], opts: { boss: boolean }) => WordData | undefined
  /** Score multiplier for the word being completed (recall scaffolding, hints). Defaults to 1. */
  wordBonus?: () => number
}

const HARDER: Record<GameDifficulty, GameDifficulty> = { easy: "medium", medium: "hard", hard: "hard" }

/** Fallback picker: random, avoiding recent targets. Boss words are the longest words one tier up. */
export function randomWord(difficulty: GameDifficulty, exclude: WordData[], boss = false): WordData {
  const pool = boss
    ? [...WORD_LISTS[HARDER[difficulty]]].sort((a, b) => b.word.length - a.word.length).slice(0, 12)
    : WORD_LISTS[difficulty]
  const ex = new Set(exclude.map((w) => w.id))
  const options = pool.filter((w) => !ex.has(w.id))
  const list = options.length > 0 ? options : pool
  return list[Math.floor(Math.random() * list.length)]
}

/** Longest frame step the clock accepts; a hidden tab or a stall doesn't fast-forward the game. */
const MAX_STEP_MS = 100

export function useGameState(difficulty: GameDifficulty, options: UseGameStateOptions = {}) {
  const pausedRef = useRef(false)
  pausedRef.current = options.isPaused ?? false
  const pickRef = useRef(options.pickWord)
  pickRef.current = options.pickWord
  const bonusRef = useRef(options.wordBonus)
  bonusRef.current = options.wordBonus

  const ctx = useMemo<EngineCtx>(
    () => ({
      difficulty,
      rand: Math.random,
      pickWord: (exclude, o) => pickRef.current?.(exclude, o) ?? randomWord(difficulty, exclude, o.boss),
      wordBonus: () => bonusRef.current?.() ?? 1,
    }),
    [difficulty],
  )

  // Engine clock: milliseconds of unpaused play.
  const clockRef = useRef({ t: 0, wall: 0 })
  const now = useCallback(() => {
    const c = clockRef.current
    return pausedRef.current ? c.t : c.t + Math.min(Math.max(performance.now() - c.wall, 0), MAX_STEP_MS)
  }, [])

  const [gameState, setGameState] = useState<GameState>(() => createGame(ctx, 0))
  const stateRef = useRef(gameState)
  stateRef.current = gameState

  // Frame loop. Only dispatches when the engine has something due (spawn, gravity, lock).
  useEffect(() => {
    let raf = 0
    clockRef.current.wall = performance.now()
    const frame = () => {
      const wall = performance.now()
      const c = clockRef.current
      if (!pausedRef.current) c.t += Math.min(Math.max(wall - c.wall, 0), MAX_STEP_MS)
      c.wall = wall
      if (!pausedRef.current && c.t >= nextDeadline(stateRef.current)) {
        const t = c.t
        setGameState((prev) => tick(prev, t, ctx))
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [ctx])

  const act = useCallback(
    (fn: (s: GameState, t: number) => GameState) => {
      if (pausedRef.current) return
      const t = now()
      setGameState((prev) => fn(prev, t))
    },
    [now],
  )

  const actions = useMemo(
    () => ({
      movePiece: (direction: "left" | "right" | "down", repeat = false) =>
        act((s, t) => (direction === "down" ? softDrop(s, t, ctx, repeat) : move(s, direction === "left" ? -1 : 1, t))),
      rotatePiece: (dir: 1 | -1 = 1) => act((s, t) => rotate(s, dir, t)),
      /** Soft drop. `repeat` = held key/button: never locks on the ground. */
      dropPiece: (repeat = false) => act((s, t) => softDrop(s, t, ctx, repeat)),
      hardDrop: () => act((s, t) => hardDrop(s, t, ctx)),
      holdPiece: () => act((s, t) => holdPiece(s, t, ctx)),
      completeTargetWord: () => act((s, t) => completeTypedWord(s, t, ctx)),
      resetGame: () => {
        const t = now()
        setGameState(createGame(ctx, t))
      },
    }),
    [act, ctx, now],
  )

  /** Engine time in ms (pauses excluded): the learning bridge times each word with it. */
  return { gameState, actions, clock: now }
}

export type GameActions = ReturnType<typeof useGameState>["actions"]
