import { describe, expect, it } from "vitest"
import { matchSpeech, levenshtein, soundCode, spelledLetters, normalise } from "./speech-match"

describe("speech-match", () => {
  it("accepts the exact word, any case, with punctuation or in a short phrase", () => {
    expect(matchSpeech("fish", "Fish!").verdict).toBe("correct")
    expect(matchSpeech("fish", "it's a fish").verdict).toBe("correct")
    expect(matchSpeech("beautiful", "BEAUTIFUL.").verdict).toBe("correct")
  })
  it("calls near misses close", () => {
    expect(matchSpeech("fish", "fesh").verdict).toBe("close")
    expect(matchSpeech("cat", "kat").verdict).toBe("close")
    expect(matchSpeech("knowledge", "nolledge").verdict).toBe("close")
    expect(matchSpeech("beautiful", "beautifull").verdict).toBe("close")
    expect(matchSpeech("phone", "fone").verdict).toBe("close")
  })
  it("detects the word spelled out", () => {
    expect(matchSpeech("fish", "f i s h").verdict).toBe("spelled")
    expect(matchSpeech("fish", "eff eye ess aitch").verdict).toBe("spelled")
    expect(matchSpeech("cat", "see ay tee").verdict).toBe("spelled")
    expect(matchSpeech("wisdom", "double you i s d o m").verdict).toBe("spelled")
    expect(spelledLetters("f i x")).toBe("fix")
    expect(spelledLetters("hello there")).toBeNull()
  })
  it("rejects noise and other words", () => {
    expect(matchSpeech("fish", "").verdict).toBe("wrong")
    expect(matchSpeech("fish", "   ").verdict).toBe("wrong")
    expect(matchSpeech("fish", "elephant").verdict).toBe("wrong")
    expect(matchSpeech("ocean", "um").verdict).toBe("wrong")
  })
  it("takes the best of several alternatives and keeps what was heard", () => {
    const r = matchSpeech("moon", ["noon", "moon"])
    expect(r).toEqual({ verdict: "correct", heard: "moon" })
    expect(matchSpeech("fish", "fesh").heard).toBe("fesh")
  })
  it("helpers", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3)
    expect(soundCode("fish")).toBe(soundCode("fesh"))
    expect(soundCode("cat")).toBe(soundCode("kat"))
    expect(normalise("Double-U  é!")).toBe("doubleyou e")
  })
})
