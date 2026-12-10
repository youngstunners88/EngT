import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import * as R from "./rules"
import { DIRECTIONS } from "./hazards"
import { scanBonusWords } from "./bonus-words"
import { isBonusWord, setBonusDictionary } from "@/lib/bonus-dictionary"
import { isBlocked, parseBlocklist } from "@/lib/blocklist"
import type { GameState, WordData, WordDirection } from "@/types/game"

const W = (id: string, word: string): WordData => ({ id, word, definition: "" })
const NET = W("90", "net")
const FISH = W("7", "fish")
const DICT = new Set(["ten", "net", "tent", "tin", "nit", "cat", "act", "tac", "sun", "nus", "fish", "dog", "god", "ant", "tan", "nut", "hat"])
const isWord = (w: string) => DICT.has(w)

function deps(words: WordData[] = [NET, FISH], dict = isWord): R.Deps {
  let i = 0
  return { difficulty: "easy", pickWord: () => words[i++ % words.length], rand: () => 0.5, now: () => 1000, isBonusWord: dict }
}
function withBoard(s: GameState, rows: Record<number, string>): GameState {
  const board = R.emptyBoard()
  for (const [r, text] of Object.entries(rows)) text.split("").forEach((ch, c) => ch !== "." && (board[+r][c] = { letter: ch, color: "x" }))
  return { ...s, board }
}
const dot = (s: GameState, row: number, col: number, letter: string): GameState => ({
  ...s,
  currentPiece: { row, col, color: "c", size: 1, blocks: [{ row: 0, col: 0, letter }] },
})
const bonus = (s: GameState) => s.events.filter((e) => e.type === "bonus-word")

describe("bonus words", () => {
  it("building TEN on a NET-target board is a bonus AND (read backwards) a Word Burst of NET", () => {
    let s = withBoard(R.initialState(deps()), { 19: "TE........" })
    expect(s.targetWord.word).toBe("net")
    s = R.lockPiece(dot(s, 19, 2, "N"), deps())
    expect(bonus(s).map((e) => e.word)).toEqual(["ten"])
    expect(s.events.find((e) => e.type === "word-burst")?.direction).toBe("left")
  })

  it("building TEN pops a bonus word with score; the cells stay", () => {
    let s = withBoard(R.initialState(deps([FISH])), { 19: "TE........" })
    const before = s.score
    s = R.lockPiece(dot(s, 19, 2, "N"), deps([FISH]))
    const b = bonus(s)
    expect(b.map((e) => e.word)).toEqual(["ten"])
    expect(b[0].points).toBe(3 * 10 * 1)
    expect(b[0].direction).toBe("right")
    expect(s.score - before).toBe(30)
    expect(s.board[19].slice(0, 3).map((c) => c?.letter)).toEqual(["T", "E", "N"]) // cells stay
    expect(s.bonusFinds).toMatchObject([{ word: "ten", direction: "right", repeat: false }])
    expect(s.hype).toBeGreaterThan(0)
  })

  it("never rewards the target itself (that is a Word Burst)", () => {
    let s = withBoard(R.initialState(deps()), { 19: "NE........" })
    s = R.lockPiece(dot(s, 19, 2, "T"), deps())
    expect(s.events.some((e) => e.type === "word-burst")).toBe(true)
    expect(bonus(s).some((e) => e.word === "net")).toBe(false)
  })

  it("reads backwards and diagonally", () => {
    // TIN reading right→left: N I T, last letter T placed at col 0? Here N I + T at col 2 reads "nit" → and "tin" backwards.
    // Only the backwards reading is a word.
    let s = withBoard(R.initialState(deps([FISH])), { 19: "TN........" }) // T N [A] → "tna" no; backwards "ant" yes
    s = R.lockPiece(dot(s, 19, 2, "A"), deps([FISH]))
    expect(bonus(s).map((e) => `${e.word}:${e.direction}`)).toEqual(["ant:left"])
    expect(bonus(s)[0].cells!.map((c) => c.letter).join("")).toBe("ANT") // spelling order
    // Same cells both ways (NIT / TIN): scored once, normal reading wins.
    let p = withBoard(R.initialState(deps([FISH])), { 19: "NI........" })
    p = R.lockPiece(dot(p, 19, 2, "T"), deps([FISH]))
    expect(bonus(p).map((e) => `${e.word}:${e.direction}`)).toEqual(["nit:right"])
    let d = withBoard(R.initialState(deps([FISH])), { 17: "D.........", 18: ".O........" })
    d = R.lockPiece(dot(d, 19, 2, "G"), deps([FISH]))
    expect(bonus(d).map((e) => `${e.word}:${e.direction}`)).toEqual(["dog:down-right"])
  })

  it("must use a cell of the piece that just locked: old letters never re-trigger", () => {
    let s = withBoard(R.initialState(deps()), { 19: "TEN.......", 18: "........QQ" })
    s = R.lockPiece(dot(s, 17, 9, "Z"), deps())
    expect(bonus(s)).toEqual([])
  })

  it("each word counts once per run; a repeat is acknowledged with no score", () => {
    let s = withBoard(R.initialState(deps([FISH])), { 19: "TE........" })
    s = R.lockPiece(dot(s, 19, 2, "N"), deps([FISH]))
    s = withBoard(s, { 19: "TE........" })
    const before = s.score
    const lastId = s.eventSeq
    s = R.lockPiece(dot(s, 19, 2, "N"), deps([FISH]))
    expect(s.events.filter((e) => e.id > lastId && e.type === "bonus-word")).toEqual([])
    const again = s.events.filter((e) => e.id > lastId && e.type === "bonus-again")
    expect(again.map((e) => e.word)).toEqual(["ten"])
    expect(s.score).toBe(before)
    expect(s.bonusFinds.map((f) => [f.word, f.repeat])).toEqual([["ten", false], ["ten", true]])
  })

  it("a word inside a longer word on the same line scores once (TENT, not TEN)", () => {
    let s = withBoard(R.initialState(deps([FISH])), { 19: "TEN......." })
    s = R.lockPiece(dot(s, 19, 3, "T"), deps([FISH]))
    expect(bonus(s).map((e) => e.word)).toEqual(["tent"])
  })

  it("at most 2 bonus words score per lock, longest first", () => {
    const board = R.emptyBoard()
    // A T placed at (19,2) completes: row "CA T"→cat/act? and column "A N T"? Build three words through one cell.
    const put = (r: number, c: number, l: string) => (board[r][c] = { letter: l, color: "x" })
    put(19, 0, "C"); put(19, 1, "A") // row: C A [T] → cat
    put(17, 2, "A"); put(18, 2, "N") // column: A N [T] → ant
    put(17, 0, "N"); put(18, 1, "U") // diagonal ↘: N U [T] → nut
    put(17, 4, "H"); put(18, 3, "A") // diagonal ↙: H A [T] → hat
    const m = scanBonusWords(board.map((r, i) => (i === 19 ? r.map((c, j) => (j === 2 ? { letter: "T", color: "x" } : c)) : r)), [{ row: 19, col: 2 }], isWord)
    expect(m.map((x) => x.word).sort()).toEqual(["ant", "cat", "hat", "nut"])
    let s = { ...R.initialState(deps([FISH])), board }
    s = R.lockPiece(dot(s, 19, 2, "T"), deps([FISH]))
    expect(bonus(s).length).toBe(2)
    expect(bonus(s).map((e) => e.word)).toEqual(["cat", "ant"]) // normal reading first
  })

  it("is off without a dictionary (the engine never imports one)", () => {
    const d: R.Deps = { ...deps(), isBonusWord: undefined }
    let s = withBoard(R.initialState(d), { 19: "TE........" })
    s = R.lockPiece(dot(s, 19, 2, "N"), d)
    expect(bonus(s)).toEqual([])
  })
})

describe("content safety: the blocklist (children: fail closed)", () => {
  const text = readFileSync("data/lexicon/blocklist.txt", "utf8")
  const rules = parseBlocklist(text)
  const entries = text
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim().toLowerCase())
    .filter((l) => l && !l.startsWith("@"))
    .map((l) => (l.startsWith("~") ? l.slice(1) + "s" : l)) // a word containing each root
    .filter((w) => /^[a-z]{3,10}$/.test(w))

  it("blocks every entry, and a word containing every root", () => {
    for (const w of entries) expect(isBlocked(rules, w), w).toBe(true)
  })

  it("every blocklisted word, placed in all 8 directions, gives zero bonus events — even if a dictionary contained it", () => {
    // Worst case: a dictionary that wrongly includes every blocked word. The runtime check must still stop them.
    setBonusDictionary(entries)
    const dirs = Object.keys(DIRECTIONS) as WordDirection[]
    let events = 0
    for (const word of entries) {
      const n = word.length
      for (const dir of dirs) {
        const [dr, dc] = DIRECTIONS[dir]
        // Start so the whole word fits on the 20×10 board.
        const r0 = dr < 0 ? 19 : dr > 0 ? 19 - (n - 1) : 19
        const c0 = dc < 0 ? n - 1 : 0
        if (n > 10) continue
        const rows: Record<number, string[]> = {}
        for (let i = 0; i < n - 1; i++) {
          const r = r0 + dr * i
          rows[r] ??= "..........".split("")
          rows[r][c0 + dc * i] = word[i].toUpperCase()
        }
        const lastR = r0 + dr * (n - 1)
        const lastC = c0 + dc * (n - 1)
        const s0 = R.initialState({ ...deps([FISH]), isBonusWord })
        let s = withBoard(s0, Object.fromEntries(Object.entries(rows).map(([r, a]) => [r, a.join("")])))
        s = R.lockPiece(dot(s, lastR, lastC, word[n - 1].toUpperCase()), { ...deps([FISH]), isBonusWord })
        events += s.events.filter((e) => e.type === "bonus-word" || e.type === "bonus-again").length
      }
    }
    expect(events).toBe(0)
  })

  it("the shipped dictionary contains no blocked word", () => {
    const shipped = readFileSync("public/data/bonus-words.txt", "utf8").split("\n").filter(Boolean)
    expect(shipped.length).toBeGreaterThan(20000)
    expect(shipped.filter((w) => isBlocked(rules, w))).toEqual([])
  })

  it("the runtime module carries hashes, not words", () => {
    const gen = readFileSync("lib/blocklist.generated.ts", "utf8")
    for (const w of ["fuck", "shit", "slut", "kill"]) expect(gen.includes(w)).toBe(false)
  })
})
