"use client"

/**
 * How blocks move. The engine jumps from board to board; this turns each jump into motion, without delaying a rule:
 *   useBoardMotion — a cell that moved falls (or is pushed up) from where it was; a cell that just landed squashes and
 *                    presses on the blocks under it
 *   FallingPiece   — the live piece glides between grid steps and turns instead of teleporting
 * Presentation only: it reads the board and never holds input or gravity back. Reduced motion: everything snaps.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react"
import type { BoardCell, GameState, Piece } from "@/types/game"
import { prefersReducedMotion } from "@/hooks/use-reduced-motion"
import { kindClass } from "./board-fx"

const COLS = 10
/** One grid step, in terms of a cell's own size (matches `.board-grid`'s gap). */
const STEP = "(100% + 0.5cqw)"
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

/** `grid`'s first 200 children must be the cells in row-major order. The engine keeps a cell's object when it moves it. */
export function useBoardMotion(grid: RefObject<HTMLElement | null>, board: GameState["board"]) {
  const before = useRef<Map<BoardCell, number> | null>(null)
  useIsoLayoutEffect(() => {
    const prev = before.current
    const now = new Map<BoardCell, number>()
    board.forEach((cells, row) => cells.forEach((cell) => cell && now.set(cell, row)))
    before.current = now
    const el = grid.current
    if (!prev || !el || prefersReducedMotion()) return

    const landed: { row: number; col: number }[] = []
    board.forEach((cells, row) =>
      cells.forEach((cell, col) => {
        if (!cell) return
        const node = el.children[row * COLS + col] as HTMLElement
        const from = prev.get(cell)
        if (from === undefined && cell.kind !== "junk") return void landed.push({ row, col })
        const rows = row - (from ?? row + 1) // junk is new, and comes up from under the floor
        if (rows === 0) return
        const start = `translateY(calc(${-rows} * ${STEP}))`
        if (rows < 0) node.animate([{ transform: start }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(0.2, 1.3, 0.4, 1)" })
        else
          node.animate(
            [
              { transform: start, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
              { transform: "none", offset: 0.68, easing: "ease-out" },
              { transform: "translateY(-9%) scale(0.98, 1.03)", offset: 0.82, easing: "ease-in" },
              { transform: "none" },
            ],
            // A beat for the clear to read, then the gap closes from the middle outwards.
            { duration: 220 + Math.min(rows, 6) * 25, delay: 80 + Math.abs(col - 4.5) * 9, fill: "backwards" },
          )
      }),
    )

    for (const { row, col } of landed) {
      ;(el.children[row * COLS + col] as HTMLElement).animate(
        [
          { transform: "translateY(4%) scale(1.1, 0.84)", filter: "brightness(1.9)" },
          { transform: "translateY(-3%) scale(0.96, 1.06)", filter: "brightness(1.25)", offset: 0.45 },
          { transform: "none", filter: "none" },
        ],
        { duration: 230, easing: "ease-out" },
      )
      // The weight travels down through the blocks underneath.
      for (let d = 1; d <= 3; d++) {
        const cell = board[row + d]?.[col]
        if (!cell || !prev.has(cell)) break
        ;(el.children[(row + d) * COLS + col] as HTMLElement).animate([{ transform: "none" }, { transform: `translateY(${9 - d * 2}%) scaleY(${0.9 + d * 0.025})` }, { transform: "none" }], { duration: 190, delay: d * 22, easing: "ease-out" })
      }
    }
  }, [board, grid])
}

/** The live piece, drawn above the grid so its blocks can glide. */
export function FallingPiece({ piece }: { piece: Piece | null }) {
  // The engine has no piece id; there is always a moment without a piece between two of them.
  const id = useRef(0)
  const fresh = useRef(true)
  if (!piece) fresh.current = true
  else if (fresh.current) {
    fresh.current = false
    id.current++
  }
  if (!piece) return null
  return (
    <>
      {piece.blocks.map((b, i) => (
        <div
          key={`${id.current}-${i}`}
          className="falling-block"
          style={{ transform: `translate(calc(${b.col + piece.col} * ${STEP}), calc(${b.row + piece.row} * ${STEP}))` }}
        >
          <div className={`board-cell cell-active${kindClass(b.kind)} w-full h-full`}>{b.letter}</div>
        </div>
      ))}
    </>
  )
}
