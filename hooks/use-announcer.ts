"use client"

/**
 * Feedback layer: the game's voice. Plays pre-rendered clips from public/audio (see scripts/render-voice.mjs):
 * announcer / character lines by id, and each vocabulary word by word id. No network, no API key, works offline.
 *
 * One voice at a time. A line with higher priority interrupts a lower one; a lower one is dropped while
 * something more important is talking. `onSpeakingChange` lets the music duck under the voice.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import announcer from "@/data/announcer.json"

export interface AnnouncerLine {
  id: string
  character: string
  text: string
}

const LINES = new Map<string, AnnouncerLine>((announcer.lines as AnnouncerLine[]).map((l) => [l.id, l]))
const CHARACTERS = announcer.characters as Record<string, { name: string }>

export function lineById(id: string): AnnouncerLine | undefined {
  return LINES.get(id)
}
export function speakerName(character: string): string {
  return CHARACTERS[character]?.name ?? "The Announcer"
}
/** Numbered variants of a line, e.g. "snare-" → snare-1..3 (not snare-streak-1: the rest must be digits). */
export function linesWithPrefix(prefix: string): AnnouncerLine[] {
  return [...LINES.values()].filter((l) => l.id.startsWith(prefix) && /^\d+$/.test(l.id.slice(prefix.length)))
}

const lineUrl = (id: string) => `/audio/voice/${id}.mp3`
const wordUrl = (wordId: string) => `/audio/words/${wordId}.mp3`

export interface AnnouncerApi {
  enabled: boolean
  toggle: () => void
  /** Play a line, optionally followed by a word clip. Priority 0..10. */
  say: (lineId: string, opts?: { priority?: number; thenWordId?: string }) => void
  /** Pronounce a vocabulary word. */
  sayWord: (wordId: string, priority?: number) => void
  speaking: boolean
}

export function useAnnouncer(
  onSpeakingChange?: (speaking: boolean) => void,
  { initialEnabled = true, preload = true }: { initialEnabled?: boolean; preload?: boolean } = {},
): AnnouncerApi {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [speaking, setSpeaking] = useState(false)
  const cacheRef = useRef(new Map<string, HTMLAudioElement>())
  const currentRef = useRef<{ el: HTMLAudioElement; priority: number } | null>(null)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const onChangeRef = useRef(onSpeakingChange)
  onChangeRef.current = onSpeakingChange

  const clip = useCallback((url: string) => {
    let el = cacheRef.current.get(url)
    if (!el) {
      el = new Audio(url)
      el.preload = "auto"
      cacheRef.current.set(url, el)
    }
    return el
  }, [])

  // Warm the cache with every line so the first callout isn't late.
  useEffect(() => {
    if (preload) for (const id of LINES.keys()) clip(lineUrl(id))
  }, [clip, preload])

  const setTalking = useCallback((v: boolean) => {
    setSpeaking(v)
    onChangeRef.current?.(v)
  }, [])

  const playChain = useCallback(
    (urls: string[], priority: number) => {
      if (!enabledRef.current || urls.length === 0) return
      const cur = currentRef.current
      if (cur && !cur.el.paused && !cur.el.ended && cur.priority > priority) return
      if (cur) {
        cur.el.onended = null
        cur.el.pause()
      }
      const playAt = (i: number) => {
        const el = clip(urls[i])
        el.currentTime = 0
        currentRef.current = { el, priority }
        el.onended = () => {
          if (i + 1 < urls.length) playAt(i + 1)
          else {
            currentRef.current = null
            setTalking(false)
          }
        }
        el.play().catch(() => {
          currentRef.current = null
          setTalking(false)
        })
      }
      setTalking(true)
      playAt(0)
    },
    [clip, setTalking],
  )

  const say = useCallback<AnnouncerApi["say"]>(
    (lineId, opts = {}) => {
      if (!LINES.has(lineId)) return
      const urls = [lineUrl(lineId)]
      if (opts.thenWordId) urls.push(wordUrl(opts.thenWordId))
      playChain(urls, opts.priority ?? 5)
    },
    [playChain],
  )

  const sayWord = useCallback<AnnouncerApi["sayWord"]>((wordId, priority = 4) => playChain([wordUrl(wordId)], priority), [playChain])

  const toggle = useCallback(() => {
    setEnabled((e) => {
      if (e && currentRef.current) {
        currentRef.current.el.pause()
        currentRef.current = null
        setTalking(false)
      }
      return !e
    })
  }, [setTalking])

  return { enabled, toggle, say, sayWord, speaking }
}
