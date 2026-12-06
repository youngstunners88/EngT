import { describe, expect, it } from "vitest"
import { alignPhonemes, analyseAttempt, describePattern, letterToSound, toPhonemes } from "./phonetics"
import { PRONUNCIATIONS } from "@/data/phonemes"
import { WORD_LISTS } from "@/data/words"
import { DRILL_PAIRS, DRILL_WORDS } from "@/data/drills"

describe("phonetics", () => {
  it("has a pronunciation for every game word and drill word", () => {
    const words = [...Object.values(WORD_LISTS).flat(), ...DRILL_WORDS].map((w) => w.word)
    expect(words.filter((w) => !PRONUNCIATIONS[w])).toEqual([])
  })
  it("drill ids are unique and >= 1000", () => {
    const ids = DRILL_WORDS.map((w) => Number(w.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(1000)
  })
  it("every drill pair really differs by its pattern", () => {
    for (const p of DRILL_PAIRS) expect(analyseAttempt(p.target.word, p.foil.word).patterns, `${p.target.word}/${p.foil.word}`).toContain(p.pattern)
  })
  it("letter-to-sound handles the contrasts drills target", () => {
    expect(letterToSound("vine")).toEqual(["V", "AY", "N"])
    expect(letterToSound("fesh")).toEqual(["F", "EH", "SH"])
    expect(letterToSound("sheep")).toEqual(["SH", "IY", "P"])
    expect(letterToSound("knot")).toEqual(["N", "AA", "T"])
  })
  it("fish heard as fesh is short i → short e", () => {
    expect(analyseAttempt("fish", "fesh").patterns).toEqual(["IH>EH"])
  })
  it("think heard as sink is TH → S", () => {
    expect(analyseAttempt("think", "sink").patterns).toEqual(["TH>S"])
  })
  it("picks the closest word in a phrase and flags noise", () => {
    expect(analyseAttempt("think", "I said sink").patterns).toEqual(["TH>S"])
    expect(analyseAttempt("beautiful", "dog").noise).toBe(true)
  })
  it("final consonant drop and an added vowel", () => {
    expect(analyseAttempt("friend", "fren").patterns).toEqual(["D>∅"])
    expect(alignPhonemes(toPhonemes("dog"), [...toPhonemes("dog"), "AH"]).at(-1)).toMatchObject({ op: "ins" })
    expect(analyseAttempt("cat", "catu").patterns).toEqual(["∅>AH"])
  })
  it("describes patterns in plain words", () => {
    expect(describePattern("TH>S")).toBe("th (think) sounding like s")
    expect(describePattern("D>∅")).toBe("dropping the d sound")
  })
})
