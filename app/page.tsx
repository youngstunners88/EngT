"use client"

import { useState, useEffect } from "react"
import { TetrisGame } from "@/components/tetris-game"
import { MobileTetrisGame } from "@/components/mobile-tetris-game"
import { MainMenu } from "@/components/main-menu"
import { LearnerBriefing } from "@/components/learner-briefing"
import { WordCollection } from "@/components/word-collection"
import { useLearner } from "@/hooks/use-learner"
import { freshBriefing } from "@/lib/mastery"
import type { Difficulty, SessionMode } from "@/types/learner"

/**
 * Screen router: menu → briefing → game, plus menu → review game and menu → word collection.
 *
 * The learner profile is owned here (one useLearner instance) so every screen reads and writes the same state.
 * Screens stay presentational; learning logic lives in hooks/ and lib/.
 */
type Screen = "menu" | "briefing" | "game" | "collection"

export default function Home() {
  const [screen, setScreen] = useState<Screen>("menu")
  const [difficulty, setDifficulty] = useState<Difficulty>("easy")
  const [mode, setMode] = useState<SessionMode>("standard")
  const [isMobile, setIsMobile] = useState(false)
  const learner = useLearner()

  useEffect(() => {
    const checkMobile = () => {
      const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
      const isSmallScreen = window.innerWidth <= 768
      setIsMobile(isMobileDevice || isSmallScreen)
    }

    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  // Every screen starts at the top (the menu and collection scroll on small phones; the game never does).
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  const chooseDifficulty = (selected: Difficulty) => {
    setDifficulty(selected)
    setMode("standard")
    setScreen("briefing")
  }

  /** Review runs skip the briefing: the menu already said what is coming back. */
  const startReview = () => {
    setMode("review")
    setScreen("game")
  }

  const backToMenu = () => setScreen("menu")
  const startGame = () => setScreen("game")

  return (
    <main className="min-h-dvh">
      {screen === "menu" && (
        <MainMenu summary={learner.summary} onStartGame={chooseDifficulty} onReview={startReview} onCollection={() => setScreen("collection")} />
      )}

      {screen === "collection" && <WordCollection profile={learner.profile} onBack={backToMenu} />}

      {screen === "briefing" &&
        (learner.isLoaded && learner.summary ? (
          <LearnerBriefing
            difficulty={difficulty}
            summary={learner.summary}
            cachedBriefing={learner.profile ? freshBriefing(learner.profile) : null}
            onBack={backToMenu}
            onStart={startGame}
            onBriefingReady={(b) => void learner.setBriefing(b)}
          />
        ) : (
          <div className="min-h-dvh flex items-center justify-center bg-slate-950 text-white/60">Loading your progress…</div>
        ))}

      {screen === "game" &&
        (isMobile ? (
          <MobileTetrisGame difficulty={difficulty} mode={mode} onBackToMenu={backToMenu} learner={learner} />
        ) : (
          <TetrisGame difficulty={difficulty} mode={mode} onBackToMenu={backToMenu} learner={learner} />
        ))}
    </main>
  )
}
