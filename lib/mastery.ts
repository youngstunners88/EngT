/**
 * The learner model's brain: SM-2 spaced repetition, graded attempts, smart word selection, review sessions
 * and progress summaries. Pure functions of the profile (pass `now` for anything time-based) — no React, no
 * storage. Layer 3. Never knows about pieces or boards: it sees attempts (outcome, time, hints, typos).
 */

import { WORD_LISTS } from "@/data/words"
import type { WordData } from "@/types/game"
import type {
  Difficulty,
  LearnerProfile,
  LearnerSummary,
  ListProgress,
  WordAttempt,
  WordStat,
  WordStatus,
} from "@/types/learner"
import { bucketOf, makeNewWordStat } from "@/types/learner"

const DAY_MIN = 24 * 60
/** Minutes until the next review after a pass, by the mastery level just reached (index = mastery). */
export const STEP_MINUTES = [0, 10, 12 * 60, 2 * DAY_MIN, 4 * DAY_MIN, 8 * DAY_MIN] as const
/** A failed word comes back this soon. */
export const RETRY_MINUTES = 5
const EASE_MIN = 1.3
const EASE_MAX = 3.0
/** A typed strike slower than this loses a grade (bursts never do: arranging takes the time it takes). */
const SLOW_STRIKE_MS = 45_000
const STRUGGLE_MISS_RATE = 0.34
/** Pace new words: with this many words in progress on a list, new ones get rarer. */
const NEW_WORD_SOFT_CAP = 8
const NEW_WORD_HARD_CAP = 15

const LEVELS: Difficulty[] = ["easy", "medium", "hard"]
const HARDER: Record<Difficulty, Difficulty> = { easy: "medium", medium: "hard", hard: "hard" }
const BY_ID = new Map<string, { word: WordData; difficulty: Difficulty }>()
for (const d of LEVELS) for (const w of WORD_LISTS[d]) BY_ID.set(w.id, { word: w, difficulty: d })

/** The word with this id, if it is still in the vocabulary. */
export function wordById(id: string): WordData | undefined {
  return BY_ID.get(id)?.word
}

/** Which list a word belongs to. */
export function difficultyOf(id: string): Difficulty | undefined {
  return BY_ID.get(id)?.difficulty
}

// ── Grading and scheduling ───────────────────────────────────────────────────────────────────

/**
 * SM-2 quality (0-5) for one attempt.
 * - Fails: a word that timed out is a 1; one left on the board at game over is a 2 (the stack, not memory,
 *   ended it).
 * - Passes are 3-5. Typing a fully visible word is recognition, so it tops out at 4; recalling it from
 *   blanks earns the 5. Hints, many typos, needing the audio in recall mode, and very slow strikes cost a
 *   grade each. A burst (spelled with blocks) tops out at 4.
 */
export function gradeAttempt(a: WordAttempt, wordLength: number): number {
  if (a.outcome === "timeout") return 1
  if (a.outcome === "game_over") return 2
  let q = a.outcome === "burst" ? 4 : 5
  if (a.scaffold === "full") q = Math.min(q, 4)
  q -= Math.min(a.hints, 2)
  if (a.typos >= Math.max(2, Math.ceil(wordLength / 2))) q -= 1
  if (a.scaffold === "recall" && a.listens > 0) q -= 1
  if (a.outcome === "strike" && a.ms > SLOW_STRIKE_MS) q -= 1
  return clamp(q, 3, 5)
}

/** The SM-2 easiness update for quality q. */
export function nextEasiness(easiness: number, q: number): number {
  return clamp(easiness + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), EASE_MIN, EASE_MAX)
}

/**
 * Apply one graded attempt. A pass raises mastery by one and schedules the next review at the step for the
 * new level, or the old interval × easiness when the pass was good (q ≥ 4) and that is longer. A fail lowers
 * mastery by one and brings the word back in RETRY_MINUTES.
 */
export function applyAttempt(stat: WordStat, attempt: WordAttempt, now: number): WordStat {
  const q = gradeAttempt(attempt, stat.word.length)
  const easiness = nextEasiness(stat.easiness, q)
  const base: WordStat = {
    ...stat,
    easiness,
    lastSeenAt: now,
    lastQuality: q,
    hints: (stat.hints ?? 0) + attempt.hints,
    typos: (stat.typos ?? 0) + attempt.typos,
  }
  if (q < 3) {
    return {
      ...base,
      mastery: Math.max(0, stat.mastery - 1),
      intervalMinutes: RETRY_MINUTES,
      misses: stat.misses + 1,
      nextDueAt: now + RETRY_MINUTES * 60_000,
    }
  }
  const mastery = Math.min(5, stat.mastery + 1)
  const grown = q >= 4 && stat.intervalMinutes > 0 ? Math.round(stat.intervalMinutes * easiness) : 0
  const intervalMinutes = Math.max(STEP_MINUTES[mastery], grown)
  const completes = stat.completes + 1
  const ms = Math.max(0, Math.round(attempt.ms))
  return {
    ...base,
    mastery,
    intervalMinutes,
    completes,
    avgCompleteMs: stat.avgCompleteMs ? Math.round((stat.avgCompleteMs * stat.completes + ms) / completes) : ms,
    bestMs: stat.bestMs ? Math.min(stat.bestMs, ms) : ms,
    nextDueAt: now + intervalMinutes * 60_000,
  }
}

/** Update a word stat just from being shown. */
export function applyExposure(stat: WordStat, now: number): WordStat {
  return { ...stat, exposures: stat.exposures + 1, lastSeenAt: now }
}

// ── Status ───────────────────────────────────────────────────────────────────────────────────

export function isStruggling(stat: WordStat): boolean {
  return stat.exposures >= 2 && stat.mastery < 4 && stat.misses / Math.max(1, stat.exposures) >= STRUGGLE_MISS_RATE
}

export function isDue(stat: WordStat, now: number): boolean {
  return stat.exposures > 0 && stat.mastery < 5 && stat.nextDueAt <= now
}

export function wordStatus(stat: WordStat | undefined, now: number): WordStatus {
  if (!stat || stat.exposures === 0) return "new"
  if (isStruggling(stat)) return "struggling"
  if (stat.mastery >= 4 && !isDue(stat, now)) return "mastered"
  if (isDue(stat, now)) return "due"
  return "learning"
}

/** "now", "in 5 min", "in 3 h", "in 2 days" — when a word is next due. */
export function describeDue(stat: WordStat, now: number): string {
  const min = Math.round((stat.nextDueAt - now) / 60_000)
  if (min <= 0) return "now"
  if (min < 60) return `in ${min} min`
  if (min < DAY_MIN) return `in ${Math.round(min / 60)} h`
  const days = Math.round(min / DAY_MIN)
  return `in ${days} day${days === 1 ? "" : "s"}`
}

// ── Selection ────────────────────────────────────────────────────────────────────────────────

/** How much a learner needs this word right now. */
function weightFor(stat: WordStat | undefined, now: number, newWeight: number): number {
  if (!stat || stat.exposures === 0) return newWeight
  if (isStruggling(stat)) return 6
  if (isDue(stat, now)) return 4
  if (stat.mastery >= 4) return 0.5
  return 2
}

/** New words get rarer while many words on this list are still being learned (don't flood the learner). */
function newWordWeight(profile: LearnerProfile, pool: WordData[]): number {
  let inProgress = 0
  for (const w of pool) {
    const s = profile.wordStats[w.id]
    if (s && s.exposures > 0 && s.mastery < 3) inProgress++
  }
  return inProgress >= NEW_WORD_HARD_CAP ? 0.3 : inProgress >= NEW_WORD_SOFT_CAP ? 1 : 3
}

function weightedPick<T>(items: { item: T; weight: number }[], rand: () => number): T {
  const total = items.reduce((sum, x) => sum + x.weight, 0)
  let r = rand() * total
  for (const x of items) {
    r -= x.weight
    if (r <= 0) return x.item
  }
  return items[items.length - 1].item
}

/** Boss words are the longest words one tier up. */
export function bossPool(difficulty: Difficulty): WordData[] {
  return [...WORD_LISTS[HARDER[difficulty]]].sort((a, b) => b.word.length - a.word.length).slice(0, 12)
}

/**
 * The word this learner would benefit most from seeing right now, from one difficulty's list.
 * Struggling words weigh most, then due ones, then new (paced), learning, and — rarely — mastered ones.
 * Recent targets are excluded to avoid repetition. `boss` draws from the long words one tier up.
 */
export function selectNextWord(
  difficulty: Difficulty,
  profile: LearnerProfile,
  recentlyShownIds: string[],
  opts: { boss?: boolean } = {},
  now = Date.now(),
  rand: () => number = Math.random,
): WordData {
  const pool = opts.boss ? bossPool(difficulty) : WORD_LISTS[difficulty]
  const recent = new Set(recentlyShownIds)
  const candidates = pool.filter((w) => !recent.has(w.id))
  const usable = candidates.length > 0 ? candidates : pool
  const fresh = newWordWeight(profile, WORD_LISTS[difficulty])
  return weightedPick(
    usable.map((word) => ({ item: word, weight: weightFor(profile.wordStats[word.id], now, fresh) })),
    rand,
  )
}

/**
 * Words a review session brings back: struggling ones first, then the most overdue. Any list.
 */
export function reviewQueue(profile: LearnerProfile, now = Date.now()): WordData[] {
  return Object.values(profile.wordStats)
    .filter((s) => wordById(s.wordId) && (isDue(s, now) || isStruggling(s)))
    .sort((a, b) => Number(isStruggling(b)) - Number(isStruggling(a)) || a.nextDueAt - b.nextDueAt)
    .map((s) => wordById(s.wordId)!)
}

/**
 * Review mode's picker. Takes from the front of the review queue (a little randomness among the first few);
 * once the queue is spent it keeps practising the weakest words seen so far; with nothing seen yet it falls
 * back to the easy list. `boss` prefers the longest candidate.
 */
export function selectReviewWord(
  profile: LearnerProfile,
  recentlyShownIds: string[],
  opts: { boss?: boolean } = {},
  now = Date.now(),
  rand: () => number = Math.random,
): WordData {
  const recent = new Set(recentlyShownIds)
  let pool = reviewQueue(profile, now).filter((w) => !recent.has(w.id))
  if (pool.length === 0) {
    pool = Object.values(profile.wordStats)
      .filter((s) => s.exposures > 0 && wordById(s.wordId) && !recent.has(s.wordId))
      .sort((a, b) => a.mastery - b.mastery || a.nextDueAt - b.nextDueAt)
      .slice(0, 10)
      .map((s) => wordById(s.wordId)!)
  }
  if (pool.length === 0) return selectNextWord("easy", profile, recentlyShownIds, opts, now, rand)
  if (opts.boss) return [...pool].sort((a, b) => b.word.length - a.word.length)[0]
  const front = pool.slice(0, 4)
  return weightedPick(front.map((item, i) => ({ item, weight: 4 - i })), rand)
}

/**
 * Make sure the profile has a word-stat row for any word the learner might see.
 * Called when a word is first shown.
 */
export function ensureWordStat(profile: LearnerProfile, word: WordData, difficulty: Difficulty, now: number): WordStat {
  return profile.wordStats[word.id] ?? makeNewWordStat(word, difficulty, now)
}

// ── Days and streaks ─────────────────────────────────────────────────────────────────────────

/** The local calendar day of a timestamp, as YYYY-MM-DD. */
export function localDay(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number)
  const [yb, mb, db] = b.split("-").map(Number)
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000)
}

/** The day streak after playing at `now`: same day keeps it, the next day extends it, a gap restarts it. */
export function playedToday(profile: LearnerProfile, now: number) {
  const today = localDay(now)
  const last = profile.lastPlayedDay
  const gap = last ? daysBetween(last, today) : Infinity
  const dayStreak = gap === 0 ? Math.max(profile.dayStreak, 1) : gap === 1 ? profile.dayStreak + 1 : 1
  return { dayStreak, bestDayStreak: Math.max(profile.bestDayStreak, dayStreak), lastPlayedDay: today }
}

/** The streak as it stands today: it only survives if the last session was today or yesterday. */
export function currentDayStreak(profile: LearnerProfile, now: number): number {
  if (!profile.lastPlayedDay) return 0
  return daysBetween(profile.lastPlayedDay, localDay(now)) <= 1 ? profile.dayStreak : 0
}

// ── Summaries ────────────────────────────────────────────────────────────────────────────────

/** Compute a summary the UI can render without doing aggregate work itself. */
export function summarize(profile: LearnerProfile, now = Date.now()): LearnerSummary {
  const stats = Object.values(profile.wordStats)

  let mastered = 0
  let learning = 0
  let dueForReview = 0
  for (const s of stats) {
    const b = bucketOf(s)
    if (b === "mastered") mastered++
    else if (b === "learning") learning++
    if (isDue(s, now)) dueForReview++
  }

  const byDifficulty = {} as Record<Difficulty, ListProgress>
  let totalWords = 0
  for (const d of LEVELS) {
    const list = WORD_LISTS[d]
    totalWords += list.length
    const p: ListProgress = { total: list.length, seen: 0, mastered: 0, due: 0 }
    for (const w of list) {
      const s = profile.wordStats[w.id]
      if (!s || s.exposures === 0) continue
      p.seen++
      if (s.mastery >= 4) p.mastered++
      if (isDue(s, now)) p.due++
    }
    byDifficulty[d] = p
  }

  const strugglingWords = stats
    .filter(isStruggling)
    .sort((a, b) => b.misses / Math.max(1, b.exposures) - a.misses / Math.max(1, a.exposures))
    .slice(0, 5)

  const recentlyMastered = stats
    .filter((s) => s.mastery >= 4)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, 5)

  return {
    totalWordsCompleted: profile.totalWordsCompleted,
    totalSessions: profile.totalSessions,
    bestStreak: profile.bestStreak,
    masteredCount: mastered,
    learningCount: learning,
    newCount: Math.max(0, totalWords - stats.filter((s) => s.exposures > 0).length),
    dueForReviewCount: dueForReview,
    strugglingWords,
    recentlyMastered,
    reviewCount: reviewQueue(profile, now).length,
    dayStreak: currentDayStreak(profile, now),
    bestDayStreak: profile.bestDayStreak,
    bestScores: profile.bestScores,
    totalWords,
    byDifficulty,
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

/**
 * A cached coach briefing is only valid if nothing has been played since it was written.
 * Otherwise the pre-game screen would describe an older version of the learner.
 */
export function freshBriefing(profile: LearnerProfile): LearnerProfile["lastBriefing"] {
  const briefing = profile.lastBriefing
  if (!briefing) return null
  let lastPlayedAt = 0
  for (const e of profile.recentEvents) {
    if (e.type === "session_ended" && e.at > lastPlayedAt) lastPlayedAt = e.at
  }
  return briefing.generatedAt > lastPlayedAt ? briefing : null
}
