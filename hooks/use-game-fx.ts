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
import { type AnnouncerApi, type CastKey, lineById, linesWithPrefix, speakerName, speakWordText } from "@/hooks/use-announcer"
import { catalogByText } from "@/lib/word-catalog"
import { bonusClip, loadBonusVoice } from "@/lib/bonus-voice"

export type FxTone = "gold" | "red" | "white" | "cyan" | "violet"

export interface Callout {
  key: number
  speaker: string
  /** Which cast member says it (drives their face on screen). */
  cast: CastKey
  title: string
  line: string
  tone: FxTone
}

export interface Popup {
  key: number
  text: string
  tone: FxTone
  /** A note under a popup (a bonus word's definition): small text. */
  small?: boolean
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
  /** Particle bursts for the canvas layer: cells (board coords) that just exploded. Keyed per batch. */
  bursts: { key: number; items: Burst[] } | null
  /** Camera punch (arena wrapper), 0..1 strength. */
  punch: { key: number; power: number } | null
  /** Letters flying to the bank / Word Book. `cells`: start from these board cells (bonus words lift off the board). */
  fly: { key: number; word: string; how: "spoken" | "spelled" | "typed" | "burst" | "bonus"; cells?: { row: number; col: number }[] } | null
  /** Which cast member reacts and how (cheer / taunt / hurt …), for the SVG rigs. */
  mood: { key: number; cast: CastKey; mood: CastMood } | null
  /** A line swept along a word found on the board (cells in spelling order), e.g. a diagonal Word Burst or a bonus word. */
  sweeps: Sweep[]
}

export interface Sweep {
  key: number
  cells: { row: number; col: number }[]
  tone: FxTone
  /** Shown at the end of the line (bonus words). */
  label?: string
}

export type CastMood = "cheer" | "taunt" | "hurt" | "defeated" | "talk" | "alarm"

export interface Burst {
  cells: { row: number; col: number }[]
  tone: FxTone
  /** 0..1: particle count and speed. */
  power: number
  /** Shockwave ring from the centre of the cells. */
  ring?: boolean
  /** Full rows: a blade of light down each row, then the cells shatter from the middle outwards. */
  rows?: boolean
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
  "boss-defeated": 12,
  "boss-spawn": 11,
  "voice-blast": 10,
  "gloom-surge": 10,
  "fever-start": 9,
  "spell-cast": 8,
  "boss-hit": 7,
  "courage-gained": 6,
  "courage-lost": 5,
  "fuse-warning": 4,
  "fever-end": 3,
  "speech-close": 1,
  "word-summoned": 0,
  "speak-missed": 0,
  "fuse-out": 2,
  redemption: 10,
  snare: 9,
  defused: 8,
  "word-burst": 7,
  "sharp-eyes": 6,
  "bonus-word": 5,
  "bonus-again": 0,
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
  thenUrl?: string
  /** Extra text after the spoken line (e.g. the word). */
  suffix?: string
}

function cueFor(e: GameEvent): Cue | null {
  const r = (prefix: string) => pick(linesWithPrefix(prefix)).id
  switch (e.type) {
    case "voice-blast":
      return { lineId: r("speak-bank-"), title: `Speaking +${e.points ?? 0}`, tone: "white", thenWordId: e.wordId, suffix: (e.word ?? "").toUpperCase() }
    case "spell-cast":
      return { lineId: "spellcast-1", title: `Speaking +${e.points ?? 0}`, tone: "cyan", thenWordId: e.wordId, suffix: (e.word ?? "").toUpperCase() }
    case "fuse-out":
      return { lineId: r("timeup-"), title: "Time's up", tone: "cyan" }
    case "bonus-word": {
      const known = e.word ? catalogByText(e.word) : undefined
      return { lineId: r("bonus-"), title: `You built ${(e.word ?? "").toUpperCase()}! +${e.points ?? 0}`, tone: "violet", thenWordId: known?.id, thenUrl: (e.word && bonusClip(e.word)) || undefined, suffix: (e.word ?? "").toUpperCase() }
    }
    case "gloom-surge":
      return { lineId: r("surge-"), title: "Gloom Surge", tone: "red" }
    case "courage-lost":
      return { lineId: (e.count ?? 1) <= 0 ? "courage-out" : "courage-lost", title: "Courage −1", tone: "red" }
    case "courage-gained":
      return { lineId: "courage-gained", title: "Courage +1", tone: "gold" }
    case "fuse-warning":
      return { lineId: r("fuse-"), title: `Fuse: ${e.count} left`, tone: "red" }
    case "fever-start":
      return { lineId: r("fever-"), title: "FEVER!", tone: "violet" }
    case "fever-end":
      return { lineId: "fever-end", title: "Fever over", tone: "violet" }
    case "boss-spawn":
      return { lineId: r("boss-"), title: "The Gloom rises", tone: "red" }
    case "boss-hit":
      return { lineId: r("boss-hit-"), title: `Boss −${e.count ?? 0}%`, tone: "gold" }
    case "boss-defeated":
      return { lineId: "boss-down", title: "Gloom defeated!", tone: "white" }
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
  const [bursts, setBursts] = useState<FxState["bursts"]>(null)
  const [punch, setPunch] = useState<FxState["punch"]>(null)
  const [fly, setFly] = useState<FxState["fly"]>(null)
  const [mood, setMood] = useState<FxState["mood"]>(null)
  const [sweeps, setSweeps] = useState<Sweep[]>([])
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
        cast: line.character as CastKey,
        speaker: speakerName(line.character),
        title: cue.title,
        line: cue.suffix ? `${line.text} ${cue.suffix}` : line.text,
        tone: cue.tone,
      }
      setCallout(c)
      later(() => setCallout((cur) => (cur?.key === c.key ? null : cur)), holdMs)
      announcer.say(cue.lineId, { priority, thenWordId: cue.thenWordId, thenUrl: cue.thenUrl })
    },
    [announcer, later],
  )

  const sweep = useCallback(
    (sw: Sweep, ms = 950) => {
      setSweeps((list) => [...list.slice(-2), sw])
      later(() => setSweeps((list) => list.filter((x) => x.key !== sw.key)), ms)
    },
    [later],
  )

  const popup = useCallback(
    (text: string, tone: FxTone, small = false) => {
      const p = { key: ++popKeyRef.current, text, tone, small }
      setPopups((list) => [...list.slice(-3), p])
      later(() => setPopups((list) => list.filter((x) => x.key !== p.key)), 1100)
    },
    [later],
  )

  useEffect(() => void loadBonusVoice(), [])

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
    const burstItems: Burst[] = []
    const boom = (e: GameEvent, tone: FxTone, power: number, ring = false, rows = false) => {
      if (e.cells?.length) burstItems.push({ cells: e.cells.map(({ row, col }) => ({ row, col })), tone, power, ring, rows })
    }
    let punchPower = 0
    let moodPick: { cast: CastKey; mood: CastMood; p: number } | null = null
    const feel = (cast: CastKey, m: CastMood, p: number) => {
      if (!moodPick || p > moodPick.p) moodPick = { cast, mood: m, p }
    }

    for (const e of fresh) {
      switch (e.type) {
        case "voice-blast":
          bump(3)
          flashTone = "white"
          ghost(e, "gold")
          boom(e, "gold", 1, true)
          punchPower = Math.max(punchPower, 1)
          sfx(() => {
            audio.playBurst(1)
            audio.playCrowd(0.9)
          })
          vibrate([30, 40, 90])
          if (e.word) setFly({ key: e.id, word: e.word, how: "spoken" })
          feel("light", "cheer", 10)
          break
        case "spell-cast":
          bump(2)
          flashTone = flashTone ?? "cyan"
          ghost(e, "cyan")
          boom(e, "cyan", 0.7, true)
          punchPower = Math.max(punchPower, 0.6)
          sfx(() => {
            audio.playBurst(0.8)
            audio.playCrowd(0.6)
          })
          if (e.word) setFly({ key: e.id, word: e.word, how: "spelled" })
          feel("light", "cheer", 8)
          break
        case "speak-missed":
          // Never a punishment: just the points that could have been, shown once, gently.
          later(() => popup(`Say it next time: +${e.points ?? 0} speaking`, "white", true), 500)
          break
        case "fuse-out":
          feel("light", "talk", 3)
          break
        case "gloom-surge":
          bump(3)
          flashTone = "red"
          punchPower = Math.max(punchPower, 0.8)
          sfx(() => audio.playSnare())
          vibrate([80, 40, 160])
          feel("stack", "taunt", 10)
          break
        case "courage-lost":
          sfx(() => audio.playHeartCrack())
          feel("light", "hurt", 4)
          break
        case "courage-gained":
          flashTone = flashTone ?? "gold"
          sfx(() => audio.playGem())
          feel("light", "cheer", 5)
          break
        case "fuse-warning":
          sfx(() => audio.playFuseFizz())
          feel("snare", "taunt", 3)
          break
        case "fever-start":
          flashTone = "violet"
          punchPower = Math.max(punchPower, 0.5)
          sfx(() => {
            audio.playFeverRiser()
            audio.playCrowd(1)
          })
          feel("light", "cheer", 9)
          break
        case "boss-spawn":
          bump(3)
          flashTone = "red"
          punchPower = Math.max(punchPower, 1)
          sfx(() => audio.playBossDrum(4))
          vibrate([100, 60, 100, 60, 200])
          feel("stack", "taunt", 11)
          break
        case "boss-hit":
          bump(2)
          sfx(() => audio.playBossDrum(1))
          feel("stack", "hurt", 7)
          break
        case "boss-defeated":
          bump(3)
          flashTone = "white"
          ghost(e, "white")
          boom(e, "white", 1, true)
          setBeamKey(e.id)
          later(() => setBeamKey((k) => (k === e.id ? null : k)), 1300)
          punchPower = 1
          sfx(() => {
            audio.playRedemption()
            audio.playCrowd(1)
          })
          feel("stack", "defeated", 12)
          later(() => announce(-Date.now(), { lineId: "boss-won", title: "New floor!", tone: "gold" }, 10, 2200), 2000)
          break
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
          boom(e, "white", Math.min(0.3 + (e.count ?? 1) * 0.18, 1), e.count === 4, true)
          if (e.count === 4) {
            punchPower = Math.max(punchPower, 0.7)
            feel("quake", "talk", 6)
          }
          sfx(() => audio.playCrash(0.5 + e.intensity * 0.5))
          vibrate(e.count === 4 ? [40, 30, 80] : 30)
          break
        case "snare":
          bump(3)
          flashTone = "red"
          sfx(() => audio.playSnare())
          vibrate([60, 40, 120])
          feel("snare", "taunt", 9)
          break
        case "defused":
          flashTone = flashTone ?? "cyan"
          sfx(() => audio.playGem())
          break
        case "gem":
          flashTone = flashTone ?? "gold"
          sfx(() => audio.playGem())
          vibrate([10, 20, 10])
          feel("gem", "cheer", 5)
          break
        case "word-burst":
        case "letter-strike":
          bump(2)
          flashTone = flashTone ?? "cyan"
          ghost(e, e.type === "word-burst" ? "gold" : "cyan")
          boom(e, e.type === "word-burst" ? "gold" : "cyan", 0.6)
          if (e.word) setFly({ key: e.id, word: e.word, how: e.type === "word-burst" ? "burst" : "typed" })
          // Every Word Burst draws its line; reversed and diagonal ones are the showpiece.
          if (e.type === "word-burst" && e.cells?.length) sweep({ key: e.id, cells: e.cells.map(({ row, col }) => ({ row, col })), tone: "gold" })
          feel("light", "talk", 6)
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
          boom(e, "white", 0.9, true)
          setBeamKey(e.id)
          later(() => setBeamKey((k) => (k === e.id ? null : k)), 1300)
          sfx(() => audio.playRedemption())
          vibrate([30, 60, 30, 60, 120])
          break
        case "bonus-word": {
          // A real word the player found on their own: its line, its name, its sound. Never the callout (the target owns it).
          const w = (e.word ?? "").toUpperCase()
          if (e.cells?.length) sweep({ key: e.id, cells: e.cells.map(({ row, col }) => ({ row, col })), tone: "violet", label: w }, 1400)
          const known = e.word ? catalogByText(e.word) : undefined
          // Its callout already names the word and the points; the popup is for when a bigger event has the callout.
          const isTop = fresh.every((o) => o === e || PRIORITY[o.type] <= PRIORITY["bonus-word"])
          if (!isTop || fresh.find((o) => o.type === "bonus-word") !== e) popup(`${w}! +${e.points ?? 0}`, "violet")
          // The word's letters lift off the board and fly to the Word Book (unless the target word is flying this batch).
          if (e.cells?.length && !fresh.some((o) => o.type === "word-burst" || o.type === "letter-strike" || o.type === "voice-blast" || o.type === "spell-cast")) {
            setFly({ key: e.id, word: e.word ?? w, how: "bonus", cells: e.cells.map(({ row, col }) => ({ row, col })) })
          }
          if (known?.definition) later(() => popup(known.definition.length > 40 ? known.definition.slice(0, 39) + "…" : known.definition, "white", true), 200)
          boom(e, "violet", 0.7, true)
          sfx(() => {
            audio.playGem()
            audio.playCrowd(0.5)
          })
          // Always congratulated and said aloud. When it owns the callout, Lumen's line carries the word clip; otherwise
          // (or for words with no clip) the word is said once the louder event has had its moment.
          if (e.word && announcer.enabled) {
            const url = known ? null : bonusClip(e.word)
            if (!isTop) later(() => (known ? announcer.sayWord(known.id, 5) : url ? announcer.sayClip(url, 5) : speakWordText(e.word!)), 1800)
            else if (!known && !url) later(() => speakWordText(e.word!), 1300)
          }
          feel("light", "cheer", 8)
          break
        }
        case "bonus-again":
          if (e.cells?.length) sweep({ key: e.id, cells: e.cells.map(({ row, col }) => ({ row, col })), tone: "white" }, 700)
          popup(`${(e.word ?? "").toUpperCase()} again!`, "white")
          break
        case "sharp-eyes":
          // Its own popup: the base burst score pops as usual, this one names the skill.
          later(() => popup(`Sharp Eyes! +${e.points ?? 0}`, "cyan"), 260)
          sfx(() => audio.playGem())
          feel("light", "cheer", 7)
          break
        case "danger":
          flashTone = flashTone ?? "violet"
          feel("stack", "taunt", 3)
          break
        case "relief":
          break
      }
      if (e.points && e.type !== "crash" && e.type !== "sharp-eyes" && e.type !== "bonus-word" && e.type !== "speak-missed") popup(`+${e.points}`, e.type === "redemption" ? "white" : e.type === "combo" ? "violet" : "gold")
    }

    const top = [...fresh].sort((a, b) => PRIORITY[b.type] - PRIORITY[a.type])[0]
    const cue = cueFor(top)
    if (cue) announce(top.id, cue, PRIORITY[top.type], top.type === "redemption" || top.type === "boss-spawn" ? 2400 : 1700)
    // Fever deserves its own moment even when a Voice Blast took the callout in the same batch.
    if (top.type !== "fever-start" && fresh.some((e) => e.type === "fever-start")) {
      later(() => announce(-Date.now(), { lineId: pick(linesWithPrefix("fever-")).id, title: "FEVER!", tone: "violet" }, 9, 2000), 1500)
    }
    if (burstItems.length) setBursts({ key: top.id, items: burstItems })
    if (punchPower > 0) setPunch({ key: top.id, power: punchPower })
    const mp = moodPick as { cast: CastKey; mood: CastMood; p: number } | null
    if (mp) setMood({ key: top.id, cast: mp.cast, mood: mp.mood })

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
  }, [gameState.eventSeq, gameState.events, audio, audioEnabled, later, announce, popup, sweep, announcer])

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

  return { shake, flash, callout, ghosts, beamKey, trail, popups, bursts, punch, fly, mood, sweeps }
}

/**
 * 3-2-1-GO before each run. While `active`, the shell holds the engine paused.
 * `runKey` changes on every restart.
 */
export function useCountdown(runKey: number, announcer: AnnouncerApi, hold = false) {
  const [count, setCount] = useState<string | null>("3")
  const sayRef = useRef(announcer.say)
  sayRef.current = announcer.say
  useEffect(() => {
    if (hold) {
      setCount("3")
      return
    }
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
  }, [runKey, hold])
  return { count, active: count !== null && count !== "GO!" }
}
