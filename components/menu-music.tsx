"use client"

/**
 * "Soft 3.1" on the menu, briefing and Progress screens. Browsers block audio until the player interacts, so it starts
 * on the first tap / key press (or right away if the browser allows). A hidden tab stays silent. Renders nothing.
 */
import { useEffect } from "react"
import { MUSIC, useBackgroundMusic } from "@/hooks/use-background-music"

export function MenuMusic() {
  const music = useBackgroundMusic(0.25, { autoPlay: true, playlist: [MUSIC.menu] })
  const { play, pause, isPlaying } = music
  useEffect(() => {
    if (isPlaying) return
    const start = () => {
      if (document.visibilityState === "visible") play()
    }
    window.addEventListener("pointerdown", start, { once: true })
    window.addEventListener("keydown", start, { once: true })
    return () => {
      window.removeEventListener("pointerdown", start)
      window.removeEventListener("keydown", start)
    }
  }, [isPlaying, play])
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && pause()
    document.addEventListener("visibilitychange", onHide)
    return () => document.removeEventListener("visibilitychange", onHide)
  }, [pause])
  return null
}
