"use client"

/**
 * Feedback / input layer: "Say it!" — push-to-talk speech recognition with a fallback chain.
 *
 *   1. Server route /api/speech/check (Groq Whisper → ElevenLabs Scribe if enabled). Audio is recorded with
 *      MediaRecorder (≤ 4 s, ≤ 1 MB), sent once, never stored.
 *   2. The browser's own recogniser (Web Speech API), run alongside the recording for a live caption.
 *   (3. vosk-browser offline is a planned fallback — see claude-pack/docs/build-log.md.)
 *
 * Matching is the pure `matchSpeech` (lib/speech-match.ts). Mic etiquette: the mic is only opened while the
 * player holds the button / Enter; nothing is kept. If permission is denied the game stays fully playable.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { matchSpeech, type SpeechResult } from "@/lib/speech-match"

export type MicPermission = "unknown" | "granted" | "denied" | "unsupported"
export type SpeechStatus = "idle" | "listening" | "checking"

export interface SpeechOutcome extends SpeechResult {
  engine: string
  /** The player spoke up (peak level over the confident threshold). */
  loud: boolean
}

const MAX_MS = 4000
const SERVER_TIMEOUT_MS = 4000
const LOUD_PEAK = 0.45

/* Minimal Web Speech typings (not in lib.dom for every TS version). */
interface SpeechAlt { transcript: string }
interface SpeechRes { isFinal: boolean; length: number; [i: number]: SpeechAlt }
interface SpeechEvt { resultIndex: number; results: { length: number; [i: number]: SpeechRes } }
interface Recognizer {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((e: SpeechEvt) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

function getRecognizerCtor(): (new () => Recognizer) | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export interface SpeechCheckApi {
  status: SpeechStatus
  permission: MicPermission
  /** Live caption while listening (browser recogniser only). */
  caption: string
  last: SpeechOutcome | null
  /** Engines that are configured / alive this session, in chain order. */
  engines: string[]
  /** Mic amplitude 0..1 for the waveform; call every frame. */
  level: () => number
  start: () => Promise<void>
  stop: () => void
  /** Dev / playtest: pretend the recogniser heard `text`. */
  simulate: (text: string) => void
}

export function useSpeechCheck(target: string, onResult: (r: SpeechOutcome) => void): SpeechCheckApi {
  const [status, setStatus] = useState<SpeechStatus>("idle")
  const [permission, setPermission] = useState<MicPermission>("unknown")
  const [caption, setCaption] = useState("")
  const [last, setLast] = useState<SpeechOutcome | null>(null)
  const [serverEngines, setServerEngines] = useState<string[]>([])
  const [browserOk, setBrowserOk] = useState(false)

  const targetRef = useRef(target)
  targetRef.current = target
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const recRef = useRef<Recognizer | null>(null)
  const browserAltsRef = useRef<string[]>([])
  const browserDoneRef = useRef<Promise<void> | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const bufRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const peakRef = useRef(0)
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const listeningRef = useRef(false)

  // Which engines exist: ask the server once; detect the browser recogniser.
  useEffect(() => {
    setBrowserOk(getRecognizerCtor() !== null)
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) setPermission("unsupported")
    fetch("/api/speech/check")
      .then((r) => r.json())
      .then((d: { engines?: string[] }) => setServerEngines(d.engines ?? []))
      .catch(() => setServerEngines([]))
  }, [])

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      void ctxRef.current?.close()
    },
    [],
  )

  const level = useCallback(() => {
    const an = analyserRef.current
    const buf = bufRef.current
    if (!an || !buf || !listeningRef.current) return 0
    an.getByteTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128
      sum += v * v
    }
    const l = Math.min(1, Math.sqrt(sum / buf.length) * 5)
    if (l > peakRef.current) peakRef.current = l
    return l
  }, [])

  const deliver = useCallback((r: SpeechOutcome) => {
    setLast(r)
    setStatus("idle")
    setCaption("")
    onResultRef.current(r)
  }, [])

  const finish = useCallback(async () => {
    const goal = targetRef.current
    const loud = peakRef.current >= LOUD_PEAK
    // 1. Server engines with the recording.
    const blob = chunksRef.current.length ? new Blob(chunksRef.current, { type: chunksRef.current[0].type || "audio/webm" }) : null
    chunksRef.current = []
    if (blob && blob.size > 0 && blob.size <= 1_000_000 && serverEngines.length > 0) {
      try {
        const form = new FormData()
        form.append("audio", blob, "say.webm")
        form.append("target", goal.toLowerCase())
        const ctrl = new AbortController()
        const t = setTimeout(() => ctrl.abort(), SERVER_TIMEOUT_MS + 500)
        const res = await fetch("/api/speech/check", { method: "POST", body: form, signal: ctrl.signal })
        clearTimeout(t)
        const data = (await res.json()) as { ok: boolean; engine?: string; text?: string }
        if (data.ok && typeof data.text === "string") {
          deliver({ ...matchSpeech(goal, data.text), engine: data.engine ?? "server", loud })
          return
        }
        if (res.status === 503) setServerEngines([])
      } catch {
        /* fall through to the browser recogniser */
      }
    }
    // 2. Browser recogniser (it was listening in parallel).
    if (browserDoneRef.current) {
      await Promise.race([browserDoneRef.current, new Promise((r) => setTimeout(r, 1500))])
    }
    const alts = browserAltsRef.current
    if (alts.length > 0) {
      deliver({ ...matchSpeech(goal, alts), engine: "browser", loud })
      return
    }
    deliver({ verdict: "wrong", heard: "", engine: serverEngines.length || browserOk ? "none-heard" : "unavailable", loud })
  }, [serverEngines, browserOk, deliver])

  const stop = useCallback(() => {
    if (!listeningRef.current) return
    listeningRef.current = false
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current)
    setStatus("checking")
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.onstop = () => void finish()
      rec.stop()
    } else void finish()
    try {
      recRef.current?.stop()
    } catch {
      /* already stopped */
    }
  }, [finish])

  const start = useCallback(async () => {
    if (listeningRef.current || status === "checking") return
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermission("unsupported")
      return
    }
    try {
      if (!streamRef.current || streamRef.current.getTracks().every((t) => t.readyState === "ended")) {
        streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      }
      setPermission("granted")
    } catch {
      setPermission("denied")
      return
    }
    const stream = streamRef.current
    listeningRef.current = true
    peakRef.current = 0
    setStatus("listening")
    setCaption("")
    browserAltsRef.current = []

    // Level meter.
    try {
      if (!ctxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        ctxRef.current = new Ctx()
      }
      const ctx = ctxRef.current
      if (ctx.state === "suspended") await ctx.resume()
      const an = ctx.createAnalyser()
      an.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(an)
      analyserRef.current = an
      bufRef.current = new Uint8Array(new ArrayBuffer(an.fftSize))
    } catch {
      analyserRef.current = null
    }

    // Recording for the server engines.
    if (serverEngines.length > 0 && typeof MediaRecorder !== "undefined") {
      try {
        const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : ""
        const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined)
        chunksRef.current = []
        rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data)
        rec.start()
        recorderRef.current = rec
      } catch {
        recorderRef.current = null
      }
    }

    // Browser recogniser in parallel (live caption + fallback).
    const Ctor = getRecognizerCtor()
    if (Ctor) {
      try {
        const r = new Ctor()
        r.lang = "en-GB"
        r.interimResults = true
        r.maxAlternatives = 5
        r.continuous = false
        browserDoneRef.current = new Promise<void>((resolve) => {
          r.onend = () => resolve()
          r.onerror = (e) => {
            if (e.error === "not-allowed") setPermission("denied")
            if (e.error === "network" || e.error === "service-not-allowed") setBrowserOk(false)
            resolve()
          }
        })
        r.onresult = (e) => {
          const alts: string[] = []
          let text = ""
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i]
            text += res[0].transcript
            for (let k = 0; k < res.length; k++) alts.push(res[k].transcript)
          }
          setCaption(text)
          browserAltsRef.current = alts
        }
        r.start()
        recRef.current = r
      } catch {
        recRef.current = null
      }
    } else browserDoneRef.current = null

    stopTimerRef.current = setTimeout(stop, MAX_MS)
  }, [status, serverEngines, stop])

  const simulate = useCallback(
    (text: string) => deliver({ ...matchSpeech(targetRef.current, text), engine: "simulated", loud: text === text.toUpperCase() }),
    [deliver],
  )

  const engines = [...serverEngines, ...(browserOk ? ["browser"] : [])]
  return { status, permission, caption, last, engines, level, start, stop, simulate }
}
