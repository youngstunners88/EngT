import { describe, expect, it } from "vitest"
import { customId, parseWordList, toCustomWord, validateWords } from "./word-list"

describe("teacher word lists", () => {
  it("parses a typical OCR'd spelling list", () => {
    const ocr = "Spelling words - Week 3\n1. fish\n2) Ocean,  garden\n• th1nk\nbrrr\n\nthe  quickly"
    expect(parseWordList(ocr)).toEqual(["fish", "ocean", "garden", "th", "nk", "brrr", "quickly"])
  })
  it("never invents a definition", () => {
    const lex = (w: string) => (w === "quickly" ? "At a fast speed" : null)
    const out = validateWords(["fish", "quickly", "zorbly", "brrr"], lex)
    expect(out.map((c) => c.status)).toEqual(["game", "lexicon", "needs-definition", "rejected"])
    expect(toCustomWord(out[2], 1)).toBeNull()
    expect(toCustomWord(out[2], 1, "A made-up word our class uses")).toMatchObject({ source: "teacher", id: customId("zorbly") })
    expect(toCustomWord(out[0], 1)?.id).toBe("7")
  })
})
