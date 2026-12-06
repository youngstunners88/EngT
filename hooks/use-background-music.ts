"use client"

import { useCallback, useRef, useState, useEffect } from "react"

// The owner's own tracks, served locally from public/audio/music (works offline, no Vercel).
// Loudness-normalised to -16 LUFS, 128 kbps. Originals: EngTet 2-6, lit 1, Hard, Recording Apr5 (AddInstrumental).
const MUSIC_TRACKS = Array.from({ length: 8 }, (_, i) => `/audio/music/track-${i}.mp3`)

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
}

export function useBackgroundMusic(initialVolume = 0.3, { autoPlay = false }: { autoPlay?: boolean } = {}): BackgroundMusicApi {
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
    audio.preload = "auto"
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
  }
}
