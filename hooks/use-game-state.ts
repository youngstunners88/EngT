"use client"

/**
 * Engine hook (layer 2): React state + timers around the pure rules in `lib/engine/rules.ts`.
 * Owns gravity, hit-stop (`freeze`), time scale (Summon slow-down and Fever slow-mo), the Fever timer and the engine
 * clock the lock delay runs on (ms of play: it stops while paused or frozen).
 * Never imports the learner model, audio or animation libraries. Word choice is injected via `pickWord`.
 */
import { useState, useEffect, useCallback, useRef } from "react"
import type { GameState, WordData } from "@/types/game"
import { WORD_LISTS } from "@/data/words"
import * as R from "@/lib/engine/rules"
import { isBonusWord, loadBonusDictionary } from "@/lib/bonus-dictionary"
import { FEVER_MS, FEVER_TIME_SCALE, summonMs } from "@/lib/engine/adventure"

function randomWord(diff: R.Difficulty, exclude: WordData[]): WordData {
  const words = WORD_LISTS[diff]
  const ex = new Set(exclude.map((w) => w.id))
  const pool = words.filter((w) => !ex.has(w.id))
  const list = pool.length ? pool : words
  return list[Math.floor(Math.random() * list.length)]
}

export interface UseGameStateOptions {
  /** When true the drop loop and all player actions are frozen. */
  isPaused?: boolean
  /** Chooses the next target word (SM-2, injected by the learning bridge). Undefined → random. */
  pickWord?: (exclude: WordData[]) => WordData | undefined
  /** Director knobs (injected by the bridge): fuse offset, snare multiplier, gravity scale (> 1 = faster). */
  tune?: () => { fuseDelta: number; snareMult: number; gravityScale: number }
}

/** Longest stretch of wall time one clock step may count as play (a stalled or background tab is not play). */
const MAX_STEP_MS = 250

/** Gravity interval for a level, before time scaling. */
function baseDropMs(difficulty: R.Difficulty, level: number) {
  const base = difficulty === "easy" ? 800 : difficulty === "medium" ? 650 : 500
  return Math.max(base - (level - 1) * 60, 90)
}

export function useGameState(difficulty: R.Difficulty, options: UseGameStateOptions = {}) {
  const pausedRef = useRef(false)
  pausedRef.current = options.isPaused ?? false
  const pickWordRef = useRef(options.pickWord)
  pickWordRef.current = options.pickWord

  const tuneRef = useRef(options.tune)
  tuneRef.current = options.tune

  const depsRef = useRef<R.Deps>({
    difficulty,
    pickWord: (ex) => pickWordRef.current?.(ex) ?? randomWord(difficulty, ex),
    tune: () => tuneRef.current?.() ?? { fuseDelta: 0, snareMult: 1 },
    // Bonus words: the lazily-loaded, blocklist-filtered dictionary (false until it has loaded).
    isBonusWord,
  })
  depsRef.current.difficulty = difficulty

  const [gameState, setGameState] = useState<GameState>(() => R.initialState(depsRef.current))
  // Load the bonus-word dictionary once play has started (it is ~90 KB; never on the menu).
  useEffect(() => void loadBonusDictionary(), [])

  const lastDropRef = useRef(Date.now())
  /** Hit-stop: gravity holds while > 0. */
  const freezeRef = useRef(0)
  /** Summon slow-down: gravity at half speed while > 0. */
  const summonRef = useRef(0)
  /** Fever remaining (pausable). */
  const feverRef = useRef(0)
  const seenEventRef = useRef(0)
  /**
   * Engine clock for the lock delay: milliseconds of play, not counting pauses or hit-stop. `t` is play time at the last
   * tick, `wall` the wall time it was taken; `clockNow()` adds the time since then, so a move is stamped when it happens,
   * not up to a tick (or a busy frame) earlier.
   */
  const clockRef = useRef({ t: 0, wall: Date.now() })
  const clockNow = useCallback(() => {
    const c = clockRef.current
    if (pausedRef.current || freezeRef.current > 0) return c.t
    return c.t + Math.min(Math.max(Date.now() - c.wall, 0), MAX_STEP_MS)
  }, [])

  const update = useCallback((fn: (s: GameState) => GameState) => setGameState(fn), [])

  /** Hold gravity for `ms` (hit-stop). Input still works. */
  const freeze = useCallback((ms: number) => {
    freezeRef.current = Math.max(freezeRef.current, ms)
  }, [])

  // React to engine events that drive timers: hit-stop, Fever start, a new word's Summon.
  useEffect(() => {
    const fresh = gameState.events.filter((e) => e.id > seenEventRef.current)
    if (gameState.eventSeq < seenEventRef.current) seenEventRef.current = 0
    if (fresh.length === 0) return
    seenEventRef.current = gameState.eventSeq
    const stop = R.freezeFor(fresh, 0)
    if (stop > 0) freeze(stop)
    if (fresh.some((e) => e.type === "fever-start")) feverRef.current = FEVER_MS
    const summoned = fresh.filter((e) => e.type === "word-summoned").at(-1)
    if (summoned) summonRef.current = summonMs(summoned.word?.length ?? 4)
  }, [gameState.eventSeq, gameState.events, freeze])

  const movePiece = useCallback(
    (direction: "left" | "right" | "down") => {
      if (pausedRef.current) return
      const t = clockNow()
      if (direction === "down") {
        lastDropRef.current = Date.now()
        // A grounded piece doesn't lock on a soft drop: it waits out the lock delay (Space locks at once).
        update((s) => R.fall(s, t))
        return
      }
      update((s) => R.shift(s, direction === "left" ? -1 : 1, t))
    },
    [update, clockNow],
  )

  const rotatePiece = useCallback(() => {
    if (pausedRef.current) return
    const t = clockNow()
    update((s) => R.turn(s, t))
  }, [update, clockNow])

  /** Hold: swap the falling piece with the held one (once per piece). The piece coming in gets a full gravity step. */
  const holdPiece = useCallback(() => {
    if (pausedRef.current) return
    lastDropRef.current = Date.now()
    update((s) => R.hold(s, depsRef.current))
  }, [update])

  const dropPiece = useCallback(() => movePiece("down"), [movePiece])

  const hardDrop = useCallback(() => {
    if (pausedRef.current) return
    update((s) => {
      const p = s.currentPiece
      if (!p || s.gameOver) return s
      let row = p.row
      while (R.fits(p, row + 1, p.col, s.board)) row++
      const dropped = { ...p, row }
      const distance = row - p.row
      return R.lockPiece({
        ...s,
        ...R.withEvents(s, [{
          type: "crash",
          intensity: Math.min(0.2 + distance / 18, 1),
          count: distance,
          cells: dropped.blocks.map((b) => ({ row: b.row + row, col: b.col + dropped.col, letter: b.letter })),
        }]),
        currentPiece: dropped,
      }, depsRef.current)
    })
    lastDropRef.current = Date.now()
  }, [update])

  /** Typed the whole target: Letter Strike. */
  const completeTargetWord = useCallback(() => {
    if (pausedRef.current) return
    update((s) => R.typed(s, depsRef.current))
  }, [update])

  /** Said aloud: "correct" → Voice Blast, "spelled" → Spell-Cast. */
  const completeBySpeech = useCallback((verdict: "correct" | "spelled", opts: { loud?: boolean } = {}) => {
    if (pausedRef.current) return
    update((s) => R.speak(s, verdict, depsRef.current, opts))
  }, [update])

  const speechClose = useCallback(() => {
    if (pausedRef.current) return
    update((s) => R.speakClose(s))
  }, [update])

  const resetGame = useCallback(() => {
    lastDropRef.current = Date.now()
    freezeRef.current = summonRef.current = feverRef.current = 0
    seenEventRef.current = 0
    setGameState(R.initialState(depsRef.current))
  }, [])

  // Keep the latest state reachable from the loop without re-creating the interval.
  const stateRef = useRef(gameState)
  stateRef.current = gameState

  // Game loop: 50 ms tick; gravity interval scaled by Summon and Fever; hit-stop holds it. The lock delay is checked
  // every tick on the engine clock, so a grounded piece locks LOCK_DELAY_MS after its last move whatever the gravity.
  useEffect(() => {
    let last = Date.now()
    const id = setInterval(() => {
      const now = Date.now()
      const dt = now - last
      last = now
      const clock = clockRef.current
      if (pausedRef.current) {
        lastDropRef.current = now
        clock.wall = now
        return
      }
      if (freezeRef.current > 0) {
        freezeRef.current -= dt
        lastDropRef.current += dt
        clock.wall = now
        return
      }
      clock.t += Math.min(Math.max(now - clock.wall, 0), MAX_STEP_MS) // a long stall (background tab) is not play time
      clock.wall = now
      const t = clock.t
      if (summonRef.current > 0) summonRef.current -= dt
      if (feverRef.current > 0) {
        feverRef.current -= dt
        if (feverRef.current <= 0) update(R.endFever)
      }
      const s = stateRef.current
      if (s.gameOver) return
      if (R.needsSettle(s, t)) {
        update((st) => R.settle(st, t, depsRef.current))
        return
      }
      let scale = 1
      if (summonRef.current > 0) scale *= 0.5
      if (s.fever) scale *= FEVER_TIME_SCALE
      scale *= tuneRef.current?.().gravityScale ?? 1
      const interval = baseDropMs(depsRef.current.difficulty, s.level) / scale
      if (now - lastDropRef.current < interval) return
      lastDropRef.current = now
      if (!s.currentPiece) {
        update((st) => R.spawn(st, depsRef.current))
        return
      }
      update((st) => R.fall(st, t))
    }, 50)
    return () => clearInterval(id)
  }, [update])

  // Spawn immediately when the board is empty of a falling piece (no waiting a whole interval after a lock).
  useEffect(() => {
    if (!gameState.currentPiece && !gameState.gameOver && !pausedRef.current) {
      const t = setTimeout(() => update((s) => R.spawn(s, depsRef.current)), 30)
      return () => clearTimeout(t)
    }
  }, [gameState.currentPiece, gameState.gameOver, update])

  useEffect(() => {
    if (!gameState.showWordAnimation) return
    const t = setTimeout(() => update((s) => ({ ...s, showWordAnimation: false })), 2000)
    return () => clearTimeout(t)
  }, [gameState.showWordAnimation, update])

  // Dev / playtest only: stage a board. window.__engtBoard({ 19: "CA........" }, "T") puts those letters on the board and
  // makes the falling piece a single "T" block above column `col` (default: first empty column of the bottom row).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    const w = window as unknown as { __engtBoard?: (rows: Record<number, string>, letter?: string, col?: number) => void }
    w.__engtBoard = (rows, letter = "Q", col) =>
      update((s) => {
        const board = R.emptyBoard()
        for (const [r, text] of Object.entries(rows)) text.split("").forEach((ch, c) => ch !== "." && (board[+r][c] = { letter: ch, color: "bg-sky-500" }))
        const c = col ?? Math.max(0, board[19].findIndex((x) => x === null))
        return { ...s, board, lock: R.freshLock(), currentPiece: { row: 0, col: c, color: "bg-amber-400", size: 1, blocks: [{ row: 0, col: 0, letter }] } }
      })
    return () => void delete w.__engtBoard
  }, [update])

  return {
    gameState,
    actions: {
      movePiece,
      rotatePiece,
      holdPiece,
      dropPiece,
      hardDrop,
      resetGame,
      completeTargetWord,
      completeBySpeech,
      speechClose,
      freeze,
    },
  }
}
