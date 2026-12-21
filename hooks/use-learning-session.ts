"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type DirectorState, type Reason, type Tune, directEncounter, feedbackTone, initialDirector } from "@/lib/adaptation"
import { emptyModel } from "@/lib/learner-model"
import { MODEL_CONTEXT, adjacentPools, lookupWord, poolFor } from "@/lib/word-catalog"
import type { DrillPair } from "@/data/drills"
import type { GameState, WordData, WordHow } from "@/types/game"
import type { Difficulty, ResolvedHow } from "@/types/learner"
import type { UseLearnerReturn } from "./use-learner"

/**
 * Bridge between the game engine (use-game-state) and the learner model (use-learner).
 *
 * - The engine knows nothing about mastery or storage; it calls `pickWord` and reads `tune`.
 * - The learner model knows nothing about boards or pieces; it just receives events.
 * - This hook is the ONLY place that translates one into the other.
 *
 * Both desktop and mobile shells use it, so the learning loop can't drift between them.
 */

/** Step 1: the Director (lib/adaptation.ts) picks each word and sets the knobs, with reasons. */
export function useDirector(difficulty: Difficulty, learner: UseLearnerReturn) {
  const profileRef = useRef(learner.profile)
  profileRef.current = learner.profile
  const stateRef = useRef<DirectorState>(initialDirector())
  /** Reason + drill per word id, so the overlay shows the reason for the word actually on screen. */
  const byWordRef = useRef(new Map<string, { reasons: Reason[]; drill?: DrillPair }>())
  const [, bump] = useState(0)

  const pickWord = useCallback(
    (exclude: WordData[]): WordData | undefined => {
      const profile = profileRef.current
      // No profile yet → let the engine fall back to random selection.
      if (!profile) return undefined
      const r = directEncounter(stateRef.current, {
        difficulty,
        pool: poolFor(difficulty),
        ...adjacentPools(difficulty),
        assigned: profile.customWords,
        profile,
        model: profile.model ?? emptyModel(),
        ctx: MODEL_CONTEXT,
        exclude: exclude.map((w) => w.id),
      })
      stateRef.current = r.state
      byWordRef.current.set(r.choice.word.id, { reasons: [r.choice.reason, ...(r.knobReason ? [r.knobReason] : [])], drill: r.choice.drill })
      queueMicrotask(() => bump((n) => n + 1))
      return r.choice.word
    },
    [difficulty],
  )

  const tune = useCallback((): Tune => stateRef.current.tune, [])
  /** The bridge clears a met challenge (a long-enough bonus word was found). */
  const completeChallenge = useCallback(() => {
    stateRef.current = { ...stateRef.current, challenge: null }
    bump((n) => n + 1)
  }, [])
  const reset = useCallback(() => {
    stateRef.current = initialDirector()
  }, [])
  const model = learner.profile?.model
  const style = useMemo(() => feedbackTone(model ?? emptyModel()), [model])

  return useMemo(
    () => ({
      pickWord,
      tune,
      reset,
      style,
      /** Why this word, any knob change, and the drill pair if it is a drill. */
      about: (wordId: string) => byWordRef.current.get(wordId),
      /** Current knobs and the latest reasons (debug overlay, Progress). */
      snapshot: () => stateRef.current,
      /** The open bonus-word challenge, if any (shown under the word). */
      challenge: stateRef.current.challenge ?? null,
      completeChallenge,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickWord, tune, reset, style, completeChallenge, stateRef.current.challenge],
  )
}

export type Director = ReturnType<typeof useDirector>

const HOW: Record<WordHow, ResolvedHow> = { spoken: "voice", spelled: "spell-cast", typed: "typed", burst: "board", missed: "timeout" }

interface EncounterSnap {
  fuseLeft: number
  fuseTotal: number
  danger: boolean
  fever: boolean
  boss: boolean
}

/** Step 2: observe the running game and record learner events (v3: resolved, typed errors, drills, summaries). */
export function useLearningSession(
  difficulty: Difficulty,
  gameState: GameState,
  learner: UseLearnerReturn,
  director: Director,
  opts: { promptVersion?: string } = {},
) {
  const { recordSessionStarted, recordSessionEnded, recordWordShown, recordWordCompleted, recordWordMissed, recordEvent, recordSessionSummary, recordSpoken } = learner

  const sessionStartRef = useRef(0)
  const sessionOpenRef = useRef(false)
  const bestStreakRef = useRef(0)
  /** Highest encounter seq already recorded as shown, and history length already recorded. Reset on restart. */
  const shownSeqRef = useRef(0)
  const historySeenRef = useRef(0)
  const shownAtRef = useRef(Date.now())
  const stateRef = useRef(gameState)
  stateRef.current = gameState

  // Per-encounter: did anything go wrong before it resolved (first-try success), and replays heard.
  const cleanRef = useRef(true)
  const hintsRef = useRef(0)
  const snapsRef = useRef(new Map<number, EncounterSnap>())
  const latenciesRef = useRef<number[]>([])
  const courageLostRef = useRef(0)
  const prevCourageRef = useRef(gameState.courage)

  const startSession = useCallback(() => {
    if (sessionOpenRef.current) return
    sessionOpenRef.current = true
    sessionStartRef.current = Date.now()
    bestStreakRef.current = 0
    latenciesRef.current = []
    courageLostRef.current = 0
    void recordSessionStarted(difficulty, opts.promptVersion)
  }, [difficulty, recordSessionStarted, opts.promptVersion])

  /** Close the session once. Safe to call from game over, restart and "back to menu". */
  const endSession = useCallback(
    (ended: "quit" | "game_over" | "restart" = "quit") => {
      if (!sessionOpenRef.current) return
      sessionOpenRef.current = false
      const s = stateRef.current
      const durationMs = Date.now() - sessionStartRef.current
      void recordSessionEnded(difficulty, s.wordsCompleted, durationMs, bestStreakRef.current)
      const lat = latenciesRef.current
      void recordSessionSummary({
        type: "session_summary",
        at: Date.now(),
        difficulty,
        durationMs,
        ended,
        wordsCompleted: s.wordsCompleted,
        courageLost: courageLostRef.current,
        fevers: s.fevers,
        avgLatencyMs: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0,
        promptVersion: opts.promptVersion,
      })
    },
    [difficulty, recordSessionEnded, recordSessionSummary, opts.promptVersion],
  )

  /** Call right before the engine's resetGame(). */
  const restartSession = useCallback(() => {
    // A voluntary restart is not the word's fault, so it is not recorded as a miss.
    endSession("restart")
    shownSeqRef.current = 0
    historySeenRef.current = 0
    bonusSeenRef.current = 0
    snapsRef.current.clear()
    director.reset()
    startSession()
  }, [endSession, startSession, director])

  useEffect(() => {
    startSession()
  }, [startSession])

  useEffect(() => {
    if (gameState.streak > bestStreakRef.current) bestStreakRef.current = gameState.streak
  }, [gameState.streak])

  useEffect(() => {
    if (gameState.courage < prevCourageRef.current) courageLostRef.current += prevCourageRef.current - gameState.courage
    prevCourageRef.current = gameState.courage
  }, [gameState.courage])

  // Each resolved / missed encounter, once (history only grows within a run).
  // Declared before the snapshot effect, so it reads the stakes as they were while the word was live.
  useEffect(() => {
    const fresh = gameState.history.slice(historySeenRef.current)
    if (fresh.length === 0) return
    historySeenRef.current = gameState.history.length
    for (const h of fresh) {
      const full = lookupWord(h.wordId, h)
      const latencyMs = Math.max(0, h.at - shownAtRef.current)
      const snap = snapsRef.current.get(h.seq)
      if (h.how === "missed") void recordWordMissed(full, difficulty, "timeout")
      else void recordWordCompleted(full, difficulty, latencyMs, h.how === "spoken" || h.said === "spoken" ? 5 : 4)
      if (h.how !== "missed") latenciesRef.current.push(latencyMs)
      void recordEvent({
        type: "resolved",
        at: h.at,
        wordId: h.wordId,
        word: h.word,
        how: h.said === "spoken" ? "voice" : h.said === "spelled" && h.how !== "missed" ? "spell-cast" : HOW[h.how],
        firstTry: h.how !== "missed" && cleanRef.current,
        latencyMs,
        fuseLeft: h.how === "missed" ? 0 : snap?.fuseLeft ?? 0,
        fuseTotal: snap?.fuseTotal ?? 0,
        danger: snap?.danger ?? false,
        fever: snap?.fever ?? false,
        boss: snap?.boss ?? false,
        ...(h.direction ? { direction: h.direction } : {}),
      })
    }
  }, [gameState.history, difficulty, recordWordCompleted, recordWordMissed, recordEvent])

  // Bonus words found this run (first finds only; repeats are acknowledged in play but not recorded).
  const bonusSeenRef = useRef(0)
  useEffect(() => {
    const fresh = gameState.bonusFinds.slice(bonusSeenRef.current)
    if (fresh.length === 0) return
    bonusSeenRef.current = gameState.bonusFinds.length
    for (const f of fresh) {
      if (f.repeat) continue
      void recordEvent({ type: "bonus_word", at: f.at, word: f.word, length: f.word.length, direction: f.direction, level: f.level })
    }
  }, [gameState.bonusFinds, recordEvent])

  // Stakes while the word is live (fuse, danger, fever, boss), keyed by encounter seq.
  useEffect(() => {
    snapsRef.current.set(gameState.wordSeq, {
      fuseLeft: gameState.fuse.left,
      fuseTotal: gameState.fuse.total,
      danger: gameState.danger,
      fever: gameState.fever,
      boss: gameState.boss !== null,
    })
    if (snapsRef.current.size > 8) snapsRef.current.delete(Math.min(...snapsRef.current.keys()))
  }, [gameState.wordSeq, gameState.fuse, gameState.danger, gameState.fever, gameState.boss])

  // New encounter shown, keyed by wordSeq so each one counts exactly once (StrictMode-safe).
  useEffect(() => {
    if (gameState.gameOver || gameState.wordSeq <= shownSeqRef.current) return
    shownSeqRef.current = gameState.wordSeq
    shownAtRef.current = Date.now()
    cleanRef.current = true
    hintsRef.current = 0
    void recordWordShown(gameState.targetWord, difficulty)
  }, [gameState.wordSeq, gameState.targetWord, gameState.gameOver, difficulty, recordWordShown])

  // Game over → the open target counts as a miss, then close the session.
  useEffect(() => {
    if (!gameState.gameOver || !sessionOpenRef.current) return
    const t = gameState.targetWord
    void recordWordMissed(t, difficulty, "game_over")
    const snap = snapsRef.current.get(gameState.wordSeq)
    void recordEvent({
      type: "resolved", at: Date.now(), wordId: t.id, word: t.word, how: "game_over", firstTry: false,
      latencyMs: Date.now() - shownAtRef.current, fuseLeft: snap?.fuseLeft ?? 0, fuseTotal: snap?.fuseTotal ?? 0,
      danger: true, fever: snap?.fever ?? false, boss: snap?.boss ?? false,
    })
    endSession("game_over")
  }, [gameState.gameOver, gameState.targetWord, gameState.wordSeq, difficulty, recordWordMissed, recordEvent, endSession])

  /** A "Say it!" attempt on the live word: records heard text, latency, hints, and the drill result if it is a drill. */
  const noteSpoken = useCallback(
    (word: WordData, r: { verdict: "correct" | "close" | "spelled" | "wrong"; heard: string; engine: string; loud: boolean; mode?: "tap" | "hold"; browser?: string }, attempts: number) => {
      // Silence ("didn't catch that") is not a wrong answer; any heard miss breaks first-try success.
      if ((r.verdict === "close" || r.verdict === "wrong") && r.heard) cleanRef.current = false
      void recordSpoken(word, r.verdict, attempts, r.engine, {
        heard: r.heard || undefined,
        latencyMs: Date.now() - shownAtRef.current,
        loud: r.loud,
        hintsBefore: hintsRef.current,
        mode: r.mode,
        browser: r.browser,
      })
      const drill = director.about(word.id)?.drill
      if (drill && drill.target.id === word.id && r.verdict !== "spelled" && (r.heard || r.verdict === "correct")) {
        void recordEvent({ type: "drill", at: Date.now(), pattern: drill.pattern, target: drill.target.word, foil: drill.foil.word, verdict: r.verdict === "correct" ? "correct" : r.verdict === "close" ? "close" : "wrong", heard: r.heard || undefined })
      }
    },
    [recordSpoken, recordEvent, director],
  )

  /** A wrong letter while typing the live word. */
  const noteTypedError = useCallback(
    (word: WordData, position: number, got: string) => {
      cleanRef.current = false
      void recordEvent({ type: "typed_error", at: Date.now(), wordId: word.id, word: word.word, position, expected: word.word[position] ?? "", got })
    },
    [recordEvent],
  )

  /** The player asked to hear the word again (or Lumen replayed it slowly). */
  const noteHint = useCallback(() => {
    hintsRef.current += 1
  }, [])

  return { endSession, restartSession, noteSpoken, noteTypedError, noteHint }
}
