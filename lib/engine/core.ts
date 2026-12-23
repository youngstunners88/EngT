/**
 * The engine core: pieces, the 7-bag, rotation with wall kicks, movement, gravity with lock delay, hold,
 * locking (lines, snares, Word Burst, gems, combos, the word fuse, boss words, perfect clears) and Letter Strike.
 *
 * Pure functions of (state, now, ctx): no React, no timers, no sound. `now` is the engine clock — milliseconds of
 * unpaused play supplied by hooks/use-game-state.ts — so pausing or the countdown simply stops time.
 * Layer 2 (engine). Never imports the learner model: word choice comes in through `ctx.pickWord`.
 */
import { PIECES, SHAPES } from "@/data/pieces"
import type {
  Block,
  BoardCell,
  GameDifficulty,
  GameEvent,
  GameState,
  Piece,
  PieceShape,
  Rotation,
  RunStats,
  WordData,
  WordOutcome,
} from "@/types/game"
import {
  type Board,
  type Pos,
  BOSS_ROWS,
  COLS,
  REDEMPTION_ROWS,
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
} from "./hazards"

// ── Tuning (mirrored in .claude/skills/engt-game-feel; change with evidence) ──────────────
/** A grounded piece waits this long before it locks… */
export const LOCK_DELAY_MS = 500
/** …and moving or rotating restarts the wait, up to this many times per row reached. */
export const MAX_LOCK_RESETS = 15
export const QUEUE_SIZE = 3
/** Pause between a lock and the next spawn. Longer after big moments: the board's hit-stop. */
export const SPAWN_DELAY_MS = { base: 70, clear: 170, big: 340 } as const
/** A boss word arrives every N levels. */
export const BOSS_EVERY = 5
export const BOSS_FUSE = 14
/** Points for 0..4 lines, times the level. */
export const LINE_POINTS = [0, 100, 300, 500, 800] as const
const EVENT_BUFFER = 16
/** How many recent targets are kept out of the next pick. */
const RECENT_TARGETS = 6
/** A Letter Strike only counts as a perfect clear when there was real material on the board. */
const PERFECT_MIN_CELLS = 12

export interface EngineCtx {
  difficulty: GameDifficulty
  rand: () => number
  /** Choose the next target. `exclude` = recent targets; `boss` asks for a long, hard word. */
  pickWord: (exclude: WordData[], opts: { boss: boolean }) => WordData
  /** Score multiplier for the word being completed (recall scaffolding, hints). 1 = neutral. */
  wordBonus: () => number
}

type NewEvent = Omit<GameEvent, "id">

// ── Pacing and scoring ─────────────────────────────────────────────────────────────────────
export function dropInterval(difficulty: GameDifficulty, level: number): number {
  const base = difficulty === "easy" ? 800 : difficulty === "medium" ? 650 : 500
  return Math.max(base - (level - 1) * 60, 90)
}

/** Level rises with lines AND with words: learning moves the game forward. */
export function levelFor(lines: number, wordsCompleted: number): number {
  return Math.floor((lines + wordsCompleted * 2) / 10) + 1
}

/** Pieces a target may stay on the board before it times out. Boss words burn faster. */
export function fuseFor(word: string, boss: boolean): number {
  return boss ? BOSS_FUSE : 10 + word.length
}

/** A word pays for its length, the streak (×1…×6) and how it was recalled (`bonus`). */
export function wordPoints(word: string, streak: number, bonus = 1): number {
  const raw = (300 + 50 * word.length) * Math.min(Math.max(streak, 1), 6) * bonus
  return Math.round(raw / 10) * 10
}

// ── Pieces, letters, the bag ───────────────────────────────────────────────────────────────
/** Filler letters follow English frequency, so the board reads like words, not Scrabble rejects. */
const FILLER = "EEEEEEEEEEEETTTTTTTTTAAAAAAAAOOOOOOOIIIIIIINNNNNNNSSSSSSHHHHHHRRRRRRDDDDLLLLCCCUUUMMMWWFFGGYYPPBVK"

/** 60% of letters come from the target word, the rest are frequency-weighted filler. */
export function randomLetter(target: string, rand: () => number): string {
  const t = target.toUpperCase()
  if (t.length > 0 && rand() < 0.6) return t[Math.floor(rand() * t.length)]
  return FILLER[Math.floor(rand() * FILLER.length)]
}

/** A shuffled bag of all seven shapes: every shape once per seven pieces, so droughts can't happen. */
export function shuffledBag(rand: () => number): PieceShape[] {
  const bag = [...SHAPES]
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  return bag
}

function draw(bag: PieceShape[], rand: () => number): { shape: PieceShape; bag: PieceShape[] } {
  const b = bag.length > 0 ? bag : shuffledBag(rand)
  return { shape: b[0], bag: b.slice(1) }
}

export function makePiece(shape: PieceShape, target: string, level: number, rand: () => number, boss = false): Piece {
  const t = PIECES[shape]
  return decoratePiece(
    {
      shape,
      rot: 0,
      row: t.row,
      col: t.col,
      color: t.tile,
      blocks: t.blocks.map((b) => ({ row: b.row, col: b.col, letter: randomLetter(target, rand) })),
    },
    level,
    rand,
    boss,
  )
}

/** Rotate block positions inside an N×N box (dir 1 = clockwise). Block order — and so each letter — is kept. */
export function rotateBlocks(blocks: Block[], box: number, dir: 1 | -1): Block[] {
  return blocks.map((b) =>
    dir === 1 ? { ...b, row: b.col, col: box - 1 - b.row } : { ...b, row: box - 1 - b.col, col: b.row },
  )
}

/** The piece back in spawn orientation and position (for hold). */
export function toSpawn(piece: Piece): Piece {
  const t = PIECES[piece.shape]
  let blocks = piece.blocks
  for (let i = 0; i < piece.rot; i++) blocks = rotateBlocks(blocks, t.box, -1)
  return { ...piece, blocks, rot: 0, row: t.row, col: t.col }
}

/** New target, new letters: queued pieces are re-lettered so the next pieces serve the new word. */
function reletter(pieces: Piece[], target: string, rand: () => number): Piece[] {
  return pieces.map((p) => ({ ...p, blocks: p.blocks.map((b) => ({ ...b, letter: randomLetter(target, rand) })) }))
}

// ── Wall kicks (guideline tables; offsets are [x right, y up], applied as col += x, row -= y) ─
type Kick = readonly [number, number]
const JLSTZ_KICKS: Record<string, readonly Kick[]> = {
  "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
}
const I_KICKS: Record<string, readonly Kick[]> = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
}

// ── State helpers ──────────────────────────────────────────────────────────────────────────
export function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<BoardCell | null>(COLS).fill(null))
}

export function emptyStats(): RunStats {
  return {
    pieces: 0,
    holds: 0,
    quakes: 0,
    gems: 0,
    jackpots: 0,
    snares: 0,
    defused: 0,
    redemptions: 0,
    bursts: 0,
    strikes: 0,
    timeouts: 0,
    bosses: 0,
    perfects: 0,
    maxCombo: 0,
    maxStreak: 0,
  }
}

/** Append events with fresh ids (pure, so it is safe inside state updaters). */
function withEvents(prev: GameState, list: NewEvent[]): Pick<GameState, "events" | "eventSeq"> {
  if (list.length === 0) return { events: prev.events, eventSeq: prev.eventSeq }
  let seq = prev.eventSeq
  const stamped = list.map((e) => ({ ...e, id: ++seq }))
  return { events: [...prev.events, ...stamped].slice(-EVENT_BUFFER), eventSeq: seq }
}

function snapshot(board: Board, cells: Pos[]) {
  return cells.map((p) => ({ row: p.row, col: p.col, letter: board[p.row][p.col]?.letter ?? "" }))
}

function clearRows(board: Board, rows: number[]): Board {
  const drop = new Set(rows)
  const kept = board.filter((_, r) => !drop.has(r))
  return [...Array.from({ length: rows.length }, () => Array<BoardCell | null>(COLS).fill(null)), ...kept]
}

function dangerEvents(wasDanger: boolean, nowDanger: boolean): NewEvent[] {
  if (nowDanger && !wasDanger) return [{ type: "danger", intensity: 0.6 }]
  if (!nowDanger && wasDanger) return [{ type: "relief", intensity: 0.4 }]
  return []
}

export function createGame(ctx: EngineCtx, now = 0): GameState {
  const target = ctx.pickWord([], { boss: false })
  let bag: PieceShape[] = []
  const queue: Piece[] = []
  for (let i = 0; i < QUEUE_SIZE; i++) {
    const d = draw(bag, ctx.rand)
    bag = d.bag
    queue.push(makePiece(d.shape, target.word, 1, ctx.rand))
  }
  const fuse = fuseFor(target.word, false)
  return {
    board: emptyBoard(),
    currentPiece: null,
    queue,
    hold: null,
    holdUsed: false,
    bag,
    score: 0,
    level: 1,
    lines: 0,
    gameOver: false,
    targetWord: target,
    boss: false,
    bossPending: false,
    nextBossLevel: BOSS_EVERY,
    fuse,
    fuseMax: fuse,
    wordsCompleted: 0,
    streak: 0,
    learnedWords: [],
    recentTargets: [target],
    wordResult: null,
    events: [],
    eventSeq: 0,
    danger: false,
    combo: 0,
    stats: emptyStats(),
    timing: { gravityAt: now, lockAt: null, lockResets: 0, lowestRow: 0, spawnAt: now },
  }
}

/**
 * Put `piece` in play and run the lock timer: a grounded piece locks LOCK_DELAY_MS later; moving or rotating
 * it (`manipulated`) restarts the wait, at most MAX_LOCK_RESETS times until it reaches a new lowest row.
 */
function place(prev: GameState, piece: Piece, now: number, manipulated: boolean): GameState {
  let { lockAt, lockResets, lowestRow } = prev.timing
  if (piece.row > lowestRow) {
    lowestRow = piece.row
    lockResets = 0
  }
  const grounded = !fits({ ...piece, row: piece.row + 1 }, prev.board)
  if (grounded) {
    if (lockAt === null) lockAt = now + LOCK_DELAY_MS
    else if (manipulated && lockResets < MAX_LOCK_RESETS) {
      lockAt = now + LOCK_DELAY_MS
      lockResets += 1
    }
  } else lockAt = null
  return { ...prev, currentPiece: piece, timing: { ...prev.timing, lockAt, lockResets, lowestRow } }
}

/** Take the next piece from the queue (refilling it from the bag). A blocked spawn ends the game. */
function spawn(prev: GameState, now: number, ctx: EngineCtx, keepHoldUsed = false): GameState {
  const [next, ...rest] = prev.queue
  let bag = prev.bag
  const queue = [...rest]
  while (queue.length < QUEUE_SIZE) {
    const d = draw(bag, ctx.rand)
    bag = d.bag
    queue.push(makePiece(d.shape, prev.targetWord.word, prev.level, ctx.rand, prev.boss))
  }
  if (!next) return prev
  if (!fits(next, prev.board)) {
    return { ...prev, queue, bag, currentPiece: null, gameOver: true, timing: { ...prev.timing, spawnAt: null, lockAt: null } }
  }
  return place(
    {
      ...prev,
      queue,
      bag,
      holdUsed: keepHoldUsed ? prev.holdUsed : false,
      timing: { gravityAt: now + dropInterval(ctx.difficulty, prev.level), lockAt: null, lockResets: 0, lowestRow: next.row, spawnAt: null },
    },
    next,
    now,
    false,
  )
}

/** The board changed under the falling piece (strike, wipe): lift it clear if needed and re-check grounding. */
function reseat(s: GameState, now: number): GameState {
  let p = s.currentPiece
  if (!p) return s
  for (let i = 0; i < 4 && !fits(p, s.board); i++) p = { ...p, row: p.row - 1 }
  return place(s, p, now, false)
}

// ── Player actions ─────────────────────────────────────────────────────────────────────────
export function move(prev: GameState, dCol: -1 | 1, now: number): GameState {
  const p = prev.currentPiece
  if (!p || prev.gameOver) return prev
  const cand = { ...p, col: p.col + dCol }
  return fits(cand, prev.board) ? place(prev, cand, now, true) : prev
}

/** Rotate in place, trying the guideline wall kicks in order. The O piece doesn't rotate. */
export function rotate(prev: GameState, dir: 1 | -1, now: number): GameState {
  const p = prev.currentPiece
  if (!p || prev.gameOver || p.shape === "O") return prev
  const to = ((p.rot + dir + 4) % 4) as Rotation
  const blocks = rotateBlocks(p.blocks, PIECES[p.shape].box, dir)
  const table = p.shape === "I" ? I_KICKS : JLSTZ_KICKS
  for (const [x, y] of table[`${p.rot}>${to}`]) {
    const cand: Piece = { ...p, blocks, rot: to, col: p.col + x, row: p.row - y }
    if (fits(cand, prev.board)) return place(prev, cand, now, true)
  }
  return prev
}

/** One row down (+1 point). A fresh press on the ground locks at once; held repeats don't. */
export function softDrop(prev: GameState, now: number, ctx: EngineCtx, repeat = false): GameState {
  const p = prev.currentPiece
  if (!p || prev.gameOver) return prev
  const down = { ...p, row: p.row + 1 }
  if (fits(down, prev.board)) {
    const next = { ...prev, score: prev.score + 1, timing: { ...prev.timing, gravityAt: now + dropInterval(ctx.difficulty, prev.level) } }
    return place(next, down, now, false)
  }
  return repeat ? prev : lockPiece(prev, now, ctx)
}

/** Slam to the landing row (+2 points per row) and lock. */
export function hardDrop(prev: GameState, now: number, ctx: EngineCtx): GameState {
  const p = prev.currentPiece
  if (!p || prev.gameOver) return prev
  const land = landingRow(p, prev.board)
  const distance = land - p.row
  const crash: NewEvent = {
    type: "crash",
    intensity: Math.min(0.2 + distance / 18, 1),
    count: distance,
    cells: p.blocks.map((b) => ({ row: b.row + land, col: b.col + p.col, letter: b.letter })),
  }
  return lockPiece({ ...prev, currentPiece: { ...p, row: land }, score: prev.score + 2 * distance, ...withEvents(prev, [crash]) }, now, ctx, true)
}

/** Stow the falling piece (once per piece) and bring out the held one — or the next, the first time. */
export function holdPiece(prev: GameState, now: number, ctx: EngineCtx): GameState {
  const p = prev.currentPiece
  if (!p || prev.gameOver || prev.holdUsed) return prev
  const stowed = toSpawn(p)
  const stats = { ...prev.stats, holds: prev.stats.holds + 1 }
  const ev = withEvents(prev, [{ type: "hold", intensity: 0.3 }])
  if (!prev.hold) return spawn({ ...prev, ...ev, stats, hold: stowed, holdUsed: true, currentPiece: null }, now, ctx, true)
  const incoming = toSpawn(prev.hold)
  if (!fits(incoming, prev.board)) return prev
  return place(
    {
      ...prev,
      ...ev,
      stats,
      hold: stowed,
      holdUsed: true,
      timing: { gravityAt: now + dropInterval(ctx.difficulty, prev.level), lockAt: null, lockResets: 0, lowestRow: incoming.row, spawnAt: null },
    },
    incoming,
    now,
    false,
  )
}

/** The whole target was typed: a Letter Strike removes up to N cells carrying its letters, lowest first. */
export function completeTypedWord(prev: GameState, now: number, ctx: EngineCtx): GameState {
  if (prev.gameOver) return prev
  const target = prev.targetWord
  const streak = prev.streak + 1
  const cellsBefore = countCells(prev.board)
  const cells = pickStrikeCells(prev.board, target.word, target.word.length)
  const events: NewEvent[] = []
  const stats: RunStats = { ...prev.stats, strikes: prev.stats.strikes + 1, maxStreak: Math.max(prev.stats.maxStreak, streak) }
  const r = resolveWordClear(prev.board, cells, { wasDanger: prev.danger, level: prev.level, target, how: "letter-strike", streak, boss: prev.boss, bonus: ctx.wordBonus() })
  let score = prev.score + r.points
  events.push(...r.events)
  if (r.light === "redemption") stats.redemptions += 1
  if (r.light === "boss") stats.bosses += 1
  if (r.gems > 0) {
    const g = gemPayout(r.gems, prev.level)
    score += g.points
    stats.gems += r.gems
    if (g.jackpot) stats.jackpots += 1
    events.push(g.event)
  }
  if (cellsBefore >= PERFECT_MIN_CELLS && countCells(r.board) === 0) {
    const pts = 3000 * prev.level
    score += pts
    stats.perfects += 1
    events.push({ type: "perfect", intensity: 1, points: pts })
  }
  const wordsCompleted = prev.wordsCompleted + 1
  let state: GameState = { ...prev, board: r.board, score, streak, wordsCompleted, level: levelFor(prev.lines, wordsCompleted), stats }
  state = scheduleBoss(state)
  state = advanceTarget(state, "strike", ctx, events)
  state = reseat(state, now)
  const danger = isDanger(state.board)
  events.push(...dangerEvents(prev.danger, danger))
  return { ...state, danger, ...withEvents(prev, events) }
}

// ── Gravity, locking and the frame tick ────────────────────────────────────────────────────
/** Advance the engine to `now`: spawn, fall one row, or lock — whichever is due. */
export function tick(prev: GameState, now: number, ctx: EngineCtx): GameState {
  if (prev.gameOver) return prev
  const p = prev.currentPiece
  const t = prev.timing
  if (!p) return t.spawnAt !== null && now >= t.spawnAt ? spawn(prev, now, ctx) : prev
  const down = { ...p, row: p.row + 1 }
  if (t.lockAt !== null) {
    if (now < t.lockAt) return prev
    // Something cleared out from under it: fall instead of locking in mid-air.
    return fits(down, prev.board) ? place(prev, p, now, false) : lockPiece(prev, now, ctx)
  }
  if (now < t.gravityAt) return prev
  const next = { ...prev, timing: { ...t, gravityAt: now + dropInterval(ctx.difficulty, prev.level) } }
  return place(next, fits(down, prev.board) ? down : p, now, false)
}

/** Engine time at which tick() next has work to do, so the frame loop can skip idle frames. */
export function nextDeadline(s: GameState): number {
  if (s.gameOver) return Infinity
  if (!s.currentPiece) return s.timing.spawnAt ?? Infinity
  return s.timing.lockAt ?? s.timing.gravityAt
}

function gemPayout(count: number, level: number): { points: number; jackpot: boolean; event: NewEvent } {
  const jackpot = count >= 2
  const points = 250 * level * count * (jackpot ? 2 : 1)
  return { points, jackpot, event: { type: jackpot ? "jackpot" : "gem", intensity: jackpot ? 0.95 : 0.7, count, points } }
}

/**
 * A word was completed (spelled on the board or typed). Removes `cells`; if a boss was the target, or the
 * board was in danger, the light also wipes the bottom rows. Gems are counted, not paid (the caller pays them
 * together with any line gems, so two in one move make a jackpot).
 */
function resolveWordClear(
  board: Board,
  cells: Pos[],
  o: { wasDanger: boolean; level: number; target: WordData; how: "word-burst" | "letter-strike"; streak: number; boss: boolean; bonus: number },
) {
  const events: NewEvent[] = []
  const wordPts = wordPoints(o.target.word, o.streak, o.bonus)
  let points = wordPts
  let gems = gemsAmong(board, cells).length
  events.push({
    type: o.how,
    intensity: Math.min(0.4 + cells.length * 0.08, 1),
    cells: snapshot(board, cells),
    points: wordPts,
    count: cells.length,
    word: o.target.word,
    wordId: o.target.id,
    boss: o.boss,
  })
  let next = removeCellsWithGravity(board, cells)
  const light: "boss" | "redemption" | null = o.boss ? "boss" : o.wasDanger ? "redemption" : null
  if (light) {
    const wipe = bottomRowCells(next, light === "boss" ? BOSS_ROWS : REDEMPTION_ROWS)
    gems += gemsAmong(next, wipe).length
    const bonus = (light === "boss" ? 2000 : 1000) * o.level
    points += bonus
    events.push({
      type: light === "boss" ? "boss-down" : "redemption",
      intensity: 1,
      cells: snapshot(next, wipe),
      points: bonus,
      count: wipe.length,
      word: o.target.word,
      wordId: o.target.id,
    })
    next = removeCellsWithGravity(next, wipe)
  }
  return { board: next, points, gems, light, events }
}

/** Crossing a multiple of BOSS_EVERY queues a boss word for the next target. */
function scheduleBoss(s: GameState): GameState {
  if (s.level < s.nextBossLevel) return s
  return { ...s, bossPending: true, nextBossLevel: s.nextBossLevel + BOSS_EVERY * Math.ceil((s.level - s.nextBossLevel + 1) / BOSS_EVERY) }
}

/** The target resolved (completed or timed out): record the result and bring in the next word. */
function advanceTarget(s: GameState, how: WordOutcome, ctx: EngineCtx, events: NewEvent[]): GameState {
  const done = s.targetWord
  const learnedWords = how === "timeout" ? s.learnedWords : [...s.learnedWords, done]
  const boss = s.bossPending
  const next = ctx.pickWord(s.recentTargets, { boss })
  const fuse = fuseFor(next.word, boss)
  if (boss) events.push({ type: "boss", intensity: 0.9, word: next.word, wordId: next.id, boss: true })
  return {
    ...s,
    targetWord: next,
    boss,
    bossPending: false,
    fuse,
    fuseMax: fuse,
    learnedWords,
    recentTargets: [...s.recentTargets, next].slice(-RECENT_TARGETS),
    wordResult: { seq: (s.wordResult?.seq ?? 0) + 1, word: done, how, boss: s.boss },
    queue: reletter(s.queue, next.word, ctx.rand),
  }
}

/** Lock the falling piece and resolve everything that follows, in order. */
function lockPiece(prev: GameState, now: number, ctx: EngineCtx, hard = false): GameState {
  const piece = prev.currentPiece
  if (!piece) return prev
  const events: NewEvent[] = []
  const stats: RunStats = { ...prev.stats, pieces: prev.stats.pieces + 1 }
  const level = prev.level
  let board: Board = prev.board.map((row) => [...row])
  let snareRow: number | null = null
  let gameOver = false

  // 1. Lock. A block left above the top means the stack has won.
  for (const b of piece.blocks) {
    const r = b.row + piece.row
    const c = b.col + piece.col
    if (r < 0) {
      gameOver = true
      continue
    }
    board[r][c] = { letter: b.letter, color: piece.color, kind: b.kind }
    if (b.kind === "snare") snareRow = r
  }
  if (!hard) events.push({ type: "lock", intensity: 0.25 })

  // 2. Full lines clear (gems on them are counted).
  const full: number[] = []
  for (let r = 0; r < ROWS; r++) if (board[r].every((cell) => cell !== null)) full.push(r)
  let score = prev.score
  let gems = 0
  if (full.length > 0) {
    const linePts = LINE_POINTS[full.length] * level
    score += linePts
    gems += gemsInRows(board, full).length
    const cells = full.flatMap((row) => board[row].map((_, col) => ({ row, col })))
    events.push({ type: "lines", intensity: full.length / 4, count: full.length, points: linePts, cells: snapshot(board, cells) })
    board = clearRows(board, full)
    if (full.length >= 4) stats.quakes += 1
  }

  // 3. The Snare springs, unless its own line cleared in the same drop (defused).
  let streak = prev.streak
  if (snareRow !== null && full.includes(snareRow)) {
    const pts = 300 * level
    score += pts
    stats.defused += 1
    events.push({ type: "defused", intensity: 0.6, points: pts })
  } else if (snareRow !== null && !gameOver) {
    // The snare is spent once it springs: its cell becomes ordinary.
    board = board.map((row) => row.map((cell) => (cell?.kind === "snare" ? { ...cell, kind: undefined } : cell)))
    const risen = riseJunkRow(board, ctx.rand)
    board = risen.board
    gameOver = risen.overflow
    stats.snares += 1
    events.push({ type: "snare", intensity: 0.85, brokeStreak: streak > 0 })
    streak = 0
  }

  // 4. Word Burst: the target spelled left→right or top→bottom bursts off the board.
  const wasDanger = isDanger(board) || prev.danger
  let resolved: WordOutcome | null = null
  if (!gameOver) {
    const burst = findWordOnBoard(board, prev.targetWord.word)
    if (burst) {
      streak += 1
      const r = resolveWordClear(board, burst, { wasDanger, level, target: prev.targetWord, how: "word-burst", streak, boss: prev.boss, bonus: ctx.wordBonus() })
      board = r.board
      score += r.points
      gems += r.gems
      events.push(...r.events)
      stats.bursts += 1
      if (r.light === "redemption") stats.redemptions += 1
      if (r.light === "boss") stats.bosses += 1
      resolved = "burst"
    }
  }

  // 5. Gems from lines and burst together: two or more is a jackpot.
  if (gems > 0) {
    const g = gemPayout(gems, level)
    score += g.points
    stats.gems += gems
    if (g.jackpot) stats.jackpots += 1
    events.push(g.event)
  }

  // 6. Combo: back-to-back drops that clear something.
  const cleared = full.length > 0 || resolved !== null
  const combo = cleared ? prev.combo + 1 : 0
  if (combo >= 2) {
    const pts = 100 * (combo - 1) * level
    score += pts
    events.push({ type: "combo", intensity: Math.min(0.4 + combo * 0.15, 1), count: combo, points: pts })
  }
  stats.maxCombo = Math.max(stats.maxCombo, combo)

  // 7. Perfect clear: nothing left standing.
  if (!gameOver && cleared && countCells(board) === 0) {
    const pts = 3000 * level
    score += pts
    stats.perfects += 1
    events.push({ type: "perfect", intensity: 1, points: pts })
  }

  // 8. The word's fuse burns one piece per lock until the word is spelled.
  let fuse = prev.fuse
  if (!resolved && !gameOver) {
    fuse -= 1
    if (fuse <= 0) {
      resolved = "timeout"
      stats.timeouts += 1
      events.push({ type: "word-timeout", intensity: 0.55, word: prev.targetWord.word, wordId: prev.targetWord.id, boss: prev.boss, brokeStreak: streak > 0 })
      streak = 0
    }
  }
  stats.maxStreak = Math.max(stats.maxStreak, streak)

  // 9. Level, the boss schedule and the next target.
  const lines = prev.lines + full.length
  const wordsCompleted = prev.wordsCompleted + (resolved === "burst" ? 1 : 0)
  let state: GameState = {
    ...prev,
    board,
    score,
    streak,
    lines,
    wordsCompleted,
    level: levelFor(lines, wordsCompleted),
    combo,
    stats,
    fuse,
    currentPiece: null,
    gameOver: prev.gameOver || gameOver,
  }
  state = scheduleBoss(state)
  if (resolved && !state.gameOver) state = advanceTarget(state, resolved, ctx, events)

  // 10. Danger line, then the hit-stop before the next piece.
  const danger = !state.gameOver && isDanger(board)
  events.push(...dangerEvents(prev.danger, danger))
  const big = events.some((e) => e.type === "redemption" || e.type === "boss-down" || e.type === "perfect" || (e.type === "lines" && (e.count ?? 0) >= 4))
  const delay = big ? SPAWN_DELAY_MS.big : cleared ? SPAWN_DELAY_MS.clear : SPAWN_DELAY_MS.base
  return {
    ...state,
    danger,
    ...withEvents(prev, events),
    timing: { ...prev.timing, lockAt: null, spawnAt: state.gameOver ? null : now + delay },
  }
}
