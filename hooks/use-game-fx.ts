"use client"

/**
 * Feedback layer: turns engine events (GameState.events) and state changes into the board's personality:
 * shakes, flashes, burst ghosts, drop trails, score pop-ups, the redemption light, the danger heartbeat,
 * haptics, and voiced callouts from the cast (data/announcer.json): the Announcer, the Quake, the Snare,
 * the Gem, the Light and the Stack.
 *
 * Reads game state only; never changes it. Shared by both shells so desktop and mobile stay in step.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import type { GameEvent, GameState } from "@/types/game"
import type { AudioFunctions } from "@/hooks/use-audio"
import { type AnnouncerApi, lineById, linesWithPrefix, speakerName } from "@/hooks/use-announcer"

export type FxTone = "gold" | "red" | "white" | "cyan" | "violet"

export interface Callout {
  key: number
  speaker: string
  title: string
  line: string
  tone: FxTone
}

export interface Popup {
  key: number
  text: string
  tone: FxTone
}

export interface FxState {
  shake: { key: number; level: "sm" | "md" | "lg" } | null
  flash: { key: number; tone: FxTone } | null
  callout: Callout | null
  /** Cells that just left the board, drawn as fading ghosts. Key "row:col". */
  ghosts: Map<string, { letter: string; tone: FxTone }>
  /** Redemption light sweep, keyed so it replays. */
  beamKey: number | null
  /** Hard-drop streaks: one per landed block, `rows` tall above it. */
  trail: { key: number; cells: { row: number; col: number }[]; rows: number } | null
  /** Floating score numbers. */
  popups: Popup[]
}

interface Options {
  audio: AudioFunctions
  audioEnabled: boolean
  isPaused: boolean
  announcer: AnnouncerApi
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Highest priority event in a batch gets the callout and the voice. */
const PRIORITY: Record<GameEvent["type"], number> = {
  redemption: 10,
  snare: 9,
  defused: 8,
  "word-burst": 7,
  "letter-strike": 7,
  combo: 6,
  gem: 5,
  lines: 4,
  danger: 3,
  relief: 2,
  crash: 0,
}

function vibrate(pattern: number | number[]) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(pattern)
    } catch {
      /* not supported */
    }
  }
}

interface Cue {
  lineId: string
  title: string
  tone: FxTone
  thenWordId?: string
  /** Extra text after the spoken line (e.g. the word). */
  suffix?: string
}

function cueFor(e: GameEvent): Cue | null {
  const r = (prefix: string) => pick(linesWithPrefix(prefix)).id
  switch (e.type) {
    case "redemption":
      return { lineId: r("redemption-"), title: `Redemption +${e.points ?? 0}`, tone: "white", thenWordId: e.wordId, suffix: (e.word ?? "").toUpperCase() }
    case "snare":
      return { lineId: e.brokeStreak ? r("snare-streak-") : r("snare-"), title: "Snared!", tone: "red" }
    case "defused":
      return { lineId: "snare-defused", title: `Snare defused +${e.points ?? 0}`, tone: "cyan" }
    case "word-burst":
      return { lineId: r("burst-"), title: `Word Burst +${e.points ?? 0}`, tone: "gold", thenWordId: e.wordId, suffix: (e.word ?? "").toUpperCase() }
    case "letter-strike":
      return { lineId: r("strike-"), title: `Letter Strike +${e.points ?? 0}`, tone: "cyan", thenWordId: e.wordId, suffix: (e.word ?? "").toUpperCase() }
    case "combo": {
      const n = Math.min(e.count ?? 2, 5)
      return { lineId: `combo-${n}`, title: `Combo ×${e.count} +${e.points ?? 0}`, tone: "violet" }
    }
    case "gem":
      return { lineId: r("gem-"), title: `Gem${(e.count ?? 1) > 1 ? ` ×${e.count}` : ""} +${e.points ?? 0}`, tone: "gold" }
    case "lines":
      if (e.count === 4) return { lineId: r("quake-"), title: "Quake!", tone: "white" }
      if ((e.count ?? 0) >= 2) return { lineId: r("crash-"), title: `Crash ×${e.count}`, tone: "white" }
      return null
    case "danger":
      return { lineId: r("danger-"), title: "Danger", tone: "red" }
    case "relief":
      return { lineId: r("relief-"), title: "Clear", tone: "cyan" }
    default:
      return null
  }
}

export function useGameFx(gameState: GameState, { audio, audioEnabled, isPaused, announcer }: Options): FxState {
  const [shake, setShake] = useState<FxState["shake"]>(null)
  const [flash, setFlash] = useState<FxState["flash"]>(null)
  const [callout, setCallout] = useState<Callout | null>(null)
  const [ghosts, setGhosts] = useState<FxState["ghosts"]>(() => new Map())
  const [beamKey, setBeamKey] = useState<number | null>(null)
  const [trail, setTrail] = useState<FxState["trail"]>(null)
  const [popups, setPopups] = useState<Popup[]>([])
  const lastSeenRef = useRef(gameState.eventSeq)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const popKeyRef = useRef(1_000_000)

  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }, [])
  useEffect(() => () => timersRef.current.forEach(clearTimeout), [])

  /** Show a callout and speak it. */
  const announce = useCallback(
    (key: number, cue: Cue, priority: number, holdMs = 1700) => {
      const line = lineById(cue.lineId)
      if (!line) return
      const c: Callout = {
        key,
        speaker: speakerName(line.character),
        title: cue.title,
        line: cue.suffix ? `${line.text} ${cue.suffix}` : line.text,
        tone: cue.tone,
      }
      setCallout(c)
      later(() => setCallout((cur) => (cur?.key === c.key ? null : cur)), holdMs)
      announcer.say(cue.lineId, { priority, thenWordId: cue.thenWordId })
    },
    [announcer, later],
  )

  const popup = useCallback(
    (text: string, tone: FxTone) => {
      const p = { key: ++popKeyRef.current, text, tone }
      setPopups((list) => [...list.slice(-3), p])
      later(() => setPopups((list) => list.filter((x) => x.key !== p.key)), 1100)
    },
    [later],
  )

  // ── Engine events ──────────────────────────────────────────────────────
  useEffect(() => {
    if (gameState.eventSeq < lastSeenRef.current) lastSeenRef.current = 0 // reset
    const fresh = gameState.events.filter((e) => e.id > lastSeenRef.current)
    if (fresh.length === 0) return
    lastSeenRef.current = gameState.eventSeq

    let shakeLevel = 0 as number
    let flashTone: FxTone | null = null
    const newGhosts: [string, { letter: string; tone: FxTone }][] = []
    const bump = (lvl: 1 | 2 | 3) => {
      if (lvl > shakeLevel) shakeLevel = lvl
    }
    const sfx = (fn: () => void) => {
      if (audioEnabled) fn()
    }
    const ghost = (e: GameEvent, tone: FxTone) =>
      e.cells?.forEach((c) => newGhosts.push([`${c.row}:${c.col}`, { letter: c.letter, tone }]))

    for (const e of fresh) {
      switch (e.type) {
        case "crash":
          bump(e.intensity > 0.75 ? 2 : 1)
          sfx(() => audio.playCrash(e.intensity))
          vibrate(Math.round(15 + e.intensity * 30))
          if (e.cells && (e.count ?? 0) > 1) {
            const t = { key: e.id, cells: e.cells.map(({ row, col }) => ({ row, col })), rows: e.count ?? 0 }
            setTrail(t)
            later(() => setTrail((cur) => (cur?.key === t.key ? null : cur)), 260)
          }
          break
        case "lines":
          bump(e.count === 4 ? 3 : e.count && e.count >= 2 ? 2 : 1)
          if (e.count === 4) flashTone = flashTone ?? "white"
          ghost(e, "white")
          sfx(() => audio.playCrash(0.5 + e.intensity * 0.5))
          vibrate(e.count === 4 ? [40, 30, 80] : 30)
          break
        case "snare":
          bump(3)
          flashTone = "red"
          sfx(() => audio.playSnare())
          vibrate([60, 40, 120])
          break
        case "defused":
          flashTone = flashTone ?? "cyan"
          sfx(() => audio.playGem())
          break
        case "gem":
          flashTone = flashTone ?? "gold"
          sfx(() => audio.playGem())
          vibrate([10, 20, 10])
          break
        case "word-burst":
        case "letter-strike":
          bump(2)
          flashTone = flashTone ?? "cyan"
          ghost(e, e.type === "word-burst" ? "gold" : "cyan")
          sfx(() => audio.playBurst(e.intensity))
          vibrate([20, 30, 40])
          break
        case "combo":
          bump(2)
          flashTone = flashTone ?? "violet"
          sfx(() => audio.playBurst(e.intensity))
          break
        case "redemption":
          bump(2)
          flashTone = "white"
          ghost(e, "white")
          setBeamKey(e.id)
          later(() => setBeamKey((k) => (k === e.id ? null : k)), 1300)
          sfx(() => audio.playRedemption())
          vibrate([30, 60, 30, 60, 120])
          break
        case "danger":
          flashTone = flashTone ?? "violet"
          break
        case "relief":
          break
      }
      if (e.points && e.type !== "crash") popup(`+${e.points}`, e.type === "redemption" ? "white" : e.type === "combo" ? "violet" : "gold")
    }

    const top = [...fresh].sort((a, b) => PRIORITY[b.type] - PRIORITY[a.type])[0]
    const cue = cueFor(top)
    if (cue) announce(top.id, cue, PRIORITY[top.type], top.type === "redemption" ? 2400 : 1700)

    if (shakeLevel > 0) setShake({ key: top.id, level: shakeLevel === 3 ? "lg" : shakeLevel === 2 ? "md" : "sm" })
    if (flashTone) {
      const f = { key: top.id, tone: flashTone }
      setFlash(f)
      later(() => setFlash((cur) => (cur?.key === f.key ? null : cur)), 500)
    }
    if (newGhosts.length > 0) {
      const batch = new Map(newGhosts)
      setGhosts(batch)
      later(() => setGhosts((cur) => (cur === batch ? new Map() : cur)), 650)
    }
  }, [gameState.eventSeq, gameState.events, audio, audioEnabled, later, announce, popup])

  // ── Milestones read from state: level up, streaks, game over ─────────
  const prevRef = useRef({ level: gameState.level, streak: gameState.streak, over: gameState.gameOver })
  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = { level: gameState.level, streak: gameState.streak, over: gameState.gameOver }
    if (gameState.gameOver && !prev.over) {
      const id = pick(linesWithPrefix("game-over-")).id
      announce(-Date.now(), { lineId: id, title: "Game over", tone: "red" }, 10, 3000)
      setShake({ key: -Date.now(), level: "lg" })
      return
    }
    if (gameState.level > prev.level && prev.level > 0) {
      later(() => announce(-Date.now(), { lineId: pick(linesWithPrefix("level-up-")).id, title: `Level ${gameState.level}`, tone: "violet" }, 6), 900)
    } else if (gameState.streak > prev.streak && (gameState.streak === 3 || gameState.streak === 5)) {
      later(() => announce(-Date.now(), { lineId: `streak-${gameState.streak}`, title: `Streak ×${gameState.streak}`, tone: "gold" }, 6), 1400)
    }
  }, [gameState.level, gameState.streak, gameState.gameOver, announce, later])

  // ── The stack's heartbeat while in danger ─────────────────────────────
  useEffect(() => {
    if (!gameState.danger || isPaused || gameState.gameOver || !audioEnabled) return
    audio.playHeartbeat()
    const id = setInterval(() => audio.playHeartbeat(), 900)
    return () => clearInterval(id)
  }, [gameState.danger, isPaused, gameState.gameOver, audioEnabled, audio])

  return { shake, flash, callout, ghosts, beamKey, trail, popups }
}

/**
 * 3-2-1-GO before each run. While `active`, the shell holds the engine paused.
 * `runKey` changes on every restart.
 */
export function useCountdown(runKey: number, announcer: AnnouncerApi) {
  const [count, setCount] = useState<string | null>("3")
  const sayRef = useRef(announcer.say)
  sayRef.current = announcer.say
  useEffect(() => {
    const steps: [string, string, number][] = [
      ["3", "go-3", 0],
      ["2", "go-2", 650],
      ["1", "go-1", 1300],
      ["GO!", "go", 1950],
    ]
    const timers = steps.map(([label, id, at]) =>
      setTimeout(() => {
        setCount(label)
        sayRef.current(id, { priority: 10 })
      }, at),
    )
    timers.push(setTimeout(() => setCount(null), 2500))
    return () => timers.forEach(clearTimeout)
  }, [runKey])
  return { count, active: count !== null && count !== "GO!" }
}
