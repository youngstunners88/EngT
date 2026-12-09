"use client"

/**
 * Feedback / input layer: "Say it!" — tap or hold to talk, with a fallback chain. First engine that answers wins:
 *
 *   1. Server route /api/speech/check (Groq Whisper → ElevenLabs Scribe if enabled). Skipped in the static (itch) build.
 *   2. On-device recognition (`hooks/on-device-stt.ts`): no audio leaves the device. Loaded lazily, used when there is
 *      no server (itch) or the server fails.
 *   3. The browser's own recogniser (Web Speech API). Runs alongside the recording for a live caption when a server
 *      engine exists; in the static build it is used only if on-device recognition can't load (privacy: it sends audio
 *      to Google / Apple).
 *   4. Type it. Play never waits on any of these.
 *
 * Press handling is the pure machine in lib/talk-gesture.ts (tap = keep listening until end of speech / second tap;
 * hold = stop on release; a release during mic opening is remembered). The mic stream is closed after every attempt,
 * so the mic is only ever open while the player is saying the word. Nothing is stored; matching is `matchSpeech`.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { matchSpeech, type SpeechResult } from "@/lib/speech-match"
import {
  browserFamily, createSilenceGate, initialTalk, micAdvice, micErrorToPermission, talkReduce,
  type MicPermission, type TalkEvent, type TalkMode, type TalkState,
} from "@/lib/talk-gesture"
import { onDeviceStt, type OnDeviceState } from "@/hooks/on-device-stt"
import { IS_STATIC } from "@/lib/static-build"

export type { MicPermission } from "@/lib/talk-gesture"
export type SpeechStatus = "idle" | "opening" | "listening" | "checking"

export interface SpeechOutcome extends SpeechResult {
  engine: string
  /** The player spoke up (peak level over the confident threshold). */
  loud: boolean
  /** How the attempt was made → which press style players use (UX default). */
  mode?: "tap" | "hold"
  /** Browser family (no version) → voice reliability per browser (learning run). */
  browser?: string
}

const HOLD_MAX_MS = 4000
const TAP_MAX_MS = 5000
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

/** Diagnostics for the `?mic` panel. Never holds audio. */
export interface SpeechDiag {
  deviceLabel: string
  errorName: string | null
  browser: string
  framed: boolean
  onDevice: OnDeviceState
  lastEngine: string | null
  lastHeard: string | null
  lastVerdict: string | null
  lastMs: number | null
}

export interface SpeechCheckApi {
  status: SpeechStatus
  /** "tap" = listening until you stop talking; "hold" = until you let go. */
  mode: TalkMode
  permission: MicPermission
  /** One clear line about the mic when something is wrong (denied, no device, unsupported…), else null. */
  advice: string | null
  /** Live caption while listening (browser recogniser only). */
  caption: string
  last: SpeechOutcome | null
  /** Engines that are configured / alive this session, in chain order. */
  engines: string[]
  /** Mic amplitude 0..1 for the waveform; call every frame. */
  level: () => number
  /** Pointer / key down on the mic. */
  press: () => void
  /** Pointer / key up (or leave / cancel). */
  release: () => void
  /** Ask for the mic now (tutorial / briefing), so the first in-game press is never the permission prompt. */
  prime: () => Promise<MicPermission>
  /** Dev / playtest: pretend the recogniser heard `text`. */
  simulate: (text: string) => void
  diag: SpeechDiag
}

/**
 * Ask for the microphone before play (briefing screen, tutorial), so the first in-game press is never the browser's
 * permission prompt. Opens the mic for an instant and closes it; nothing is recorded. Also starts the on-device
 * model download where it will be needed (no server engines).
 */
export async function primeMicrophone(): Promise<MicPermission> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return "unsupported"
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true })
    s.getTracks().forEach((t) => t.stop())
    if (IS_STATIC || localOnly()) void onDeviceStt.load()
    return "granted"
  } catch (e) {
    return micErrorToPermission((e as { name?: string })?.name)
  }
}

/** `?mic=local` (playtests): skip the server engines, to exercise the on-device chain the itch build uses. */
function localOnly(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mic") === "local"
}

export function useSpeechCheck(target: string, onResult: (r: SpeechOutcome) => void): SpeechCheckApi {
  const [talk, setTalk] = useState<TalkState>(initialTalk)
  const talkRef = useRef<TalkState>(initialTalk)
  const [permission, setPermission] = useState<MicPermission>("unknown")
  const permRef = useRef<MicPermission>("unknown")
  const [caption, setCaption] = useState("")
  const [last, setLast] = useState<SpeechOutcome | null>(null)
  const [serverEngines, setServerEngines] = useState<string[]>([])
  const serverRef = useRef<string[]>([])
  const [browserOk, setBrowserOk] = useState(false)
  const browserOkRef = useRef(false)
  const [onDevice, setOnDevice] = useState<OnDeviceState>(onDeviceStt.state)
  const [diagExtra, setDiagExtra] = useState({ deviceLabel: "", errorName: null as string | null, lastMs: null as number | null })
  const [env, setEnv] = useState({ ua: "", framed: false })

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
  const capTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const gateTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const listeningRef = useRef(false)
  const startedAtRef = useRef(0)
  const mountedRef = useRef(true)

  const setPerm = useCallback((p: MicPermission) => {
    permRef.current = p
    setPermission(p)
  }, [])

  // Which engines exist: ask the server once (not in the static build); detect the browser recogniser; read the
  // current mic permission without prompting.
  useEffect(() => {
    mountedRef.current = true
    const ok = getRecognizerCtor() !== null
    browserOkRef.current = ok
    setBrowserOk(ok)
    setEnv({ ua: navigator.userAgent, framed: window.self !== window.top })
    if (!navigator.mediaDevices?.getUserMedia) setPerm("unsupported")
    else {
      navigator.permissions
        ?.query({ name: "microphone" as PermissionName })
        .then((st) => {
          const map = () => setPerm(st.state === "granted" ? "granted" : st.state === "denied" ? "denied" : "unknown")
          map()
          st.onchange = map
        })
        .catch(() => undefined)
    }
    if (!IS_STATIC && !localOnly()) {
      fetch("/api/speech/check")
        .then((r) => r.json())
        .then((d: { engines?: string[] }) => {
          serverRef.current = d.engines ?? []
          setServerEngines(serverRef.current)
        })
        .catch(() => undefined)
    }
    const off = onDeviceStt.subscribe(setOnDevice)
    return () => {
      mountedRef.current = false
      off()
      closeStream()
      void ctxRef.current?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** On-device recognition is wanted when there's no server engine (itch) — load it once the mic is allowed. */
  const wantOnDevice = useCallback(() => serverRef.current.length === 0 && onDeviceStt.supported(), [])
  useEffect(() => {
    if (permission === "granted" && wantOnDevice() && onDevice.status === "idle") void onDeviceStt.load()
  }, [permission, onDevice.status, wantOnDevice, serverEngines])

  function closeStream() {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }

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

  const dispatch = useCallback((e: TalkEvent) => {
    const r = talkReduce(talkRef.current, e)
    talkRef.current = r.state
    setTalk(r.state)
    return r.effect
  }, [])

  const deliver = useCallback(
    (r: SpeechOutcome) => {
      if (!mountedRef.current) return
      r = { ...r, browser: browserFamily(navigator.userAgent) }
      setLast(r)
      setCaption("")
      setDiagExtra((d) => ({ ...d, lastMs: Math.round(performance.now() - startedAtRef.current) }))
      dispatch({ type: "done" })
      onResultRef.current(r)
    },
    [dispatch],
  )

  const finish = useCallback(async () => {
    const goal = targetRef.current
    const loud = peakRef.current >= LOUD_PEAK
    const mode = talkRef.current.mode ?? "tap"
    const blob = chunksRef.current.length ? new Blob(chunksRef.current, { type: chunksRef.current[0].type || "audio/webm" }) : null
    chunksRef.current = []
    closeStream()
    const hasAudio = !!blob && blob.size > 0

    // 1. Server engines with the recording.
    if (hasAudio && blob.size <= 1_000_000 && serverRef.current.length > 0) {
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
          deliver({ ...matchSpeech(goal, data.text), engine: data.engine ?? "server", loud, mode })
          return
        }
        if (res.status === 503) {
          serverRef.current = []
          setServerEngines([])
        }
      } catch {
        /* fall through */
      }
    }
    // 2. On-device recognition.
    if (hasAudio && onDeviceStt.state.status === "ready") {
      try {
        const alts = await onDeviceStt.transcribe(blob, goal)
        if (alts && alts.length > 0 && alts.some((a) => a.trim())) {
          deliver({ ...matchSpeech(goal, alts), engine: onDeviceStt.engineId, loud, mode })
          return
        }
      } catch {
        /* fall through */
      }
    }
    // 3. Browser recogniser (it was listening in parallel).
    if (browserDoneRef.current) await Promise.race([browserDoneRef.current, new Promise((r) => setTimeout(r, 1500))])
    const alts = browserAltsRef.current
    if (alts.length > 0) {
      deliver({ ...matchSpeech(goal, alts), engine: "browser", loud, mode })
      return
    }
    const loading = onDeviceStt.state.status === "loading"
    const anyEngine = serverRef.current.length > 0 || onDeviceStt.state.status === "ready" || browserOkRef.current
    deliver({ verdict: "wrong", heard: "", engine: loading ? "loading" : anyEngine ? "none-heard" : "unavailable", loud, mode })
  }, [deliver])

  const stopListening = useCallback(() => {
    if (!listeningRef.current) {
      void finish()
      return
    }
    listeningRef.current = false
    if (capTimerRef.current) clearTimeout(capTimerRef.current)
    if (gateTimerRef.current) clearInterval(gateTimerRef.current)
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

  /** Browser recogniser runs in parallel only where it is allowed (see header). */
  const useBrowserNow = useCallback(() => {
    if (!browserOkRef.current) return false
    if (serverRef.current.length > 0) return true
    const od = onDeviceStt.state.status
    return !onDeviceStt.supported() || od === "failed"
  }, [])

  const beginListening = useCallback(
    (stream: MediaStream) => {
      listeningRef.current = true
      peakRef.current = 0
      startedAtRef.current = performance.now()
      setCaption("")
      browserAltsRef.current = []

      // Level meter.
      try {
        if (!ctxRef.current) {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          ctxRef.current = new Ctx()
        }
        const ctx = ctxRef.current
        if (ctx.state === "suspended") void ctx.resume()
        const an = ctx.createAnalyser()
        an.fftSize = 512
        ctx.createMediaStreamSource(stream).connect(an)
        analyserRef.current = an
        bufRef.current = new Uint8Array(new ArrayBuffer(an.fftSize))
      } catch {
        analyserRef.current = null
      }

      // Recording for the server / on-device engines.
      recorderRef.current = null
      chunksRef.current = []
      if (typeof MediaRecorder !== "undefined" && (serverRef.current.length > 0 || onDeviceStt.supported())) {
        try {
          const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : ""
          const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined)
          rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data)
          rec.start()
          recorderRef.current = rec
        } catch {
          recorderRef.current = null
        }
      }

      // Browser recogniser in parallel (live caption + fallback).
      browserDoneRef.current = null
      recRef.current = null
      const Ctor = useBrowserNow() ? getRecognizerCtor() : null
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
              if (e.error === "not-allowed") setPerm("denied")
              if (e.error === "network" || e.error === "service-not-allowed") {
                browserOkRef.current = false
                setBrowserOk(false)
              }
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
      }

      // Tap mode ends itself on end of speech; both modes have a time cap.
      const gate = createSilenceGate()
      gateTimerRef.current = setInterval(() => {
        const l = level()
        const s = talkRef.current
        if (s.mode === "tap" && !s.pressed && gate.feed(l, performance.now()) === "ended") {
          if (dispatch({ type: "end" }) === "stop") stopListening()
        } else if (s.mode !== "tap") gate.feed(l, performance.now())
      }, 50)
      capTimerRef.current = setTimeout(() => {
        if (dispatch({ type: "end" }) === "stop") stopListening()
      }, talkRef.current.mode === "hold" ? HOLD_MAX_MS : TAP_MAX_MS)
    },
    [dispatch, level, setPerm, stopListening, useBrowserNow],
  )

  const openSeqRef = useRef(0)
  const openMic = useCallback(async () => {
    const seq = ++openSeqRef.current
    if (!navigator.mediaDevices?.getUserMedia) {
      setPerm("unsupported")
      dispatch({ type: "open-failed" })
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      if (seq !== openSeqRef.current) return // a newer attempt owns the state now
      const name = (e as { name?: string })?.name
      setDiagExtra((d) => ({ ...d, errorName: name ?? "Error" }))
      setPerm(micErrorToPermission(name))
      dispatch({ type: "open-failed" })
      return
    }
    if (!mountedRef.current || seq !== openSeqRef.current) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    streamRef.current = stream
    setPerm("granted")
    setDiagExtra((d) => ({ ...d, errorName: null, deviceLabel: stream.getAudioTracks()[0]?.label ?? "" }))
    beginListening(stream)
    if (dispatch({ type: "opened" }) === "stop") stopListening()
  }, [beginListening, dispatch, setPerm, stopListening])

  const press = useCallback(() => {
    const p = permRef.current
    if (p === "unsupported") return
    const effect = dispatch({ type: "press", now: performance.now(), granted: p === "granted" })
    if (effect === "open") void openMic()
    else if (effect === "stop") stopListening()
  }, [dispatch, openMic, stopListening])

  const release = useCallback(() => {
    const effect = dispatch({ type: "release", now: performance.now() })
    if (effect === "stop") stopListening()
  }, [dispatch, stopListening])

  const prime = useCallback(async (): Promise<MicPermission> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPerm("unsupported")
      return "unsupported"
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      setDiagExtra((d) => ({ ...d, errorName: null, deviceLabel: s.getAudioTracks()[0]?.label ?? "" }))
      s.getTracks().forEach((t) => t.stop())
      setPerm("granted")
      if (wantOnDevice()) void onDeviceStt.load()
      return "granted"
    } catch (e) {
      const name = (e as { name?: string })?.name
      const p = micErrorToPermission(name)
      setDiagExtra((d) => ({ ...d, errorName: name ?? "Error" }))
      setPerm(p)
      return p
    }
  }, [setPerm, wantOnDevice])

  const simulate = useCallback(
    (text: string) => deliver({ ...matchSpeech(targetRef.current, text), engine: "simulated", loud: text === text.toUpperCase() }),
    [deliver],
  )

  // Voice is unavailable when the mic API is missing, or when no engine can ever answer.
  const noEngine = env.ua !== "" && serverEngines.length === 0 && !onDeviceStt.supported() && !browserOk
  const effectivePerm: MicPermission = noEngine ? "unsupported" : permission
  const engines = [
    ...serverEngines,
    ...(onDevice.status === "ready" ? [onDeviceStt.engineId] : []),
    ...(browserOk && (serverEngines.length > 0 || !onDeviceStt.supported() || onDevice.status === "failed") ? ["browser"] : []),
  ]

  return {
    status: talk.phase,
    mode: talk.mode,
    permission: effectivePerm,
    advice: env.ua ? micAdvice(effectivePerm, env.ua, env.framed) : null,
    caption,
    last,
    engines,
    level,
    press,
    release,
    prime,
    simulate,
    diag: {
      deviceLabel: diagExtra.deviceLabel,
      errorName: diagExtra.errorName,
      browser: env.ua ? browserFamily(env.ua) : "",
      framed: env.framed,
      onDevice,
      lastEngine: last?.engine ?? null,
      lastHeard: last?.heard ?? null,
      lastVerdict: last?.verdict ?? null,
      lastMs: diagExtra.lastMs,
    },
  }
}
