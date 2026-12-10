/**
 * Simulated learners (E9). Each persona has a hidden truth the system must discover: true ability per skill, a
 * sound they substitute, how many pieces they need to answer, and when they give up. Words have a hidden true
 * difficulty too (tier + a stable per-word offset), so the outer loop's recalibration can be checked against it.
 */
import type { Difficulty } from "@/types/learner"
import { CATALOG } from "@/lib/word-catalog"

export interface Persona {
  id: string
  label: string
  seed: number
  difficulty: Difficulty
  /** True Elo ability when speaking and when typing. */
  ability: { spoken: number; typed: number }
  /** Probability of trying "Say it!" first (else they type). */
  voiceShare: number
  /** Orthographic sound swap applied when speaking, e.g. th → s, with a probability that drills reduce. */
  substitution?: { from: string; to: string; prob: number; pattern: string }
  /** Pieces needed to answer at all; fewer pieces of fuse than `comfortPieces` rushes them. */
  speedPieces: number
  comfortPieces: number
  /** Quits the run after this many fuse burn-outs in a row. */
  quitAfterSurges: number | null
  /** Ability gained per first-try success (real learning during play). */
  learnRate: number
  /** Places pieces to build real words (bonus words) when it can, instead of only stacking neatly. */
  bonusHunter?: boolean
}

export const PERSONAS: Persona[] = [
  {
    id: "th-speaker", label: "TH→S speaker", seed: 11, difficulty: "hard",
    ability: { spoken: 1420, typed: 1350 }, voiceShare: 0.9,
    substitution: { from: "th", to: "s", prob: 0.85, pattern: "TH>S" },
    speedPieces: 3, comfortPieces: 7, quitAfterSurges: null, learnRate: 1,
  },
  {
    id: "fast-speaker", label: "slow typer, fast speaker", seed: 23, difficulty: "medium",
    ability: { spoken: 1380, typed: 1080 }, voiceShare: 0.5,
    speedPieces: 3, comfortPieces: 8, quitAfterSurges: null, learnRate: 1,
  },
  {
    id: "quitter", label: "gives up after 2 surges", seed: 37, difficulty: "medium",
    ability: { spoken: 1100, typed: 1080 }, voiceShare: 0.7,
    speedPieces: 5, comfortPieces: 10, quitAfterSurges: 2, learnRate: 2,
  },
  {
    id: "advanced", label: "advanced, bored at easy", seed: 41, difficulty: "easy",
    ability: { spoken: 1500, typed: 1450 }, voiceShare: 0.8,
    speedPieces: 2, comfortPieces: 5, quitAfterSurges: null, learnRate: 0.5,
  },
  {
    id: "average", label: "average learner", seed: 53, difficulty: "medium",
    ability: { spoken: 1250, typed: 1200 }, voiceShare: 0.7,
    speedPieces: 4, comfortPieces: 9, quitAfterSurges: null, learnRate: 1,
  },
]

const TIER_TRUTH: Record<Difficulty, number> = { easy: 900, medium: 1050, hard: 1200 }

/** Hidden true difficulty of a word: tier + a stable offset in [-180, 180] from the id. */
export function trueDifficulty(wordId: string): number {
  const tier = CATALOG.get(wordId)?.tier ?? "medium"
  let h = 2166136261
  for (const ch of `truth:${wordId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return TIER_TRUTH[tier] + ((h % 361) - 180)
}

/** Deterministic PRNG (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
