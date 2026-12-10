"use client"

/**
 * The board, for both shells. It fills whatever box its parent gives it while keeping a 1:2 shape
 * (CSS container queries), so it always fits the window: no scrolling on desktop or phone.
 * Draws: locked cells (gem / snare / junk), the falling piece, its ghost, burst ghosts, drop trails,
 * score pop-ups, the countdown, pause and game-over overlays. No rules here.
 */
import type React from "react"
import type { ReactNode } from "react"
import type { GameState } from "@/types/game"
import type { FxState, Sweep } from "@/hooks/use-game-fx"
import { landingRow } from "@/lib/engine/hazards"
import { BoardFxOverlay, ShakeFrame, ghostClass, kindClass } from "./board-fx"
import { RotateCcw } from "lucide-react"

interface GameBoardProps {
  gameState: GameState
  isPaused: boolean
  fx?: FxState
  countdown?: string | null
  onRestart?: () => void
  /** Rendered over the board (the cast). */
  overlay?: ReactNode
  /** Replaces the default game-over panel (the Word Book summary). */
  endPanel?: ReactNode
  /** Swipe / tap gestures (mobile). */
  touch?: {
    onTouchStart: (e: React.TouchEvent) => void
    onTouchMove: (e: React.TouchEvent) => void
    onTouchEnd: (e: React.TouchEvent) => void
  }
}

export function GameBoard({ gameState, isPaused, fx, countdown, onRestart, overlay, endPanel, touch }: GameBoardProps) {
  const piece = gameState.currentPiece
  const pieceCells = new Map<string, { letter: string; kind?: string }>()
  const ghostCells = new Set<string>()
  if (piece && !isPaused) {
    piece.blocks.forEach((b) => pieceCells.set(`${b.row + piece.row}:${b.col + piece.col}`, { letter: b.letter, kind: b.kind }))
    const land = landingRow(piece, gameState.board)
    if (land > piece.row) piece.blocks.forEach((b) => ghostCells.add(`${b.row + land}:${b.col + piece.col}`))
  }

  const cells: React.ReactNode[] = []
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 10; col++) {
      const key = `${row}:${col}`
      const cell = gameState.board[row][col]
      const active = pieceCells.get(key)
      let cls = "board-cell"
      let content = ""
      if (active) {
        cls += " cell-active" + kindClass(active.kind as never)
        content = active.letter
      } else if (cell) {
        cls += ` cell-locked ${cell.color}` + kindClass(cell.kind)
        content = cell.letter
      } else {
        const ghost = fx?.ghosts.get(key)
        if (ghost) {
          cls += " z-10" + ghostClass(ghost.tone)
          content = ghost.letter
        } else if (ghostCells.has(key)) {
          cls += " cell-ghost"
        } else cls += " cell-empty"
      }
      cells.push(
        <div key={key} className={cls}>
          {content}
        </div>,
      )
    }
  }

  return (
    <div className="board-fit">
      <div className="board-shape relative">
        <ShakeFrame fx={fx} danger={gameState.danger && !gameState.gameOver} className={`board-frame realm-${gameState.realm % 4}${gameState.fever ? " board-fever" : ""}${gameState.boss ? " board-boss" : ""}`}>
          <div className="board-grid touch-none select-none" {...touch}>
            {cells}
            {/* Hard-drop streaks */}
            {fx?.trail &&
              fx.trail.cells.map((c, i) => (
                <div
                  key={`${fx.trail!.key}-${i}`}
                  className="fx-trail"
                  style={{
                    left: `${c.col * 10}%`,
                    top: `${Math.max(0, c.row - fx.trail!.rows) * 5}%`,
                    height: `${Math.min(fx.trail!.rows, c.row) * 5}%`,
                  }}
                />
              ))}
            {/* Word sweeps: a line drawn along a word found on the board (any of 8 directions) */}
            {fx?.sweeps.map((sw) => <WordSweep key={sw.key} sweep={sw} />)}
          </div>
        </ShakeFrame>

        {overlay}
        <BoardFxOverlay fx={fx} />

        {/* Score pop-ups */}
        <div className="absolute inset-x-0 top-[42%] flex flex-col items-center pointer-events-none">
          {fx?.popups.map((p) => (
            <div key={p.key} className={`fx-popup fx-popup-${p.tone}${p.small ? " fx-popup-small" : ""}`}>
              {p.text}
            </div>
          ))}
        </div>

        {countdown && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div key={countdown} className="fx-countdown">
              {countdown}
            </div>
          </div>
        )}

        {isPaused && !gameState.gameOver && (
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center rounded-2xl">
            <div className="text-center">
              <div className="text-[clamp(1.5rem,6cqw,2.5rem)] font-black text-white tracking-widest">PAUSED</div>
              <div className="text-sm text-white/60">Esc or ⏸ to resume</div>
            </div>
          </div>
        )}

        {gameState.gameOver && endPanel}
        {gameState.gameOver && !endPanel && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center rounded-2xl">
            <div className="text-center px-4 fx-gameover">
              <div className="text-rose-400 font-black tracking-widest text-[clamp(1.6rem,9cqw,3rem)] leading-none">BURIED</div>
              <div className="mt-3 text-white/80 text-sm">
                <span className="text-amber-300 font-bold text-lg">{gameState.score.toLocaleString()}</span> points ·{" "}
                <span className="text-cyan-300 font-bold">{gameState.wordsCompleted}</span> words
              </div>
              {onRestart && (
                <button
                  onClick={onRestart}
                  className="mt-5 inline-flex items-center gap-2 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black uppercase tracking-wider px-6 py-3 rounded-xl shadow-[0_0_30px_rgba(251,191,36,0.5)] hover:scale-105 active:scale-95 transition-transform"
                >
                  <RotateCcw className="w-5 h-5" /> Play again
                </button>
              )}
              <div className="mt-2 text-[11px] text-white/40">or press Enter</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const SWEEP_COLOURS: Record<string, string> = { gold: "#fde047", cyan: "#67e8f9", violet: "#e879f9", white: "#ffffff", red: "#fb7185" }

/** The line through a found word's cells, drawn first letter → last (board coords: 10 × 20 cells). */
function WordSweep({ sweep }: { sweep: Sweep }) {
  const a = sweep.cells[0]
  const b = sweep.cells[sweep.cells.length - 1]
  if (!a || !b) return null
  const x1 = a.col + 0.5
  const y1 = a.row + 0.5
  const x2 = b.col + 0.5
  const y2 = b.row + 0.5
  const colour = SWEEP_COLOURS[sweep.tone] ?? SWEEP_COLOURS.gold
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none z-20" viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colour} strokeWidth={0.42} strokeLinecap="round" opacity={0.35} className="fx-sweep" pathLength={1} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={0.14} strokeLinecap="round" className="fx-sweep" pathLength={1} />
      {sweep.label && (
        <text x={x2} y={Math.max(0.9, y2 - 0.75)} textAnchor="middle" fontSize={0.9} fontWeight={900} fill={colour} className="fx-sweep-label" style={{ paintOrder: "stroke", stroke: "#0f172a", strokeWidth: 0.18 }}>
          {sweep.label}
        </text>
      )}
    </svg>
  )
}
