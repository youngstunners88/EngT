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
  /** Times said aloud correctly (added v2; migrated to 0). */
  spokenCorrect: number

  /** Average time-to-complete in milliseconds (only counts successful completions). */
  avgCompleteMs: number

  firstSeenAt: number
  lastSeenAt: number
  /** Epoch ms when this word should re-enter the active rotation. */
  nextDueAt: number
}

/** How an encounter ended (v3). `board` = spelled on the board (Word Burst). */
export type ResolvedHow = "voice" | "spell-cast" | "typed" | "board" | "timeout" | "game_over"

/**
 * Learner events. Telemetry rule (claude-pack/ai-learning-engine/telemetry.md): every field names the decision it
 * informs. v3 fields are optional so v1/v2 events in saved profiles still type-check.
 */
export type LearnerEvent =
  | { type: "session_started"; at: number; difficulty: Difficulty; /** Coach prompt arm for this session (E5 A/B). */ promptVersion?: string }
  | { type: "session_ended"; at: number; difficulty: Difficulty; wordsCompleted: number; durationMs: number }
  | { type: "word_shown"; at: number; wordId: string; word: string }
  | { type: "word_completed"; at: number; wordId: string; word: string; timeToCompleteMs: number }
  | { type: "word_missed"; at: number; wordId: string; word: string; reason: "timeout" | "game_over" | "skipped" }
  /** A "Say it!" attempt. verdict = what the matcher decided; engine = which recogniser heard it. */
  | {
      type: "spoken"
      at: number
      wordId: string
      word: string
      verdict: "correct" | "close" | "spelled" | "wrong"
      attempts: number
      engine: string
      /** v3 · transcript text only, never audio → pronunciation profile (E2): which phoneme the learner substitutes. */
      heard?: string
      /** v3 · word summoned → this attempt → speed trend and fuse sizing (director). */
      latencyMs?: number
      /** v3 · spoke up → confidence signal for feedback tone. */
      loud?: boolean
      /** v3 · 1-based attempt number within the encounter → first-try success rate (flow-zone target). */
      attemptIndex?: number
      /** v3 · replays heard before this attempt (listen / slow) → hint dependency → hint generosity. */
      hintsBefore?: number
      /** v3.1 · "tap" or "hold" → which press style players use → the mic button's default hint. */
      mode?: "tap" | "hold"
      /** v3.1 · browser family only (chrome / safari-ios / firefox …, no version) → engine success per browser → default engine order. */
      browser?: string
    }
  /** v3 · a wrong letter while typing → letter weakness map → which spelling drills / words to schedule. */
  | { type: "typed_error"; at: number; wordId: string; word: string; position: number; expected: string; got: string }
  /** v3 · how an encounter ended, with its stakes → Elo update (ability + word difficulty) and director bounds. */
  | {
      type: "resolved"
      at: number
      wordId: string
      word: string
      how: ResolvedHow
      /** First action succeeded with no miss / wrong attempt → first-try success (75–85 % target). */
      firstTry: boolean
      latencyMs: number
      fuseLeft: number
      fuseTotal: number
      danger: boolean
      fever: boolean
      boss: boolean
      /** v3.1 · Word Burst only: which way it read (right/down/left/up/diagonals) → which directions each player sees →
       *  a "look diagonally" coach tip or a seeded diagonal for players who never find one. */
      direction?: import("@/types/game").WordDirection
    }
  /** v3 · one per run → frustration risk (quits, short runs) and engagement trend. */
  | {
      type: "session_summary"
      at: number
      difficulty: Difficulty
      durationMs: number
      ended: "quit" | "game_over" | "restart"
      wordsCompleted: number
      courageLost: number
      fevers: number
      avgLatencyMs: number
      promptVersion?: string
    }
  /**
   * v3.1 · a bonus word the player built on their own (not the target, first find this run; blocklist-filtered, so a
   * blocked word never reaches here). Discovered vocabulary, data that exists nowhere else:
   *   word → which words the coach may praise ("you found TIN by yourself") and word-list proposals (learning run);
   *   length → whether the dictionary is too easy / the director's "find a 4-letter word" challenge;
   *   direction → which directions the player reads (coach tip, seeded diagonal);
   *   level → bonus words per floor (letter supply tuning). Never changes SM-2 or Elo for list words.
   */
  | { type: "bonus_word"; at: number; word: string; length: number; direction: import("@/types/game").WordDirection; level: number }
  /** v3 · a minimal-pair drill ("think / sink") → whether the phoneme confusion is shrinking. */
  | { type: "drill"; at: number; pattern: string; target: string; foil: string; verdict: "correct" | "close" | "wrong"; heard?: string }
  /** v3 · measured effect of a coach briefing on its focus words → which prompt version / hooks work (E5, E7). */
  | {
      type: "hook_outcome"
      at: number
      promptVersion: string
      word: string
      /** First-try success on the word before the briefing (0..1, null = no data). */
      before: number | null
      after: number
      samples: number
    }

/** v3 · what the coach told this learner, so the next session can measure it (E5). */
export interface BriefingRecord {
  at: number
  promptVersion: string
  focusWords: string[]
  /** Set once the outcome has been measured. */
  measured?: boolean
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

  /** Profile schema version (v1 had no field). */
  version: number
  /** v3 · learner model (Elo, phoneme and letter maps). Rebuilt from events if missing. */
  model?: import("@/lib/learner-model").LearnerModel
  /** v3 · a grown-up's word list (photo or typed), validated; mixed into play by the director. */
  customWords?: import("@/lib/word-list").CustomWord[]
  /** v3 · briefings given, newest last (capped), for hook-outcome tracking. */
  briefings?: BriefingRecord[]
  /** One-off UI flags, e.g. the first-run tutorial. */
  flags: { tutorialDone?: boolean; micExplained?: boolean }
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
  /** v3 · which versioned coach prompt produced it (app/api/coach/prompts/). */
  promptVersion?: string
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
}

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
    spokenCorrect: 0,
    avgCompleteMs: 0,
    firstSeenAt: now,
    lastSeenAt: now,
    nextDueAt: now,
  }
}
