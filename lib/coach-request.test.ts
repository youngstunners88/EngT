import { describe, expect, it } from "vitest"
import { buildBriefingRequest } from "./coach-request"
import { migrateProfile } from "./learner-store"
import { summarize } from "./mastery"

describe("coach request", () => {
  it("carries memory (sound patterns, hooks that worked) and an A/B arm, and no transcripts", () => {
    const p = migrateProfile({ id: "kid", createdAt: 0, updatedAt: 0, totalSessions: 3, totalWordsCompleted: 5, bestStreak: 2, wordStats: {}, lastBriefing: null,
      recentEvents: [
        ...["think:sink", "thin:sin", "three:sree"].map((x) => ({ type: "spoken", at: 1, wordId: "x", word: x.split(":")[0], verdict: "close", attempts: 1, engine: "t", heard: x.split(":")[1], attemptIndex: 1 })),
        { type: "hook_outcome", at: 2, promptVersion: "v1", word: "ocean", before: 0, after: 1, samples: 2 },
      ] } as unknown as Parameters<typeof migrateProfile>[0])
    const req = buildBriefingRequest("easy", summarize(p), p)
    expect(["v1", "v2"]).toContain(req.promptVersion)
    expect(req.soundPatterns[0]).toMatchObject({ label: "th (think) sounding like s", recent: "3 of the last 3 tries" })
    expect(req.soundPatterns[0].tip).toMatch(/between your top and bottom teeth/)
    expect(req.hooksWorked).toEqual(["ocean"])
    expect(JSON.stringify(req)).not.toMatch(/sink|sree/)
  })
})
