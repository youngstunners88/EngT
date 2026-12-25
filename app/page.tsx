"use client"

import { useState, useEffect } from "react"
import { TetrisGame } from "@/components/tetris-game"
import { MobileTetrisGame } from "@/components/mobile-tetris-game"
import { MainMenu } from "@/components/main-menu"
import { MenuMusic } from "@/components/menu-music"
import { LearnerBriefing } from "@/components/learner-briefing"
import { useLearner } from "@/hooks/use-learner"
import { freshBriefing } from "@/lib/mastery"
import { buildBriefingRequest } from "@/lib/coach-request"
import type { Difficulty } from "@/types/learner"

/**
 * Screen router: menu -> briefing -> game.
 *
 * The learner profile is owned here (one useLearner instance) so the briefing
 * and the game read and write the same state. Screens stay presentational;
 * learning logic lives in hooks/ and lib/.
 */
type Screen = "menu" | "briefing" | "game"

export default function Home() {
  const [screen, setScreen] = useState<Screen>("menu")
  const [difficulty, setDifficulty] = useState<Difficulty>("easy")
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

  const chooseDifficulty = (selected: Difficulty) => {
    setDifficulty(selected)
    setScreen("briefing")
  }

  const backToMenu = () => setScreen("menu")
  const startGame = () => setScreen("game")

  return (
    <main className="min-h-screen">
      {screen !== "game" && <MenuMusic />}
      {screen === "menu" && <MainMenu onStartGame={chooseDifficulty} />}

      {screen === "briefing" &&
        (learner.isLoaded && learner.summary ? (
          <LearnerBriefing
            difficulty={difficulty}
            summary={learner.summary}
            request={buildBriefingRequest(difficulty, learner.summary, learner.profile!)}
            cachedBriefing={learner.profile ? freshBriefing(learner.profile) : null}
            onBack={backToMenu}
            onStart={startGame}
            onBriefingReady={(b) => {
              void learner.setBriefing(b)
              void learner.recordBriefing(b)
            }}
          />
        ) : (
          <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white/60">Loading your progress…</div>
        ))}

      {screen === "game" &&
        (isMobile ? (
          <MobileTetrisGame difficulty={difficulty} onBackToMenu={backToMenu} learner={learner} />
        ) : (
          <TetrisGame difficulty={difficulty} onBackToMenu={backToMenu} learner={learner} />
        ))}
    </main>
  )
}
