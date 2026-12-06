"use client"

/**
 * One game session, shared by the desktop and mobile shells (fixes D10 drift).
 * Wires: SM-2 word picker → engine → learning bridge, plus sound, music, the announcer voice,
 * the 3-2-1-GO countdown, the living-board fx and word typing. Shells keep only layout and input.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { useGameState } from "@/hooks/use-game-state"
import { useAudio } from "@/hooks/use-audio"
import { useBackgroundMusic } from "@/hooks/use-background-music"
import { useAnnouncer } from "@/hooks/use-announcer"
import { useCountdown, useGameFx } from "@/hooks/use-game-fx"
import { useAdaptiveWordPicker, useLearningSession } from "@/hooks/use-learning-session"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import type { Difficulty } from "@/types/learner"

type ParticleTrigger = "word-complete" | "streak" | "level-up" | "game-over" | null

export function useGameSession(difficulty: Difficulty, learner: UseLearnerReturn, onBackToMenu: () => void) {
  const [isPaused, setIsPaused] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [runKey, setRunKey] = useState(0)
  const [typedWord, setTypedWord] = useState("")
  const [particleTrigger, setParticleTrigger] = useState<ParticleTrigger>(null)

  const music = useBackgroundMusic(0.35, { autoPlay: true })
  const announcer = useAnnouncer(music.setDucked)
  const countdown = useCountdown(runKey, announcer)

  const pickWord = useAdaptiveWordPicker(difficulty, learner)
  const { gameState, actions } = useGameState(difficulty, { isPaused: isPaused || countdown.active, pickWord })
  const session = useLearningSession(difficulty, gameState, learner)
  const audio = useAudio()
  const fx = useGameFx(gameState, { audio, audioEnabled, isPaused, announcer })

  // Music tension follows the danger line.
  const { setTense } = music
  useEffect(() => setTense(gameState.danger && !gameState.gameOver), [gameState.danger, gameState.gameOver, setTense])

  // Particles for the big moments.
  const prev = useRef({ words: gameState.wordsCompleted, level: gameState.level, over: gameState.gameOver })
  useEffect(() => {
    const p = prev.current
    if (gameState.gameOver && !p.over) setParticleTrigger("game-over")
    else if (gameState.level > p.level) setParticleTrigger("level-up")
    else if (gameState.wordsCompleted > p.words) setParticleTrigger(gameState.streak >= 3 ? "streak" : "word-complete")
    prev.current = { words: gameState.wordsCompleted, level: gameState.level, over: gameState.gameOver }
  }, [gameState.wordsCompleted, gameState.level, gameState.gameOver, gameState.streak])
  const clearParticles = useCallback(() => setParticleTrigger(null), [])

  // New target → reset the typing buffer.
  useEffect(() => setTypedWord(""), [gameState.targetWord.word])

  /** One typing path for physical keyboards and the phone's soft keyboard. */
  const typeLetter = useCallback(
    (raw: string) => {
      if (gameState.gameOver || isPaused || countdown.active) return
      if (!/^[a-zA-Z]$/.test(raw)) return
      const target = gameState.targetWord.word.toLowerCase()
      const next = typedWord + raw.toLowerCase()
      if (target.startsWith(next)) {
        if (audioEnabled) audio.playPieceMove()
        if (next === target) {
          setTypedWord("")
          actions.completeTargetWord()
        } else setTypedWord(next)
      } else {
        setTypedWord("")
        if (audioEnabled) audio.playPieceRotate()
      }
    },
    [gameState.gameOver, gameState.targetWord.word, isPaused, countdown.active, typedWord, actions, audioEnabled, audio],
  )

  const restart = useCallback(() => {
    setTypedWord("")
    setIsPaused(false)
    session.restartSession()
    actions.resetGame()
    setRunKey((k) => k + 1)
  }, [session, actions])

  const backToMenu = useCallback(() => {
    session.endSession()
    music.pause()
    onBackToMenu()
  }, [session, music, onBackToMenu])

  const sfx = useCallback((fn: () => void) => {
    if (audioEnabled) fn()
  }, [audioEnabled])

  const controls = {
    left: useCallback(() => { actions.movePiece("left"); sfx(audio.playPieceMove) }, [actions, sfx, audio]),
    right: useCallback(() => { actions.movePiece("right"); sfx(audio.playPieceMove) }, [actions, sfx, audio]),
    rotate: useCallback(() => { actions.rotatePiece(); sfx(audio.playPieceRotate) }, [actions, sfx, audio]),
    soft: useCallback(() => { actions.dropPiece(); sfx(audio.playPieceDrop) }, [actions, sfx, audio]),
    hard: useCallback(() => actions.hardDrop(), [actions]),
    pause: useCallback(() => setIsPaused((p) => !p), []),
  }

  const sayTargetWord = useCallback(() => announcer.sayWord(gameState.targetWord.id, 9), [announcer, gameState.targetWord.id])

  return {
    gameState,
    fx,
    countdown,
    isPaused,
    typedWord,
    typeLetter,
    controls,
    restart,
    backToMenu,
    sayTargetWord,
    particleTrigger,
    clearParticles,
    audioEnabled,
    toggleAudio: useCallback(() => setAudioEnabled((v) => !v), []),
    music,
    announcer,
  }
}

export type GameSession = ReturnType<typeof useGameSession>
