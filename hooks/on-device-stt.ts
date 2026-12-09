"use client"

/**
 * On-device speech recognition for "Say it!" — no audio ever leaves the device. Used where there is no server
 * (the itch.io build) or when the server engines fail. A commodity module (Layer 1): it sits behind this small
 * interface, so a better engine later is a one-file swap. Chosen 2026-12-09 from a measured comparison (build log):
 *
 *   Vosk (vosk-browser 0.0.8, Apache-2.0; model vosk-model-small-en-us-0.15, Apache-2.0, 41 MB, from alphacephei.com)
 *   with a per-word grammar `[target, "[unk]"]` decides correct / not; a free-vocabulary pass gives the "I heard …" text.
 *
 * The model is a one-time download from the game's own files (`public/models/`, fetched by
 * `npm run speech-model`), cached by the browser. Loading starts only after the player has allowed the mic.
 */
import { asset } from "@/lib/static-build"

export type OnDeviceStatus = "idle" | "loading" | "ready" | "failed" | "unsupported"
export interface OnDeviceState {
  status: OnDeviceStatus
  /** ms the load took (diagnostics). */
  loadMs?: number
  error?: string
}

export const VOSK_MODEL_FILE = "models/vosk-model-small-en-us-0.15.tar.gz"
const RESULT_TIMEOUT_MS = 4000

/* The parts of vosk-browser we use (its own typings pull DOM EventTarget generics we don't need). */
interface VoskRecognizer {
  on(event: "result" | "partialresult" | "error", listener: (m: { result?: { text?: string }; error?: string }) => void): void
  acceptWaveformFloat(buffer: Float32Array, sampleRate: number): void
  retrieveFinalResult(): void
  remove(): void
}
interface VoskModel {
  KaldiRecognizer: new (sampleRate: number, grammar?: string) => VoskRecognizer
  terminate(): void
}

type Listener = (s: OnDeviceState) => void

class OnDeviceStt {
  readonly engineId = "on-device"
  state: OnDeviceState = { status: "idle" }
  private model: VoskModel | null = null
  private loading: Promise<void> | null = null
  private listeners = new Set<Listener>()

  supported(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof WebAssembly !== "undefined" &&
      typeof Worker !== "undefined" &&
      typeof OfflineAudioContext !== "undefined" &&
      // Can be switched off for a session (?mic panel) or a build.
      process.env.NEXT_PUBLIC_ON_DEVICE_STT !== "0"
    )
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.state)
    return () => this.listeners.delete(fn)
  }

  private set(s: OnDeviceState) {
    this.state = s
    this.listeners.forEach((l) => l(s))
  }

  /** Start the one-time model load (idempotent). Resolves when ready or failed. */
  load(): Promise<void> {
    if (!this.supported()) {
      if (this.state.status !== "unsupported") this.set({ status: "unsupported" })
      return Promise.resolve()
    }
    if (this.loading) return this.loading
    const t0 = performance.now()
    this.set({ status: "loading" })
    this.loading = (async () => {
      try {
        const vosk = (await import("vosk-browser")) as unknown as { createModel: (url: string, logLevel?: number) => Promise<VoskModel> }
        this.model = await vosk.createModel(asset(VOSK_MODEL_FILE), -1)
        this.set({ status: "ready", loadMs: Math.round(performance.now() - t0) })
      } catch (e) {
        this.set({ status: "failed", error: (e as Error)?.message?.slice(0, 120) ?? "load failed" })
      }
    })()
    return this.loading
  }

  /** Recognise a short clip. Returns transcript alternatives (best first), or null when nothing was heard. */
  async transcribe(clip: Blob, target: string): Promise<string[] | null> {
    const model = this.model
    if (!model) return null
    const pcm = await toPcm16k(clip)
    if (!pcm || pcm.length < 1600) return null
    const goal = target.toLowerCase().replace(/[^a-z]/g, "")
    // 1. The fast, precise pass: a grammar of just the target (~250 ms; 86/90 heard, 0/90 false accepts in the eval).
    const graded = goal ? (await run(model, pcm, JSON.stringify([goal, "[unk]"]))).replace(/\[unk\]/g, "").trim() : ""
    if (graded.split(/\s+/).includes(goal)) return [graded]
    // 2. Not the target: a free-vocabulary pass (~1 s) says what was heard, for "I heard …" coaching and the
    //    sound-confusion model.
    const free = await run(model, pcm, undefined)
    return free ? [free] : null
  }
}

function run(model: VoskModel, pcm: Float32Array, grammar: string | undefined): Promise<string> {
  return new Promise((resolve) => {
    let rec: VoskRecognizer
    try {
      rec = grammar ? new model.KaldiRecognizer(16000, grammar) : new model.KaldiRecognizer(16000)
    } catch {
      resolve("")
      return
    }
    const parts: string[] = []
    const t = setTimeout(() => done(), RESULT_TIMEOUT_MS)
    let finished = false
    function done() {
      if (finished) return
      finished = true
      clearTimeout(t)
      try {
        rec.remove()
      } catch {
        /* gone */
      }
      resolve(parts.join(" ").trim())
    }
    rec.on("result", (m) => {
      if (m.result?.text) parts.push(m.result.text)
      // retrieveFinalResult's answer is the last "result": give the worker one tick for any earlier ones.
      setTimeout(done, 0)
    })
    rec.on("error", () => done())
    rec.acceptWaveformFloat(pcm, 16000)
    rec.retrieveFinalResult()
  })
}

/** Decode a recorded clip (webm/opus, mp4/aac…) and resample to 16 kHz mono, in the browser. */
async function toPcm16k(clip: Blob): Promise<Float32Array | null> {
  try {
    const buf = await clip.arrayBuffer()
    const ctx = new OfflineAudioContext(1, 16000, 16000)
    const audio = await ctx.decodeAudioData(buf)
    if (audio.sampleRate === 16000 && audio.numberOfChannels === 1) return audio.getChannelData(0)
    const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000)
    const src = off.createBufferSource()
    src.buffer = audio
    src.connect(off.destination)
    src.start()
    const out = await off.startRendering()
    return out.getChannelData(0)
  } catch {
    return null
  }
}

/** One per page: the model is shared by the game and the review round. */
export const onDeviceStt = new OnDeviceStt()
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __engtStt: OnDeviceStt }).__engtStt = onDeviceStt
