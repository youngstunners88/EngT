/**
 * Learner model v3 (E3). Pure reducer over learner events, plus the player-model signals the director and the coach read.
 * Layer 3. SM-2 in `lib/mastery.ts` still decides WHEN a word is due; this model adds:
 *
 *   - Elo ratings: learner ability (overall + per skill) and each word's difficulty, learned from outcomes.
 *     P(first-try success) = 1 / (1 + 10^((difficulty − ability) / 400)). The system learns about its own content.
 *   - Phoneme confusion counts with opportunities (E2), and a letter weakness map from typing errors.
 *   - Speed, hint dependency, recent success, frustration risk and engagement trends.
 *
 * Everything is counts and bounded updates: explainable, testable, no black box.
 */
import type { Difficulty, LearnerEvent } from "@/types/learner"
import { analyseAttempt, describePattern, patternPhoneme } from "./phonetics"

export type Skill = "spoken" | "typed" | "board"

export interface LearnerModel {
  version: 3
  /** Elo ability. `overall` predicts; the per-skill ratings explain. */
  ability: { overall: number; spoken: number; typed: number; board: number }
  /** Learned difficulty per word id, with how many outcomes shaped it. */
  words: Record<string, { r: number; n: number }>
  /** Confusion pattern → times observed ("TH>S": 4). */
  confusions: Record<string, number>
  /** Target phoneme → times attempted in an analysed utterance (the denominator for confusion rates). */
  opportunities: Record<string, number>
  /** Per target phoneme, the last 6 unprompted tries: the pattern that happened, or null if said right. */
  recentByPhoneme: Record<string, (string | null)[]>
  /** Letter the learner should have typed → wrong-letter count / letters typed correctly. */
  letterErrors: Record<string, number>
  lettersTyped: Record<string, number>
  /** Last 20 latencies (word summoned → resolved), ms. */
  latencies: number[]
  /** Replays (listen / slow) used before attempts, and attempts made. */
  hints: { used: number; attempts: number }
  /** Last 30 resolved encounters: 1 = first try, 0 = not. */
  firstTry: number[]
  /** Gloom Surges (timeouts) in a row right now. */
  surgesInRow: number
  /** Last 10 sessions. */
  sessions: { at: number; durationMs: number; ended: "quit" | "game_over" | "restart"; words: number; courageLost: number }[]
  /** Drill results per pattern. */
  drills: Record<string, { tries: number; correct: number }>
  eventsSeen: number
}

export const ELO_START: Record<Difficulty, number> = { easy: 900, medium: 1050, hard: 1200 }
const ABILITY_START = 1000
const K_ABILITY = 32
const K_SKILL = 24

export function emptyModel(): LearnerModel {
  return {
    version: 3,
    ability: { overall: ABILITY_START, spoken: ABILITY_START, typed: ABILITY_START, board: ABILITY_START },
    words: {},
    confusions: {},
    opportunities: {},
    recentByPhoneme: {},
    letterErrors: {},
    lettersTyped: {},
    latencies: [],
    hints: { used: 0, attempts: 0 },
    firstTry: [],
    surgesInRow: 0,
    sessions: [],
    drills: {},
    eventsSeen: 0,
  }
}

export function expectedSuccess(ability: number, difficulty: number): number {
  return 1 / (1 + Math.pow(10, (difficulty - ability) / 400))
}

/** Word K shrinks as evidence grows, so ratings settle instead of jittering. */
export function kWord(n: number): number {
  return Math.max(12, 64 / Math.sqrt(1 + n / 2))
}

export interface ModelContext {
  /** Seed rating for a word not yet rated (by tier). */
  seedRating: (wordId: string) => number
}

const push = <T,>(list: T[], v: T, cap: number) => [...list, v].slice(-cap)

function skillOf(how: string): Skill | null {
  if (how === "voice" || how === "spell-cast") return "spoken"
  if (how === "typed") return "typed"
  if (how === "board") return "board"
  return null
}

/** Score for an encounter: first try = 1, solved later = 0.6, burnt out = 0. */
export function outcomeScore(e: Extract<LearnerEvent, { type: "resolved" }>): number {
  if (e.how === "timeout" || e.how === "game_over") return 0
  return e.firstTry ? 1 : 0.6
}

/** Fold one event into the model. Never mutates the input. */
export function updateModel(model: LearnerModel, e: LearnerEvent, ctx: ModelContext): LearnerModel {
  const m: LearnerModel = { ...model, eventsSeen: model.eventsSeen + 1 }
  switch (e.type) {
    case "resolved": {
      if (e.how === "game_over") break // the run ended; not the word's verdict
      const word = m.words[e.wordId] ?? { r: ctx.seedRating(e.wordId), n: 0 }
      const exp = expectedSuccess(m.ability.overall, word.r)
      const s = outcomeScore(e)
      const skill = skillOf(e.how)
      m.ability = { ...m.ability, overall: m.ability.overall + K_ABILITY * (s - exp) }
      if (skill) {
        const se = expectedSuccess(m.ability[skill], word.r)
        m.ability[skill] = m.ability[skill] + K_SKILL * (s - se)
      }
      m.words = { ...m.words, [e.wordId]: { r: word.r - kWord(word.n) * (s - exp), n: word.n + 1 } }
      m.firstTry = push(m.firstTry, e.firstTry ? 1 : 0, 30)
      m.latencies = push(m.latencies, e.latencyMs, 20)
      m.surgesInRow = e.how === "timeout" ? m.surgesInRow + 1 : 0
      break
    }
    case "spoken": {
      m.hints = { used: m.hints.used + (e.hintsBefore ?? 0), attempts: m.hints.attempts + 1 }
      if (!e.heard || e.verdict === "spelled") break
      const a = analyseAttempt(e.word, e.heard)
      if (a.noise) break
      const opp = { ...m.opportunities }
      for (const p of new Set(a.target)) opp[p] = (opp[p] ?? 0) + 1
      m.opportunities = opp
      const conf = { ...m.confusions }
      const wrongPhonemes = new Set<string>()
      // The recent window holds UNPROMPTED tries only (first attempt): a retry right after Lumen models the word
      // shows they can copy it, not what they say on their own.
      const unprompted = (e.attemptIndex ?? e.attempts ?? 1) <= 1
      const recent = unprompted ? { ...m.recentByPhoneme } : m.recentByPhoneme
      for (const pat of a.patterns) {
        conf[pat] = (conf[pat] ?? 0) + 1
        const ph = patternPhoneme(pat)
        wrongPhonemes.add(ph)
        if (unprompted && ph !== "∅") recent[ph] = push(recent[ph] ?? [], pat, 6)
      }
      // Phonemes said right this time also enter the window, so "k of last n" stays honest.
      if (unprompted) for (const p of new Set(a.target)) if (!wrongPhonemes.has(p)) recent[p] = push(recent[p] ?? [], null, 6)
      m.recentByPhoneme = recent
      m.confusions = conf
      break
    }
    case "drill": {
      const d = m.drills[e.pattern] ?? { tries: 0, correct: 0 }
      m.drills = { ...m.drills, [e.pattern]: { tries: d.tries + 1, correct: d.correct + (e.verdict === "correct" ? 1 : 0) } }
      break
    }
    case "typed_error": {
      const k = e.expected.toLowerCase()
      m.letterErrors = { ...m.letterErrors, [k]: (m.letterErrors[k] ?? 0) + 1 }
      break
    }
    case "word_completed": {
      // Count letters of completed words as typed-right opportunities (denominator for letter weakness).
      const lt = { ...m.lettersTyped }
      for (const ch of e.word.toLowerCase()) lt[ch] = (lt[ch] ?? 0) + 1
      m.lettersTyped = lt
      break
    }
    case "session_summary":
      m.sessions = push(m.sessions, { at: e.at, durationMs: e.durationMs, ended: e.ended, words: e.wordsCompleted, courageLost: e.courageLost }, 10)
      break
  }
  return m
}

/** Rebuild a model from an event history (migration, imports, the offline learning run). */
export function buildModel(events: LearnerEvent[], ctx: ModelContext): LearnerModel {
  return events.reduce((m, e) => updateModel(m, e, ctx), emptyModel())
}

// ── Signals ──────────────────────────────────────────────────────────────

export interface WeakPattern {
  pattern: string
  count: number
  rate: number
  /** "k of the last n tries" on this phoneme. */
  recent: { k: number; n: number }
  label: string
}

export interface PlayerSignals {
  /** First-try success over the last ≤ 12 encounters (null until 4 exist). */
  firstTryRate: number | null
  /** Recent success minus the earlier window (positive = improving). */
  successTrend: number
  avgLatencyMs: number | null
  /** Negative = getting faster. Fraction of change between halves of the latency window. */
  speedTrend: number
  /** Replays per attempt. */
  hintDependency: number
  /** 0..1 — surges in a row, quits and short sessions, falling success. */
  frustrationRisk: number
  /** Words per minute, last 3 sessions vs the 3 before (positive = more engaged). */
  engagementTrend: number
  weakPatterns: WeakPattern[]
  weakLetters: { letter: string; errors: number; rate: number }[]
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function weakPatterns(m: LearnerModel, minCount = 2, minRate = 0.25): WeakPattern[] {
  return Object.entries(m.confusions)
    .map(([pattern, count]) => {
      const ph = patternPhoneme(pattern)
      const opp = m.opportunities[ph] ?? count
      const window = m.recentByPhoneme[ph] ?? []
      return {
        pattern,
        count,
        rate: count / Math.max(1, opp),
        recent: { k: window.filter((p) => p === pattern).length, n: window.length },
        label: describePattern(pattern),
      }
    })
    .filter((w) => w.count >= minCount && w.rate >= minRate && w.pattern.split(">")[0] !== "∅")
    .sort((a, b) => b.count * b.rate - a.count * a.rate)
}

export function playerSignals(m: LearnerModel): PlayerSignals {
  const ft = m.firstTry.slice(-12)
  const firstTryRate = ft.length >= 4 ? mean(ft) : null
  const earlier = m.firstTry.slice(-24, -12)
  const successTrend = ft.length >= 4 && earlier.length >= 4 ? mean(ft) - mean(earlier) : 0
  const lat = m.latencies
  const half = Math.floor(lat.length / 2)
  const speedTrend = half >= 3 ? (mean(lat.slice(half)) - mean(lat.slice(0, half))) / Math.max(1, mean(lat.slice(0, half))) : 0

  const recentSessions = m.sessions.slice(-3)
  const quits = recentSessions.filter((s) => s.ended === "quit" && s.durationMs < 90_000).length
  const short = recentSessions.filter((s) => s.durationMs < 60_000).length
  const frustrationRisk = Math.min(
    1,
    Math.min(m.surgesInRow, 3) * 0.2 + quits * 0.2 + short * 0.08 + (firstTryRate !== null && firstTryRate < 0.5 ? 0.25 : 0) + (successTrend < -0.2 ? 0.1 : 0),
  )
  const wpm = (ss: LearnerModel["sessions"]) => mean(ss.map((s) => s.words / Math.max(0.5, s.durationMs / 60_000)))
  const prev = m.sessions.slice(-6, -3)
  const engagementTrend = prev.length && recentSessions.length ? wpm(recentSessions) - wpm(prev) : 0

  const weakLetters = Object.entries(m.letterErrors)
    .map(([letter, errors]) => ({ letter, errors, rate: errors / Math.max(1, errors + (m.lettersTyped[letter] ?? 0)) }))
    .filter((l) => l.errors >= 2)
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 5)

  return {
    firstTryRate,
    successTrend,
    avgLatencyMs: lat.length ? Math.round(mean(lat)) : null,
    speedTrend,
    hintDependency: m.hints.attempts ? m.hints.used / m.hints.attempts : 0,
    frustrationRisk,
    engagementTrend,
    weakPatterns: weakPatterns(m),
    weakLetters,
  }
}

/** Current learned difficulty of a word (seeded if unseen). */
export function wordRating(m: LearnerModel, wordId: string, ctx: ModelContext): number {
  return m.words[wordId]?.r ?? ctx.seedRating(wordId)
}
