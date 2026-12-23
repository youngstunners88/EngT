"use client"

/**
 * The board, for both shells. It fills whatever box its parent gives it while keeping a 1:2 shape
 * (CSS container queries), so it always fits the window: no scrolling on desktop or phone.
 * Draws: locked cells (gem / snare / junk), the falling piece in its colour, its landing ghost, burst ghosts on
 * their own layer, drop trails, score pop-ups, the countdown, and the pause and game-over overlays. No rules here.
 */
import type React from "react"
import type { GameState } from "@/types/game"
import type { FxState } from "@/hooks/use-game-fx"
import { COLS, ROWS, landingRow } from "@/lib/engine/hazards"
import { BoardFxOverlay, ShakeFrame, ghostClass, kindClass } from "./board-fx"

interface GameBoardProps {
  gameState: GameState
  isPaused: boolean
  fx?: FxState
  countdown?: string | null
  /** Swipe / tap gestures (mobile). */
  touch?: {
    onTouchStart: (e: React.TouchEvent) => void
    onTouchMove: (e: React.TouchEvent) => void
    onTouchEnd: (e: React.TouchEvent) => void
  }
}

export function GameBoard({ gameState, isPaused, fx, countdown, touch }: GameBoardProps) {
  const piece = gameState.currentPiece
  const pieceCells = new Map<string, { letter: string; kind?: string }>()
  const landing = new Set<string>()
  if (piece && !isPaused) {
    piece.blocks.forEach((b) => pieceCells.set(`${b.row + piece.row}:${b.col + piece.col}`, { letter: b.letter, kind: b.kind }))
    const land = landingRow(piece, gameState.board)
    if (land > piece.row) piece.blocks.forEach((b) => landing.add(`${b.row + land}:${b.col + piece.col}`))
  }

  const cells: React.ReactNode[] = []
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const key = `${row}:${col}`
      const cell = gameState.board[row][col]
      const active = pieceCells.get(key)
      let cls = "board-cell"
      let content = ""
      if (active && piece) {
        cls += ` cell-active ${piece.color}` + kindClass(active.kind as never)
        content = active.letter
      } else if (cell) {
        cls += ` cell-locked ${cell.color}` + kindClass(cell.kind)
        content = cell.letter
      } else if (landing.has(key)) {
        cls += " cell-ghost"
      } else cls += " cell-empty"
      cells.push(
        <div key={key} className={cls}>
          {content}
        </div>,
      )
    }
  }

  const ghosts = fx ? [...fx.ghosts.entries()] : []
  const frameClass = `board-frame${gameState.boss && !gameState.gameOver ? " board-boss" : ""}`

  return (
    <div className="board-fit">
      <div className="board-shape relative">
        <ShakeFrame fx={fx} danger={gameState.danger && !gameState.gameOver} className={frameClass}>
          <div className="board-grid touch-none select-none" {...touch} aria-label="Game board" role="img">
            {cells}
            {ghosts.length > 0 && (
              <div className="board-ghosts" aria-hidden>
                {ghosts.map(([key, g]) => {
                  const [row, col] = key.split(":").map(Number)
                  return (
                    <div key={key} className={`board-cell${ghostClass(g.tone)}`} style={{ gridRow: row + 1, gridColumn: col + 1 }}>
                      {g.letter}
                    </div>
                  )
                })}
              </div>
            )}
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
          </div>
        </ShakeFrame>

        <BoardFxOverlay fx={fx} />

        {/* Score pop-ups */}
        <div className="absolute inset-x-0 top-[42%] flex flex-col items-center pointer-events-none">
          {fx?.popups.map((p) => (
            <div key={p.key} className={`fx-popup fx-popup-${p.tone}`}>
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
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center rounded-[4cqw]">
            <div className="text-center px-3">
              <div className="text-[clamp(1.5rem,9cqw,2.5rem)] font-black text-white tracking-widest">PAUSED</div>
              <div className="text-[clamp(11px,3.6cqw,14px)] text-white/60">Esc or ⏸ to resume</div>
            </div>
          </div>
        )}

        {gameState.gameOver && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center rounded-[4cqw]">
            <div className="text-center px-4 fx-gameover">
              <div className="text-rose-400 font-black tracking-widest text-[clamp(1.6rem,12cqw,3rem)] leading-none">BURIED</div>
              <div className="mt-3 text-white/80 text-[clamp(11px,4cqw,15px)]">
                <span className="text-amber-300 font-bold">{gameState.score.toLocaleString()}</span> points ·{" "}
                <span className="text-cyan-300 font-bold">{gameState.wordsCompleted}</span> words
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
