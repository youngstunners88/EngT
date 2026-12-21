/**
 * Bonus words (engine, pure): real English words the player builds that are not the target. After a piece locks, every
 * row, column and diagonal through the new cells is read in both directions; a run of ≥ minLen letters that the
 * injected `isWord` accepts, and that uses at least one cell of the piece that just locked, is a candidate.
 *
 * The engine never imports the dictionary or the blocklist: `isWord` is injected (Deps.isBonusWord), already
 * blocklist-filtered. Without it the feature is off.
 */
import type { WordDirection } from "@/types/game"
import { type Board, DIRECTIONS, type Pos } from "./hazards"

export interface BonusMatch {
  word: string
  direction: WordDirection
  /** Cells in spelling order. */
  cells: Pos[]
}

/** The 4 axes; each is read forwards and backwards (8 directions). */
const AXES: [WordDirection, WordDirection][] = [
  ["right", "left"],
  ["down", "up"],
  ["down-right", "up-left"],
  ["down-left", "up-right"],
]

export interface ScanOptions {
  minLen?: number
  maxLen?: number
  /** Words never reported (the current target: it is a Word Burst, not a bonus). */
  exclude?: Set<string>
}

/**
 * Every dictionary word through the new cells, longest first. A word wholly inside a longer found word on the same
 * line (TEN inside TENT) is dropped, so one stretch of letters scores once.
 */
export function scanBonusWords(board: Board, newCells: Pos[], isWord: (w: string) => boolean, opts: ScanOptions = {}): BonusMatch[] {
  const minLen = opts.minLen ?? 3
  const maxLen = opts.maxLen ?? 10
  const rows = board.length
  const cols = board[0]?.length ?? 0
  const isNew = new Set(newCells.map((p) => `${p.row}:${p.col}`))
  const letter = (r: number, c: number) => board[r]?.[c]?.letter?.toLowerCase() ?? null
  const seen = new Set<string>()
  const found: BonusMatch[] = []

  for (const cell of newCells) {
    for (const [fwd, back] of AXES) {
      const [dr, dc] = DIRECTIONS[fwd]
      // Walk back to the start of the letter run on this axis, then collect it forwards.
      let r = cell.row
      let c = cell.col
      while (r - dr >= 0 && r - dr < rows && c - dc >= 0 && c - dc < cols && letter(r - dr, c - dc)) {
        r -= dr
        c -= dc
      }
      const run: Pos[] = []
      while (r >= 0 && r < rows && c >= 0 && c < cols && letter(r, c)) {
        run.push({ row: r, col: c })
        r += dr
        c += dc
      }
      if (run.length < minLen) continue
      const runKey = `${fwd}:${run[0].row}:${run[0].col}`
      if (seen.has(runKey)) continue
      seen.add(runKey)
      const text = run.map((p) => letter(p.row, p.col)).join("")
      for (let i = 0; i < run.length; i++) {
        for (let len = minLen; len <= maxLen && i + len <= run.length; len++) {
          const cells = run.slice(i, i + len)
          if (!cells.some((p) => isNew.has(`${p.row}:${p.col}`))) continue
          const forward = text.slice(i, i + len)
          const backward = forward.split("").reverse().join("")
          if (isWord(forward) && !opts.exclude?.has(forward)) found.push({ word: forward, direction: fwd, cells })
          if (backward !== forward && isWord(backward) && !opts.exclude?.has(backward)) found.push({ word: backward, direction: back, cells: [...cells].reverse() })
        }
      }
    }
  }

  // Longest first, normal reading before reversed before diagonal (same preference as Word Burst); then drop any word
  // whose cells all sit inside an already-kept word on the same axis (TEN inside TENT; TIN = NIT read backwards).
  found.sort((a, b) => b.word.length - a.word.length || KIND_ORDER.indexOf(a.direction) - KIND_ORDER.indexOf(b.direction) || a.word.localeCompare(b.word))
  const kept: BonusMatch[] = []
  const key = (p: Pos) => `${p.row}:${p.col}`
  for (const m of found) {
    const inside = kept.some((k) => axisOf(k.direction) === axisOf(m.direction) && m.cells.every((p) => k.cells.some((q) => key(q) === key(p))))
    const dup = kept.some((k) => k.word === m.word)
    if (!inside && !dup) kept.push(m)
  }
  return kept
}

const axisOf = (d: WordDirection) => AXES.findIndex((a) => a.includes(d))
const KIND_ORDER: WordDirection[] = ["right", "down", "left", "up", "down-right", "down-left", "up-right", "up-left"]

/** Score for a bonus word: letters × 30 × level (owner-tunable). A real word built by accident is worth celebrating. */
export const bonusPoints = (word: string, level: number) => word.length * 30 * level
/** At most this many bonus words score per lock (longest first). */
export const BONUS_PER_LOCK = 2
