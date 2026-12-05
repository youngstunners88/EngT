"use client"

/**
 * Mobile shell: layout + touch only. Everything else lives in hooks/use-game-session.ts.
 * Fits one screen (h-dvh, no scrolling): header · word bar (tap to type) · stats strip · board · touch pad.
 */
import { useCallback, useEffect, useRef } from "react"
import { GameBoard } from "./game-board"
import { TouchPad } from "./touch-pad"
import { ParticleEffects } from "./particle-effects"
import { EvolvingBackground } from "./evolving-background"
import { HeatMeter, NextPiece, WordPanel } from "./arena-hud"
import { useGameSession } from "@/hooks/use-game-session"
import { useTouchControls } from "@/hooks/use-touch-controls"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Home } from "lucide-react"

interface MobileTetrisGameProps {
  difficulty: "easy" | "medium" | "hard"
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

export function MobileTetrisGame({ difficulty, onBackToMenu, learner }: MobileTetrisGameProps) {
  const g = useGameSession(difficulty, learner, onBackToMenu)
  const { gameState, controls } = g
  const inputRef = useRef<HTMLInputElement>(null)

  const touch = useTouchControls({
    onMoveLeft: controls.left,
    onMoveRight: controls.right,
    onRotate: controls.rotate,
    onSoftDrop: controls.soft,
    onHardDrop: controls.hard,
  })

  // Physical keyboards on tablets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target === inputRef.current) return
      if (gameState.gameOver && e.key === "Enter") g.restart()
      else if (e.key.length === 1) g.typeLetter(e.key)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [g, gameState.gameOver])

  const onSoftKeyboard = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value
      e.target.value = ""
      for (const ch of v) g.typeLetter(ch)
    },
    [g],
  )

  const icon = "h-8 w-8 inline-flex items-center justify-center rounded-lg border active:scale-95"
  const on = "bg-white/10 border-white/20 text-white"
  const off = "bg-black/30 border-white/10 text-white/40"

  return (
    <div className="h-dvh w-full overflow-hidden relative flex flex-col px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] gap-2">
      <EvolvingBackground />
      <ParticleEffects trigger={g.particleTrigger} onComplete={g.clearParticles} />

      <header className="relative z-10 h-8 shrink-0 flex items-center justify-between">
        <h1 className="text-lg font-black bg-gradient-to-r from-amber-200 to-orange-300 bg-clip-text text-transparent">Letter Tetris</h1>
        <div className="flex gap-1.5">
          <button className={`${icon} ${g.audioEnabled ? on : off}`} onClick={g.toggleAudio} aria-label="Toggle sound effects">
            {g.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.music.isPlaying ? on : off}`} onClick={g.music.toggle} aria-label="Toggle music">
            {g.music.isPlaying ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.announcer.enabled ? on : off}`} onClick={g.announcer.toggle} aria-label="Toggle announcer voice">
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${on}`} onClick={g.backToMenu} aria-label="Back to menu">
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Word bar: tap anywhere on it to open the keyboard */}
      <label className="relative z-10 shrink-0 block cursor-text">
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label={`Type the word ${gameState.targetWord.word}`}
          onChange={onSoftKeyboard}
          className="absolute inset-0 w-full h-full opacity-0"
        />
        <WordPanel gameState={gameState} typedWord={g.typedWord} onListen={g.sayTargetWord} compact />
      </label>

      <div className="relative z-10 shrink-0 flex items-center gap-2">
        <div className="text-center px-2">
          <div className="font-black tabular-nums text-amber-300 text-lg leading-none">{gameState.score.toLocaleString()}</div>
          <div className="text-[8px] uppercase tracking-widest text-white/45">Lvl {gameState.level}</div>
        </div>
        <div className="flex-1">
          <HeatMeter gameState={gameState} compact />
        </div>
        <div className="px-1">
          <NextPiece piece={gameState.nextPiece} size={11} />
        </div>
      </div>

      <div className="relative z-10 flex-1 min-h-0">
        <GameBoard
          gameState={gameState}
          isPaused={g.isPaused}
          fx={g.fx}
          countdown={g.countdown.count}
          onRestart={g.restart}
          touch={{ onTouchStart: touch.handleTouchStart, onTouchMove: touch.handleTouchMove, onTouchEnd: touch.handleTouchEnd }}
        />
      </div>

      <div className="relative z-10 shrink-0 h-[118px]">
        <TouchPad
          onLeft={controls.left}
          onRight={controls.right}
          onRotate={controls.rotate}
          onSoft={controls.soft}
          onHard={controls.hard}
          onPause={controls.pause}
          isPaused={g.isPaused}
        />
      </div>
    </div>
  )
}
