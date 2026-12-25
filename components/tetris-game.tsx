"use client"

/**
 * Desktop shell: layout + keyboard only. Everything else lives in hooks/use-game-session.ts.
 * The whole arena fits the window (h-dvh, no page scroll); the board sizes itself to the middle column.
 * Keys: ← → move · ↑ rotate · ↓ soft · Space slam · tap Shift = hold · Esc pause · A–Z type · hold Enter = Say it!
 */
import { useEffect, useRef } from "react"
import { GameBoard } from "./game-board"
import { EvolvingBackground } from "./evolving-background"
import { CoachInsight } from "./coach-insight"
import { NextPiece, Stat } from "./arena-hud"
import { EncounterBanner } from "./encounter-banner"
import { DirectorOverlay } from "./director-overlay"
import { MicDiagnostics } from "./mic-diagnostics"
import { BossBar, Heat, HypeMeter, SpeakBank, WordBook } from "./stakes-hud"
import { BoardCast, LumenPanel } from "./cast/cast-stage"
import { FxCanvas } from "./fx-canvas"
import { Tutorial } from "./tutorial"
import { RunSummary } from "./run-summary"
import { usePunch } from "./board-fx"
import { useGameSession } from "@/hooks/use-game-session"
import type { UseLearnerReturn } from "@/hooks/use-learner"
import { Volume2, VolumeX, Music, Music2, Mic, MicOff, Pause, Play, RotateCcw, Home, SkipForward, HelpCircle } from "lucide-react"

interface TetrisGameProps {
  difficulty: "easy" | "medium" | "hard"
  onBackToMenu: () => void
  learner: UseLearnerReturn
}

const LABEL = { easy: "Beginner", medium: "Intermediate", hard: "Advanced" } as const

export function TetrisGame({ difficulty, onBackToMenu, learner }: TetrisGameProps) {
  const g = useGameSession(difficulty, learner, onBackToMenu)
  const { gameState, controls } = g
  const arenaRef = useRef<HTMLElement>(null)
  usePunch(arenaRef, g.fx.punch)
  /** Shift pressed and released on its own = Hold. Shift used for a capital letter is not a hold. */
  const shiftTap = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        if (!e.repeat) shiftTap.current = true
        return
      }
      shiftTap.current = false
      if (g.tutorial) return
      if (gameState.gameOver) {
        if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) g.restart()
        return
      }
      if (e.key === "Escape") {
        e.preventDefault()
        controls.pause()
        return
      }
      if (g.isPaused) return
      if (e.key === "Enter") {
        e.preventDefault()
        if (!e.repeat) g.talkStart()
        return
      }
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
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "Enter") g.talkStop()
      if (e.key === "Shift") {
        const tap = shiftTap.current
        shiftTap.current = false
        if (tap && !g.tutorial && !gameState.gameOver && !g.isPaused) controls.hold()
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("keyup", onUp)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("keyup", onUp)
    }
  }, [gameState.gameOver, g, controls])

  const iconBtn = "h-9 w-9 inline-flex items-center justify-center rounded-lg border transition active:scale-95"
  const on = "bg-white/10 border-white/20 text-white hover:bg-white/20"
  const off = "bg-black/30 border-white/10 text-white/40 hover:text-white/70"
  const listening = g.speech.status === "listening"

  return (
    <div className={`h-dvh w-full overflow-hidden relative flex flex-col p-3 xl:p-4 gap-3 realm-bg-${gameState.realm % 4}${gameState.fever ? " arena-fever" : ""}${gameState.boss ? " arena-boss" : ""}`}>
      <EvolvingBackground />
      <FxCanvas fx={g.fx} paused={g.isPaused} fever={gameState.fever} mastered={g.challengeDone && (!g.mastered || g.challengeDone.key > g.mastered.key) ? g.challengeDone : g.mastered} />

      {/* Header */}
      <DirectorOverlay g={g} />
      <MicDiagnostics speech={g.speech} />
      <header className="relative z-10 h-10 shrink-0 flex items-center justify-between">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-orange-300 bg-clip-text text-transparent">English Blox</h1>
          <span className="text-xs uppercase tracking-widest text-white/50">Speak to survive · {LABEL[difficulty]} · Floor {gameState.level}</span>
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
          <button className={`${iconBtn} ${g.announcer.enabled ? on : off}`} onClick={g.announcer.toggle} title="Cast voices" aria-label="Toggle cast voices">
            {g.announcer.enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button className={`${iconBtn} ${on}`} onClick={g.replayTutorial} title="How to play" aria-label="How to play">
            <HelpCircle className="w-4 h-4" />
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
      <main ref={arenaRef} className="relative z-10 flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 xl:gap-8 origin-center">
        <aside className="min-h-0 flex flex-col justify-center gap-3 items-stretch max-w-sm w-full justify-self-end">
          <LumenPanel gameState={gameState} announcer={g.announcer} fx={g.fx} listening={listening} />
          <div data-banner>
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
            />
          </div>
          {learner.summary && (
            <div className="hidden 2xl:block">
              <CoachInsight summary={learner.summary} briefing={learner.profile?.lastBriefing ?? null} currentTargetWord={gameState.targetWord.word} />
            </div>
          )}
        </aside>

        <section className="min-h-0 h-full aspect-[1/2] max-w-[46vw] pt-4">
          <GameBoard
            gameState={gameState}
            isPaused={g.isPaused}
            fx={g.fx}
            countdown={g.tutorial ? null : g.countdown.count}
            onRestart={g.restart}
            overlay={<BoardCast gameState={gameState} announcer={g.announcer} fx={g.fx} />}
            endPanel={<RunSummary gameState={gameState} announcer={g.announcer} onRestart={g.restart} onReview={g.reviewSpoken} />}
          />
        </section>

        <aside className="min-h-0 flex flex-col justify-center gap-3 max-w-xs w-full">
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4">
            <Stat label="Score" value={gameState.score.toLocaleString()} tone="text-amber-300" big />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="Floor" value={gameState.level} tone="text-sky-300" />
              <Stat label="Lines" value={gameState.lines} tone="text-emerald-300" />
              <Stat label="Words" value={gameState.wordsCompleted} tone="text-violet-300" />
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-widest text-white/45">Speaking</span>
              <SpeakBank gameState={gameState} />
            </div>
            <HypeMeter hype={gameState.hype} fever={gameState.fever} />
            <Heat gameState={gameState} />
          </div>
          <BossBar gameState={gameState} />
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 backdrop-blur-md grid grid-cols-2 divide-x divide-white/10">
            <button
              type="button"
              onClick={controls.hold}
              // Don't take focus on click: Space / Enter must keep driving the game, not re-press this button.
              onMouseDown={(e) => e.preventDefault()}
              disabled={gameState.holdUsed || gameState.gameOver}
              title="Hold (tap Shift)"
              aria-label={gameState.holdPiece ? "Hold: swap the falling piece with the held one" : "Hold: put the falling piece aside"}
              className="min-w-0 rounded-l-2xl px-3 py-3 flex items-center justify-between gap-2 text-left transition hover:bg-white/5 disabled:hover:bg-transparent disabled:cursor-default"
            >
              <span className="text-[10px] uppercase tracking-widest text-white/45 leading-tight">
                Hold
                <span className="block normal-case tracking-normal text-white/30">Shift</span>
              </span>
              {gameState.holdPiece ? (
                <NextPiece piece={gameState.holdPiece} size={16} dim={gameState.holdUsed} />
              ) : (
                <span className="text-[10px] text-white/25">empty</span>
              )}
            </button>
            <div className="min-w-0 px-3 py-3 flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-widest text-white/45">Next</span>
              <NextPiece piece={gameState.nextPiece} size={16} />
            </div>
          </div>
          <WordBook gameState={gameState} />
        </aside>
      </main>

      {g.tutorial && <Tutorial announcer={g.announcer} audio={g.audio} onDone={g.finishTutorial} onPrimeMic={g.speech.prime} />}
    </div>
  )
}
