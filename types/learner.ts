/**
 * Layer 2 / Layer 3 data model.
 *
 * Layer 1 (book): same word list for everyone.
 * Layer 2 (movie): we capture per-learner signals (exposures, completions, misses, time-to-spell)
 * and use them to drive flows that are specific to THIS learner.
 * Layer 3 (video game): the AI coach reads accumulated stats and responds to this learner
 * with a personalized briefing + memory hooks.
 */

import type { WordData } from "./game"

export type Difficulty = "easy" | "medium" | "hard"

/**
 * How much of the target word the player sees. full = every letter (recognition); partial = some letters
 * blanked; recall = only the meaning and blanks (true recall). Chosen per word from its mastery (lib/scaffold.ts).
 */
export type Scaffold = "full" | "partial" | "recall"

/** Where a session's words come from: one difficulty's list, or the due and struggling words from every list. */
export type SessionMode = "standard" | "review"

/** How one attempt at a word ended. */
export type AttemptOutcome = "burst" | "strike" | "timeout" | "game_over"

/** One attempt at a word, as the learning bridge observed it. Graded into an SM-2 quality by lib/mastery.ts. */
export interface WordAttempt {
  outcome: AttemptOutcome
  /** Play time from the word appearing to it resolving (pauses excluded). */
  ms: number
  hints: number
  typos: number
  listens: number
  scaffold: Scaffold
  boss: boolean
}

/**
 * Spaced-repetition + struggle stats for a single word, scoped to a learner.
 * Loosely based on SM-2 but simplified for short, gamified sessions.
 */
export interface WordStat {
  wordId: string
  word: string
  definition: string
  difficulty: Difficulty

  /** 0 = brand new, 5 = mastered. */
  mastery: number
  /** SM-2 easiness factor. Lower = harder for this learner. */
  easiness: number
  /** Minutes until this word is due for review again. */
  intervalMinutes: number

  exposures: number
  completes: number
  misses: number

  /** Average time-to-complete in milliseconds (only counts successful completions). */
  avgCompleteMs: number

  firstSeenAt: number
  lastSeenAt: number
  /** Epoch ms when this word should re-enter the active rotation. */
  nextDueAt: number

  // Added in the recall upgrade. Optional, so profiles saved before it still load; read them with `?? 0`.
  /** SM-2 quality (0-5) of the most recent attempt. */
  lastQuality?: number
  /** Lifetime hints and typos on this word: high hint use steps the scaffold back to more support. */
  hints?: number
  typos?: number
  /** Fastest completion in ms. */
  bestMs?: number
}

/** Fields after the first line of each event were added later and are optional: older stored events lack them. */
export type LearnerEvent =
  | { type: "session_started"; at: number; difficulty: Difficulty; mode?: SessionMode }
  | {
      type: "session_ended"
      at: number
      difficulty: Difficulty
      wordsCompleted: number
      durationMs: number
      mode?: SessionMode
      score?: number
      lines?: number
      level?: number
    }
  | { type: "word_shown"; at: number; wordId: string; word: string; scaffold?: Scaffold }
  | {
      type: "word_completed"
      at: number
      wordId: string
      word: string
      timeToCompleteMs: number
      how?: "burst" | "strike"
      quality?: number
      hints?: number
      typos?: number
      listens?: number
      scaffold?: Scaffold
      boss?: boolean
    }
  | {
      type: "word_missed"
      at: number
      wordId: string
      word: string
      reason: "timeout" | "game_over" | "skipped"
      quality?: number
      hints?: number
      typos?: number
      scaffold?: Scaffold
      boss?: boolean
    }

/**
 * The full learner profile. This is the "data the system has about THIS player"
 * that Layer 3 uses to actually learn and adapt.
 */
export interface LearnerProfile {
  id: string
  createdAt: number
  updatedAt: number

  totalSessions: number
  totalWordsCompleted: number
  bestStreak: number

  /** Per-word stats, keyed by word id. */
  wordStats: Record<string, WordStat>

  /** Last N events (capped) — useful for the AI to spot recent patterns. */
  recentEvents: LearnerEvent[]

  /** Cached AI briefing for the most recent pre-game screen. */
  lastBriefing: CoachBriefing | null

  // Added in the progress upgrade. lib/learner-store.ts fills them in when it loads an older profile.
  /** Best score per difficulty, and for review sessions. */
  bestScores: Partial<Record<Difficulty | "review", number>>
  /** Consecutive local days with at least one session; the longest run; the last day played (YYYY-MM-DD). */
  dayStreak: number
  bestDayStreak: number
  lastPlayedDay: string | null
  /** Total play time across sessions, in ms. */
  totalPlayMs: number
}

/**
 * Layer-3 output. The AI coach reads the profile and produces this.
 * It is cached so subsequent visits don't hit the API every time.
 */
export interface CoachBriefing {
  generatedAt: number
  difficulty: Difficulty
  /** Where this briefing came from. "ai" = generated by Layer 3 model; "fallback" = deterministic rules used because AI was unavailable. */
  source: "ai" | "fallback"
  /** Which provider answered: "groq", "gateway" or "rules". Optional — older cached briefings lack it. */
  provider?: string
  /** A short, human paragraph addressed to this specific learner. */
  message: string
  /** Today's planned focus, in one sentence. */
  todayFocus: string
  /** Per-struggle-word memory hooks. */
  focusWords: FocusWord[]
}

export interface FocusWord {
  word: string
  definition: string
  /** AI-generated example sentence calibrated to this learner's level. */
  exampleSentence: string
  /** A short, vivid memory hook. */
  memoryHook: string
}

/** Progress on one difficulty's word list. */
export interface ListProgress {
  total: number
  seen: number
  mastered: number
  due: number
}

/** Lightweight summary used by the menu + briefing screens. */
export interface LearnerSummary {
  totalWordsCompleted: number
  totalSessions: number
  bestStreak: number
  masteredCount: number
  learningCount: number
  newCount: number
  dueForReviewCount: number
  strugglingWords: WordStat[]
  recentlyMastered: WordStat[]
  /** Words a review session would bring back (due or struggling, any list). */
  reviewCount: number
  /** Current day streak: 0 once a whole day has been missed. */
  dayStreak: number
  bestDayStreak: number
  bestScores: Partial<Record<Difficulty | "review", number>>
  /** Size of the whole vocabulary. */
  totalWords: number
  byDifficulty: Record<Difficulty, ListProgress>
}

/** A word's place in the learning cycle, for the word collection and the end-of-run report. */
export type WordStatus = "new" | "learning" | "due" | "struggling" | "mastered"

/** Helper: bucket a word stat by mastery level. */
export type MasteryBucket = "new" | "learning" | "mastered"

export function bucketOf(stat: WordStat | undefined): MasteryBucket {
  if (!stat || stat.exposures === 0) return "new"
  if (stat.mastery >= 4) return "mastered"
  return "learning"
}

export function makeNewWordStat(word: WordData, difficulty: Difficulty, now: number): WordStat {
  return {
    wordId: word.id,
    word: word.word,
    definition: word.definition,
    difficulty,
    mastery: 0,
    easiness: 2.5,
    intervalMinutes: 0,
    exposures: 0,
    completes: 0,
    misses: 0,
    avgCompleteMs: 0,
    firstSeenAt: now,
    lastSeenAt: now,
    nextDueAt: now,
  }
}
