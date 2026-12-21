import { describe, expect, it } from "vitest"
import * as R from "./rules"
import type { GameState, WordData } from "@/types/game"

const W = (id: string, word: string): WordData => ({ id, word, definition: "" })
const FISH = W("7", "fish")
const CAT = W("1", "cat")

function deps(words: WordData[] = [CAT, FISH]): R.Deps {
  let i = 0
  return { difficulty: "easy", pickWord: () => words[i++ % words.length], rand: () => 0.5, now: () => 1000 }
}

function withBoard(s: GameState, rows: Record<number, string>): GameState {
  const board = R.emptyBoard()
  for (const [r, text] of Object.entries(rows)) text.split("").forEach((ch, c) => ch !== "." && (board[+r][c] = { letter: ch, color: "x" }))
  return { ...s, board }
}

/** A single-block piece at (row, col) with a letter, ready to lock. */
function dot(s: GameState, row: number, col: number, letter = "Q", kind?: "snare" | "gem"): GameState {
  return { ...s, currentPiece: { row, col, color: "c", size: 1, blocks: [{ row: 0, col: 0, letter, kind }] } }
}

describe("rules", () => {
  it("starts with a summoned word, full fuse and 3 hearts", () => {
    const s = R.initialState(deps())
    expect(s.targetWord).toEqual(CAT)
    expect(s.fuse).toEqual({ left: 10, total: 10 })
    expect(s.courage).toBe(3)
    expect(s.events[0].type).toBe("word-summoned")
  })

  it("saying the word banks speaking points and fills hype, but the word and its cells stay", () => {
    let s = withBoard(R.initialState(deps()), { 19: "CATQQQQQ.Q", 18: "AT........" })
    const board = s.board
    s = R.speak(s, "correct", deps([FISH]))
    const blast = s.events.find((e) => e.type === "voice-blast")!
    expect(blast.points).toBe(300) // 3 letters × 100
    expect(blast.freezeMs).toBeGreaterThan(0)
    expect(s.board).toBe(board) // nothing leaves the board
    expect(s.hype).toBe(35)
    expect(s.speakPoints).toBe(300)
    expect(s.score).toBe(300)
    expect(s.said).toBe("spoken")
    expect(s.wordSeq).toBe(1) // same encounter: still has to be built
    expect(s.targetWord).toEqual(CAT)
    expect(s.history).toHaveLength(0)
    // Paid once per encounter.
    expect(R.speak(s, "correct", deps())).toBe(s)
    // Building it afterwards resolves it, marked as said; nothing is shown as missed.
    s = R.typed(s, deps([FISH]))
    expect(s.history[0]).toMatchObject({ how: "typed", said: "spoken", word: "cat" })
    expect(s.events.some((e) => e.type === "speak-missed")).toBe(false)
    expect(s.said).toBeNull()
    expect(s.targetWord).toEqual(FISH)
  })

  it("a word built without being said shows the speaking points that slipped away", () => {
    let s = withBoard(R.initialState(deps()), { 19: "CATQQQQQ.Q" })
    s = R.typed(s, deps([FISH]))
    const missed = s.events.find((e) => e.type === "speak-missed")!
    expect(missed.points).toBe(300)
    expect(s.speakMissed).toBe(300)
    expect(s.speakPoints).toBe(0)
  })

  it("typing pays less and does not fill hype", () => {
    let s = withBoard(R.initialState(deps()), { 19: "CATQQQQQ.Q" })
    s = R.typed(s, deps([FISH]))
    expect(s.hype).toBe(0)
    expect(s.score).toBe(500)
    expect(s.history[0].how).toBe("typed")
  })

  it("three spoken words tip into Fever, which doubles points", () => {
    let s = R.initialState(deps())
    const sayAndType = (st: GameState) => R.typed(R.speak(st, "correct", deps()), deps())
    s = sayAndType(s)
    s = sayAndType(s)
    expect(s.fever).toBe(false)
    s = R.speak(s, "correct", deps())
    expect(s.fever).toBe(true)
    expect(s.hype).toBe(0)
    const before = s.score
    s = R.typed(s, deps())
    expect(s.score - before).toBe(500 * 3 * 2)
    expect(R.endFever(s).fever).toBe(false)
  })

  it("close attempts give a little hype and no cost", () => {
    const s = R.speakClose(R.initialState(deps()))
    expect(s.hype).toBe(10)
    expect(s.courage).toBe(3)
    expect(s.events.at(-1)?.type).toBe("speech-close")
  })

  it("the fuse burns per piece, warns, then runs out with no penalty: the word comes back later", () => {
    let s = R.initialState(deps())
    const types: string[] = []
    for (let i = 0; i < 10; i++) {
      s = R.lockPiece(dot(s, 0, i % 10), deps([FISH, CAT]))
      types.push(...s.events.map((e) => e.type))
    }
    expect(types).toContain("fuse-warning")
    expect(types).toContain("fuse-out")
    expect(types).toContain("speak-missed")
    expect(types).not.toContain("gloom-surge")
    expect(types).not.toContain("courage-lost")
    expect(s.courage).toBe(3)
    expect(s.speakMissed).toBe(300)
    expect(s.history.at(-1)).toMatchObject({ how: "missed", word: "cat" })
    expect(s.comeback).toEqual(CAT)
    expect(s.wordSeq).toBe(2)
    expect(s.board.flat().some((c) => c?.kind === "junk")).toBe(false)
  })

  it("a fuse running out after the word was said keeps the speaking points and counts as spoken", () => {
    let s = R.speak({ ...R.initialState(deps()), fuse: { left: 1, total: 10 } }, "correct", deps())
    s = R.lockPiece(dot(s, 0, 0), deps([FISH]))
    expect(s.speakPoints).toBe(300)
    expect(s.speakMissed).toBe(0)
    expect(s.events.some((e) => e.type === "speak-missed")).toBe(false)
    expect(s.history.at(-1)).toMatchObject({ how: "spoken", word: "cat" })
    expect(s.comeback).toBeNull()
  })

  it("the missed word comes back after the next one", () => {
    let s: GameState = { ...R.initialState(deps()), comeback: CAT, targetWord: FISH }
    s = R.typed(s, deps([W("5", "tree")]))
    expect(s.targetWord).toEqual(CAT)
    expect(s.comeback).toBeNull()
  })

  it("only a buried stack ends the run: timeouts never do", () => {
    let s = { ...R.initialState(deps()), courage: 1, fuse: { left: 1, total: 10 } }
    for (let i = 0; i < 40; i++) {
      s = R.lockPiece(dot(s, 0, i % 10), deps())
      expect(s.gameOver).toBe(false)
    }
  })

  it("a snare springing in danger raises the floor but costs no courage", () => {
    let s = withBoard(R.initialState(deps()), { 6: "Q........." })
    s = { ...s, danger: true }
    s = R.lockPiece(dot(s, 0, 5, "Q", "snare"), deps())
    expect(s.courage).toBe(3)
    expect(s.events.map((e) => e.type)).toContain("snare")
    expect(s.events.map((e) => e.type)).not.toContain("courage-lost")
  })

  it("boss floors: spawn with a long word, voice hits for 34, defeat bursts junk", () => {
    let s = { ...R.initialState(deps()), level: 2, wordsCompleted: 4, lines: 0, courage: 2 }
    s = R.typed(s, deps()) // 5 words → level 2 still ((0+10)/10)+1 = 2
    s = { ...s, wordsCompleted: 9 }
    s = R.typed(s, deps()) // 10 words → level 3: boss
    expect(s.level).toBe(3)
    expect(s.boss).toEqual({ hp: 100, floor: 3 })
    expect(s.targetWord.word.length).toBeGreaterThanOrEqual(6)
    expect(s.fuse.total).toBe(7)
    s = withBoard(s, { 19: "E.EEEEEEEE" })
    s = { ...s, board: s.board.map((row) => row.map((c) => (c ? { ...c, kind: "junk" as const } : c))) }
    s = R.speak(s, "correct", deps())
    expect(s.boss?.hp).toBe(66)
    s = R.speak({ ...s, said: null }, "correct", deps())
    s = R.speak({ ...s, said: null }, "correct", deps())
    expect(s.boss).toBeNull()
    expect(s.events.map((e) => e.type)).toContain("boss-defeated")
    expect(s.lastBossFloor).toBe(3)
    expect(s.realm).toBe(1)
  })

  it("rotation kicks off the wall instead of failing", () => {
    const s = R.initialState(deps())
    const i = R.createPiece(0, "cat", 1, false, () => 0.99) // I piece, horizontal
    const vertical = R.rotate({ ...i, col: 0 }, s.board)!
    const back = R.rotate({ ...vertical, col: -2 }, s.board)
    expect(back).not.toBeNull()
    expect(back!.blocks.every((b) => b.col + back!.col >= 0)).toBe(true)
  })

  it("7-bag deals every shape once per seven", () => {
    let bag: number[] = []
    const seen: number[] = []
    for (let k = 0; k < 7; k++) {
      const d = R.dealFromBag(bag, Math.random)
      seen.push(d.index)
      bag = d.bag
    }
    expect(new Set(seen).size).toBe(7)
  })

  it("burst still works on lock", () => {
    let s = withBoard(R.initialState(deps()), { 19: "CA........" })
    s = R.lockPiece(dot(s, 19, 2, "T"), deps([FISH]))
    expect(s.events.map((e) => e.type)).toContain("word-burst")
    expect(s.history[0].how).toBe("burst")
    expect(s.fuse.left).toBe(10)
  })

  it("a reversed Word Burst scores the same base plus Sharp Eyes, and records its direction", () => {
    let fwd = withBoard(R.initialState(deps()), { 19: "CA........" })
    fwd = R.lockPiece(dot(fwd, 19, 2, "T"), deps([FISH]))
    let rev = withBoard(R.initialState(deps()), { 19: ".AC......." })
    rev = R.lockPiece(dot(rev, 19, 0, "T"), deps([FISH]))
    const burstF = fwd.events.find((e) => e.type === "word-burst")!
    const burstR = rev.events.find((e) => e.type === "word-burst")!
    expect(burstR.points).toBe(burstF.points) // same base in every direction
    expect(burstR.direction).toBe("left")
    expect(burstR.cells!.map((c) => c.letter).join("")).toBe("CAT") // spelling order
    const sharp = rev.events.find((e) => e.type === "sharp-eyes")!
    expect(sharp.points).toBe(Math.round(burstF.points! * 0.25))
    expect(fwd.events.some((e) => e.type === "sharp-eyes")).toBe(false)
    expect(rev.score - fwd.score).toBe(sharp.points)
    expect(rev.history[0]).toMatchObject({ how: "burst", direction: "left" })
  })

  it("a diagonal Word Burst fires too", () => {
    let s = withBoard(R.initialState(deps()), { 17: "C.........", 18: ".A........" })
    s = R.lockPiece(dot(s, 19, 2, "T"), deps([FISH]))
    expect(s.events.find((e) => e.type === "word-burst")?.direction).toBe("down-right")
    expect(s.events.some((e) => e.type === "sharp-eyes")).toBe(true)
  })
})
