"use client"

import { useCallback, useRef, useState, useEffect } from "react"
import { asset } from "@/lib/static-build"

/**
 * The owner's own tracks, served from public/audio/music (works offline, no server), loudness-normalised to about
 * −16 LUFS, 128 kbps, tags stripped. Which track plays where is data (owner-tunable), not code:
 *   0–5   EngTet 2–6, lit 1 · 6 "Hard" (Fever) · 7 Recording Apr5 (boss floors)
 *   8     "Soft 3.1"  — menu, briefing and Progress (calm, inviting)
 *   9     "ZULU"      — the main play rotation
 *   10    "Breathe"   — relief moments: after a Gloom Surge / lost Courage, and during sound drills
 * (Suno songs 8–10: made on the owner's paid plan, confirmed 2026-12-09 — LICENCES.md.)
 */
export const MUSIC = {
  /** The play rotation, in order. */
  playlist: [0, 1, 2, 3, 4, 5, 6, 7, 9],
  fever: 6,
  boss: 7,
  calm: 10,
  menu: 8,
} as const
const trackUrl = (i: number) => asset(`/audio/music/track-${i}.mp3`)
const MODE_TRACK = { fever: MUSIC.fever, boss: MUSIC.boss, calm: MUSIC.calm } as const
export type MusicMode = "normal" | keyof typeof MODE_TRACK

export interface BackgroundMusicApi {
  isPlaying: boolean
  currentTrack: number
  volume: number
  play: () => void
  pause: () => void
  toggle: () => void
  nextTrack: () => void
  setVolume: (volume: number) => void
  /** Duck under the announcer. */
  setDucked: (ducked: boolean) => void
  /** Danger: the track speeds up and pitches up (tension). */
  setTense: (tense: boolean) => void
  /** Fever / boss: switch to that moment's track; "normal" resumes the playlist where it left off. */
  setMode: (mode: MusicMode) => void
}

export function useBackgroundMusic(
  initialVolume = 0.3,
  { autoPlay = false, playlist = MUSIC.playlist as readonly number[] }: { autoPlay?: boolean; playlist?: readonly number[] } = {},
): BackgroundMusicApi {
  const MUSIC_TRACKS = useRef(playlist.map(trackUrl)).current
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTrack, setCurrentTrack] = useState(0)
  const [volume, setVolumeState] = useState(initialVolume)
  const currentTrackRef = useRef(0)
  const isPlayingRef = useRef(false)
  const [ducked, setDucked] = useState(false)
  const [tense, setTense] = useState(false)

  // Keep refs in sync
  useEffect(() => { currentTrackRef.current = currentTrack }, [currentTrack])
  useEffect(() => { isPlayingRef.current = isPlaying }, [isPlaying])

  // Initialize audio element
  useEffect(() => {
    if (typeof window === "undefined") return

    const audio = new Audio()
    audio.loop = false
    audio.volume = initialVolume
    // Stream, don't preload: the itch download stays small and the first track starts sooner.
    audio.preload = "none"
    audioRef.current = audio
    audio.src = MUSIC_TRACKS[0]

    const handleEnded = () => {
      const nextIndex = (currentTrackRef.current + 1) % MUSIC_TRACKS.length
      setCurrentTrack(nextIndex)
      audio.src = MUSIC_TRACKS[nextIndex]
      if (isPlayingRef.current) {
        audio.play().catch(console.warn)
      }
    }

    audio.addEventListener("ended", handleEnded)

    return () => {
      audio.removeEventListener("ended", handleEnded)
      audio.pause()
      audio.src = ""
    }
  }, [])

  // Update audio source when track changes
  useEffect(() => {
    if (!audioRef.current) return
    audioRef.current.src = MUSIC_TRACKS[currentTrack]
    if (isPlaying) {
      audioRef.current.play().catch(console.warn)
    }
  }, [currentTrack])

  // Volume, ducked under the voice.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume * (ducked ? 0.35 : 1)))
    }
  }, [volume, ducked])

  // Tension: faster and higher while the stack is in danger.
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    ;(a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false
    a.playbackRate = tense ? 1.08 : 1
  }, [tense, currentTrack])

  // Mode switch: remember the playlist position, play the moment's track, come back afterwards.
  const [mode, setMode] = useState<MusicMode>("normal")
  const resumeRef = useRef<{ src: string; time: number } | null>(null)
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    if (mode === "normal") {
      const r = resumeRef.current
      if (!r) return
      resumeRef.current = null
      a.src = r.src
      a.currentTime = r.time
    } else {
      if (!resumeRef.current) resumeRef.current = { src: a.src, time: a.currentTime }
      a.src = trackUrl(MODE_TRACK[mode])
    }
    ;(a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false
    a.playbackRate = mode === "fever" ? 1.08 : mode === "calm" ? 1 : tense ? 1.08 : 1
    if (isPlayingRef.current) a.play().catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const play = useCallback(() => {
    if (!audioRef.current) return
    
    audioRef.current.play()
      .then(() => setIsPlaying(true))
      .catch((error) => {
        console.warn("Could not play audio:", error)
        // Browser may require user interaction first
      })
  }, [])

  // Start with the game: the click that began the session counts as the user gesture browsers need.
  useEffect(() => {
    if (!autoPlay) return
    const t = setTimeout(() => {
      // Never start music in a tab nobody can see (background tab, hidden preview pane).
      if (document.visibilityState === "hidden") return
      audioRef.current?.play().then(() => setIsPlaying(true)).catch((e) => console.warn("Music autoplay blocked:", e?.name))
    }, 150)
    return () => clearTimeout(t)
  }, [autoPlay])

  const pause = useCallback(() => {
    if (!audioRef.current) return
    audioRef.current.pause()
    setIsPlaying(false)
  }, [])

  const toggle = useCallback(() => {
    if (isPlaying) {
      pause()
    } else {
      play()
    }
  }, [isPlaying, play, pause])

  const nextTrack = useCallback(() => {
    const nextIndex = (currentTrack + 1) % MUSIC_TRACKS.length
    setCurrentTrack(nextIndex)
  }, [currentTrack])

  const setVolume = useCallback((newVolume: number) => {
    const clampedVolume = Math.max(0, Math.min(1, newVolume))
    setVolumeState(clampedVolume)
  }, [])

  return {
    isPlaying,
    currentTrack,
    volume,
    play,
    pause,
    toggle,
    nextTrack,
    setVolume,
    setDucked,
    setTense,
    setMode,
  }
}
