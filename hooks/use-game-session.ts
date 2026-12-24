"use client"

/**
 * One game session, shared by the desktop and mobile shells (fixes D10 drift).
 * Wires: SM-2 word picker → engine → learning bridge, plus sound, music, the announcer voice,
 * the 3-2-1-GO countdown, the living-board fx and word typing. Shells keep only layout and input.
 */
import { asset } from "@/lib/static-build"
import { useCallback, useEffect, useRef, useState } from "react"
import { useGameState } from "@/hooks/use-game-state"
import { useAudio } from "@/hooks/use-audio"
import { useBackgroundMusic } from "@/hooks/use-background-music"
import { registerWordText, useAnnouncer } from "@/hooks/use-announcer"
import { useCountdown, useGameFx } from "@/hooks/use-game-fx"
import { useDirector, useLearningSession } from "@/hooks/use-learning-session"
import { useEncounter } from "@/hooks/use-encounter"
import { type SpeechOutcome, useSpeechCheck } from "@/hooks/use-speech-check"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import type { Difficulty } from "@/types/learner"
import type { WordData } from "@/types/game"

type ParticleTrigger = "word-complete" | "streak" | "level-up" | "game-over" | null

export function useGameSession(difficulty: Difficulty, learner: UseLearnerReturn, onBackToMenu: () => void) {
  const [isPaused, setIsPaused] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [runKey, setRunKey] = useState(0)
  const [typedWord, setTypedWord] = useState("")
  const [particleTrigger, setParticleTrigger] = useState<ParticleTrigger>(null)

  const music = useBackgroundMusic(0.35, { autoPlay: true })
  const announcer = useAnnouncer(music.setDucked)
  // First run: Lumen's tutorial holds the countdown until it's done or skipped.
  const [tutorial, setTutorial] = useState<boolean>(() => !learner.profile?.flags?.tutorialDone)
  const countdown = useCountdown(runKey, announcer, tutorial)

  // Teacher-list words have no rendered clip: the announcer falls back to browser speech for them.
  for (const w of learner.profile?.customWords ?? []) registerWordText(w.id, w.word)
  const director = useDirector(difficulty, learner)
  const { gameState, actions } = useGameState(difficulty, { isPaused: isPaused || countdown.active, pickWord: director.pickWord, tune: director.tune })
  const session = useLearningSession(difficulty, gameState, learner, director, {
    // The coach arm this session was briefed with (E5 A/B), so outcomes can be compared per prompt version.
    promptVersion: learner.profile?.lastBriefing?.promptVersion,
  })
  /** Why this word is on screen, and the drill pair when it is a minimal-pair drill (debug overlay + banner). */
  const about = director.about(gameState.targetWord.id)
  const audio = useAudio()
  const fx = useGameFx(gameState, { audio, audioEnabled, isPaused, announcer })
  const { encounter, react } = useEncounter(gameState, {
    announcer, audio, audioEnabled, hold: countdown.active || tutorial,
    hints: director.style.hints, drillFoil: about?.drill?.foil, onReplay: session.noteHint,
  })

  // ── A game nobody is looking at must go silent ──
  // Hiding the tab (switching tabs, minimising, a hidden preview pane) pauses the game, and music + voice follow
  // the pause, so a forgotten tab can never keep playing in the background. Resuming is the player's choice.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") setIsPaused(true)
    }
    onHide() // opened in a background tab: start paused
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", onHide)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("pagehide", onHide)
    }
  }, [])
  const musicHeldRef = useRef(false)
  const { pause: pauseMusic, play: playMusic, isPlaying: musicPlaying } = music
  useEffect(() => {
    if (isPaused || (gameState.gameOver && document.visibilityState === "hidden")) {
      if (musicPlaying) {
        musicHeldRef.current = true
        pauseMusic()
      }
      announcer.hush()
    } else if (musicHeldRef.current) {
      musicHeldRef.current = false
      playMusic()
    }
  }, [isPaused, gameState.gameOver, musicPlaying, pauseMusic, playMusic, announcer])

  // ── Layer 3 moments: a word becomes owned (mastery crosses 4) → gold word + chime; a drill starts → listen ding ──
  const [mastered, setMastered] = useState<{ key: number; word: string } | null>(null)
  const masteryRef = useRef<Record<string, number> | null>(null)
  const sfxRef = useRef<Record<string, HTMLAudioElement>>({})
  const playSfx = useCallback(
    (name: "mastery-chime" | "drill-ding" | "page-turn", volume = 0.7) => {
      if (!audioEnabled || typeof Audio === "undefined") return
      const el = (sfxRef.current[name] ??= new Audio(asset(`/audio/sfx/${name}.mp3`)))
      el.volume = volume
      el.currentTime = 0
      void el.play().catch(() => undefined)
    },
    [audioEnabled],
  )
  useEffect(() => {
    const stats = learner.profile?.wordStats
    if (!stats) return
    const now: Record<string, number> = Object.fromEntries(Object.values(stats).map((s) => [s.wordId, s.mastery]))
    const prevM = masteryRef.current
    masteryRef.current = now
    if (!prevM) return
    const fresh = Object.values(stats).find((s) => s.mastery >= 4 && (prevM[s.wordId] ?? 0) < 4)
    if (fresh) {
      setMastered({ key: Date.now(), word: fresh.word })
      playSfx("mastery-chime")
    }
  }, [learner.profile?.wordStats, playSfx])
  // A director challenge ("find a 4-letter word in any direction") is met by a long-enough new bonus word.
  const [challengeDone, setChallengeDone] = useState<{ key: number; word: string } | null>(null)
  const bonusSeenRef = useRef(0)
  const { challenge, completeChallenge } = director
  useEffect(() => {
    const fresh = gameState.bonusFinds.slice(bonusSeenRef.current)
    bonusSeenRef.current = gameState.bonusFinds.length
    if (!challenge) return
    const hit = fresh.find((f) => !f.repeat && f.word.length >= challenge.minLen)
    if (hit) {
      completeChallenge()
      setChallengeDone({ key: Date.now(), word: hit.word })
      playSfx("mastery-chime", 0.6)
    }
  }, [gameState.bonusFinds, challenge, completeChallenge, playSfx])
  useEffect(() => {
    if (gameState.bonusFinds.length === 0) bonusSeenRef.current = 0 // new run
  }, [gameState.bonusFinds.length])
  const drillSeqRef = useRef(0)
  useEffect(() => {
    if (about?.drill && gameState.wordSeq !== drillSeqRef.current && !gameState.gameOver) {
      drillSeqRef.current = gameState.wordSeq
      playSfx("drill-ding", 0.5)
    }
  }, [about?.drill, gameState.wordSeq, gameState.gameOver, playSfx])

  // ── Say it! ──
  const onSpeech = useCallback(
    (r: SpeechOutcome) => {
      react(r)
      session.noteSpoken(gameState.targetWord, r, encounter.attempts + 1)
      if (r.verdict === "correct") actions.completeBySpeech("correct", { loud: r.loud })
      else if (r.verdict === "spelled") actions.completeBySpeech("spelled", { loud: r.loud })
      else if (r.verdict === "close") actions.speechClose()
    },
    [react, session, gameState.targetWord, encounter.attempts, actions],
  )
  const speech = useSpeechCheck(gameState.targetWord.word, onSpeech)
  const canSpeak = !gameState.gameOver && !isPaused && !countdown.active && !tutorial && speech.permission !== "unsupported"
  /** Why the mic button is disabled right now (shown on the button; a disabled control must say why). */
  const speakBlocked: string | null = gameState.gameOver
    ? "Game over"
    : tutorial
      ? "After the tutorial"
      : countdown.active
        ? "Wait for GO"
        : isPaused
          ? "Paused"
          : speech.permission === "unsupported"
            ? "No voice here: type it"
            : null
  // Tap = listen until you stop talking; hold = until you let go (lib/talk-gesture.ts). Enter works the same way.
  const { press: speechPress, release: speechRelease } = speech
  const talkStart = useCallback(() => {
    if (!canSpeak) return
    announcer.hush()
    speechPress()
  }, [canSpeak, announcer, speechPress])
  const talkStop = useCallback(() => speechRelease(), [speechRelease])

  // Dev / playtest hook: window.__engtSay("fish") pretends the mic heard it.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    const w = window as unknown as { __engtSay?: (t: string) => void }
    w.__engtSay = (t: string) => speech.simulate(t)
    return () => {
      delete w.__engtSay
    }
  }, [speech])

  /** A "Say them again" attempt from the Word Book summary. */
  const reviewSpoken = useCallback(
    (word: WordData, r: SpeechOutcome, attempts: number) => {
      void learner.recordSpoken(word, r.verdict, attempts, r.engine, { heard: r.heard || undefined, loud: r.loud })
      if (r.verdict === "correct" || r.verdict === "spelled") void learner.recordWordCompleted(word, difficulty, 0, 5)
    },
    [learner, difficulty],
  )

  const finishTutorial = useCallback(() => {
    setTutorial(false)
    void learner.setFlag("tutorialDone", true)
  }, [learner])

  // Music follows the moment: Fever and boss floors have their own tracks; "Breathe" is the relief track for sound
  // drills and for ~25 s after Courage is lost (a drill should feel like a gift; a loss gets a breather).
  const { setTense, setMode } = music
  const [calmUntil, setCalmUntil] = useState(0)
  const courageRef = useRef(gameState.courage)
  useEffect(() => {
    if (gameState.courage < courageRef.current && !gameState.gameOver) {
      const until = Date.now() + 25_000
      setCalmUntil(until)
      const t = setTimeout(() => setCalmUntil((u) => (u === until ? 0 : u)), 25_000)
      courageRef.current = gameState.courage
      return () => clearTimeout(t)
    }
    courageRef.current = gameState.courage
  }, [gameState.courage, gameState.gameOver])
  const drilling = !!about?.drill
  useEffect(
    () => setMode(gameState.gameOver ? "normal" : gameState.fever ? "fever" : gameState.boss ? "boss" : drilling || calmUntil > 0 ? "calm" : "normal"),
    [gameState.fever, gameState.boss, gameState.gameOver, drilling, calmUntil, setMode],
  )
  useEffect(() => setTense((gameState.danger || gameState.fever || gameState.boss !== null) && !gameState.gameOver), [gameState.danger, gameState.fever, gameState.boss, gameState.gameOver, setTense])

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
        session.noteTypedError(gameState.targetWord, typedWord.length, raw.toLowerCase())
        setTypedWord("")
        if (audioEnabled) audio.playPieceRotate()
      }
    },
    [gameState.gameOver, gameState.targetWord, isPaused, countdown.active, typedWord, actions, audioEnabled, audio, session],
  )

  const restart = useCallback(() => {
    setTypedWord("")
    setIsPaused(false)
    session.restartSession()
    actions.resetGame()
    setRunKey((k) => k + 1)
  }, [session, actions])

  const backToMenu = useCallback(() => {
    session.endSession("quit")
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
    hold: useCallback(() => { actions.holdPiece(); sfx(audio.playHold) }, [actions, sfx, audio]),
    soft: useCallback(() => { actions.dropPiece(); sfx(audio.playPieceDrop) }, [actions, sfx, audio]),
    hard: useCallback(() => actions.hardDrop(), [actions]),
    pause: useCallback(() => setIsPaused((p) => !p), []),
  }

  const sayTargetWord = useCallback(() => {
    session.noteHint()
    announcer.sayWord(gameState.targetWord.id, 9)
  }, [announcer, gameState.targetWord.id, session])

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
    encounter,
    speech,
    canSpeak,
    speakBlocked,
    talkStart,
    talkStop,
    audio,
    tutorial,
    finishTutorial,
    reviewSpoken,
    replayTutorial: useCallback(() => setTutorial(true), []),
    director,
    about,
    mastered,
    challengeDone,
  }
}

export type GameSession = ReturnType<typeof useGameSession>
