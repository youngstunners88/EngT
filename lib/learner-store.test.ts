import { describe, expect, it } from "vitest"
import { migrateProfile, PROFILE_VERSION } from "./learner-store"
import { MemoryEventLog, MAX_LOG_EVENTS } from "./event-log"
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
  it("migrates v1 and v2 profiles to v3: progress kept, model seeded from stats", () => {
    const stat = (id: string, completes: number, misses: number) => ({ wordId: id, word: "w" + id, definition: "", difficulty: "easy", mastery: 2, easiness: 2.5,
      intervalMinutes: 5, exposures: completes + misses, completes, misses, spokenCorrect: 1, avgCompleteMs: 3000, firstSeenAt: 1, lastSeenAt: 2, nextDueAt: 3 })
    const v2 = { id: "y", createdAt: 1, updatedAt: 2, totalSessions: 2, totalWordsCompleted: 6, bestStreak: 2, version: 2, flags: { tutorialDone: true },
      wordStats: { "1": stat("1", 6, 0), "2": stat("2", 0, 5) },
      recentEvents: [{ type: "spoken", at: 1, wordId: "7", word: "fish", verdict: "close", attempts: 1, engine: "groq" }], lastBriefing: null }
    const p = migrateProfile(JSON.parse(JSON.stringify(v2)))
    expect(p.version).toBe(3)
    expect(p.flags.tutorialDone).toBe(true)
    expect(p.wordStats["1"].completes).toBe(6)
    expect(p.briefings).toEqual([])
    expect(p.model?.version).toBe(3)
    // The word they always got right is now rated easier than the one they always missed.
    expect(p.model!.words["1"].r).toBeLessThan(p.model!.words["2"].r)
    // v2 spoken events without `heard` are harmless.
    expect(p.model!.confusions).toEqual({})
    // Real v3 outcomes already in the profile keep the recent-success window (the director can tune at once).
    const v3 = migrateProfile(JSON.parse(JSON.stringify({ ...v2, recentEvents: Array.from({ length: 5 }, (_, i) => ({ type: "resolved", at: i, wordId: "1", word: "w1", how: "voice", firstTry: true, latencyMs: 1, fuseLeft: 1, fuseTotal: 1, danger: false, fever: false, boss: false })) })))
    expect(v3.model!.firstTry).toEqual([1, 1, 1, 1, 1])
    // Running migration twice is a no-op.
    expect(migrateProfile(JSON.parse(JSON.stringify(p))).model).toEqual(p.model)
  })
  it("event log rolls at the cap and keeps daily aggregates", async () => {
    const log = new MemoryEventLog()
    const day = new Date(2026, 11, 6, 12).getTime()
    await log.append(Array.from({ length: MAX_LOG_EVENTS + 10 }, (_, i) => ({ type: "word_shown" as const, at: day + i, wordId: "1", word: "cat" })))
    expect(await log.all()).toHaveLength(MAX_LOG_EVENTS)
    expect((await log.daily())[0]).toMatchObject({ day: "2026-12-06", shown: MAX_LOG_EVENTS + 10 })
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
