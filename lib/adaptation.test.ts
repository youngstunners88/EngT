import { describe, expect, it } from "vitest"
import { DEFAULT_BOUNDS, adjustKnobs, chooseWord, directEncounter, flowFit, initialDirector, pressureKnobs, MAX_PRESSURE_KNOBS } from "./adaptation"
import { buildModel, emptyModel, type LearnerModel, type ModelContext } from "./learner-model"
import { WORD_LISTS } from "@/data/words"
import type { LearnerEvent, LearnerProfile } from "@/types/learner"

const ctx: ModelContext = { seedRating: () => 1000 }
const profile = { wordStats: {} } as unknown as LearnerProfile
const withFirstTry = (rate: number, n = 12): LearnerModel => ({ ...emptyModel(), firstTry: Array.from({ length: n }, (_, i) => (i < Math.round(rate * n) ? 1 : 0)) })
let seed = 1
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

describe("director", () => {
  it("struggling learner: one easier step, with a reason, then a cooldown", () => {
    const m = withFirstTry(0.5)
    const a = adjustKnobs(initialDirector(), m)
    expect(a.state.tune.fuseDelta).toBe(1)
    expect(a.reason?.text).toMatch(/Fuse \+1 piece because you got 50% first try/)
    const b = adjustKnobs(a.state, m)
    expect(b.state.tune).toEqual(a.state.tune)
    expect(b.reason).toBeNull()
  })
  it("never leaves its bounds however long it pushes", () => {
    let st = initialDirector()
    for (let i = 0; i < 100; i++) st = adjustKnobs(st, withFirstTry(1)).state
    // Gentler harder ladder (2026-12-09): at most two pressure knobs above neutral, one step each.
    expect(pressureKnobs(st.tune)).toBe(MAX_PRESSURE_KNOBS)
    expect(st.tune.tierShift).toBe(1)
    expect(st.tune.fuseDelta).toBe(-1)
    expect(st.tune.snareMult).toBe(1)
    expect(st.tune.gravityScale).toBe(1)
    for (let i = 0; i < 100; i++) st = adjustKnobs(st, withFirstTry(0)).state
    expect(st.tune.fuseDelta).toBe(DEFAULT_BOUNDS.fuseDelta[1])
    expect(st.tune.tierShift).toBe(DEFAULT_BOUNDS.tierShift[0])
    expect(st.tune.gravityScale).toBeGreaterThanOrEqual(DEFAULT_BOUNDS.gravityScale[0])
  })
  it("adds no pressure during a drill (a drill should feel like a gift), but still takes help away", () => {
    let st = { ...initialDirector(), sinceDrill: 0, tune: { fuseDelta: 1, snareMult: 0.8, gravityScale: 1, tierShift: 0 } }
    for (let i = 0; i < 40; i++) st = adjustKnobs({ ...st, sinceDrill: 0 }, withFirstTry(1)).state
    expect(st.tune.snareMult).toBe(1) // help removed
    expect(st.tune.fuseDelta).toBe(1) // the fuse never tightens in a drill
    expect(pressureKnobs(st.tune)).toBe(0)
  })
  it("a reversal waits twice the cooldown", () => {
    let st = initialDirector()
    st = adjustKnobs(st, withFirstTry(1)).state // harder
    expect(st.lastDir).toBe(1)
    for (let i = 0; i < DEFAULT_BOUNDS.cooldown * 2; i++) {
      const r = adjustKnobs(st, withFirstTry(0))
      expect(r.reason).toBeNull()
      st = r.state
    }
    expect(adjustKnobs(st, withFirstTry(0)).state.lastDir).toBe(-1)
  })
  it("once the pressure cap is reached, a strong player is offered a bonus-word challenge instead (once)", () => {
    let st = initialDirector()
    const reasons: string[] = []
    for (let i = 0; i < 60; i++) {
      const r = adjustKnobs(st, withFirstTry(1))
      if (r.reason) reasons.push(r.reason.kind)
      st = r.state
    }
    expect(st.challenge?.minLen).toBe(4)
    expect(reasons.filter((k) => k === "challenge").length).toBe(1)
    expect(pressureKnobs(st.tune)).toBe(MAX_PRESSURE_KNOBS)
  })
  it("inside the 75–85% band nothing moves", () => {
    expect(adjustKnobs(initialDirector(), withFirstTry(0.8, 10)).reason).toBeNull()
  })
  it("flow fit peaks near 80%", () => {
    expect(flowFit(0.8)).toBeGreaterThan(flowFit(0.5))
    expect(flowFit(0.8)).toBeGreaterThan(flowFit(0.99))
  })
  it("inserts a TH/S drill after repeated TH→S confusions, with the reason", () => {
    const ev = (word: string, heard: string): LearnerEvent => ({ type: "spoken", at: 1, wordId: "x", word, verdict: "close", attempts: 1, engine: "t", heard, attemptIndex: 1 })
    const m = buildModel([ev("think", "sink"), ev("thin", "sin"), ev("three", "sree"), ev("mouth", "mouse")], ctx)
    const r = chooseWord(initialDirector(), { difficulty: "easy", pool: WORD_LISTS.easy, profile, model: m, ctx, exclude: [], rand })
    expect(r.choice.drill?.pattern).toBe("TH>S")
    expect(r.choice.reason.text).toMatch(/th \(think\) sounding like s in 4 of your last 4 tries/)
    // No back-to-back drills.
    const r2 = chooseWord(r.state, { difficulty: "easy", pool: WORD_LISTS.easy, profile, model: m, ctx, exclude: [], rand })
    expect(r2.choice.drill).toBeUndefined()
  })
  it("every pick carries a one-sentence reason", () => {
    let st = initialDirector()
    for (let i = 0; i < 20; i++) {
      const r = directEncounter(st, { difficulty: "medium", pool: WORD_LISTS.medium, profile, model: emptyModel(), ctx, exclude: [], rand })
      expect(r.choice.reason.text).toMatch(/^“\w+”.+\.$/)
      st = r.state
    }
  })
})
