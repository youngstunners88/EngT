import { describe, expect, it } from "vitest"
import * as R from "./rules"
import { TETRIS_PIECES } from "@/data/pieces"
import type { GameState, Piece, WordData } from "@/types/game"

const W = (id: string, word: string): WordData => ({ id, word, definition: "" })
const CAT = W("1", "cat")
const FISH = W("7", "fish")

function deps(words: WordData[] = [CAT, FISH]): R.Deps {
  let i = 0
  return { difficulty: "easy", pickWord: () => words[i++ % words.length], rand: () => 0.5, now: () => 1000 }
}

/** A fresh game with its first piece in play. */
function started(): GameState {
  return R.spawn(R.initialState(deps()), deps())
}

/** The template piece of a shape, lettered A, B, C, D, at its spawn position. */
function piece(shape: string): Piece {
  const t = TETRIS_PIECES.find((p) => p.shape === shape)!
  return { row: t.row, col: t.col, color: t.color, shape, size: shape === "I" ? 4 : shape === "O" ? 2 : 3, blocks: t.blocks.map((b, i) => ({ row: b.row, col: b.col, letter: "ABCD"[i] })) }
}

/** Drop the current piece straight down until it rests (without locking). */
function toGround(s: GameState, t: number): GameState {
  let next = s
  while (!R.isGrounded(next)) next = R.fall(next, t)
  return next
}

describe("hold", () => {
  it("puts the piece aside and brings the next one in, once per piece", () => {
    const s = started()
    const first = s.currentPiece!
    const next = s.nextPiece!
    const h = R.hold(s, deps())
    expect(h.holdPiece?.shape).toBe(first.shape)
    expect(h.holdPiece?.blocks.map((b) => b.letter)).toEqual(first.blocks.map((b) => b.letter))
    expect(h.currentPiece).toEqual(next)
    expect(h.holdUsed).toBe(true)
    // Once per piece.
    expect(R.hold(h, deps())).toBe(h)
  })

  it("swaps the held piece back in at the top, turned back to its spawn orientation, letters and gems kept", () => {
    let s: GameState = { ...started(), currentPiece: piece("T") }
    const gemmed = { ...piece("L"), blocks: piece("L").blocks.map((b, i) => (i === 2 ? { ...b, kind: "gem" as const } : b)) }
    s = { ...s, holdPiece: gemmed }
    // Turn and move the T so it is far from its spawn form.
    s = R.turn(R.shift(R.fall(s, 0), 1, 0), 0)
    const h = R.hold(s, deps())
    expect(h.currentPiece).toEqual(gemmed)
    expect(h.currentPiece?.blocks[2].kind).toBe("gem")
    expect(h.holdPiece).toEqual(piece("T"))
    expect(h.holdUsed).toBe(true)
  })

  it("is available again for the next piece, and burns no fuse", () => {
    const s = started()
    const h = R.hold(s, deps())
    expect(h.fuse).toEqual(s.fuse)
    const landed = R.spawn(R.lockPiece(toGround(h, 0), deps()), deps())
    expect(landed.holdUsed).toBe(false)
    expect(landed.holdPiece).toEqual(h.holdPiece)
    expect(landed.fuse.left).toBe(s.fuse.left - 1)
  })

  it("is refused when the piece coming in has no room", () => {
    const blocked = R.emptyBoard()
    for (let c = 0; c < 10; c++) blocked[0][c] = blocked[1][c] = { letter: "X", color: "x" }
    // Empty hold: the next piece can't enter.
    const s = { ...started(), board: blocked, currentPiece: { ...piece("O"), row: 5 } }
    expect(R.hold(s, deps())).toBe(s)
    // Full hold: the held piece can't come back.
    const t = { ...s, holdPiece: piece("I") }
    expect(R.hold(t, deps())).toBe(t)
    expect(R.hold(t, deps()).gameOver).toBe(false)
  })

  it("starts empty and resets with a new game", () => {
    const s = R.initialState(deps())
    expect(s.holdPiece).toBeNull()
    expect(s.holdUsed).toBe(false)
    expect(s.lock).toEqual(R.freshLock())
  })
})

describe("lock delay", () => {
  it("a piece that can't fall waits LOCK_DELAY_MS before it locks", () => {
    let s = toGround(started(), 1000)
    expect(s.lock.since).toBe(1000)
    // Gravity on a grounded piece changes nothing.
    expect(R.fall(s, 1100)).toBe(s)
    expect(R.needsSettle(s, 1000 + R.LOCK_DELAY_MS - 1)).toBe(false)
    expect(R.settle(s, 1000 + R.LOCK_DELAY_MS - 1, deps())).toBe(s)
    s = R.settle(s, 1000 + R.LOCK_DELAY_MS, deps())
    expect(s.currentPiece).toBeNull()
    expect(s.board.flat().filter(Boolean)).toHaveLength(4)
  })

  it("starts the timer when the piece touches down, even before gravity's next step", () => {
    let s = started()
    const ground = toGround(s, 0)
    // Simulate a piece that arrived on the ground without the clock running (e.g. a strike moved the stack).
    s = { ...ground, lock: { ...ground.lock, since: null } }
    expect(R.needsSettle(s, 50)).toBe(true)
    s = R.settle(s, 50, deps())
    expect(s.lock.since).toBe(50)
    expect(s.currentPiece).not.toBeNull()
  })

  it("a move on the ground restarts the delay, up to LOCK_RESETS times at one depth", () => {
    let s = toGround({ ...started(), currentPiece: { ...piece("O"), col: 4 } }, 0)
    let t = 0
    for (let i = 0; i < R.LOCK_RESETS; i++) {
      t += 400
      s = R.shift(s, i % 2 === 0 ? 1 : -1, t)
      expect(s.lock.since).toBe(t)
    }
    expect(s.lock.resets).toBe(R.LOCK_RESETS)
    // Out of resets: moving no longer buys time, so it locks LOCK_DELAY_MS after the last restart.
    const lastRestart = t
    s = R.shift(s, 1, t + 400)
    expect(s.lock.since).toBe(lastRestart)
    expect(R.settle(s, lastRestart + R.LOCK_DELAY_MS, deps()).currentPiece).toBeNull()
  })

  it("reaching a lower row gives the resets back", () => {
    const board = R.emptyBoard()
    board[19][0] = board[19][1] = { letter: "X", color: "x" } // a one-cell ledge under columns 0-1
    let s: GameState = { ...started(), board, currentPiece: { ...piece("O"), col: 0 } }
    s = toGround(s, 0)
    expect(s.currentPiece!.row).toBe(17)
    s = R.shift(s, 1, 100) // half off the ledge: still resting on column 1
    expect(s.lock.resets).toBe(1)
    s = R.shift(s, 1, 200) // off the ledge: in the air, the timer stops
    expect(s.lock.since).toBeNull()
    s = R.fall(s, 300)
    expect(s.lock.resets).toBe(0)
    expect(s.lock.since).toBe(300) // landed on the floor
  })

  it("the timer stops if the ground goes away under the piece", () => {
    const board = R.emptyBoard()
    for (let c = 0; c < 10; c++) board[19][c] = { letter: "X", color: "x" }
    let s: GameState = toGround({ ...started(), board, currentPiece: { ...piece("O"), col: 4 } }, 0)
    expect(s.lock.since).toBe(0)
    s = { ...s, board: R.emptyBoard() } // a Letter Strike cleared the row it was resting on
    expect(R.needsSettle(s, 10)).toBe(true)
    s = R.settle(s, 10, deps())
    expect(s.lock.since).toBeNull()
    expect(s.currentPiece).not.toBeNull()
  })

  it("rotation on the ground counts as a move", () => {
    let s = toGround({ ...started(), currentPiece: { ...piece("T"), col: 4 } }, 0)
    s = R.turn(s, 250)
    expect(s.lock.since).toBe(250)
    expect(s.lock.resets).toBe(1)
  })

  it("a new piece starts with a fresh lock clock", () => {
    const s = toGround(started(), 0)
    const locked = R.settle(s, R.LOCK_DELAY_MS, deps())
    const next = R.spawn(locked, deps())
    expect(next.lock).toEqual(R.freshLock())
  })
})
