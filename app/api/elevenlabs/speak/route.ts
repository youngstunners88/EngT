import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"

/**
 * Optional ElevenLabs TTS proxy. The key never leaves the server; without it the route answers 500 and
 * hooks/use-elevenlabs-voice.ts falls back to browser speech. Inputs are capped so the route can't be used
 * as an open, paid text-to-speech service: short text only, and only voices on the allowlist.
 */
const ELEVENLABS_API_URL = "https://api.elevenlabs.io/v1/text-to-speech"

// Models to try in order. If the primary model is unavailable for the account,
// we fall back to the next one before giving up.
const MODELS = ["eleven_multilingual_v2", "eleven_turbo_v2_5", "eleven_monolingual_v1"]

/** Longest text a game line or word needs. */
const MAX_TEXT = 200
const MAX_BODY_BYTES = 2_000
const DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL"
const VOICE_ID = /^[A-Za-z0-9]{8,40}$/

/** The game's voice plus any listed in ELEVENLABS_VOICE_IDS (comma-separated). A voice id goes into the URL path, so it must match VOICE_ID. */
function allowedVoices(): Set<string> {
  const extra = (process.env.ELEVENLABS_VOICE_IDS ?? "").split(",").map((v) => v.trim())
  return new Set([DEFAULT_VOICE, ...extra].filter((v) => VOICE_ID.test(v)))
}

const RequestSchema = z.object({
  text: z.string().trim().min(1).max(MAX_TEXT),
  voiceId: z.string().regex(VOICE_ID).optional(),
})

async function requestSpeech(apiKey: string, voiceId: string, text: string, modelId: string) {
  // output_format is passed as a query param per the current ElevenLabs API.
  const url = `${ELEVENLABS_API_URL}/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`

  return fetch(url, {
    method: "POST",
    headers: {
      Accept: "audio/mpeg",
      "Content-Type": "application/json",
      "xi-api-key": apiKey,
    },
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: {
        stability: 0.5,
        similarity_boost: 0.75,
        style: 0.3,
        use_speaker_boost: true,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  })
}

export async function POST(request: NextRequest) {
  let raw: unknown
  try {
    const length = Number(request.headers.get("content-length") ?? 0)
    const body = length > MAX_BODY_BYTES ? "" : await request.text()
    if (length > MAX_BODY_BYTES || body.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 })
    }
    raw = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const parsed = RequestSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: `Text is required (at most ${MAX_TEXT} characters)` }, { status: 400 })
  }
  const { text } = parsed.data
  const voiceId = parsed.data.voiceId ?? DEFAULT_VOICE
  if (!allowedVoices().has(voiceId)) {
    return NextResponse.json({ error: "Voice not allowed" }, { status: 400 })
  }

  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "ElevenLabs API key not configured" }, { status: 500 })
  }

  try {
    for (const modelId of MODELS) {
      try {
        const response = await requestSpeech(apiKey, voiceId, text, modelId)

        if (response.ok) {
          const audioBuffer = await response.arrayBuffer()
          return new NextResponse(audioBuffer, {
            headers: {
              "Content-Type": "audio/mpeg",
              "Cache-Control": "public, max-age=86400",
            },
          })
        }

        // HTTP error from ElevenLabs (e.g. invalid model, quota). Log it server-side only and try the next model.
        console.warn(`[tts] ElevenLabs HTTP ${response.status} for model ${modelId}`)

        // Auth / quota errors won't be fixed by switching models — stop early. Upstream detail is not echoed.
        if (response.status === 401 || response.status === 403 || response.status === 429) {
          return NextResponse.json({ error: "ElevenLabs request rejected" }, { status: response.status })
        }
      } catch (networkError) {
        // Network-level failure or timeout. Try the next model.
        console.warn(`[tts] ElevenLabs unreachable for model ${modelId}:`, networkError instanceof Error ? networkError.message : String(networkError))
      }
    }

    return NextResponse.json({ error: "Failed to generate speech" }, { status: 502 })
  } catch (error) {
    console.error("[tts] route error:", error instanceof Error ? error.message : String(error))
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
