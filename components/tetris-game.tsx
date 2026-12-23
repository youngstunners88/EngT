"use client"

/**
 * Desktop shell: layout only. Rules, learning, sound and the key map live in hooks (use-game-session,
 * use-keyboard-controls), shared with the phone shell. The arena fits the window (h-dvh, no page scroll);
 * the board sizes itself to the middle column.
 */
import { GameBoard } from "./game-board"
import { ParticleEffects } from "./particle-effects"
import { EvolvingBackground } from "./evolving-background"
import { CoachInsight } from "./coach-insight"
import { HeatMeter, HoldBox, Legend, QueueBox, Stat, WordPanel, sessionLabel } from "./arena-hud"
import { SessionReport } from "./session-report"
import { useGameSession } from "@/hooks/use-game-session"
import { useKeyboardControls } from "@/hooks/use-keyboard-controls"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import type { Difficulty, SessionMode } from "@/types/learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Pause, Play, RotateCcw, Home, SkipForward } from "lucide-react"

interface TetrisGameProps {
  difficulty: Difficulty
  mode: SessionMode
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

export function TetrisGame({ difficulty, mode, onBackToMenu, learner }: TetrisGameProps) {
  const g = useGameSession(difficulty, mode, learner, onBackToMenu)
  const { gameState, controls } = g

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
    { gameOver: gameState.gameOver, paused: g.isPaused },
  )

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
          <span className={`text-xs uppercase tracking-widest ${mode === "review" ? "text-sky-300" : "text-white/50"}`}>{sessionLabel(difficulty, mode)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button className={`${iconBtn} ${g.audioEnabled ? on : off}`} onClick={g.toggleAudio} title="Sound effects" aria-label="Toggle sound effects" aria-pressed={g.audioEnabled}>
            {g.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button className={`${iconBtn} ${g.music.isPlaying ? on : off}`} onClick={g.toggleMusic} title="Music" aria-label="Toggle music" aria-pressed={g.music.isPlaying}>
            {g.music.isPlaying ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4" />}
          </button>
          {g.music.isPlaying && (
            <button className={`${iconBtn} ${on}`} onClick={g.music.nextTrack} title="Next track" aria-label="Next track">
              <SkipForward className="w-4 h-4" />
            </button>
          )}
          <button className={`${iconBtn} ${g.announcer.enabled ? on : off}`} onClick={g.toggleVoice} title="Announcer voice" aria-label="Toggle announcer voice" aria-pressed={g.announcer.enabled}>
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <div className="w-px h-6 bg-white/15 mx-1" />
          <button className={`${iconBtn} ${on}`} onClick={controls.pause} title="Pause (Esc)" aria-label={g.isPaused ? "Resume" : "Pause"} disabled={gameState.gameOver}>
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
      <main className="relative z-10 flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 xl:gap-6">
        <aside className="min-h-0 flex flex-col justify-center gap-3 w-full max-w-sm justify-self-end">
          <div className="flex justify-end">
            <div className="w-32">
              <HoldBox piece={gameState.hold} used={gameState.holdUsed} />
            </div>
          </div>
          <WordPanel gameState={gameState} attempt={g.attempt} onListen={g.listen} onHint={g.hint} />
          {learner.summary && (
            <div className="hidden xl:block">
              <CoachInsight summary={learner.summary} briefing={learner.profile?.lastBriefing ?? null} currentTargetWord={gameState.targetWord.word} />
            </div>
          )}
        </aside>

        <section className="min-h-0 h-full aspect-[1/2] max-w-[46vw]">
          <GameBoard gameState={gameState} isPaused={g.isPaused} fx={g.fx} countdown={g.countdown.count} />
        </section>

        <aside className="min-h-0 flex flex-col justify-center gap-3 w-full max-w-xs">
          <div className="flex gap-3 items-stretch">
            <div className="w-24 shrink-0">
              <QueueBox pieces={gameState.queue} />
            </div>
            <div className="flex-1 rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4 flex flex-col justify-center gap-4">
              <Stat label="Score" value={gameState.score.toLocaleString()} tone="text-amber-300" big />
              <div className="grid grid-cols-3 gap-1">
                <Stat label="Level" value={gameState.level} tone="text-sky-300" />
                <Stat label="Lines" value={gameState.lines} tone="text-emerald-300" />
                <Stat label="Words" value={gameState.wordsCompleted} tone="text-violet-300" />
              </div>
            </div>
          </div>
          <HeatMeter gameState={gameState} />
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4">
            <Legend />
            <p className="mt-3 text-[11px] leading-relaxed text-white/40">
              ← → move · ↑ rotate · ↓ soft · Space slam · Shift hold · Enter hear it · / hint · Esc pause · A–Z type
            </p>
          </div>
        </aside>
      </main>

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
