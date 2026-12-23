import { describe, expect, it } from "vitest"
import { WORD_LISTS } from "@/data/words"
import type { LearnerProfile, WordAttempt, WordStat } from "@/types/learner"
import { makeNewWordStat } from "@/types/learner"
import { migrateProfile } from "./learner-store"
import {
  RETRY_MINUTES,
  STEP_MINUTES,
  applyAttempt,
  bossPool,
  currentDayStreak,
  describeDue,
  gradeAttempt,
  localDay,
  nextEasiness,
  playedToday,
  reviewQueue,
  selectNextWord,
  selectReviewWord,
  summarize,
  wordStatus,
} from "./mastery"
import { blankExample, recallBonus, scaffoldFor, shownByScaffold } from "./scaffold"

const NOW = new Date(2026, 11, 11, 12, 0, 0).getTime()
const MIN = 60_000
const cat = WORD_LISTS.easy[0]

const attempt = (over: Partial<WordAttempt> = {}): WordAttempt => ({
  outcome: "strike",
  ms: 8000,
  hints: 0,
  typos: 0,
  listens: 0,
  scaffold: "recall",
  boss: false,
  ...over,
})

function stat(over: Partial<WordStat> = {}): WordStat {
  return { ...makeNewWordStat(cat, "easy", NOW - 10 * MIN), exposures: 1, ...over }
}

function profile(stats: WordStat[] = [], over: Partial<LearnerProfile> = {}): LearnerProfile {
  return migrateProfile({ wordStats: Object.fromEntries(stats.map((s) => [s.wordId, s])), ...over })
}

/** A deterministic "random" that walks a list. */
const seq = (...xs: number[]) => {
  let i = 0
  return () => xs[i++ % xs.length]
}

describe("gradeAttempt", () => {
  it("fails timeouts hard and game-over leftovers softly", () => {
    expect(gradeAttempt(attempt({ outcome: "timeout" }), 3)).toBe(1)
    expect(gradeAttempt(attempt({ outcome: "game_over" }), 3)).toBe(2)
  })

  it("gives 5 only for unaided recall; copying a visible word tops out at 4", () => {
    expect(gradeAttempt(attempt({ scaffold: "recall" }), 3)).toBe(5)
    expect(gradeAttempt(attempt({ scaffold: "partial" }), 3)).toBe(5)
    expect(gradeAttempt(attempt({ scaffold: "full" }), 3)).toBe(4)
    expect(gradeAttempt(attempt({ outcome: "burst", scaffold: "recall" }), 3)).toBe(4)
  })

  it("hints, typos, listening in recall mode and slow strikes each cost a grade — never below a pass", () => {
    expect(gradeAttempt(attempt({ hints: 1 }), 5)).toBe(4)
    expect(gradeAttempt(attempt({ typos: 3 }), 5)).toBe(4)
    expect(gradeAttempt(attempt({ listens: 1 }), 5)).toBe(4)
    expect(gradeAttempt(attempt({ listens: 1, scaffold: "partial" }), 5)).toBe(5)
    expect(gradeAttempt(attempt({ ms: 60_000 }), 5)).toBe(4)
    expect(gradeAttempt(attempt({ outcome: "burst", ms: 60_000, scaffold: "partial" }), 5)).toBe(4)
    expect(gradeAttempt(attempt({ hints: 3, typos: 9, listens: 2, ms: 90_000 }), 5)).toBe(3)
  })
})

describe("applyAttempt", () => {
  it("SM-2 easiness: 5 raises it, 4 keeps it, 3 lowers it, clamped to [1.3, 3]", () => {
    expect(nextEasiness(2.5, 5)).toBeCloseTo(2.6)
    expect(nextEasiness(2.5, 4)).toBeCloseTo(2.5)
    expect(nextEasiness(2.5, 3)).toBeCloseTo(2.36)
    expect(nextEasiness(1.35, 0)).toBe(1.3)
    expect(nextEasiness(2.95, 5)).toBe(3)
  })

  it("a pass raises mastery and schedules the step for the new level", () => {
    const s = applyAttempt(stat(), attempt({ scaffold: "full" }), NOW)
    expect(s.mastery).toBe(1)
    expect(s.completes).toBe(1)
    expect(s.intervalMinutes).toBe(STEP_MINUTES[1])
    expect(s.nextDueAt).toBe(NOW + STEP_MINUTES[1] * MIN)
    expect(s.lastQuality).toBe(4)
    expect(s.bestMs).toBe(8000)
  })

  it("a good pass grows a long interval by easiness", () => {
    const s = applyAttempt(stat({ mastery: 4, intervalMinutes: 10_000, easiness: 2.5 }), attempt(), NOW)
    expect(s.mastery).toBe(5)
    expect(s.intervalMinutes).toBe(Math.round(10_000 * 2.6))
  })

  it("a fail drops mastery, counts a miss and brings the word back soon", () => {
    const s = applyAttempt(stat({ mastery: 3, intervalMinutes: 2880 }), attempt({ outcome: "timeout", hints: 1, typos: 2 }), NOW)
    expect(s.mastery).toBe(2)
    expect(s.misses).toBe(1)
    expect(s.intervalMinutes).toBe(RETRY_MINUTES)
    expect(s.nextDueAt).toBe(NOW + RETRY_MINUTES * MIN)
    expect(s.hints).toBe(1)
    expect(s.typos).toBe(2)
  })

  it("works on stats saved before the optional fields existed", () => {
    const old = stat()
    delete old.hints
    delete old.typos
    delete old.bestMs
    const s = applyAttempt(old, attempt({ hints: 1 }), NOW)
    expect(s.hints).toBe(1)
    expect(s.typos).toBe(0)
  })
})

describe("status and due text", () => {
  it("classifies words", () => {
    expect(wordStatus(undefined, NOW)).toBe("new")
    expect(wordStatus(stat({ nextDueAt: NOW + MIN }), NOW)).toBe("learning")
    expect(wordStatus(stat({ nextDueAt: NOW - MIN, mastery: 1 }), NOW)).toBe("due")
    expect(wordStatus(stat({ exposures: 3, misses: 2 }), NOW)).toBe("struggling")
    expect(wordStatus(stat({ mastery: 4, nextDueAt: NOW + MIN }), NOW)).toBe("mastered")
  })

  it("says when a word is due", () => {
    expect(describeDue(stat({ nextDueAt: NOW - MIN }), NOW)).toBe("now")
    expect(describeDue(stat({ nextDueAt: NOW + 5 * MIN }), NOW)).toBe("in 5 min")
    expect(describeDue(stat({ nextDueAt: NOW + 180 * MIN }), NOW)).toBe("in 3 h")
    expect(describeDue(stat({ nextDueAt: NOW + 2 * 1440 * MIN }), NOW)).toBe("in 2 days")
  })
})

describe("selection", () => {
  it("never repeats a recent word while others are available", () => {
    const recent = WORD_LISTS.easy.slice(0, -1).map((w) => w.id)
    const last = WORD_LISTS.easy.at(-1)!
    expect(selectNextWord("easy", profile(), recent, {}, NOW).id).toBe(last.id)
  })

  it("favours a struggling word", () => {
    const struggling = stat({ wordId: "3", word: "sun", exposures: 4, misses: 3 })
    const p = profile([struggling])
    let hits = 0
    for (let i = 0; i < 400; i++) if (selectNextWord("easy", p, [], {}, NOW).id === "3") hits++
    // Weight 6 against 49 new words at 3: about 4% of picks, versus 2% if it were just another word.
    expect(hits).toBeGreaterThan(8)
  })

  it("boss words are the long words one tier up", () => {
    const boss = selectNextWord("easy", profile(), [], { boss: true }, NOW)
    expect(bossPool("easy").map((w) => w.id)).toContain(boss.id)
    expect(boss.word.length).toBeGreaterThanOrEqual(6)
  })

  it("review brings back struggling words first, then the most overdue", () => {
    const overdue = stat({ wordId: "4", word: "moon", mastery: 2, nextDueAt: NOW - 100 * MIN })
    const lessOverdue = stat({ wordId: "5", word: "tree", mastery: 2, nextDueAt: NOW - 10 * MIN })
    const struggling = stat({ wordId: "6", word: "book", exposures: 3, misses: 2, nextDueAt: NOW + 50 * MIN })
    const notDue = stat({ wordId: "7", word: "fish", mastery: 3, nextDueAt: NOW + 500 * MIN })
    const p = profile([overdue, lessOverdue, struggling, notDue])
    expect(reviewQueue(p, NOW).map((w) => w.id)).toEqual(["6", "4", "5"])
    expect(selectReviewWord(p, [], {}, NOW, seq(0)).id).toBe("6")
    expect(selectReviewWord(p, ["6", "4", "5"], {}, NOW).id).toBe("7") // queue spent → weakest seen
    expect(selectReviewWord(profile(), [], {}, NOW).id).toBeTruthy() // nothing seen → easy list
  })
})

describe("day streak", () => {
  const day = (offset: number) => NOW + offset * 86_400_000
  it("same day keeps it, next day extends it, a gap restarts it", () => {
    const p = profile([], { dayStreak: 3, bestDayStreak: 3, lastPlayedDay: localDay(day(-1)) })
    expect(playedToday(p, NOW)).toEqual({ dayStreak: 4, bestDayStreak: 4, lastPlayedDay: localDay(NOW) })
    expect(playedToday({ ...p, lastPlayedDay: localDay(NOW) }, NOW).dayStreak).toBe(3)
    expect(playedToday({ ...p, lastPlayedDay: localDay(day(-3)) }, NOW).dayStreak).toBe(1)
    expect(playedToday(profile(), NOW).dayStreak).toBe(1)
  })

  it("shows 0 once a whole day was missed", () => {
    expect(currentDayStreak(profile([], { dayStreak: 5, lastPlayedDay: localDay(day(-1)) }), NOW)).toBe(5)
    expect(currentDayStreak(profile([], { dayStreak: 5, lastPlayedDay: localDay(day(-2)) }), NOW)).toBe(0)
  })
})

describe("summarize", () => {
  it("counts progress per list", () => {
    const s = summarize(profile([stat({ mastery: 4, nextDueAt: NOW + MIN }), stat({ wordId: "11", word: "happy", mastery: 1, nextDueAt: NOW - MIN })]), NOW)
    expect(s.byDifficulty.easy).toEqual({ total: WORD_LISTS.easy.length, seen: 1, mastered: 1, due: 0 })
    expect(s.byDifficulty.medium.due).toBe(1)
    expect(s.totalWords).toBe(WORD_LISTS.easy.length + WORD_LISTS.medium.length + WORD_LISTS.hard.length)
    expect(s.reviewCount).toBe(1)
  })
})

describe("scaffolds", () => {
  it("grows from full to partial to recall with mastery", () => {
    expect(scaffoldFor(undefined, NOW)).toBe("full")
    expect(scaffoldFor(stat({ mastery: 1 }), NOW)).toBe("full")
    expect(scaffoldFor(stat({ mastery: 2, completes: 2 }), NOW)).toBe("partial")
    expect(scaffoldFor(stat({ mastery: 4, completes: 4 }), NOW)).toBe("recall")
  })

  it("steps back for struggling, hint-dependent or fading words", () => {
    expect(scaffoldFor(stat({ mastery: 3, exposures: 4, misses: 3 }), NOW)).toBe("full")
    expect(scaffoldFor(stat({ mastery: 3, completes: 3, hints: 5 }), NOW)).toBe("partial")
    const stale = stat({ mastery: 3, completes: 3, intervalMinutes: 60, nextDueAt: NOW - 10 * 1440 * MIN })
    expect(scaffoldFor(stale, NOW)).toBe("partial")
  })

  it("partial always shows the first letter and blanks some, the same way every time", () => {
    const a = shownByScaffold("knowledge", "partial")
    expect(a[0]).toBe(true)
    expect(a.filter(Boolean).length).toBeGreaterThan(2)
    expect(a.filter((x) => !x).length).toBeGreaterThan(2)
    expect(shownByScaffold("knowledge", "partial")).toEqual(a)
    expect(shownByScaffold("cat", "recall")).toEqual([false, false, false])
  })

  it("recall pays more, hints pay less", () => {
    expect(recallBonus("recall", 0)).toBe(1.5)
    expect(recallBonus("partial", 0)).toBe(1.25)
    expect(recallBonus("full", 0)).toBe(1)
    expect(recallBonus("recall", 1)).toBeCloseTo(1.27, 2)
    expect(recallBonus("full", 9)).toBe(0.5)
  })

  it("blanks the word and its forms in the example", () => {
    expect(blankExample("The frog jumped into the pond.", "jump")).toBe("The frog ____ into the pond.")
    expect(blankExample("Listen to the birds singing.", "listen")).toBe("____ to the birds singing.")
    expect(blankExample("No match here.", "cat")).toBeUndefined()
  })
})

describe("migrateProfile", () => {
  it("loads a v1 profile from before the upgrade and fills the new fields", () => {
    const v1 = { id: "abc", createdAt: 1, updatedAt: 2, totalSessions: 4, totalWordsCompleted: 9, bestStreak: 3, wordStats: { "1": stat() }, recentEvents: [], lastBriefing: null }
    const p = migrateProfile(v1)
    expect(p.id).toBe("abc")
    expect(p.totalWordsCompleted).toBe(9)
    expect(p.wordStats["1"].wordId).toBe("1")
    expect(p.bestScores).toEqual({})
    expect(p.dayStreak).toBe(0)
    expect(p.lastPlayedDay).toBeNull()
    expect(p.totalPlayMs).toBe(0)
  })

  it("rejects things that are not profiles", () => {
    expect(() => migrateProfile(null)).toThrow()
    expect(() => migrateProfile([1, 2])).toThrow()
  })
})

describe("vocabulary", () => {
  it("has unique ids and words, the right lengths, and examples that use the word", () => {
    const all = [...WORD_LISTS.easy, ...WORD_LISTS.medium, ...WORD_LISTS.hard]
    expect(new Set(all.map((w) => w.id)).size).toBe(all.length)
    expect(new Set(all.map((w) => w.word)).size).toBe(all.length)
    for (const w of all) {
      expect(w.word).toMatch(/^[a-z]+$/)
      expect(w.word.length).toBeLessThanOrEqual(10)
      expect(blankExample(w.example, w.word), `${w.word}: example must contain the word`).toBeDefined()
    }
    for (const w of WORD_LISTS.easy) expect(w.word.length).toBeLessThanOrEqual(4)
  })
})
