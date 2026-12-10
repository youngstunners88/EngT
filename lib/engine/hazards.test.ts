import { describe, expect, it } from "vitest"
import * as H from "./hazards"
import type { Board } from "./hazards"
import type { Piece } from "@/types/game"

const empty = (): Board => Array.from({ length: 20 }, () => Array(10).fill(null))
const put = (b: Board, r: number, c: number, letter: string, kind?: "gem" | "snare" | "junk") => {
  b[r][c] = { letter, color: "x", kind }
}

describe("hazards", () => {
  it("finds a word left→right (and, since 2026-12-09, backwards too: see hazards.directions.test.ts)", () => {
    const b = empty()
    "CAT".split("").forEach((l, i) => put(b, 19, 2 + i, l))
    put(b, 18, 3, "Z")
    expect(H.findWordOnBoard(b, "cat")).toEqual([{ row: 19, col: 2 }, { row: 19, col: 3 }, { row: 19, col: 4 }])
    // Was `toBeNull()` (reading order only). The owner asked for all 8 directions: TAC now reads right→left.
    expect(H.findWordOnBoard(b, "tac")).toEqual([{ row: 19, col: 4 }, { row: 19, col: 3 }, { row: 19, col: 2 }])
    const after = H.removeCellsWithGravity(b, H.findWordOnBoard(b, "cat")!)
    expect(after[19][3]?.letter).toBe("Z")
    expect(after[18][3]).toBeNull()
  })
  it("finds a word top→bottom", () => {
    const b = empty()
    put(b, 17, 0, "D"); put(b, 18, 0, "O"); put(b, 19, 0, "G")
    expect(H.findWordOnBoard(b, "dog")?.length).toBe(3)
  })
  it("gravity preserves other holes", () => {
    const b = empty()
    put(b, 19, 0, "A"); put(b, 17, 0, "B")
    const g = H.removeCellsWithGravity(b, [{ row: 19, col: 0 }])
    expect(g[18][0]?.letter).toBe("B")
    expect(g[19][0]).toBeNull()
  })
  it("strikes lowest first, snares first", () => {
    const b = empty()
    put(b, 19, 0, "C"); put(b, 19, 1, "Q"); put(b, 18, 0, "A"); put(b, 19, 5, "T", "snare")
    const s = H.pickStrikeCells(b, "cat", 3)
    expect(s.length).toBe(3)
    expect(s[0].col).toBe(5)
    const r = H.riseJunkRow(b, () => 0)
    expect(r.board[19][0]).toBeNull()
    expect(r.board[19][1]?.kind).toBe("junk")
    expect(r.board[18][0]?.letter).toBe("C")
    expect(r.overflow).toBe(false)
  })
  it("danger at height 14", () => {
    const b = empty()
    put(b, 6, 0, "X")
    expect(H.stackHeight(b)).toBe(14)
    expect(H.isDanger(b)).toBe(true)
  })
  it("decorates pieces by roll", () => {
    const p: Piece = { row: 0, col: 3, color: "c", blocks: [{ row: 0, col: 0, letter: "A" }, { row: 0, col: 1, letter: "B" }] }
    expect(H.decoratePiece(p, 1, () => 0.01).blocks.some((x) => x.kind === "snare")).toBe(true)
    expect(H.decoratePiece(p, 1, () => 0.1).blocks.some((x) => x.kind === "gem")).toBe(true)
    expect(H.decoratePiece(p, 1, () => 0.9)).toBe(p)
  })
  it("landingRow drops to the floor", () => {
    const p: Piece = { row: 0, col: 0, color: "c", blocks: [{ row: 0, col: 0, letter: "A" }] }
    expect(H.landingRow(p, empty())).toBe(19)
  })
})
