import { type NextRequest, NextResponse } from "next/server"

/**
 * Speech-to-text for "Say it!". Server boundary: keys never leave this file; audio is never stored or logged.
 *
 *   GET  → which server engines are configured: { engines: ["groq", "elevenlabs"?] }
 *   POST multipart { audio: Blob ≤ 1 MB, target: a–z word } → { ok: true, engine, text } | { ok: false, engine, reason }
 *
 * Chain: Groq Whisper (whisper-large-v3-turbo, prompted with the target word) → ElevenLabs Scribe, but only when
 * ELEVENLABS_STT=1 (it spends credits). Each call has a 4 s timeout. The client matches the text itself
 * (lib/speech-match.ts) and falls back to the browser's own recogniser when this route says no.
 */
export const runtime = "nodejs"

const MAX_BYTES = 1_000_000
const TIMEOUT_MS = 4000
const GROQ_MODEL = process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo"

/** Engines a previous call found blocked (e.g. the model is disabled for the Groq project). Re-checked every 10 min. */
const blockedUntil = new Map<string, number>()
const isBlocked = (engine: string) => (blockedUntil.get(engine) ?? 0) > Date.now()
const block = (engine: string) => blockedUntil.set(engine, Date.now() + 10 * 60_000)

function configured(): string[] {
  const list: string[] = []
  if (process.env.GROQ_API_KEY && !isBlocked("groq")) list.push("groq")
  if (process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_STT === "1" && !isBlocked("elevenlabs")) list.push("elevenlabs")
  return list
}

export async function GET() {
  return NextResponse.json({ engines: configured() })
}

async function withTimeout(url: string, init: RequestInit) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(t)
  }
}

async function groq(audio: Blob, target: string): Promise<string> {
  const form = new FormData()
  form.append("file", audio, "say.webm")
  form.append("model", GROQ_MODEL)
  form.append("language", "en")
  form.append("response_format", "json")
  form.append("temperature", "0")
  // Context helps Whisper pick the intended spelling of a single, isolated word.
  form.append("prompt", `A learner says one English word, or spells it letter by letter: ${target}.`)
  const res = await withTimeout("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
  })
  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
    block("groq")
    throw new Error(`groq ${res.status}`)
  }
  if (!res.ok) throw new Error(`groq ${res.status}`)
  const data = (await res.json()) as { text?: string }
  return (data.text ?? "").trim()
}

async function elevenlabs(audio: Blob): Promise<string> {
  const form = new FormData()
  form.append("file", audio, "say.webm")
  form.append("model_id", "scribe_v1")
  form.append("language_code", "en")
  const res = await withTimeout("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "" },
    body: form,
  })
  if (res.status === 401 || res.status === 403) {
    block("elevenlabs")
    throw new Error(`elevenlabs ${res.status}`)
  }
  if (!res.ok) throw new Error(`elevenlabs ${res.status}`)
  const data = (await res.json()) as { text?: string }
  return (data.text ?? "").trim()
}

/** Read the body with a hard byte cap (a chunked upload has no content-length to check up front). */
async function readCapped(request: NextRequest, cap: number): Promise<Uint8Array | null> {
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > cap) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) {
    out.set(p, off)
    off += p.byteLength
  }
  return out
}

export async function POST(request: NextRequest) {
  const cap = MAX_BYTES + 16_000 // audio + multipart overhead
  const len = Number(request.headers.get("content-length") ?? 0)
  if (len > cap) return NextResponse.json({ ok: false, reason: "too-large" }, { status: 413 })
  const body = await readCapped(request, cap)
  if (!body) return NextResponse.json({ ok: false, reason: "too-large" }, { status: 413 })

  let audio: Blob | null = null
  let target = ""
  try {
    const form = await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData()
    const a = form.get("audio")
    audio = a instanceof Blob ? a : null
    target = String(form.get("target") ?? "").toLowerCase()
  } catch {
    return NextResponse.json({ ok: false, reason: "bad-request" }, { status: 400 })
  }
  if (!audio || audio.size === 0 || audio.size > MAX_BYTES) return NextResponse.json({ ok: false, reason: "bad-audio" }, { status: 400 })
  if (!/^[a-z]{1,24}$/.test(target)) return NextResponse.json({ ok: false, reason: "bad-target" }, { status: 400 })

  for (const engine of configured()) {
    try {
      const text = engine === "groq" ? await groq(audio, target) : await elevenlabs(audio)
      return NextResponse.json({ ok: true, engine, text })
    } catch (e) {
      // Expected when a model isn't enabled yet. Never log the audio or the key.
      console.warn(`[speech] ${engine} unavailable: ${(e as Error).message}`)
    }
  }
  return NextResponse.json({ ok: false, reason: "no-engine" }, { status: 503 })
}
