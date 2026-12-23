"use client"

/**
 * One game session, shared by the desktop and mobile shells (so they can't drift).
 * Wires: SM-2 word picker → engine → learning bridge, plus sound, music, the announcer voice, the 3-2-1-GO
 * countdown, the living-board fx, saved settings, and the typing model (typos, hints, listening).
 * Shells keep only layout and input.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { useGameState } from "@/hooks/use-game-state"
import { useAudio } from "@/hooks/use-audio"
import { useBackgroundMusic } from "@/hooks/use-background-music"
import { useAnnouncer } from "@/hooks/use-announcer"
import { useCountdown, useGameFx } from "@/hooks/use-game-fx"
import { useAdaptiveWordPicker, useLearningSession } from "@/hooks/use-learning-session"
import { useSettings } from "@/hooks/use-settings"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { recallBonus, shownByScaffold } from "@/lib/scaffold"
import type { Difficulty, Scaffold, SessionMode } from "@/types/learner"

type ParticleTrigger = "word-complete" | "streak" | "level-up" | "game-over" | null

/** Wrong guesses on one letter before it is revealed for free (still counted as a hint). */
const TYPOS_BEFORE_REVEAL = 3
/** The report card waits for the "buried" moment to land. */
const REPORT_DELAY_MS = 1200

interface Attempt {
  key: string
  typed: string
  revealed: number[]
  misses: number
}

export function useGameSession(difficulty: Difficulty, mode: SessionMode, learner: UseLearnerReturn, onBackToMenu: () => void) {
  const { settings, update } = useSettings()
  const [isPaused, setIsPaused] = useState(false)
  const [runKey, setRunKey] = useState(0)
  const [particleTrigger, setParticleTrigger] = useState<ParticleTrigger>(null)
  const [showReport, setShowReport] = useState(false)

  const music = useBackgroundMusic(0.35, { autoPlay: settings.music })
  const announcer = useAnnouncer(music.setDucked, { initialEnabled: settings.voice })
  const countdown = useCountdown(runKey, announcer, mode === "review" && runKey === 0 ? "review-1" : undefined)
  const audioEnabled = settings.sfx

  // Score bonus for recall: the engine asks when a word completes; the refs are kept current below.
  const scaffoldRef = useRef<Scaffold>("full")
  const hintsRef = useRef(0)
  const wordBonus = useCallback(() => recallBonus(scaffoldRef.current, hintsRef.current), [])

  const pickWord = useAdaptiveWordPicker(difficulty, mode, learner)
  const pacing: Difficulty = mode === "review" ? "easy" : difficulty
  const { gameState, actions, clock } = useGameState(pacing, { isPaused: isPaused || countdown.active, pickWord, wordBonus })
  const session = useLearningSession(difficulty, mode, gameState, learner, runKey, clock)
  const audio = useAudio()
  const fx = useGameFx(gameState, { audio, audioEnabled, isPaused, announcer })

  // ── Typing model ───────────────────────────────────────────────────────────────────────────
  // Kept in a ref (so fast typing and multi-letter soft-keyboard input never read stale state) and mirrored
  // into state for rendering. Keyed by the target, so a new word always starts clean.
  const fresh = (key: string): Attempt => ({ key, typed: "", revealed: [], misses: 0 })
  const attemptRef = useRef<Attempt>(fresh(session.targetKey))
  const [attemptView, setAttemptView] = useState<Attempt>(attemptRef.current)
  const current = (): Attempt => {
    if (attemptRef.current.key !== session.targetKey) attemptRef.current = fresh(session.targetKey)
    return attemptRef.current
  }
  const view = attemptView.key === session.targetKey ? attemptView : fresh(session.targetKey)
  scaffoldRef.current = session.scaffold
  hintsRef.current = view.revealed.length

  const word = gameState.targetWord.word.toLowerCase()
  const shown = shownByScaffold(word, session.scaffold)
  /** Index of the next letter the scaffold or hints haven't shown yet, at or after the typing position. */
  const nextHidden = (a: Attempt) => {
    for (let i = a.typed.length; i < word.length; i++) if (!shown[i] && !a.revealed.includes(i)) return i
    return -1
  }
  const canHint = !gameState.gameOver && nextHidden(view) !== -1

  const sfx = useCallback((fn: () => void) => {
    if (audioEnabled) fn()
  }, [audioEnabled])

  const blocked = gameState.gameOver || isPaused || countdown.active

  const reveal = (a: Attempt, i: number) => {
    a.revealed = [...a.revealed, i]
    session.noteHint()
    sfx(audio.playHint)
  }

  /** One typing path for physical keyboards and the phone's soft keyboard. A wrong letter no longer wipes the word. */
  const typeLetter = (raw: string) => {
    if (blocked || !/^[a-zA-Z]$/.test(raw)) return
    const a = current()
    const i = a.typed.length
    if (i >= word.length) return
    if (word[i] === raw.toLowerCase()) {
      a.typed += word[i]
      a.misses = 0
      sfx(() => audio.playLetter(i, word.length))
      if (a.typed === word) actions.completeTargetWord()
    } else {
      a.misses += 1
      session.noteTypo()
      sfx(audio.playTypo)
      if (a.misses >= TYPOS_BEFORE_REVEAL && !shown[i] && !a.revealed.includes(i)) reveal(a, i)
    }
    setAttemptView({ ...a, revealed: [...a.revealed] })
  }

  /** Reveal the next hidden letter. Costs score bonus and a grade, but keeps the word alive. */
  const hint = () => {
    if (blocked) return
    const a = current()
    const i = nextHidden(a)
    if (i === -1) return
    reveal(a, i)
    setAttemptView({ ...a, revealed: [...a.revealed] })
  }

  const listen = useCallback(() => {
    session.noteListen()
    announcer.sayWord(gameState.targetWord.id, 9)
  }, [session, announcer, gameState.targetWord.id])

  // ── Session flow ───────────────────────────────────────────────────────────────────────────
  const restart = useCallback(() => {
    setIsPaused(false)
    setShowReport(false)
    session.restartSession()
    actions.resetGame()
    setRunKey((k) => k + 1)
  }, [session, actions])

  const backToMenu = useCallback(() => {
    session.endSession()
    music.pause()
    onBackToMenu()
  }, [session, music, onBackToMenu])

  // Game over → report card after a beat, and a cheer if it was a record.
  useEffect(() => {
    if (!gameState.gameOver) return
    const t = setTimeout(() => setShowReport(true), REPORT_DELAY_MS)
    return () => clearTimeout(t)
  }, [gameState.gameOver])
  // Once per run: the announcer object changes identity while it talks, so key the cheer to the run.
  const cheeredRef = useRef(-1)
  const { say } = announcer
  useEffect(() => {
    if (!showReport || !session.best?.isNew || cheeredRef.current === runKey) return
    cheeredRef.current = runKey
    say("best-1", { priority: 10 })
  }, [showReport, session.best?.isNew, say, runKey])

  // Leaving the tab pauses the game (and the music, until you come back).
  const musicWasPlaying = useRef(false)
  const musicRef = useRef(music)
  musicRef.current = music
  useEffect(() => {
    const onVisibility = () => {
      const m = musicRef.current
      if (document.hidden) {
        setIsPaused(true)
        musicWasPlaying.current = m.isPlaying
        if (m.isPlaying) m.pause()
      } else if (musicWasPlaying.current) {
        musicWasPlaying.current = false
        m.play()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [])

  // Music tension follows the danger line.
  const { setTense } = music
  useEffect(() => setTense(gameState.danger && !gameState.gameOver), [gameState.danger, gameState.gameOver, setTense])

  // Particles for the big moments.
  const prev = useRef({ words: gameState.wordsCompleted, level: gameState.level, over: gameState.gameOver, perfects: 0 })
  useEffect(() => {
    const p = prev.current
    const perfects = gameState.stats.perfects + gameState.stats.bosses
    if (gameState.gameOver && !p.over) setParticleTrigger("game-over")
    else if (gameState.level > p.level || perfects > p.perfects) setParticleTrigger("level-up")
    else if (gameState.wordsCompleted > p.words) setParticleTrigger(gameState.streak >= 3 ? "streak" : "word-complete")
    prev.current = { words: gameState.wordsCompleted, level: gameState.level, over: gameState.gameOver, perfects }
  }, [gameState.wordsCompleted, gameState.level, gameState.gameOver, gameState.streak, gameState.stats.perfects, gameState.stats.bosses])
  const clearParticles = useCallback(() => setParticleTrigger(null), [])

  // ── Controls and settings ──────────────────────────────────────────────────────────────────
  const controls = {
    left: useCallback((repeat = false) => { actions.movePiece("left", repeat); sfx(audio.playPieceMove) }, [actions, sfx, audio]),
    right: useCallback((repeat = false) => { actions.movePiece("right", repeat); sfx(audio.playPieceMove) }, [actions, sfx, audio]),
    rotate: useCallback(() => { actions.rotatePiece(1); sfx(audio.playPieceRotate) }, [actions, sfx, audio]),
    soft: useCallback((repeat = false) => { actions.dropPiece(repeat); if (!repeat) sfx(audio.playPieceDrop) }, [actions, sfx, audio]),
    hard: useCallback(() => actions.hardDrop(), [actions]),
    hold: useCallback(() => actions.holdPiece(), [actions]),
    pause: useCallback(() => setIsPaused((p) => !p), []),
  }

  const toggleAudio = useCallback(() => update({ sfx: !settings.sfx }), [update, settings.sfx])
  const toggleMusic = useCallback(() => {
    update({ music: !music.isPlaying })
    music.toggle()
  }, [update, music])
  const toggleVoice = useCallback(() => {
    update({ voice: !announcer.enabled })
    announcer.toggle()
  }, [update, announcer])

  return {
    gameState,
    mode,
    fx,
    countdown,
    isPaused,
    /** The word panel's view of the current attempt. */
    attempt: { typed: view.typed, revealed: view.revealed, scaffold: session.scaffold, shown, canHint, typoCount: view.misses },
    typeLetter,
    hint,
    listen,
    controls,
    restart,
    backToMenu,
    particleTrigger,
    clearParticles,
    audioEnabled,
    toggleAudio,
    toggleMusic,
    toggleVoice,
    music,
    announcer,
    report: { show: showReport, runLog: session.runLog, best: session.best },
  }
}

export type GameSession = ReturnType<typeof useGameSession>
