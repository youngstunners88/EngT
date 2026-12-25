/**
 * Pure board rules for the "living board": Word Burst, Letter Strike, snares, gems, danger and redemption.
 * No React, no timers, no randomness except where a `rand` function is passed in (so tests can seed it).
 * Layer 2 (engine). Never imports the learner model.
 */
import type { BoardCell, Piece, WordDirection } from "@/types/game"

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

/** The 8 reading directions, as [rowStep, colStep]. */
export const DIRECTIONS: Record<WordDirection, [number, number]> = {
  right: [0, 1],
  down: [1, 0],
  left: [0, -1],
  up: [-1, 0],
  "down-right": [1, 1],
  "up-left": [-1, -1],
  "down-left": [1, -1],
  "up-right": [-1, 1],
}
/** Preference order: normal reading first, then reversed, then diagonals. */
export const DIRECTION_ORDER: WordDirection[] = ["right", "down", "left", "up", "down-right", "down-left", "up-right", "up-left"]
const KIND: Record<WordDirection, 0 | 1 | 2> = { right: 0, down: 0, left: 1, up: 1, "down-right": 2, "down-left": 2, "up-right": 2, "up-left": 2 }

/** Is this a reversed or diagonal find (the "Sharp Eyes" bonus)? */
export const isSharpEyes = (d: WordDirection) => KIND[d] > 0

export interface WordMatch {
  /** Cells in spelling order (first letter first). */
  cells: Pos[]
  direction: WordDirection
}

/** Every straight-line spelling of `target` on the board, in any of the 8 directions. No wrap-around. */
export function findAllWordMatches(board: Board, target: string): WordMatch[] {
  const word = target.toUpperCase()
  const n = word.length
  if (n === 0) return []
  const rows = board.length
  const cols = board[0]?.length ?? 0
  const at = (r: number, c: number) => board[r]?.[c]?.letter?.toUpperCase()
  const out: WordMatch[] = []
  for (const direction of DIRECTION_ORDER) {
    const [dr, dc] = DIRECTIONS[direction]
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const endR = row + dr * (n - 1)
        const endC = col + dc * (n - 1)
        if (endR < 0 || endR >= rows || endC < 0 || endC >= cols) continue
        let ok = true
        for (let i = 0; i < n && ok; i++) ok = at(row + dr * i, col + dc * i) === word[i]
        if (ok) out.push({ direction, cells: Array.from({ length: n }, (_, i) => ({ row: row + dr * i, col: col + dc * i })) })
      }
    }
  }
  return out
}

/**
 * Word Burst detection, in all 8 directions. Preference: normal reading (left→right, top→bottom) over reversed over
 * diagonal; within the same kind, the match nearest the bottom (it relieves the most pressure), then direction order,
 * then leftmost. A palindrome's reversed reading is the same cells, so it is found once.
 */
export function findWordMatch(board: Board, target: string): WordMatch | null {
  const all = findAllWordMatches(board, target)
  if (all.length === 0) return null
  const lowest = (m: WordMatch) => Math.max(...m.cells.map((c) => c.row))
  const leftmost = (m: WordMatch) => Math.min(...m.cells.map((c) => c.col))
  all.sort(
    (a, b) =>
      KIND[a.direction] - KIND[b.direction] ||
      lowest(b) - lowest(a) ||
      DIRECTION_ORDER.indexOf(a.direction) - DIRECTION_ORDER.indexOf(b.direction) ||
      leftmost(a) - leftmost(b),
  )
  return all[0]
}

/** The cells of the preferred match (see `findWordMatch`), or null. */
export function findWordOnBoard(board: Board, target: string): Pos[] | null {
  return findWordMatch(board, target)?.cells ?? null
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
      : { letter: JUNK_LETTERS[Math.floor(rand() * JUNK_LETTERS.length)], color: "bg-slate-600", kind: "junk" as const },
  )
  const overflow = board[0].some((cell) => cell !== null)
  return { board: [...board.slice(1), junk], overflow }
}

/**
 * Give a fresh piece a surprise: at most one block becomes a gem or a snare.
 * Snares get likelier as the level climbs; gems stay rare.
 */
export function decoratePiece(piece: Piece, level: number, rand: () => number = Math.random, snareMult = 1): Piece {
  const snareChance = Math.min(0.05 + (level - 1) * 0.012, 0.16) * snareMult
  const gemChance = 0.08
  const roll = rand()
  const kind = roll < snareChance ? "snare" : roll < snareChance + gemChance ? "gem" : undefined
  if (!kind) return piece
  const index = Math.floor(rand() * piece.blocks.length)
  return { ...piece, blocks: piece.blocks.map((b, i) => (i === index ? { ...b, kind } : b)) }
}

/** Row offset where `piece` would land if hard-dropped (for the ghost and the drop trail). */
export function landingRow(piece: Piece, board: Board): number {
  const fits = (row: number) =>
    piece.blocks.every((b) => {
      const r = b.row + row
      const c = b.col + piece.col
      return r < ROWS && c >= 0 && c < COLS && (r < 0 || board[r][c] === null)
    })
  let row = piece.row
  while (fits(row + 1)) row++
  return row
}
