import { describe, expect, it } from "vitest"
import type { BoardCell, GameState, Piece, PieceShape, WordData } from "@/types/game"
import { PIECES } from "@/data/pieces"
import {
  BOSS_FUSE,
  type EngineCtx,
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  QUEUE_SIZE,
  SPAWN_DELAY_MS,
  completeTypedWord,
  createGame,
  dropInterval,
  fuseFor,
  hardDrop,
  holdPiece,
  move,
  nextDeadline,
  rotate,
  rotateBlocks,
  shuffledBag,
  softDrop,
  tick,
  toSpawn,
  wordPoints,
} from "./core"
import { COLS, ROWS, fits } from "./hazards"

/** Deterministic RNG (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const WORDS: WordData[] = [
  { id: "w1", word: "cat", definition: "pet" },
  { id: "w2", word: "dog", definition: "pet" },
  { id: "w3", word: "sun", definition: "star" },
]
const BOSS: WordData = { id: "b1", word: "knowledge", definition: "what you know" }

function makeCtx(over: Partial<EngineCtx> = {}): EngineCtx & { picks: { boss: boolean }[] } {
  const picks: { boss: boolean }[] = []
  let i = 0
  return {
    difficulty: "easy",
    rand: seeded(7),
    pickWord: (_exclude, opts) => {
      picks.push(opts)
      return opts.boss ? BOSS : WORDS[i++ % WORDS.length]
    },
    wordBonus: () => 1,
    picks,
    ...over,
  }
}

const cell = (letter = "X", kind?: BoardCell["kind"]): BoardCell => ({ letter, color: "tile-T", kind })

/** Fill a row except the given columns. */
function fillRow(s: GameState, row: number, except: number[] = [], letter = "X") {
  for (let c = 0; c < COLS; c++) s.board[row][c] = except.includes(c) ? null : cell(letter)
}

function pieceOf(shape: PieceShape, row: number, col: number, letters = "ABCD"): Piece {
  const t = PIECES[shape]
  return { shape, rot: 0, row, col, color: t.tile, blocks: t.blocks.map((b, i) => ({ ...b, letter: letters[i] ?? "Z" })) }
}

function cellsOf(p: Piece) {
  return p.blocks.map((b) => `${b.row + p.row}:${b.col + p.col}`).sort()
}

/** Start a game and spawn the first piece. */
function started(ctx = makeCtx()) {
  const s = tick(createGame(ctx, 0), 0, ctx)
  return { s, ctx }
}

describe("rotation", () => {
  it("four clockwise turns return every block (and its letter) to where it started", () => {
    const t = PIECES.T
    const start = t.blocks.map((b, i) => ({ ...b, letter: "ABCD"[i] }))
    let b = start
    for (let i = 0; i < 4; i++) b = rotateBlocks(b, t.box, 1)
    expect(b).toEqual(start)
  })

  it("T turns into the guideline right-pointing state", () => {
    const r = rotateBlocks(PIECES.T.blocks.map((b) => ({ ...b, letter: "" })), 3, 1)
    expect(r.map((b) => `${b.row}:${b.col}`).sort()).toEqual(["0:1", "1:1", "1:2", "2:1"])
  })

  it("the O piece never rotates", () => {
    const { s } = started()
    const o = { ...s, currentPiece: pieceOf("O", 5, 4) }
    expect(rotate(o, 1, 0)).toBe(o)
  })

  it("rotates in place in open space (no drift)", () => {
    const { s } = started()
    let st: GameState = { ...s, currentPiece: pieceOf("T", 8, 4) }
    const before = cellsOf(st.currentPiece!)
    for (let i = 0; i < 4; i++) st = rotate(st, 1, 0)
    expect(cellsOf(st.currentPiece!)).toEqual(before)
  })

  it("kicks off the wall instead of refusing to rotate", () => {
    const { s } = started()
    // Vertical I hugging the left wall (state 3 = left column of its box at col 1 → box col -1).
    let i = { ...pieceOf("I", 5, 0) }
    i = { ...i, blocks: rotateBlocks(rotateBlocks(rotateBlocks(i.blocks, 4, 1), 4, 1), 4, 1), rot: 3, col: -1 }
    expect(fits(i, s.board)).toBe(true)
    const r = rotate({ ...s, currentPiece: i }, 1, 0)
    expect(r.currentPiece!.rot).toBe(0)
    expect(fits(r.currentPiece!, r.board)).toBe(true)
    expect(Math.min(...r.currentPiece!.blocks.map((b) => b.col + r.currentPiece!.col))).toBe(0)
  })

  it("toSpawn undoes rotation and restores the spawn position", () => {
    const p = pieceOf("L", 10, 6, "WXYZ")
    const turned = { ...p, blocks: rotateBlocks(p.blocks, 3, 1), rot: 1 as const }
    const back = toSpawn(turned)
    expect(back.rot).toBe(0)
    expect(back.row).toBe(PIECES.L.row)
    expect(back.col).toBe(PIECES.L.col)
    expect(back.blocks).toEqual(PIECES.L.blocks.map((b, i) => ({ ...b, letter: "WXYZ"[i] })))
  })
})

describe("7-bag", () => {
  it("deals every shape exactly once per seven pieces", () => {
    const rand = seeded(3)
    for (let n = 0; n < 20; n++) expect([...shuffledBag(rand)].sort()).toEqual(["I", "J", "L", "O", "S", "T", "Z"])
  })

  it("the first fourteen pieces of a game contain each shape twice", () => {
    const ctx = makeCtx()
    let s = createGame(ctx, 0)
    const seen: string[] = []
    let t = 0
    while (seen.length < 14) {
      s = tick(s, t, ctx)
      if (s.currentPiece) {
        seen.push(s.currentPiece.shape)
        s = { ...s, board: s.board.map((r) => r.map(() => null)) } // keep the board empty
        s = hardDrop(s, t, ctx)
        s = { ...s, board: s.board.map((r) => r.map(() => null)) }
      }
      t += 1000
    }
    const counts = seen.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {})
    expect(Object.values(counts)).toEqual([2, 2, 2, 2, 2, 2, 2])
  })
})

describe("spawn, gravity and lock delay", () => {
  it("starts with a full queue and spawns on the first tick", () => {
    const ctx = makeCtx()
    const g = createGame(ctx, 0)
    expect(g.queue).toHaveLength(QUEUE_SIZE)
    expect(g.currentPiece).toBeNull()
    expect(g.fuse).toBe(fuseFor("cat", false))
    const s = tick(g, 0, ctx)
    expect(s.currentPiece?.shape).toBe(g.queue[0].shape)
    expect(s.queue).toHaveLength(QUEUE_SIZE)
  })

  it("falls one row per drop interval", () => {
    const { s, ctx } = started()
    const row = s.currentPiece!.row
    const step = dropInterval("easy", 1)
    expect(tick(s, step - 1, ctx).currentPiece!.row).toBe(row)
    expect(tick(s, step, ctx).currentPiece!.row).toBe(row + 1)
  })

  it("waits LOCK_DELAY_MS on the ground, and moving restarts the wait", () => {
    const { s, ctx } = started()
    let st: GameState = { ...s, currentPiece: pieceOf("T", ROWS - 2, 3) }
    st = tick({ ...st, timing: { ...st.timing, gravityAt: 0 } }, 0, ctx) // grounded → timer starts
    expect(st.timing.lockAt).toBe(LOCK_DELAY_MS)
    expect(tick(st, LOCK_DELAY_MS - 1, ctx).currentPiece).not.toBeNull()
    st = move(st, 1, 300) // slide → wait restarts
    expect(st.timing.lockAt).toBe(300 + LOCK_DELAY_MS)
    expect(tick(st, LOCK_DELAY_MS + 100, ctx).currentPiece).not.toBeNull()
    const locked = tick(st, 300 + LOCK_DELAY_MS, ctx)
    expect(locked.currentPiece).toBeNull()
    expect(locked.timing.spawnAt).toBe(300 + LOCK_DELAY_MS + SPAWN_DELAY_MS.base)
  })

  it("caps lock resets so a piece can't be spun forever", () => {
    const { s, ctx } = started()
    let st: GameState = { ...s, currentPiece: pieceOf("T", ROWS - 2, 3) }
    st = tick({ ...st, timing: { ...st.timing, gravityAt: 0 } }, 0, ctx)
    for (let i = 0; i < MAX_LOCK_RESETS + 5; i++) st = move(st, i % 2 === 0 ? 1 : -1, i * 10)
    expect(st.timing.lockResets).toBe(MAX_LOCK_RESETS)
    const lockAt = st.timing.lockAt!
    expect(lockAt).toBe((MAX_LOCK_RESETS - 1) * 10 + LOCK_DELAY_MS)
  })

  it("a fresh soft-drop press on the ground locks; a held repeat does not", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, currentPiece: pieceOf("O", ROWS - 2, 4) }
    expect(softDrop(st, 0, ctx, true).currentPiece).not.toBeNull()
    expect(softDrop(st, 0, ctx, false).currentPiece).toBeNull()
  })

  it("soft drop pays 1 per row, hard drop 2 per row", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, score: 0, currentPiece: pieceOf("T", 0, 3, "XXXX") }
    expect(softDrop(st, 0, ctx).score).toBe(1)
    const h = hardDrop(st, 0, ctx) // T's lowest block is row 1 of its box → lands with row = 18
    expect(h.score).toBe(2 * 18)
    expect(h.events.find((e) => e.type === "crash")?.count).toBe(18)
    expect(h.events.some((e) => e.type === "lock")).toBe(false)
    expect(h.currentPiece).toBeNull()
    expect(h.stats.pieces).toBe(1)
  })

  it("game over when the spawn is blocked", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, currentPiece: null, timing: { ...s.timing, spawnAt: 0 } }
    for (let r = 0; r < 3; r++) fillRow(st, r, [0])
    expect(tick(st, 0, ctx).gameOver).toBe(true)
  })

  it("nextDeadline points at the work tick() will do", () => {
    const { s } = started()
    expect(nextDeadline(s)).toBe(s.timing.gravityAt)
    expect(nextDeadline({ ...s, currentPiece: null, timing: { ...s.timing, spawnAt: 42 } })).toBe(42)
    expect(nextDeadline({ ...s, gameOver: true })).toBe(Infinity)
  })
})

describe("hold", () => {
  it("first hold stows the piece and brings out the next one; only once per piece", () => {
    const { s, ctx } = started()
    const first = s.currentPiece!.shape
    const next = s.queue[0].shape
    const h = holdPiece(s, 0, ctx)
    expect(h.hold?.shape).toBe(first)
    expect(h.currentPiece?.shape).toBe(next)
    expect(h.holdUsed).toBe(true)
    expect(holdPiece(h, 0, ctx)).toBe(h)
  })

  it("after a lock, hold swaps the held piece back in at spawn", () => {
    const { s, ctx } = started()
    const first = s.currentPiece!.shape
    let st = holdPiece(s, 0, ctx)
    st = hardDrop(st, 0, ctx)
    st = tick(st, 1000, ctx)
    const current = st.currentPiece!.shape
    const swapped = holdPiece(st, 1000, ctx)
    expect(swapped.currentPiece!.shape).toBe(first)
    expect(swapped.currentPiece!.row).toBe(PIECES[first].row)
    expect(swapped.hold!.shape).toBe(current)
  })
})

describe("clears and scoring", () => {
  it("line points follow 100/300/500/800 × level and a quake gets the big hit-stop", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, score: 0 }
    // Four rows open only in column 9, and a vertical I (box column 2, so col 7) to fill it.
    for (let r = ROWS - 4; r < ROWS; r++) fillRow(st, r, [9])
    const vertical: Piece = { ...pieceOf("I", ROWS - 4, 7, "QQQQ"), rot: 1 }
    vertical.blocks = rotateBlocks(vertical.blocks, 4, 1)
    const r = hardDrop({ ...st, currentPiece: vertical }, 0, ctx)
    expect(r.lines).toBe(4)
    const lines = r.events.find((e) => e.type === "lines")!
    expect(lines.count).toBe(4)
    expect(lines.points).toBe(800)
    expect(r.stats.quakes).toBe(1)
    expect(r.timing.spawnAt).toBe(SPAWN_DELAY_MS.big)
    expect(r.events.some((e) => e.type === "perfect")).toBe(true)
  })

  it("two gems in one clear are a jackpot", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, score: 0 }
    fillRow(st, ROWS - 1, [4, 5])
    st.board[ROWS - 1][0] = cell("G", "gem")
    st.board[ROWS - 1][9] = cell("G", "gem")
    fillRow(st, ROWS - 2, [4, 5])
    const r = hardDrop({ ...st, currentPiece: pieceOf("O", 0, 4, "XXXX") }, 0, ctx)
    const jackpot = r.events.find((e) => e.type === "jackpot")
    expect(jackpot?.count).toBe(2)
    expect(jackpot?.points).toBe(250 * 2 * 2)
    expect(r.stats.jackpots).toBe(1)
  })

  it("spelling the target on the board bursts it and brings a new word", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, score: 0 }
    st.board[ROWS - 1][0] = cell("C")
    st.board[ROWS - 1][1] = cell("A")
    // An O piece carrying T in its bottom-left lands at row 18..19, col 2..3 → "CAT" on the floor row.
    const o = pieceOf("O", 0, 2, "XXTX")
    const r = hardDrop({ ...st, currentPiece: o }, 0, ctx)
    const burst = r.events.find((e) => e.type === "word-burst")
    expect(burst?.word).toBe("cat")
    expect(r.wordsCompleted).toBe(1)
    expect(r.wordResult).toMatchObject({ seq: 1, how: "burst", word: { id: "w1" } })
    expect(r.targetWord.id).toBe("w2")
    expect(r.fuse).toBe(fuseFor("dog", false))
    expect(r.streak).toBe(1)
  })

  it("typing the target strikes its letters, lowest first", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s }
    st.board[ROWS - 1][0] = cell("C")
    st.board[ROWS - 1][5] = cell("T")
    st.board[ROWS - 2][5] = cell("A")
    st.board[ROWS - 1][9] = cell("Q")
    const r = completeTypedWord(st, 0, ctx)
    expect(r.board[ROWS - 1][0]).toBeNull()
    expect(r.board[ROWS - 1][9]?.letter).toBe("Q")
    expect(r.events.find((e) => e.type === "letter-strike")?.count).toBe(3)
    expect(r.wordResult).toMatchObject({ how: "strike", word: { id: "w1" } })
    expect(r.score).toBe(wordPoints("cat", 1))
  })

  it("the word bonus scales the word's points", () => {
    const ctx = makeCtx({ wordBonus: () => 1.5 })
    const { s } = started(ctx)
    expect(completeTypedWord(s, 0, ctx).score).toBe(wordPoints("cat", 1, 1.5))
  })

  it("a snare raises the floor unless its own line clears", () => {
    const { s, ctx } = started()
    const snareO: Piece = { ...pieceOf("O", 0, 0, "XXXX"), blocks: pieceOf("O", 0, 0, "XXXX").blocks.map((b, i) => (i === 3 ? { ...b, kind: "snare" as const } : b)) }
    const sprung = hardDrop({ ...s, streak: 2, currentPiece: snareO }, 0, ctx)
    expect(sprung.events.find((e) => e.type === "snare")?.brokeStreak).toBe(true)
    expect(sprung.streak).toBe(0)
    expect(sprung.board[ROWS - 1].filter((c) => c?.kind === "junk")).toHaveLength(COLS - 1)

    const st: GameState = { ...s }
    fillRow(st, ROWS - 1, [0, 1])
    const defused = hardDrop({ ...st, currentPiece: snareO }, 0, ctx)
    expect(defused.events.some((e) => e.type === "defused")).toBe(true)
    expect(defused.events.some((e) => e.type === "snare")).toBe(false)
  })
})

describe("the word fuse", () => {
  it("times the word out after its fuse burns down", () => {
    const { s, ctx } = started()
    let st: GameState = { ...s, fuse: 1, streak: 3, currentPiece: pieceOf("T", 0, 3, "XXXX") }
    st = hardDrop(st, 0, ctx)
    const ev = st.events.find((e) => e.type === "word-timeout")
    expect(ev?.word).toBe("cat")
    expect(ev?.brokeStreak).toBe(true)
    expect(st.streak).toBe(0)
    expect(st.wordResult).toMatchObject({ how: "timeout", word: { id: "w1" } })
    expect(st.learnedWords).toHaveLength(0)
    expect(st.targetWord.id).toBe("w2")
  })

  it("burns one piece per lock, and a new word gets a fresh fuse", () => {
    const { s, ctx } = started()
    const st: GameState = { ...s, currentPiece: pieceOf("T", 0, 3, "XXXX") }
    expect(hardDrop(st, 0, ctx).fuse).toBe(s.fuse - 1)
    const done = completeTypedWord({ ...st, fuse: 2 }, 0, ctx)
    expect(done.fuse).toBe(fuseFor(done.targetWord.word, false))
    expect(done.fuseMax).toBe(done.fuse)
  })
})

describe("boss words", () => {
  it("reaching level 5 brings a boss word with a short fuse; spelling it wipes three rows", () => {
    const { s, ctx } = started()
    // Each word counts as two lines toward the level: the 20th word reaches level 5.
    let st: GameState = { ...s, wordsCompleted: 19 }
    st = completeTypedWord(st, 0, ctx)
    expect(st.level).toBe(5)
    expect(st.boss).toBe(true)
    expect(st.targetWord.id).toBe("b1")
    expect(st.fuse).toBe(BOSS_FUSE)
    expect(ctx.picks.at(-1)).toEqual({ boss: true })
    expect(st.events.some((e) => e.type === "boss")).toBe(true)
    expect(st.nextBossLevel).toBe(10)

    for (let r = ROWS - 3; r < ROWS; r++) fillRow(st, r, [4])
    const down = completeTypedWord(st, 0, ctx)
    const ev = down.events.find((e) => e.type === "boss-down")
    expect(ev?.points).toBe(2000 * 5)
    expect(down.board.slice(ROWS - 3).every((row) => row.every((c) => c === null))).toBe(true)
    expect(down.boss).toBe(false)
    expect(down.wordResult).toMatchObject({ boss: true, how: "strike" })
  })
})
