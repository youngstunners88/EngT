import { describe, expect, it } from "vitest"
import { assignArm, hookHistory, measureHookOutcomes, PROMPT_ARMS } from "./coach-outcomes"
import type { LearnerEvent } from "@/types/learner"

const r = (word: string, at: number, firstTry: boolean): LearnerEvent => ({
  type: "resolved", at, wordId: word, word, how: "voice", firstTry, latencyMs: 1, fuseLeft: 1, fuseTotal: 1, danger: false, fever: false, boss: false,
})
describe("coach outcomes", () => {
  it("A/B arm is stable per session and uses every arm", () => {
    expect(assignArm("abc", 3)).toBe(assignArm("abc", 3))
    const arms = new Set(Array.from({ length: 30 }, (_, i) => assignArm("abc", i)))
    expect(arms.size).toBe(PROMPT_ARMS.length)
  })
  it("measures before vs after on the focus words once all were played", () => {
    const events = [r("ocean", 1, false), r("ocean", 2, false), r("ocean", 20, true), r("ocean", 21, true)]
    const out = measureHookOutcomes({ at: 10, promptVersion: "v2", focusWords: ["ocean"] }, events, 30)
    expect(out.done).toBe(true)
    expect(out.outcomes[0]).toMatchObject({ word: "ocean", before: 0, after: 1, samples: 2, promptVersion: "v2" })
    expect(hookHistory(out.outcomes).worked).toEqual(["ocean"])
  })
  it("waits while a focus word has not come up", () => {
    const out = measureHookOutcomes({ at: 10, promptVersion: "v1", focusWords: ["ocean", "music"] }, [r("ocean", 20, true)], 30)
    expect(out).toEqual({ outcomes: [], done: false })
  })
})
