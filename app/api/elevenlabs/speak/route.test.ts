import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"
import { POST as speak } from "./route"

// Input checks for the TTS proxy. No network: fetch is stubbed so a call can never leave the machine, and the
// ElevenLabs variables are removed so each test sets exactly what it needs.

const KEYS = ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_IDS"] as const
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {}
const fetchSpy = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "audio/mpeg" } }))

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k]
    delete process.env[k]
  }
  fetchSpy.mockClear()
  vi.stubGlobal("fetch", fetchSpy)
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const call = (body: string) =>
  speak(new Request("http://x/api/elevenlabs/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body }) as unknown as NextRequest)
const upstreamUrl = (i = 0) => String((fetchSpy.mock.calls[i] as unknown[])[0])

describe("POST /api/elevenlabs/speak", () => {
  it("validates input before anything else", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    expect((await call("{oops")).status).toBe(400)
    expect((await call(JSON.stringify({}))).status).toBe(400)
    expect((await call(JSON.stringify({ text: "   " }))).status).toBe(400)
    expect((await call(JSON.stringify({ text: "a".repeat(201) }))).status).toBe(400)
    // A voice id goes into the upstream URL path: anything but a plain id is refused.
    expect((await call(JSON.stringify({ text: "hi", voiceId: "../../user" }))).status).toBe(400)
    expect((await call(JSON.stringify({ text: "hi", voiceId: "EXAVITQu4vr4xnSDxMaL?x=1" }))).status).toBe(400)
    // A well-formed id that is not on the allowlist is refused too.
    expect((await call(JSON.stringify({ text: "hi", voiceId: "AAAAAAAAAAAAAAAAAAAA" }))).status).toBe(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("refuses an oversized body", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    const res = await call(JSON.stringify({ text: "hi", pad: "x".repeat(3000) }))
    expect(res.status).toBe(413)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("answers 500 without a key, so the client falls back to browser speech", async () => {
    expect((await call(JSON.stringify({ text: "hello" }))).status).toBe(500)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("speaks with the game's voice when a key is set", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    const res = await call(JSON.stringify({ text: "hello", voiceId: "EXAVITQu4vr4xnSDxMaL" }))
    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toBe("audio/mpeg")
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(upstreamUrl()).toBe("https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=mp3_44100_128")
  })

  it("accepts extra voices listed in ELEVENLABS_VOICE_IDS", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    process.env.ELEVENLABS_VOICE_IDS = " BBBBBBBBBBBBBBBBBBBB , not/a/voice"
    expect((await call(JSON.stringify({ text: "hi", voiceId: "BBBBBBBBBBBBBBBBBBBB" }))).status).toBe(200)
    expect(upstreamUrl()).toContain("/text-to-speech/BBBBBBBBBBBBBBBBBBBB?")
    // A malformed entry in the list is ignored, not trusted.
    expect((await call(JSON.stringify({ text: "hi", voiceId: "not/a/voice" }))).status).toBe(400)
  })

  it("never echoes upstream error details", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    fetchSpy.mockImplementationOnce(async () => new Response("account secret detail", { status: 401 }))
    const res = await call(JSON.stringify({ text: "hello" }))
    expect(res.status).toBe(401)
    expect(await res.text()).not.toContain("secret")
  })

  it("answers 502 without detail when every model fails", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key"
    fetchSpy.mockImplementation(async () => new Response("upstream detail", { status: 500 }))
    const res = await call(JSON.stringify({ text: "hello" }))
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain("upstream detail")
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })
})
