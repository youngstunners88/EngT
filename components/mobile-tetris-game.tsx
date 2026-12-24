"use client"

/**
 * Mobile shell: layout + touch only. Everything else lives in hooks/use-game-session.ts.
 * Fits one screen (h-dvh, no scrolling): header · encounter banner (tap to type) · stakes strip · board · touch pad.
 * The big "Say it" mic lives in the touch pad (hold to talk); pause moved to the header.
 */
import { useCallback, useEffect, useRef } from "react"
import { GameBoard } from "./game-board"
import { TouchPad } from "./touch-pad"
import { EvolvingBackground } from "./evolving-background"
import { NextPiece } from "./arena-hud"
import { EncounterBanner } from "./encounter-banner"
import { DirectorOverlay } from "./director-overlay"
import { MicDiagnostics } from "./mic-diagnostics"
import { BossBar, HypeMeter, SpeakBank, WordBook } from "./stakes-hud"
import { BoardCast } from "./cast/cast-stage"
import { FxCanvas } from "./fx-canvas"
import { Tutorial } from "./tutorial"
import { RunSummary } from "./run-summary"
import { usePunch } from "./board-fx"
import { useGameSession } from "@/hooks/use-game-session"
import { useTouchControls } from "@/hooks/use-touch-controls"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Home, Pause, Play } from "lucide-react"

interface MobileTetrisGameProps {
  difficulty: "easy" | "medium" | "hard"
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

export function MobileTetrisGame({ difficulty, onBackToMenu, learner }: MobileTetrisGameProps) {
  const g = useGameSession(difficulty, learner, onBackToMenu)
  const { gameState, controls } = g
  const inputRef = useRef<HTMLInputElement>(null)
  const arenaRef = useRef<HTMLDivElement>(null)
  usePunch(arenaRef, g.fx.punch)

  const touch = useTouchControls({
    onMoveLeft: controls.left,
    onMoveRight: controls.right,
    onRotate: controls.rotate,
    onSoftDrop: controls.soft,
    onHardDrop: controls.hard,
  })

  // Physical keyboards on tablets (Enter = hold to talk).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target === inputRef.current || g.tutorial) return
      if (gameState.gameOver) {
        if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) g.restart()
      } else if (e.key === "Enter") {
        if (!e.repeat) g.talkStart()
      } else if (e.key.length === 1) g.typeLetter(e.key)
    }
    const onUp = (e: KeyboardEvent) => e.key === "Enter" && g.talkStop()
    window.addEventListener("keydown", onKey)
    window.addEventListener("keyup", onUp)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("keyup", onUp)
    }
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
    <div
      ref={arenaRef}
      className={`h-dvh w-full overflow-hidden relative flex flex-col px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] gap-1.5 realm-bg-${gameState.realm % 4}${gameState.fever ? " arena-fever" : ""}${gameState.boss ? " arena-boss" : ""}`}
    >
      <EvolvingBackground />
      <FxCanvas fx={g.fx} paused={g.isPaused} fever={gameState.fever} mastered={g.challengeDone && (!g.mastered || g.challengeDone.key > g.mastered.key) ? g.challengeDone : g.mastered} />

      <DirectorOverlay g={g} />
      <MicDiagnostics speech={g.speech} />
      <header className="relative z-10 h-8 shrink-0 flex items-center justify-between">
        <div className="flex items-baseline gap-1.5">
          <h1 className="text-lg font-black bg-gradient-to-r from-amber-200 to-orange-300 bg-clip-text text-transparent">English Blox</h1>
          <span className="text-[9px] uppercase tracking-widest text-white/45">Floor {gameState.level}</span>
        </div>
        <div className="flex gap-1.5">
          <button className={`${icon} ${g.audioEnabled ? on : off}`} onClick={g.toggleAudio} aria-label="Toggle sound effects">
            {g.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.music.isPlaying ? on : off}`} onClick={g.music.toggle} aria-label="Toggle music">
            {g.music.isPlaying ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.announcer.enabled ? on : off}`} onClick={g.announcer.toggle} aria-label="Toggle cast voices">
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${on}`} onClick={controls.pause} aria-label="Pause game">
            {g.isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${on}`} onClick={g.backToMenu} aria-label="Back to menu">
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Encounter banner: tap it to open the keyboard and type */}
      <label className="relative z-10 shrink-0 block cursor-text" data-banner>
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
        <EncounterBanner
          gameState={gameState}
          encounter={g.encounter}
          typedWord={g.typedWord}
          speech={g.speech}
          canSpeak={g.canSpeak}
          speakBlocked={g.speakBlocked}
          challenge={g.director.challenge?.text}
          onListen={g.sayTargetWord}
          onTalkStart={g.talkStart}
          onTalkStop={g.talkStop}
          compact
        />
      </label>

      {/* Stakes strip */}
      <div className="relative z-10 shrink-0 flex items-center gap-2">
        <div className="text-center px-1">
          <div className="font-black tabular-nums text-amber-300 text-base leading-none">{gameState.score.toLocaleString()}</div>
          <div className="text-[8px] uppercase tracking-widest text-white/45">×{gameState.combo} · 🔥{gameState.streak}</div>
        </div>
        <SpeakBank gameState={gameState} compact />
        <div className="flex-1">
          <HypeMeter hype={gameState.hype} fever={gameState.fever} compact />
        </div>
        <WordBook gameState={gameState} compact />
        <div className="px-0.5">
          <NextPiece piece={gameState.nextPiece} size={9} />
        </div>
      </div>

      <div className="relative z-10 flex-1 min-h-0 pt-2">
        {gameState.boss && (
          <div className="absolute inset-x-6 top-0 z-30">
            <BossBar gameState={gameState} compact />
          </div>
        )}
        <GameBoard
          gameState={gameState}
          isPaused={g.isPaused}
          fx={g.fx}
          countdown={g.tutorial ? null : g.countdown.count}
          onRestart={g.restart}
          overlay={<BoardCast gameState={gameState} announcer={g.announcer} fx={g.fx} compact />}
          endPanel={<RunSummary gameState={gameState} announcer={g.announcer} onRestart={g.restart} onReview={g.reviewSpoken} compact />}
          touch={{ onTouchStart: touch.handleTouchStart, onTouchMove: touch.handleTouchMove, onTouchEnd: touch.handleTouchEnd }}
        />
      </div>

      <div className="relative z-10 shrink-0 h-[112px]">
        <TouchPad
          onLeft={controls.left}
          onRight={controls.right}
          onRotate={controls.rotate}
          onSoft={controls.soft}
          onHard={controls.hard}
          onHold={controls.hold}
          holdPiece={gameState.holdPiece}
          holdUsed={gameState.holdUsed}
          onMicStart={g.talkStart}
          onMicStop={g.talkStop}
          micLive={g.speech.status === "listening"}
          micOpening={g.speech.status === "opening"}
          micCalling={g.encounter.phase === "say"}
          micDisabled={!g.canSpeak}
          micBlocked={g.speakBlocked}
        />
      </div>

      {g.tutorial && <Tutorial announcer={g.announcer} audio={g.audio} onDone={g.finishTutorial} onPrimeMic={g.speech.prime} />}
    </div>
  )
}
