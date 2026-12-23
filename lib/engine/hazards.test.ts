import { describe, expect, it } from "vitest"
import type { BoardCell, Piece } from "@/types/game"
import {
  type Board,
  COLS,
  DANGER_HEIGHT,
  ROWS,
  bottomRowCells,
  countCells,
  decoratePiece,
  findWordOnBoard,
  fits,
  gemsAmong,
  gemsInRows,
  isDanger,
  landingRow,
  pickStrikeCells,
  removeCellsWithGravity,
  riseJunkRow,
  snareChance,
  stackHeight,
} from "./hazards"

const empty = (): Board => Array.from({ length: ROWS }, () => Array<BoardCell | null>(COLS).fill(null))
const cell = (letter: string, kind?: BoardCell["kind"]): BoardCell => ({ letter, color: "tile-T", kind })
function write(board: Board, row: number, col: number, text: string, dir: "across" | "down" = "across") {
  for (let i = 0; i < text.length; i++) {
    if (dir === "across") board[row][col + i] = cell(text[i])
    else board[row + i][col] = cell(text[i])
  }
}
const piece = (blocks: [number, number][], row: number, col: number): Piece => ({
  shape: "T",
  rot: 0,
  row,
  col,
  color: "tile-T",
  blocks: blocks.map(([r, c]) => ({ row: r, col: c, letter: "X" })),
})

describe("findWordOnBoard", () => {
  it("finds the word left→right and top→bottom, case-insensitively", () => {
    const b = empty()
    write(b, 19, 2, "cat")
    expect(findWordOnBoard(b, "CAT")).toEqual([
      { row: 19, col: 2 },
      { row: 19, col: 3 },
      { row: 19, col: 4 },
    ])
    const d = empty()
    write(d, 15, 7, "DOG", "down")
    expect(findWordOnBoard(d, "dog")).toEqual([
      { row: 15, col: 7 },
      { row: 16, col: 7 },
      { row: 17, col: 7 },
    ])
  })

  it("does not read backwards, diagonally, or across a gap", () => {
    const b = empty()
    write(b, 19, 0, "TAC")
    b[19][5] = cell("C")
    b[18][6] = cell("A")
    b[17][7] = cell("T")
    write(b, 10, 0, "CA")
    write(b, 10, 3, "T")
    expect(findWordOnBoard(b, "cat")).toBeNull()
  })

  it("prefers the match nearest the floor", () => {
    const b = empty()
    write(b, 12, 0, "SUN")
    write(b, 18, 4, "SUN")
    expect(findWordOnBoard(b, "sun")?.[0]).toEqual({ row: 18, col: 4 })
  })

  it("an empty target never matches", () => {
    expect(findWordOnBoard(empty(), "")).toBeNull()
  })
})

describe("pickStrikeCells", () => {
  it("takes up to max cells carrying the target's letters, lowest rows first, snares first in a row", () => {
    const b = empty()
    write(b, 19, 0, "CXA")
    b[19][5] = cell("T", "snare")
    write(b, 17, 0, "TTT")
    const hits = pickStrikeCells(b, "cat", 4)
    expect(hits[0]).toEqual({ row: 19, col: 5 }) // the snare
    expect(hits).toHaveLength(4)
    expect(hits.slice(1, 3)).toEqual([
      { row: 19, col: 0 },
      { row: 19, col: 2 },
    ])
    expect(hits[3].row).toBe(17)
  })

  it("returns nothing on a board without the letters", () => {
    const b = empty()
    write(b, 19, 0, "XYZ")
    expect(pickStrikeCells(b, "cat", 3)).toEqual([])
  })
})

describe("removeCellsWithGravity", () => {
  it("drops what was above a removed cell, keeping holes elsewhere", () => {
    const b = empty()
    b[19][0] = cell("A")
    b[18][0] = cell("B")
    b[16][0] = cell("C") // hole at row 17 stays a hole
    const next = removeCellsWithGravity(b, [{ row: 19, col: 0 }])
    expect(next[19][0]?.letter).toBe("B")
    expect(next[18][0]).toBeNull()
    expect(next[17][0]?.letter).toBe("C")
    expect(countCells(next)).toBe(2)
  })
})

describe("stack height and danger", () => {
  it("measures from the floor", () => {
    const b = empty()
    expect(stackHeight(b)).toBe(0)
    b[19][3] = cell("A")
    expect(stackHeight(b)).toBe(1)
    b[ROWS - DANGER_HEIGHT][3] = cell("A")
    expect(stackHeight(b)).toBe(DANGER_HEIGHT)
    expect(isDanger(b)).toBe(true)
  })
})

describe("riseJunkRow", () => {
  it("pushes the stack up by one junk row with a single gap", () => {
    const b = empty()
    b[19][0] = cell("Q")
    const { board, overflow } = riseJunkRow(b, () => 0.35)
    expect(overflow).toBe(false)
    expect(board[18][0]?.letter).toBe("Q")
    const junk = board[19]
    expect(junk.filter((c) => c === null)).toHaveLength(1)
    expect(junk[3]).toBeNull() // gap = floor(0.35 × 10)
    expect(junk.filter((c) => c?.kind === "junk")).toHaveLength(COLS - 1)
  })

  it("overflows when the top row is occupied", () => {
    const b = empty()
    b[0][4] = cell("Q")
    expect(riseJunkRow(b, () => 0).overflow).toBe(true)
  })
})

describe("gems", () => {
  it("are counted among cells and on rows", () => {
    const b = empty()
    b[19][1] = cell("G", "gem")
    b[19][2] = cell("A")
    b[18][5] = cell("G", "gem")
    expect(gemsAmong(b, [{ row: 19, col: 1 }, { row: 19, col: 2 }])).toHaveLength(1)
    expect(gemsInRows(b, [18, 19])).toHaveLength(2)
  })
})

describe("snares and decoration", () => {
  it("snare chance climbs with the level, caps, and doubles during a boss", () => {
    expect(snareChance(1)).toBeCloseTo(0.05)
    expect(snareChance(5)).toBeGreaterThan(snareChance(2))
    expect(snareChance(50)).toBe(0.16)
    expect(snareChance(1, true)).toBeCloseTo(0.1)
    expect(snareChance(50, true)).toBe(0.3)
  })

  it("decoratePiece marks at most one block", () => {
    const p = piece([[0, 0], [0, 1], [1, 0], [1, 1]], 0, 0)
    const rolls = [0.01, 0.5] // snare roll, then block index 2
    let i = 0
    const snared = decoratePiece(p, 1, () => rolls[i++])
    expect(snared.blocks.map((b) => b.kind)).toEqual([undefined, undefined, "snare", undefined])
    const gem = decoratePiece(p, 1, () => 0.06) // past the 5% snare chance, inside the 8% gem chance
    expect(gem.blocks.filter((b) => b.kind === "gem")).toHaveLength(1)
    expect(decoratePiece(p, 1, () => 0.99)).toBe(p)
  })
})

describe("fits and landingRow", () => {
  it("walls and floor are solid; the space above the board is open", () => {
    const b = empty()
    const bar = piece([[0, 0], [0, 1], [0, 2], [0, 3]], 0, 0)
    expect(fits(bar, b)).toBe(true)
    expect(fits({ ...bar, col: -1 }, b)).toBe(false)
    expect(fits({ ...bar, col: 7 }, b)).toBe(false)
    expect(fits({ ...bar, row: -3 }, b)).toBe(true)
    expect(fits({ ...bar, row: ROWS }, b)).toBe(false)
    b[5][2] = cell("A")
    expect(fits({ ...bar, row: 5 }, b)).toBe(false)
  })

  it("lands on the floor or on the stack", () => {
    const b = empty()
    const sq = piece([[0, 0], [0, 1], [1, 0], [1, 1]], 0, 4)
    expect(landingRow(sq, b)).toBe(ROWS - 2)
    b[15][5] = cell("A")
    expect(landingRow(sq, b)).toBe(13)
  })
})

describe("bottomRowCells", () => {
  it("lists only occupied cells in the bottom rows", () => {
    const b = empty()
    b[19][0] = cell("A")
    b[18][9] = cell("B")
    b[17][4] = cell("C")
    expect(bottomRowCells(b, 2)).toEqual([
      { row: 18, col: 9 },
      { row: 19, col: 0 },
    ])
  })
})
