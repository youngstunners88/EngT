/**
 * Pure board rules for the "living board": Word Burst, Letter Strike, snares, gems, danger and redemption.
 * No React, no timers, no randomness except where a `rand` function is passed in (so tests can seed it).
 * Layer 2 (engine). Never imports the learner model. Movement, rotation and locking live in ./core.ts.
 */
import type { BoardCell, Piece } from "@/types/game"

export type Board = (BoardCell | null)[][]
export interface Pos {
  row: number
  col: number
}

export const ROWS = 20
export const COLS = 10
/** Stack height (in rows) at which the board enters danger. */
export const DANGER_HEIGHT = 14
/** Rows the light wipes from the bottom on a redemption. */
export const REDEMPTION_ROWS = 2
/** Rows the light wipes when a boss word falls. */
export const BOSS_ROWS = 3

/**
 * Does `piece` fit on `board`? Rows above the board (row < 0) are open air, so pieces can spawn and
 * kick into the space above the stack; walls and the floor are solid.
 */
export function fits(piece: Pick<Piece, "blocks" | "row" | "col">, board: Board): boolean {
  for (const b of piece.blocks) {
    const r = b.row + piece.row
    const c = b.col + piece.col
    if (c < 0 || c >= COLS || r >= ROWS) return false
    if (r >= 0 && board[r][c] !== null) return false
  }
  return true
}

/** Number of occupied cells. */
export function countCells(board: Board): number {
  let n = 0
  for (const row of board) for (const cell of row) if (cell) n++
  return n
}

/** How tall the stack is: 0 for an empty board, 20 for a full one. */
export function stackHeight(board: Board): number {
  for (let row = 0; row < board.length; row++) {
    if (board[row].some((cell) => cell !== null)) return board.length - row
  }
  return 0
}

export function isDanger(board: Board): boolean {
  return stackHeight(board) >= DANGER_HEIGHT
}

/**
 * Word Burst detection: the target spelled in a straight line, left→right in a row or top→bottom in a column.
 * Returns the first match's cells, or null. Reading order only: no diagonals, no backwards.
 */
export function findWordOnBoard(board: Board, target: string): Pos[] | null {
  const word = target.toUpperCase()
  const n = word.length
  if (n === 0) return null
  const at = (r: number, c: number) => board[r]?.[c]?.letter?.toUpperCase()

  // Prefer matches nearest the bottom: they relieve the most pressure.
  for (let row = ROWS - 1; row >= 0; row--) {
    for (let col = 0; col + n <= COLS; col++) {
      let ok = true
      for (let i = 0; i < n && ok; i++) ok = at(row, col + i) === word[i]
      if (ok) return Array.from({ length: n }, (_, i) => ({ row, col: col + i }))
    }
  }
  for (let col = 0; col < COLS; col++) {
    for (let row = ROWS - n; row >= 0; row--) {
      let ok = true
      for (let i = 0; i < n && ok; i++) ok = at(row + i, col) === word[i]
      if (ok) return Array.from({ length: n }, (_, i) => ({ row: row + i, col }))
    }
  }
  return null
}

/**
 * Letter Strike: up to `max` occupied cells whose letter is in the target, lowest rows first.
 * Snares are struck first within a row (typing is how you defuse them).
 */
export function pickStrikeCells(board: Board, target: string, max: number): Pos[] {
  const letters = new Set(target.toUpperCase().split(""))
  const picked: Pos[] = []
  for (let row = ROWS - 1; row >= 0 && picked.length < max; row--) {
    const rowHits: Pos[] = []
    for (let col = 0; col < COLS; col++) {
      const cell = board[row][col]
      if (cell && letters.has(cell.letter.toUpperCase())) rowHits.push({ row, col })
    }
    rowHits.sort((a, b) => Number(board[b.row][b.col]?.kind === "snare") - Number(board[a.row][a.col]?.kind === "snare"))
    for (const p of rowHits) {
      if (picked.length >= max) break
      picked.push(p)
    }
  }
  return picked
}

/** The bottom `rows` rows' occupied cells (what the redemption light wipes). */
export function bottomRowCells(board: Board, rows: number): Pos[] {
  const out: Pos[] = []
  for (let row = ROWS - rows; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) if (board[row][col]) out.push({ row, col })
  }
  return out
}

/**
 * Remove cells and let what was above them in the same column fall into the gap.
 * Holes elsewhere in the column are preserved (only removed cells collapse).
 */
export function removeCellsWithGravity(board: Board, cells: Pos[]): Board {
  const removed = new Set(cells.map((p) => `${p.row}:${p.col}`))
  const next: Board = Array.from({ length: ROWS }, () => Array<BoardCell | null>(COLS).fill(null))
  for (let col = 0; col < COLS; col++) {
    let drop = 0
    for (let row = ROWS - 1; row >= 0; row--) {
      if (removed.has(`${row}:${col}`)) {
        drop++
        continue
      }
      const cell = board[row][col]
      if (cell) next[row + drop][col] = cell
    }
  }
  return next
}

/** Cells in `cells` that are gems (read before removing them). */
export function gemsAmong(board: Board, cells: Pos[]): Pos[] {
  return cells.filter((p) => board[p.row]?.[p.col]?.kind === "gem")
}

/** All gem cells on full rows (read before clearing lines). */
export function gemsInRows(board: Board, rows: number[]): Pos[] {
  const out: Pos[] = []
  for (const row of rows) for (let col = 0; col < COLS; col++) if (board[row][col]?.kind === "gem") out.push({ row, col })
  return out
}

const JUNK_LETTERS = "ETAOINSHRDLU"

/**
 * The Snare springs: a junk row rises from the floor with one gap, pushing everything up.
 * Returns the new board and whether something was pushed off the top (that ends the game).
 */
export function riseJunkRow(board: Board, rand: () => number = Math.random): { board: Board; overflow: boolean } {
  const gap = Math.floor(rand() * COLS)
  const junk: (BoardCell | null)[] = Array.from({ length: COLS }, (_, col) =>
    col === gap
      ? null
      : { letter: JUNK_LETTERS[Math.floor(rand() * JUNK_LETTERS.length)], color: "tile-junk", kind: "junk" as const },
  )
  const overflow = board[0].some((cell) => cell !== null)
  return { board: [...board.slice(1), junk], overflow }
}

/** Snare chance per piece: rises with the level; doubles while a boss word is the target ("snare rain"). */
export function snareChance(level: number, boss = false): number {
  const base = Math.min(0.05 + (level - 1) * 0.012, 0.16)
  return boss ? Math.min(base * 2, 0.3) : base
}

/**
 * Give a fresh piece a surprise: at most one block becomes a gem or a snare.
 * Snares get likelier as the level climbs (and rain while a boss is up); gems stay rare.
 */
export function decoratePiece(piece: Piece, level: number, rand: () => number = Math.random, boss = false): Piece {
  const snareP = snareChance(level, boss)
  const gemChance = 0.08
  const roll = rand()
  const kind = roll < snareP ? "snare" : roll < snareP + gemChance ? "gem" : undefined
  if (!kind) return piece
  const index = Math.floor(rand() * piece.blocks.length)
  return { ...piece, blocks: piece.blocks.map((b, i) => (i === index ? { ...b, kind } : b)) }
}

/** Row offset where `piece` would land if hard-dropped (for the ghost and the drop trail). */
export function landingRow(piece: Pick<Piece, "blocks" | "row" | "col">, board: Board): number {
  let row = piece.row
  while (fits({ ...piece, row: row + 1 }, board)) row++
  return row
}
