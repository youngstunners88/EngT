import { describe, expect, it } from "vitest"
import { computeProgress, explain, familyOf } from "./progress"
import { migrateProfile } from "./learner-store"
import { MemoryEventLog } from "./event-log"
import type { LearnerEvent } from "@/types/learner"

const NOW = new Date(2026, 11, 6, 18).getTime()
const DAY = 86_400_000
const res = (word: string, at: number, firstTry: boolean): LearnerEvent => ({
  type: "resolved", at, wordId: word, word, how: "voice", firstTry, latencyMs: 2000, fuseLeft: 4, fuseTotal: 10, danger: false, fever: false, boss: false,
})

describe("progress view", () => {
  it("groups words into sound families", () => {
    expect(familyOf("think")).toBe("hiss")
    expect(familyOf("book")).toBe("pop")
    expect(familyOf("moon")).toBe("hum")
    expect(familyOf("ocean")).toBe("open")
  })
  it("timeline, streak, week report and plain-language reasons", async () => {
    const events: LearnerEvent[] = [
      res("fish", NOW - 2 * DAY, true), res("fish", NOW - 2 * DAY + 1000, true),
      res("moon", NOW - DAY, true), res("moon", NOW - DAY + 1000, true), res("cat", NOW - DAY + 2000, false),
      res("dog", NOW - 1000, true), res("dog", NOW - 900, true),
      ...["think:sink", "thin:sin", "three:sree"].map((x, i): LearnerEvent => ({ type: "spoken", at: NOW - 500 + i, wordId: "x", word: x.split(":")[0], verdict: "close", attempts: 1, engine: "t", heard: x.split(":")[1], attemptIndex: 1 })),
      { type: "session_summary", at: NOW - 100, difficulty: "easy", durationMs: 300_000, ended: "quit", wordsCompleted: 6, courageLost: 0, fevers: 1, avgLatencyMs: 2000 },
    ]
    const log = new MemoryEventLog()
    await log.append(events)
    const p = migrateProfile({ id: "a", createdAt: 0, updatedAt: 0, totalSessions: 1, totalWordsCompleted: 6, bestStreak: 3, lastBriefing: null, recentEvents: events,
      wordStats: { fish: { wordId: "fish", word: "fish", definition: "", difficulty: "easy", mastery: 5, easiness: 2.6, intervalMinutes: 30, exposures: 2, completes: 2, misses: 0, spokenCorrect: 2, avgCompleteMs: 2000, firstSeenAt: 0, lastSeenAt: 0, nextDueAt: 0 } } } as unknown as Parameters<typeof migrateProfile>[0])
    const v = computeProgress(p, events, await log.daily(), NOW)
    expect(v.timeline.at(-1)!.owned).toBe(3)
    expect(v.streak).toEqual({ current: 3, best: 3 })
    expect(v.stars[0]).toMatchObject({ word: "fish", family: "hiss", owned: true })
    expect(v.week.newlyOwned).toEqual(["fish", "moon", "dog"])
    expect(v.week.soundHabits).toContain("th (think) sounding like s")
    expect(v.radar.some((r) => r.phoneme === "TH" && r.accuracy === 0)).toBe(true)
    expect(explain(p).join(" ")).toMatch(/We heard th \(think\) sounding like s in 3 of your last 3 tries/)
  })
})
