"use client"

/**
 * Mobile shell: layout + touch only. Rules, learning, sound and the key map live in hooks (use-game-session,
 * use-keyboard-controls), shared with the desktop shell.
 * Fits one screen (h-dvh, no scrolling): header · word bar (tap to type) · [hold | board | next] · touch pad.
 */
import { useCallback, useRef } from "react"
import { GameBoard } from "./game-board"
import { TouchPad } from "./touch-pad"
import { ParticleEffects } from "./particle-effects"
import { EvolvingBackground } from "./evolving-background"
import { HeatMeter, HoldBox, QueueBox, WordPanel, sessionLabel } from "./arena-hud"
import { SessionReport } from "./session-report"
import { useGameSession } from "@/hooks/use-game-session"
import { useKeyboardControls } from "@/hooks/use-keyboard-controls"
import { useTouchControls } from "@/hooks/use-touch-controls"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import type { Difficulty, SessionMode } from "@/types/learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Home, Pause, Play } from "lucide-react"

interface MobileTetrisGameProps {
  difficulty: Difficulty
  mode: SessionMode
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

export function MobileTetrisGame({ difficulty, mode, onBackToMenu, learner }: MobileTetrisGameProps) {
  const g = useGameSession(difficulty, mode, learner, onBackToMenu)
  const { gameState, controls } = g
  const inputRef = useRef<HTMLInputElement>(null)

  const touch = useTouchControls({
    onMoveLeft: controls.left,
    onMoveRight: controls.right,
    onRotate: controls.rotate,
    onSoftDrop: controls.soft,
    onHardDrop: controls.hard,
  })

  // Tablets with a keyboard get the full desktop key map; the hidden input below handles its own typing.
  useKeyboardControls(
    {
      left: controls.left,
      right: controls.right,
      soft: controls.soft,
      rotate: controls.rotate,
      hard: controls.hard,
      hold: controls.hold,
      pause: controls.pause,
      hint: g.hint,
      listen: g.listen,
      restart: g.restart,
      type: g.typeLetter,
    },
    { gameOver: gameState.gameOver, paused: g.isPaused, ignore: inputRef },
  )

  const { typeLetter } = g
  const onSoftKeyboard = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value
      e.target.value = ""
      for (const ch of v) typeLetter(ch)
    },
    [typeLetter],
  )

  const icon = "h-8 w-8 inline-flex items-center justify-center rounded-lg border active:scale-95"
  const on = "bg-white/10 border-white/20 text-white"
  const off = "bg-black/30 border-white/10 text-white/40"

  return (
    <div className="h-dvh w-full overflow-hidden relative flex flex-col px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] gap-1.5">
      <EvolvingBackground />
      <ParticleEffects trigger={g.particleTrigger} onComplete={g.clearParticles} />

      <header className="relative z-10 h-8 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-lg font-black bg-gradient-to-r from-amber-200 to-orange-300 bg-clip-text text-transparent whitespace-nowrap">Letter Tetris</h1>
          <span className={`text-[10px] uppercase tracking-widest truncate ${mode === "review" ? "text-sky-300" : "hidden min-[400px]:inline text-white/45"}`}>{sessionLabel(difficulty, mode)}</span>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <button className={`${icon} ${g.audioEnabled ? on : off}`} onClick={g.toggleAudio} aria-label="Toggle sound effects" aria-pressed={g.audioEnabled}>
            {g.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.music.isPlaying ? on : off}`} onClick={g.toggleMusic} aria-label="Toggle music" aria-pressed={g.music.isPlaying}>
            {g.music.isPlaying ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${g.announcer.enabled ? on : off}`} onClick={g.toggleVoice} aria-label="Toggle announcer voice" aria-pressed={g.announcer.enabled}>
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${on}`} onClick={controls.pause} aria-label={g.isPaused ? "Resume" : "Pause"} disabled={gameState.gameOver}>
            {g.isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button className={`${icon} ${on}`} onClick={g.backToMenu} aria-label="Back to menu">
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Word bar: tap the word to open the keyboard. It is a <label>, so a tap anywhere focuses the hidden input,
          while taps on its Listen / Hint buttons go to the buttons. */}
      <label className="relative z-10 shrink-0 block cursor-text">
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          enterKeyHint="done"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label={`Type the word: ${gameState.targetWord.definition}`}
          onChange={onSoftKeyboard}
          className="absolute inset-0 w-full h-full opacity-0 pointer-events-none"
        />
        <WordPanel gameState={gameState} attempt={g.attempt} onListen={g.listen} onHint={g.hint} compact />
      </label>

      {/* Hold + score | board | next + heat */}
      <div className="relative z-10 flex-1 min-h-0 grid grid-cols-[60px_minmax(0,1fr)_60px] min-[400px]:grid-cols-[68px_minmax(0,1fr)_68px] gap-1.5">
        <div className="min-h-0 flex flex-col gap-1.5">
          <HoldBox piece={gameState.hold} used={gameState.holdUsed} size={10} compact />
          <div className="rounded-xl border border-white/10 bg-slate-950/60 px-1 py-1.5 text-center">
            <div className="font-black tabular-nums text-amber-300 text-[13px] leading-none">{gameState.score.toLocaleString()}</div>
            <div className="mt-0.5 text-[7px] uppercase tracking-widest text-white/45">Score</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/60 px-1 py-1.5 text-center">
            <div className="font-black tabular-nums text-sky-300 text-[13px] leading-none">{gameState.level}</div>
            <div className="mt-0.5 text-[7px] uppercase tracking-widest text-white/45">Level</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/60 px-1 py-1.5 text-center">
            <div className="font-black tabular-nums text-violet-300 text-[13px] leading-none">{gameState.wordsCompleted}</div>
            <div className="mt-0.5 text-[7px] uppercase tracking-widest text-white/45">Words</div>
          </div>
        </div>

        <div className="min-h-0 min-w-0">
          <GameBoard
            gameState={gameState}
            isPaused={g.isPaused}
            fx={g.fx}
            countdown={g.countdown.count}
            touch={{ onTouchStart: touch.handleTouchStart, onTouchMove: touch.handleTouchMove, onTouchEnd: touch.handleTouchEnd }}
          />
        </div>

        <div className="min-h-0 flex flex-col gap-1.5">
          <QueueBox pieces={gameState.queue} size={10} compact />
          <HeatMeter gameState={gameState} compact vertical />
        </div>
      </div>

      <div className="relative z-10 shrink-0 h-[112px]">
        <TouchPad
          onLeft={controls.left}
          onRight={controls.right}
          onRotate={controls.rotate}
          onSoft={controls.soft}
          onHard={controls.hard}
          onHold={controls.hold}
          holdUsed={gameState.holdUsed}
        />
      </div>

      {g.report.show && gameState.gameOver && (
        <SessionReport
          gameState={gameState}
          runLog={g.report.runLog}
          best={g.report.best}
          dayStreak={learner.summary?.dayStreak ?? 0}
          isReview={mode === "review"}
          onRestart={g.restart}
          onMenu={g.backToMenu}
        />
      )}
    </div>
  )
}
