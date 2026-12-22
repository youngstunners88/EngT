"use client"

/**
 * Feedback layer: the cast's voices. Plays pre-rendered clips from public/audio (scripts/render-voice.mjs):
 * character lines by id, each vocabulary word (normal and slow), and Lumen's letter names for the spell-out.
 * No network, no API key, works offline.
 *
 * One voice at a time for lines (priority + interrupt). Letters of a spell-out overlap a little on purpose.
 * Every clip is routed through one WebAudio AnalyserNode so the on-screen cast can lip-flap to the real
 * amplitude (`level()`), and `speaker` says which character is talking.
 */
import { asset } from "@/lib/static-build"
import { useCallback, useEffect, useRef, useState } from "react"
import announcer from "@/data/announcer.json"

export interface AnnouncerLine {
  id: string
  character: string
  text: string
}

/** Cast keys used on screen. "word" = a vocabulary word (spoken by Lumen). */
export type CastKey = "announcer" | "quake" | "snare" | "gem" | "light" | "stack" | "word"

const LINES = new Map<string, AnnouncerLine>((announcer.lines as AnnouncerLine[]).map((l) => [l.id, l]))
const CHARACTERS = announcer.characters as Record<string, { name: string }>

export function lineById(id: string): AnnouncerLine | undefined {
  return LINES.get(id)
}
export function speakerName(character: string): string {
  return CHARACTERS[character]?.name ?? "The Announcer"
}
/** Ids that start with a prefix and end in a number, e.g. "snare-" → snare-1..3. */
export function linesWithPrefix(prefix: string): AnnouncerLine[] {
  return [...LINES.values()].filter((l) => l.id.startsWith(prefix) && /-\d+$/.test(l.id))
}
export function pickLine(prefix: string): string {
  const list = linesWithPrefix(prefix)
  return list[Math.floor(Math.random() * list.length)]?.id ?? prefix
}

/**
 * Hero voices (ElevenLabs, pre-rendered by `npm run voice:el`) win when public/audio/voice-el/manifest.json lists
 * the clip; anything missing falls back to the offline Piper clips. Loaded once per page.
 */
type ElManifest = { lines: Record<string, string>; letters: Record<string, string>; words: Record<string, string>; slow: Record<string, string> }
let EL: ElManifest | null = null
let elLoading: Promise<void> | null = null
function loadElManifest() {
  if (elLoading || typeof window === "undefined") return elLoading
  elLoading = fetch(asset("/audio/voice-el/manifest.json"))
    .then((r) => (r.ok ? r.json() : null))
    .then((m: ElManifest | null) => void (EL = m))
    .catch(() => undefined)
  return elLoading
}

const lineUrl = (id: string) => asset(EL?.lines[id] ?? `/audio/voice/${id}.mp3`)
/**
 * Words without a rendered clip (a teacher's imported list, a word added before `npm run voice` ran) fall back to the
 * browser's own speech, so the spell-out never goes silent. Ids → text, registered by whoever introduces the word.
 */
const WORD_TEXT = new Map<string, string>()
export function registerWordText(id: string, text: string) {
  WORD_TEXT.set(id, text)
}
/**
 * Say a word the game has no clip for (a bonus word) with an ON-DEVICE browser voice only. Some browsers' default voices
 * are online services; for children we'd rather stay silent than send even the word's text away.
 */
export function speakWordText(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return
  const local = window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith("en"))
  if (!local) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = local.lang
  u.voice = local
  u.rate = 0.9
  window.speechSynthesis.speak(u)
}
function speakFallback(text: string, slow: boolean, done: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return done()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = "en-GB"
  const local = window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith("en"))
  if (local) u.voice = local
  u.rate = slow ? 0.6 : 0.9
  u.onend = u.onerror = () => done()
  window.speechSynthesis.speak(u)
}

const wordUrl = (wordId: string, slow = false) => asset((slow ? EL?.slow[wordId] : EL?.words[wordId]) ?? `/audio/words/${wordId}${slow ? "-slow" : ""}.mp3`)
const letterUrl = (letter: string) => asset(EL?.letters[letter.toLowerCase()] ?? `/audio/letters/${letter.toLowerCase()}.mp3`)

interface ClipSpec {
  url: string
  character: CastKey
}

export interface AnnouncerApi {
  enabled: boolean
  toggle: () => void
  /** Play a line, optionally followed by a word clip. Priority 0..10. */
  say: (lineId: string, opts?: { priority?: number; thenWordId?: string; /** A clip to play after the line (a bonus word). */ thenUrl?: string; slowWord?: boolean }) => void
  /** Pronounce a vocabulary word. */
  sayWord: (wordId: string, priority?: number, slow?: boolean) => void
  /** Play a clip by URL in the word voice (bonus words, lib/bonus-voice.ts). */
  sayClip: (url: string, priority?: number) => void
  /** One letter name in Lumen's voice (overlaps; never interrupts a line). */
  sayLetter: (letter: string) => void
  /** Silence everything (e.g. before the player speaks). */
  hush: () => void
  speaking: boolean
  /** Which cast member is talking right now (null when silent). */
  speaker: CastKey | null
  /** Current voice amplitude 0..1, for lip-flap. Cheap; call every frame. */
  level: () => number
}

export function useAnnouncer(onSpeakingChange?: (speaking: boolean) => void): AnnouncerApi {
  const [enabled, setEnabled] = useState(true)
  const [speaking, setSpeaking] = useState(false)
  const [speaker, setSpeaker] = useState<CastKey | null>(null)
  const cacheRef = useRef(new Map<string, HTMLAudioElement>())
  const currentRef = useRef<{ el: HTMLAudioElement; priority: number } | null>(null)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const onChangeRef = useRef(onSpeakingChange)
  onChangeRef.current = onSpeakingChange

  // ── WebAudio routing for lip-flap ──
  const ctxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const routedRef = useRef(new WeakSet<HTMLAudioElement>())
  const bufRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const letterBusyRef = useRef(0)

  const route = useCallback((el: HTMLAudioElement) => {
    if (routedRef.current.has(el)) return
    try {
      if (!ctxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const ctx = new Ctx()
        const an = ctx.createAnalyser()
        an.fftSize = 512
        an.connect(ctx.destination)
        ctxRef.current = ctx
        analyserRef.current = an
        bufRef.current = new Uint8Array(new ArrayBuffer(an.fftSize))
      }
      const ctx = ctxRef.current
      if (ctx.state === "suspended") void ctx.resume()
      ctx.createMediaElementSource(el).connect(analyserRef.current!)
      routedRef.current.add(el)
    } catch {
      /* routing is optional: the clip still plays directly */
    }
  }, [])

  const level = useCallback(() => {
    const an = analyserRef.current
    const buf = bufRef.current
    if (!an || !buf) return 0
    an.getByteTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128
      sum += v * v
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 4)
  }, [])

  const clip = useCallback((url: string) => {
    let el = cacheRef.current.get(url)
    if (!el) {
      el = new Audio(url)
      el.preload = "auto"
      el.crossOrigin = "anonymous"
      cacheRef.current.set(url, el)
    }
    return el
  }, [])

  // Warm the cache with every line and letter so the first callout isn't late (after the hero-voice manifest).
  useEffect(() => {
    void Promise.resolve(loadElManifest()).then(() => {
      for (const id of LINES.keys()) clip(lineUrl(id))
      for (const l of "abcdefghijklmnopqrstuvwxyz") clip(letterUrl(l))
    })
  }, [clip])

  const setTalking = useCallback((v: boolean, who: CastKey | null = null) => {
    setSpeaking(v)
    setSpeaker(v ? who : null)
    onChangeRef.current?.(v)
  }, [])

  const playChain = useCallback(
    (specs: ClipSpec[], priority: number) => {
      if (!enabledRef.current || specs.length === 0) return
      const cur = currentRef.current
      if (cur && !cur.el.paused && !cur.el.ended && cur.priority > priority) return
      if (cur) {
        cur.el.onended = null
        cur.el.pause()
      }
      const playAt = (i: number) => {
        const el = clip(specs[i].url)
        route(el)
        el.currentTime = 0
        currentRef.current = { el, priority }
        setTalking(true, specs[i].character)
        el.onended = () => {
          if (i + 1 < specs.length) playAt(i + 1)
          else {
            currentRef.current = null
            setTalking(false)
          }
        }
        let handled = false
        const failed = () => {
          if (handled || currentRef.current?.el !== el) return
          handled = true
          const wordId = specs[i].url.match(/\/audio\/words\/([^/-]+)(-slow)?\.mp3$/)
          const text = wordId ? WORD_TEXT.get(wordId[1]) : undefined
          const finish = () => {
            if (i + 1 < specs.length) playAt(i + 1)
            else {
              currentRef.current = null
              setTalking(false)
            }
          }
          if (text) speakFallback(text, !!wordId?.[2], finish)
          else {
            currentRef.current = null
            setTalking(false)
          }
        }
        el.onerror = failed
        el.play().catch(failed)
      }
      playAt(0)
    },
    [clip, route, setTalking],
  )

  const say = useCallback<AnnouncerApi["say"]>(
    (lineId, opts = {}) => {
      const line = LINES.get(lineId)
      if (!line) return
      const specs: ClipSpec[] = [{ url: lineUrl(lineId), character: line.character as CastKey }]
      if (opts.thenWordId) specs.push({ url: wordUrl(opts.thenWordId, opts.slowWord), character: "light" })
      else if (opts.thenUrl) specs.push({ url: opts.thenUrl, character: "light" })
      playChain(specs, opts.priority ?? 5)
    },
    [playChain],
  )

  const sayWord = useCallback<AnnouncerApi["sayWord"]>(
    (wordId, priority = 4, slow = false) => playChain([{ url: wordUrl(wordId, slow), character: "light" }], priority),
    [playChain],
  )

  const sayClip = useCallback<AnnouncerApi["sayClip"]>((url, priority = 4) => playChain([{ url, character: "light" }], priority), [playChain])

  const sayLetter = useCallback((letter: string) => {
    if (!enabledRef.current || !/^[a-z]$/i.test(letter)) return
    // Letters can repeat ("moon"): clone so two Os can overlap.
    const el = clip(letterUrl(letter)).cloneNode(true) as HTMLAudioElement
    route(el)
    letterBusyRef.current++
    setTalking(true, "light")
    const done = () => {
      letterBusyRef.current--
      if (letterBusyRef.current <= 0 && !currentRef.current) setTalking(false)
    }
    el.onended = done
    el.play().catch(done)
  }, [clip, route, setTalking])

  const hush = useCallback(() => {
    if (currentRef.current) {
      currentRef.current.el.onended = null
      currentRef.current.el.pause()
      currentRef.current = null
    }
    setTalking(false)
  }, [setTalking])

  const toggle = useCallback(() => {
    setEnabled((e) => {
      if (e) hush()
      return !e
    })
  }, [hush])

  return { enabled, toggle, say, sayWord, sayClip, sayLetter, hush, speaking, speaker, level }
}
