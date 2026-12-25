import { describe, expect, it } from "vitest"
import { buildModel, emptyModel, expectedSuccess, playerSignals, updateModel, type ModelContext } from "./learner-model"
import type { LearnerEvent } from "@/types/learner"

const ctx: ModelContext = { seedRating: () => 1000 }
const resolved = (wordId: string, firstTry: boolean, how: "voice" | "typed" | "timeout" = "voice", at = 1): LearnerEvent => ({
  type: "resolved", at, wordId, word: "w" + wordId, how, firstTry, latencyMs: 5000, fuseLeft: 3, fuseTotal: 10, danger: false, fever: false, boss: false,
})
const spoken = (word: string, heard: string, at = 1): LearnerEvent => ({ type: "spoken", at, wordId: "x", word, verdict: "close", attempts: 1, engine: "t", heard })

describe("learner model v3", () => {
  it("Elo: success raises ability and lowers the word's difficulty", () => {
    const m = updateModel(emptyModel(), resolved("1", true), ctx)
    expect(m.ability.overall).toBeGreaterThan(1000)
    expect(m.ability.spoken).toBeGreaterThan(1000)
    expect(m.ability.typed).toBe(1000)
    expect(m.words["1"].r).toBeLessThan(1000)
  })
  it("Elo: a timeout lowers ability and raises difficulty", () => {
    const m = updateModel(emptyModel(), resolved("1", false, "timeout"), ctx)
    expect(m.ability.overall).toBeLessThan(1000)
    expect(m.words["1"].r).toBeGreaterThan(1000)
    expect(m.surgesInRow).toBe(1)
  })
  it("expected success is 50% at equal ratings", () => {
    expect(expectedSuccess(1000, 1000)).toBeCloseTo(0.5)
    expect(expectedSuccess(1200, 1000)).toBeGreaterThan(0.75)
  })
  it("repeated TH→S becomes a weak pattern with a 'k of last n' reason", () => {
    const m = buildModel([spoken("think", "sink"), spoken("three", "sree"), spoken("thin", "sin"), spoken("path", "path")], ctx)
    const w = playerSignals(m).weakPatterns[0]
    expect(w.pattern).toBe("TH>S")
    expect(w.count).toBe(3)
    expect(w.recent).toEqual({ k: 3, n: 4 })
  })
  it("fish heard as fesh increments IH>EH", () => {
    const m = updateModel(emptyModel(), spoken("fish", "fesh"), ctx)
    expect(m.confusions["IH>EH"]).toBe(1)
    expect(m.opportunities["IH"]).toBe(1)
  })
  it("frustration risk rises with surges in a row and short quits", () => {
    let m = emptyModel()
    for (let i = 0; i < 3; i++) m = updateModel(m, resolved(String(i), false, "timeout"), ctx)
    m = updateModel(m, { type: "session_summary", at: 1, difficulty: "easy", durationMs: 40_000, ended: "quit", wordsCompleted: 1, courageLost: 3, fevers: 0, avgLatencyMs: 0 }, ctx)
    expect(playerSignals(m).frustrationRisk).toBeGreaterThanOrEqual(0.6)
  })
  it("letter weakness from typing errors", () => {
    let m = emptyModel()
    for (let i = 0; i < 3; i++) m = updateModel(m, { type: "typed_error", at: 1, wordId: "1", word: "knowledge", position: 0, expected: "k", got: "n" }, ctx)
    expect(playerSignals(m).weakLetters[0]).toMatchObject({ letter: "k", errors: 3 })
  })
})
