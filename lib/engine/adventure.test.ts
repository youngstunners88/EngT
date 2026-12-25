import { describe, expect, it } from "vitest"
import * as A from "./adventure"
import type { Board } from "./hazards"

const empty = (): Board => Array.from({ length: 20 }, () => Array(10).fill(null))
const put = (b: Board, r: number, c: number, letter: string, kind?: "gem" | "snare" | "junk") => {
  b[r][c] = { letter, color: "x", kind }
}

describe("adventure rules", () => {
  it("fuse shrinks with level and on boss floors", () => {
    expect(A.fuseFor(1, false)).toBe(10)
    expect(A.fuseFor(3, false)).toBe(9)
    expect(A.fuseFor(20, false)).toBe(6)
    expect(A.fuseFor(3, true)).toBe(7)
    expect(A.fuseFor(30, true)).toBe(4)
    expect(A.fuseWarnAt(10)).toBe(3)
  })
  it("boss every third floor", () => {
    expect([1, 2, 3, 4, 6].map(A.isBossFloor)).toEqual([false, false, true, false, true])
  })
  it("voice blast takes matching letters in the bottom half", () => {
    const b = empty()
    put(b, 19, 0, "F"); put(b, 19, 1, "I"); put(b, 18, 4, "S"); put(b, 15, 2, "H"); put(b, 12, 2, "Z")
    put(b, 5, 0, "F") // top half: only used to top up
    const cells = A.voiceBlastCells(b, "fish")
    const keys = cells.map((p) => `${p.row}:${p.col}`)
    expect(keys).toEqual(expect.arrayContaining(["19:0", "19:1", "18:4", "15:2", "5:0", "12:2"]))
    expect(cells.length).toBe(6) // only 6 cells exist; min would be 8
  })
  it("voice blast tops up to 2× word length", () => {
    const b = empty()
    for (let c = 0; c < 10; c++) put(b, 19, c, "Q")
    put(b, 19, 0, "C")
    expect(A.voiceBlastCells(b, "cat").length).toBe(6)
  })
  it("hype tips into fever and empties", () => {
    expect(A.addHype(70, 35, false)).toEqual({ hype: 0, fever: true })
    expect(A.addHype(10, 35, false)).toEqual({ hype: 45, fever: false })
    expect(A.addHype(50, 35, true)).toEqual({ hype: 50, fever: false })
  })
  it("junk cells are found", () => {
    const b = empty()
    put(b, 19, 0, "E", "junk"); put(b, 19, 1, "A")
    expect(A.junkCells(b)).toEqual([{ row: 19, col: 0 }])
  })
  it("summon is bounded", () => {
    expect(A.summonMs(3)).toBe(3060)
    expect(A.summonMs(20)).toBe(5600)
  })
})
