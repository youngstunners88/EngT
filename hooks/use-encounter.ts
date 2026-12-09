"use client"

/**
 * Feedback layer: the word encounter as a mini-scene, driven by the engine's `word-summoned` event.
 *
 *   summon — the letters land one by one; Lumen names each, a rising tick plays
 *   slam   — the word slams together and Lumen says it
 *   say    — "Your turn. Say it!" — the mic moment (push-to-talk is open the whole time)
 *
 * Also answers each speech attempt in Lumen's voice ("So close. Listen… FISH" slowly, "Louder!", …).
 * Reads game state; never changes it (the session calls the engine).
 */
import { useCallback, useEffect, useRef, useState } from "react"
import type { GameState, WordData } from "@/types/game"
import type { AudioFunctions } from "@/hooks/use-audio"
import { type AnnouncerApi, pickLine } from "@/hooks/use-announcer"
import type { SpeechOutcome } from "@/hooks/use-speech-check"

export type EncounterPhase = "summon" | "slam" | "say"

export interface EncounterState {
  /** Increments per encounter; the banner keys its timeline on it. */
  key: number
  phase: EncounterPhase
  /** Letters revealed so far during the summon. */
  revealed: number
  /** Attempts at saying the current word. */
  attempts: number
  /** Coaching line under the word ("I heard 'fesh'. Again: FISH"). */
  coach: string | null
  /** Current letter gap, so the banner animates in step with the voice. */
  gapMs: number
}

export const LETTER_GAP_MS = 420

interface Options {
  announcer: AnnouncerApi
  audio: AudioFunctions
  audioEnabled: boolean
  /** Holds the spell-out back (countdown, tutorial). */
  hold: boolean
  /** Director's hint generosity: "more" = slow replay after any heard miss, not only a near miss. */
  hints?: "more" | "normal" | "less"
  /** Set when this encounter is a minimal-pair drill: the word the confusion turns the target into. */
  drillFoil?: WordData
  /** Lumen replayed the word (counts as a hint for the learner model). */
  onReplay?: () => void
}

export function useEncounter(gameState: GameState, { announcer, audio, audioEnabled, hold, hints = "normal", drillFoil, onReplay }: Options) {
  const [enc, setEnc] = useState<EncounterState>({ key: 0, phase: "summon", revealed: 0, attempts: 0, coach: null, gapMs: LETTER_GAP_MS })
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const clear = () => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }
  const later = (fn: () => void, ms: number) => timersRef.current.push(setTimeout(fn, ms))
  useEffect(() => clear, [])

  const apiRef = useRef({ announcer, audio, audioEnabled, hints, drillFoil, onReplay })
  apiRef.current = { announcer, audio, audioEnabled, hints, drillFoil, onReplay }

  const word = gameState.targetWord
  const seq = gameState.wordSeq
  const bossJustSpawned = gameState.events.some((e) => e.type === "boss-spawn" && e.wordId === word.id)

  useEffect(() => {
    if (hold || gameState.gameOver) return
    clear()
    const letters = word.word.toUpperCase().split("")
    const gap = letters.length > 7 ? 340 : LETTER_GAP_MS
    // Let the cast finish cheering the last word (or the boss make its entrance) before the next spell-out.
    const lead = bossJustSpawned ? 2600 : seq > 1 ? 1500 : 350
    setEnc({ key: seq, phase: "summon", revealed: 0, attempts: 0, coach: null, gapMs: gap })
    letters.forEach((ch, i) =>
      later(() => {
        const { announcer: a, audio: au, audioEnabled: on } = apiRef.current
        a.sayLetter(ch)
        if (on) au.playLetterTick(i, letters.length)
        setEnc((e) => (e.key === seq ? { ...e, revealed: i + 1 } : e))
      }, lead + i * gap),
    )
    const slamAt = lead + letters.length * gap + 250
    later(() => {
      const { announcer: a, audio: au, audioEnabled: on } = apiRef.current
      if (on) au.playSlam()
      a.sayWord(word.id, 8)
      setEnc((e) => (e.key === seq ? { ...e, phase: "slam" } : e))
    }, slamAt)
    later(() => {
      apiRef.current.announcer.say(pickLine("say-it-"), { priority: 6 })
      const foil = apiRef.current.drillFoil
      const coach = foil ? `Sound drill: ${word.word.toUpperCase()}, not ${foil.word.toUpperCase()}` : null
      setEnc((e) => (e.key === seq ? { ...e, phase: "say", coach } : e))
    }, slamAt + 900)
    return clear
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, hold, gameState.gameOver])

  /** Lumen answers a speech attempt. The session tells the engine what happened. */
  const react = useCallback(
    (r: SpeechOutcome) => {
      const { announcer: a, hints: h, drillFoil: foil, onReplay: replayed } = apiRef.current
      const saidFoil = !!foil && r.heard.toLowerCase().includes(foil.word.toLowerCase())
      const slow = r.verdict === "close" || saidFoil || (h === "more" && r.verdict === "wrong" && !!r.heard)
      setEnc((e) => {
        const attempts = e.attempts + 1
        let coach: string | null = null
        if (saidFoil) coach = `That was “${foil!.word}”. Listen for the difference: ${word.word.toUpperCase()}`
        else if (r.verdict === "close") coach = `I heard “${r.heard}”. Again, slowly: ${word.word.toUpperCase()}`
        else if (r.verdict === "wrong" && r.heard) coach = `I heard “${r.heard}”. Listen: ${word.word.toUpperCase()}`
        else if (r.verdict === "wrong" && r.engine === "unavailable") coach = "No speech engine here: type it or spell it on the board."
        else if (r.verdict === "wrong" && r.engine === "loading") coach = "Voice is still getting ready (one-time download). Type it for now!"
        else if (r.verdict === "wrong") coach = "I didn't catch that. Louder!"
        return { ...e, attempts, coach, phase: "say" }
      })
      if (slow) {
        a.say("again-slow", { priority: 9, thenWordId: word.id, slowWord: true })
        replayed?.()
      } else if (r.verdict === "wrong" && r.heard) a.say("wrong-1", { priority: 8, thenWordId: word.id })
      else if (r.verdict === "wrong" && r.engine !== "unavailable" && r.engine !== "loading") a.say("louder", { priority: 8 })
    },
    [word.id, word.word],
  )

  return { encounter: enc, react }
}
