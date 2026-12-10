/**
 * Builds the coach briefing request from the learner's own play data (E5). Pure.
 * Only play-derived numbers and the game's own words leave the device: no transcripts, no names, no free text.
 */
import type { Difficulty, LearnerProfile, LearnerSummary } from "@/types/learner"
import { emptyModel, playerSignals } from "./learner-model"
import { assignArm, hookHistory } from "./coach-outcomes"
import { tipFor } from "./phonetics"
import { bonusSummary } from "./progress"

export interface BriefingRequest {
  difficulty: Difficulty
  promptVersion: string
  totalSessions: number
  totalWordsCompleted: number
  bestStreak: number
  masteredCount: number
  learningCount: number
  newCount: number
  dueForReviewCount: number
  strugglingWords: { word: string; definition: string; missRate: number }[]
  recentlyMastered: string[]
  /** v3 memory. */
  firstTryRate: number | null
  soundPatterns: { label: string; recent: string; tip: string | null }[]
  weakLetters: string[]
  hooksWorked: string[]
  hooksDidnt: string[]
  /** v3.1 · bonus words the player found on their own, most recent distinct, ≤ 5 (already blocklist-filtered). */
  bonusWordsFound: string[]
}

export function buildBriefingRequest(difficulty: Difficulty, summary: LearnerSummary, profile: LearnerProfile): BriefingRequest {
  const sig = playerSignals(profile.model ?? emptyModel())
  const hooks = hookHistory(profile.recentEvents)
  return {
    difficulty,
    promptVersion: assignArm(profile.id, profile.totalSessions),
    totalSessions: summary.totalSessions,
    totalWordsCompleted: summary.totalWordsCompleted,
    bestStreak: summary.bestStreak,
    masteredCount: summary.masteredCount,
    learningCount: summary.learningCount,
    newCount: summary.newCount,
    dueForReviewCount: summary.dueForReviewCount,
    strugglingWords: summary.strugglingWords.map((s) => ({ word: s.word, definition: s.definition, missRate: s.misses / Math.max(1, s.exposures) })),
    recentlyMastered: summary.recentlyMastered.map((s) => s.word),
    firstTryRate: sig.firstTryRate,
    soundPatterns: sig.weakPatterns.slice(0, 3).map((w) => ({ label: w.label, recent: w.recent.n ? `${w.recent.k} of the last ${w.recent.n} tries` : `${w.count} times`, tip: tipFor(w.pattern) })),
    weakLetters: sig.weakLetters.slice(0, 3).map((l) => l.letter),
    hooksWorked: hooks.worked.slice(0, 5),
    hooksDidnt: hooks.didnt.slice(0, 5),
    bonusWordsFound: bonusSummary(profile.recentEvents).recent.slice(0, 5),
  }
}
