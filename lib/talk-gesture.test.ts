import { describe, expect, it } from "vitest"
import { browserFamily, createSilenceGate, initialTalk, micAdvice, micErrorToPermission, talkReduce, type TalkEvent, type TalkState } from "./talk-gesture"

function run(events: TalkEvent[], from: TalkState = initialTalk) {
  let s = from
  const effects: string[] = []
  for (const e of events) {
    const r = talkReduce(s, e)
    s = r.state
    if (r.effect) effects.push(r.effect)
  }
  return { s, effects }
}

describe("talk gesture: tap and hold", () => {
  it("a quick click released BEFORE the mic opens keeps listening (the original bug)", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "release", now: 90 },
      { type: "opened" },
    ])
    expect(effects).toEqual(["open"])
    expect(s.phase).toBe("listening")
    expect(s.mode).toBe("tap")
  })

  it("a tap keeps listening until a second tap, which stops it", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "opened" },
      { type: "release", now: 120 },
      { type: "press", now: 1500, granted: true },
    ])
    expect(effects).toEqual(["open", "stop"])
    expect(s.phase).toBe("checking")
    // the second tap's release and the check finishing leave everything idle
    const end = run([{ type: "release", now: 1600 }, { type: "done" }], s)
    expect(end.s).toEqual(initialTalk)
  })

  it("a tap stops on end of speech", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "opened" },
      { type: "release", now: 100 },
      { type: "end" },
    ])
    expect(effects).toEqual(["open", "stop"])
    expect(s.phase).toBe("checking")
  })

  it("a hold stops on release", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "opened" },
      { type: "release", now: 1200 },
    ])
    expect(effects).toEqual(["open", "stop"])
    expect(s.mode).toBe("hold")
  })

  it("a hold released while the mic is still opening is remembered, then stops as soon as it opens", () => {
    const opening = run([
      { type: "press", now: 0, granted: true },
      { type: "release", now: 400 },
    ])
    expect(opening.s.stopWanted).toBe(true)
    expect(opening.effects).toEqual(["open"])
    const { s, effects } = run([{ type: "opened" }], opening.s)
    expect(effects).toEqual(["stop"])
    expect(s.phase).toBe("checking")
  })

  it("when the permission prompt interrupts the press, it always counts as a tap", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: false },
      { type: "release", now: 3000 }, // the player clicked Allow on the prompt, then let go
      { type: "opened" },
    ])
    expect(effects).toEqual(["open"])
    expect(s.phase).toBe("listening")
    expect(s.mode).toBe("tap")
  })

  it("an ignored permission prompt never locks the button: a later press starts a fresh attempt", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: false },
      { type: "release", now: 100 },
      { type: "press", now: 2000, granted: false }, // still opening: ignored
      { type: "press", now: 7000, granted: false }, // stale: retry
    ])
    expect(effects).toEqual(["open", "open"])
    expect(s.phase).toBe("opening")
    expect(s.pressAt).toBe(7000)
  })

  it("the mic failing to open resets cleanly", () => {
    const { s } = run([{ type: "press", now: 0, granted: false }, { type: "open-failed" }])
    expect(s).toEqual(initialTalk)
  })

  it("presses while checking are ignored; pointerleave after a tap is harmless", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "opened" },
      { type: "release", now: 100 },
      { type: "release", now: 150 }, // pointerleave after pointerup
      { type: "end" },
      { type: "press", now: 900, granted: true },
    ])
    expect(effects).toEqual(["open", "stop"])
    expect(s.phase).toBe("checking")
  })

  it("a hold that hits the time cap ignores the late release", () => {
    const { s, effects } = run([
      { type: "press", now: 0, granted: true },
      { type: "opened" },
      { type: "end" },
      { type: "release", now: 5000 },
      { type: "done" },
    ])
    expect(effects).toEqual(["open", "stop"])
    expect(s).toEqual(initialTalk)
  })
})

describe("silence gate", () => {
  it("ends ~700 ms after speech stops, never before any speech", () => {
    const g = createSilenceGate()
    let t = 0
    for (; t < 1000; t += 50) expect(g.feed(0.01, t)).toBe("waiting")
    for (; t < 1400; t += 50) g.feed(0.4, t)
    expect(g.heardSpeech).toBe(true)
    let out = ""
    for (; t < 3000 && out !== "ended"; t += 50) out = g.feed(0.02, t)
    expect(out).toBe("ended")
    expect(t).toBeGreaterThanOrEqual(1400 + 700)
    expect(t).toBeLessThanOrEqual(1400 + 800)
  })

  it("a click / pop shorter than minSpeechMs is not speech", () => {
    const g = createSilenceGate()
    g.feed(0.9, 0)
    g.feed(0.01, 50)
    for (let t = 100; t < 2000; t += 50) expect(g.feed(0.01, t)).toBe("waiting")
  })
})

describe("mic states", () => {
  it("maps getUserMedia errors", () => {
    expect(micErrorToPermission("NotAllowedError")).toBe("denied")
    expect(micErrorToPermission("NotFoundError")).toBe("nodevice")
    expect(micErrorToPermission("NotReadableError")).toBe("busy")
  })
  it("gives browser-specific and framed advice", () => {
    const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"
    expect(micAdvice("denied", chrome, false)).toMatch(/🔒/)
    expect(micAdvice("denied", chrome, true)).toMatch(/own window/)
    expect(micAdvice("unsupported", chrome, false)).toMatch(/Type the word/)
    expect(micAdvice("granted", chrome, false)).toBeNull()
  })
  it("names browser families without versions", () => {
    expect(browserFamily("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Claude/6.2 Chrome/156 Safari/537.36")).toBe("app-webview")
    expect(browserFamily("Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0")).toBe("firefox")
    expect(browserFamily("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Version/17.0 Mobile/15E148 Safari/604.1")).toBe("safari-ios")
  })
})
