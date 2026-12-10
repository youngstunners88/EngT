import { describe, expect, it } from "vitest"
import * as H from "./hazards"
import type { Board } from "./hazards"
import type { WordDirection } from "@/types/game"

const empty = (): Board => Array.from({ length: 20 }, () => Array(10).fill(null))
/** Write `word` starting at (r, c) stepping (dr, dc). */
const write = (b: Board, word: string, r: number, c: number, dr: number, dc: number) =>
  word.split("").forEach((l, i) => (b[r + dr * i][c + dc * i] = { letter: l, color: "x" }))

describe("Word Burst in 8 directions", () => {
  const cases: [WordDirection, number, number][] = [
    ["right", 15, 2],
    ["left", 15, 7],
    ["down", 10, 4],
    ["up", 18, 4],
    ["down-right", 10, 2],
    ["up-left", 18, 7],
    ["down-left", 10, 7],
    ["up-right", 18, 2],
  ]
  for (const [dir, r, c] of cases) {
    it(`finds FISH reading ${dir}, cells in spelling order`, () => {
      const b = empty()
      const [dr, dc] = H.DIRECTIONS[dir]
      write(b, "FISH", r, c, dr, dc)
      const m = H.findWordMatch(b, "fish")
      expect(m?.direction).toBe(dir)
      expect(m?.cells).toEqual([0, 1, 2, 3].map((i) => ({ row: r + dr * i, col: c + dc * i })))
      expect(m!.cells.map((p) => b[p.row][p.col]!.letter).join("")).toBe("FISH")
    })
  }

  it("a palindrome matches once, in normal reading order", () => {
    const b = empty()
    write(b, "LEVEL", 19, 0, 0, 1)
    const all = H.findAllWordMatches(b, "level")
    expect(all.length).toBe(2) // right and left on the same cells…
    const m = H.findWordMatch(b, "level")
    expect(m?.direction).toBe("right") // …but the burst takes it once, as normal reading
    expect(m?.cells[0]).toEqual({ row: 19, col: 0 })
  })

  it("prefers normal reading over reversed over diagonal, even when the others are lower", () => {
    const b = empty()
    write(b, "CAT", 19, 0, 0, 1) // diagonal? no: this is "right" at the very bottom
    const lowRight = H.findWordMatch(b, "cat")
    expect(lowRight?.direction).toBe("right")

    const b2 = empty()
    write(b2, "CAT", 10, 0, 0, 1) // normal, high up
    write(b2, "CAT", 19, 9, 0, -1) // reversed, at the bottom
    write(b2, "CAT", 16, 4, 1, 1) // diagonal, ends at the bottom
    expect(H.findWordMatch(b2, "cat")?.direction).toBe("right")

    const b3 = empty()
    write(b3, "CAT", 19, 9, 0, -1) // reversed
    write(b3, "CAT", 17, 2, 1, 1) // diagonal
    expect(H.findWordMatch(b3, "cat")?.direction).toBe("left")
  })

  it("within the same kind, the match nearest the bottom wins", () => {
    const b = empty()
    write(b, "DOG", 5, 0, 0, 1)
    write(b, "DOG", 19, 6, 0, 1)
    expect(H.findWordMatch(b, "dog")?.cells[0]).toEqual({ row: 19, col: 6 })
    const d = empty()
    write(d, "DOG", 3, 0, 1, 1)
    write(d, "DOG", 17, 5, 1, -1)
    expect(H.findWordMatch(d, "dog")?.cells[0]).toEqual({ row: 17, col: 5 })
  })

  it("a word running off the edge does not match", () => {
    const b = empty()
    write(b, "FIS", 19, 7, 0, 1) // F I S at cols 7..9, the H would be off the board
    expect(H.findWordMatch(b, "fish")).toBeNull()
  })

  it("a diagonal never wraps around the board", () => {
    const b = empty()
    // F(10,8) I(11,9) then S/H at (12,0),(13,1): a wrap would read FISH.
    b[10][8] = { letter: "F", color: "x" }
    b[11][9] = { letter: "I", color: "x" }
    b[12][0] = { letter: "S", color: "x" }
    b[13][1] = { letter: "H", color: "x" }
    expect(H.findWordMatch(b, "fish")).toBeNull()
  })

  it("Sharp Eyes covers reversed and diagonal finds only", () => {
    expect(H.isSharpEyes("right")).toBe(false)
    expect(H.isSharpEyes("down")).toBe(false)
    expect(H.isSharpEyes("left")).toBe(true)
    expect(H.isSharpEyes("up-right")).toBe(true)
  })
})
