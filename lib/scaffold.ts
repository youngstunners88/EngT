/**
 * Recall scaffolding: how much of the target word a learner sees, from what the model knows about them.
 *
 *   full    every letter shown — new or struggling words (recognition and copying)
 *   partial about half the letters blanked — words the learner is getting (mastery 2)
 *   recall  only the meaning and blanks — words they know (mastery 3+); true retrieval practice
 *
 * Leaning on hints, or letting a word go stale, steps the support back up a level.
 * Pure functions. Layer 3 (learner model).
 */
import type { Scaffold, WordStat } from "@/types/learner"
import { isStruggling } from "./mastery"

const LEVELS: Scaffold[] = ["full", "partial", "recall"]

/** Very overdue: more than three intervals (and at least three days) past the review date. */
function isFading(stat: WordStat, now: number): boolean {
  if (stat.intervalMinutes <= 0) return false
  const late = now - stat.nextDueAt
  return late > Math.max(3 * stat.intervalMinutes, 3 * 24 * 60) * 60_000
}

export function scaffoldFor(stat: WordStat | undefined, now = Date.now()): Scaffold {
  if (!stat || stat.mastery < 2 || isStruggling(stat)) return "full"
  let level = stat.mastery >= 3 ? 2 : 1
  if ((stat.hints ?? 0) > stat.completes) level -= 1
  if (isFading(stat, now)) level -= 1
  return LEVELS[Math.max(0, level)]
}

/**
 * Score multiplier for completing a word: recalling it from blanks pays more, each hint pays less.
 * recall ×1.5, partial ×1.25, full ×1; −15% per hint; never below ×0.5.
 */
export function recallBonus(scaffold: Scaffold, hints: number): number {
  const base = scaffold === "recall" ? 1.5 : scaffold === "partial" ? 1.25 : 1
  return Math.max(0.5, Math.round(base * (1 - 0.15 * hints) * 100) / 100)
}

/** Stable per-word number, so the same word always blanks the same letters. */
function seedOf(word: string): number {
  let h = 7
  for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * Which letters the scaffold shows (before typing and hints): full shows all; partial shows the first letter and
 * about half of the rest, chosen per word but never changing; recall shows none.
 */
export function shownByScaffold(word: string, scaffold: Scaffold): boolean[] {
  const n = word.length
  if (scaffold === "full") return Array(n).fill(true)
  if (scaffold === "recall") return Array(n).fill(false)
  const seed = seedOf(word.toLowerCase())
  return Array.from({ length: n }, (_, i) => i === 0 || (i + seed) % 2 === 0)
}

/** The example sentence with the word (and forms like "jumped") blanked out: a recall cue that doesn't give it away. */
export function blankExample(example: string | undefined, word: string): string | undefined {
  if (!example) return undefined
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const blanked = example.replace(new RegExp(`\\b${escaped}[a-z]*`, "gi"), "____")
  return blanked === example ? undefined : blanked
}
