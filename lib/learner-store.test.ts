import { describe, expect, it } from "vitest"
import { migrateProfile, PROFILE_VERSION } from "./learner-store"
import { applyCompletion } from "./mastery"
import { makeNewWordStat } from "@/types/learner"

describe("learner profile migration", () => {
  it("loads a v1 profile without losing progress", () => {
    const v1 = {
      id: "x", createdAt: 1, updatedAt: 2, totalSessions: 4, totalWordsCompleted: 9, bestStreak: 3,
      wordStats: { "7": { wordId: "7", word: "fish", definition: "", difficulty: "easy", mastery: 3, easiness: 2.6, intervalMinutes: 12,
        exposures: 5, completes: 4, misses: 1, avgCompleteMs: 4000, firstSeenAt: 1, lastSeenAt: 2, nextDueAt: 3 } },
      recentEvents: [{ type: "word_shown", at: 1, wordId: "7", word: "fish" }],
      lastBriefing: null,
    }
    const p = migrateProfile(JSON.parse(JSON.stringify(v1)))
    expect(p.version).toBe(PROFILE_VERSION)
    expect(p.flags).toEqual({})
    expect(p.wordStats["7"].mastery).toBe(3)
    expect(p.wordStats["7"].spokenCorrect).toBe(0)
    expect(p.totalWordsCompleted).toBe(9)
    expect(p.recentEvents).toHaveLength(1)
  })
  it("speaking is a stronger completion than typing", () => {
    const s = makeNewWordStat({ id: "7", word: "fish", definition: "" }, "easy", 0)
    const typed = applyCompletion(s, 3000, 0, 4)
    const spoken = applyCompletion(s, 3000, 0, 5)
    expect(spoken.mastery).toBeGreaterThan(typed.mastery)
    expect(spoken.intervalMinutes).toBeGreaterThanOrEqual(typed.intervalMinutes)
    expect(spoken.spokenCorrect).toBe(1)
    expect(typed.spokenCorrect).toBe(0)
  })
})
