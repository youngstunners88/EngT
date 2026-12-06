"use client"

/**
 * Desktop shell: layout + keyboard only. Everything else lives in hooks/use-game-session.ts.
 * The whole arena fits the window (h-dvh, no page scroll); the board sizes itself to the middle column.
 */
import { useEffect } from "react"
import { GameBoard } from "./game-board"
import { ParticleEffects } from "./particle-effects"
import { EvolvingBackground } from "./evolving-background"
import { CoachInsight } from "./coach-insight"
import { HeatMeter, Legend, NextPiece, Stat, WordPanel } from "./arena-hud"
import { useGameSession } from "@/hooks/use-game-session"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Pause, Play, RotateCcw, Home, SkipForward } from "lucide-react"

interface TetrisGameProps {
  difficulty: "easy" | "medium" | "hard"
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

const LABEL = { easy: "Beginner", medium: "Intermediate", hard: "Advanced" } as const

export function TetrisGame({ difficulty, onBackToMenu, learner }: TetrisGameProps) {
  const g = useGameSession(difficulty, learner, onBackToMenu)
  const { gameState, controls } = g

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (gameState.gameOver) {
        if (e.key === "Enter") g.restart()
        return
      }
      if (e.key === "Escape") {
        e.preventDefault()
        controls.pause()
        return
      }
      if (g.isPaused) return
      if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
        e.preventDefault()
        g.typeLetter(e.key)
        return
      }
      const map: Record<string, () => void> = {
        ArrowLeft: controls.left,
        ArrowRight: controls.right,
        ArrowUp: controls.rotate,
        ArrowDown: controls.soft,
        " ": controls.hard,
      }
      const fn = map[e.key]
      if (fn) {
        e.preventDefault()
        if (e.key === " " && e.repeat) return
        fn()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [gameState.gameOver, g, controls])

  const iconBtn = "h-9 w-9 inline-flex items-center justify-center rounded-lg border transition active:scale-95"
  const on = "bg-white/10 border-white/20 text-white hover:bg-white/20"
  const off = "bg-black/30 border-white/10 text-white/40 hover:text-white/70"

  return (
    <div className="h-dvh w-full overflow-hidden relative flex flex-col p-3 xl:p-4 gap-3">
      <EvolvingBackground />
      <ParticleEffects trigger={g.particleTrigger} onComplete={g.clearParticles} />

      {/* Header */}
      <header className="relative z-10 h-10 shrink-0 flex items-center justify-between">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-orange-300 bg-clip-text text-transparent">
            Letter Tetris
          </h1>
          <span className="text-xs uppercase tracking-widest text-white/50">{LABEL[difficulty]}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button className={`${iconBtn} ${g.audioEnabled ? on : off}`} onClick={g.toggleAudio} title="Sound effects" aria-label="Toggle sound effects">
            {g.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button className={`${iconBtn} ${g.music.isPlaying ? on : off}`} onClick={g.music.toggle} title="Music" aria-label="Toggle music">
            {g.music.isPlaying ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4" />}
          </button>
          {g.music.isPlaying && (
            <button className={`${iconBtn} ${on}`} onClick={g.music.nextTrack} title="Next track" aria-label="Next track">
              <SkipForward className="w-4 h-4" />
            </button>
          )}
          <button className={`${iconBtn} ${g.announcer.enabled ? on : off}`} onClick={g.announcer.toggle} title="Announcer voice" aria-label="Toggle announcer voice">
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="w-px h-6 bg-white/15 mx-1" />
          <button className={`${iconBtn} ${on}`} onClick={controls.pause} title="Pause (Esc)" aria-label="Pause">
            {g.isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button className={`${iconBtn} ${on}`} onClick={g.restart} title="Restart" aria-label="Restart">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button className={`${iconBtn} ${on}`} onClick={g.backToMenu} title="Menu" aria-label="Back to menu">
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Arena */}
      <main className="relative z-10 flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 xl:gap-8">
        <aside className="min-h-0 flex flex-col justify-center gap-4 items-stretch max-w-sm w-full justify-self-end">
          <WordPanel gameState={gameState} typedWord={g.typedWord} onListen={g.sayTargetWord} />
          {learner.summary && (
            <div className="hidden xl:block">
              <CoachInsight summary={learner.summary} briefing={learner.profile?.lastBriefing ?? null} currentTargetWord={gameState.targetWord.word} />
            </div>
          )}
        </aside>

        <section className="min-h-0 h-full aspect-[1/2] max-w-[46vw]">
          <GameBoard gameState={gameState} isPaused={g.isPaused} fx={g.fx} countdown={g.countdown.count} onRestart={g.restart} />
        </section>

        <aside className="min-h-0 flex flex-col justify-center gap-4 max-w-xs w-full">
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4">
            <Stat label="Score" value={gameState.score.toLocaleString()} tone="text-amber-300" big />
            <div className="mt-4 grid grid-cols-3 gap-2">
              <Stat label="Level" value={gameState.level} tone="text-sky-300" />
              <Stat label="Lines" value={gameState.lines} tone="text-emerald-300" />
              <Stat label="Words" value={gameState.wordsCompleted} tone="text-violet-300" />
            </div>
          </div>
          <HeatMeter gameState={gameState} />
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4 flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-widest text-white/45">Next</span>
            <NextPiece piece={gameState.nextPiece} />
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4">
            <Legend />
            <p className="mt-3 text-[11px] text-white/35">← → move · ↑ rotate · ↓ soft · Space slam · Esc pause · A–Z type</p>
          </div>
        </aside>
      </main>
    </div>
  )
}
