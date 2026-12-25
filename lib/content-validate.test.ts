import { describe, expect, it } from "vitest"
import { nextId, validateCandidate } from "./content-validate"

const lex = (w: string) => ({ thumb: { d: "The short thick first digit of the hand", f: 2 }, theatre: { d: "A building for plays", f: 4 }, sock: { d: "A garment for the foot", f: 1 } } as Record<string, { d: string; f: number }>)[w] ?? null

describe("generated content gate", () => {
  it("fails closed without a lexicon", () => {
    expect(validateCandidate("thumb", "TH>S", null, new Set())).toEqual({ ok: false, reason: "no licensed lexicon installed" })
  })
  it("uses the lexicon's definition and tier, never the model's", () => {
    expect(validateCandidate("Thumb", "TH>S", lex, new Set())).toEqual({ ok: true, definition: "The short thick first digit of the hand", tier: "easy" })
    expect(validateCandidate("theatre", "TH>S", lex, new Set())).toMatchObject({ ok: true, tier: "hard" })
  })
  it("rejects invented, unsuitable, duplicate or off-target words", () => {
    expect(validateCandidate("thingamajiggy", "TH>S", lex, new Set())).toMatchObject({ ok: false })
    expect(validateCandidate("thrabble", "TH>S", lex, new Set())).toEqual({ ok: false, reason: "not in the lexicon" })
    expect(validateCandidate("sock", "TH>S", lex, new Set())).toEqual({ ok: false, reason: "doesn't contain the TH sound" })
    expect(validateCandidate("thumb", "TH>S", lex, new Set(["thumb"]))).toEqual({ ok: false, reason: "already in the game" })
    expect(validateCandidate("blood", "B>P", lex, new Set())).toEqual({ ok: false, reason: "not suitable for children" })
  })
  it("ids start at 1100 and never reuse", () => {
    expect(nextId([])).toBe("1100")
    expect(nextId(["7", "1000", "1103"])).toBe("1104")
  })
})
