/**
 * The game's state transitions as pure functions: lock a piece, resolve a word (spoken / spelled / typed /
 * burst), the fuse and Gloom Surge, Courage, Hype → Fever, boss floors, rotation with wall kicks, the 7-bag, Hold and
 * the lock delay (moves take an engine time `t`; the hook owns the clock).
 * Layer 2 (engine). Randomness and word choice are injected (`Deps`) so tests can drive every branch.
 * `hooks/use-game-state.ts` owns only the timers and React state around these.
 */
import type { BoardCell, GameEvent, GameState, LockState, Piece, WordData, WordDirection, WordHow } from "@/types/game"
import { TETRIS_PIECES } from "@/data/pieces"
import { WORD_LISTS } from "@/data/words"
import {
  type Board,
  type Pos,
  COLS,
  ROWS,
  REDEMPTION_ROWS,
  bottomRowCells,
  decoratePiece,
  findWordMatch,
  isSharpEyes,
  gemsAmong,
  gemsInRows,
  isDanger,
  pickStrikeCells,
  removeCellsWithGravity,
  riseJunkRow,
} from "./hazards"
import {
  BOSS_DAMAGE,
  FEVER_POINTS_MULT,
  HIT_STOP_MS,
  HYPE,
  MAX_COURAGE,
  SPOKEN_STREAK_FOR_COURAGE,
  SHARP_EYES_MULT,
  addHype,
  speakPointsFor,
  fuseFor,
  fuseWarnAt,
  isBossFloor,
  junkCells,
} from "./adventure"
import { BONUS_PER_LOCK, bonusPoints, scanBonusWords } from "./bonus-words"

export type Difficulty = "easy" | "medium" | "hard"
type NewEvent = Omit<GameEvent, "id">

export interface Deps {
  difficulty: Difficulty
  pickWord: (exclude: WordData[]) => WordData
  rand?: () => number
  now?: () => number
  /**
   * Director knobs (lib/adaptation.ts), injected by the bridge. The engine never knows why they are set.
   * fuseDelta: pieces added to each fuse; snareMult: scales the snare chance. Absent = neutral.
   */
  tune?: () => { fuseDelta: number; snareMult: number }
  /**
   * Bonus words: is this a real, child-safe English word? Injected by the bridge (lazy-loaded dictionary, already
   * blocklist-filtered). Absent = the feature is off. The engine never imports the dictionary.
   */
  isBonusWord?: (word: string) => boolean
}

/** Fuse for a new encounter, with the director's offset (never below 3 pieces). */
export function fuseTotal(level: number, boss: boolean, deps: Deps): number {
  return Math.max(3, fuseFor(level, boss) + (deps.tune?.().fuseDelta ?? 0))
}
const snareMultOf = (deps: Deps) => deps.tune?.().snareMult ?? 1

const EVENT_BUFFER = 16

export function withEvents(prev: GameState, list: NewEvent[]): Pick<GameState, "events" | "eventSeq"> {
  if (list.length === 0) return { events: prev.events, eventSeq: prev.eventSeq }
  let seq = prev.eventSeq
  const stamped = list.map((e) => ({ ...e, id: ++seq }))
  return { events: [...prev.events, ...stamped].slice(-EVENT_BUFFER), eventSeq: seq }
}

function snapshot(board: Board, cells: Pos[]) {
  return cells.map((p) => ({ row: p.row, col: p.col, letter: board[p.row][p.col]?.letter ?? "" }))
}

/** Level rises with lines AND with words: learning moves the game forward. */
export function levelFor(lines: number, wordsCompleted: number) {
  return Math.floor((lines + wordsCompleted * 2) / 10) + 1
}

export const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array<BoardCell | null>(COLS).fill(null))

// ── Pieces ──────────────────────────────────────────────────────────────

function letterFor(targetWord: string, rand: () => number): string {
  const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
  const target = targetWord.toUpperCase()
  if (rand() < 0.6 && target.length > 0) return target[Math.floor(rand() * target.length)]
  return all[Math.floor(rand() * all.length)]
}

/** Deal from a shuffled 7-bag: every shape once per seven pieces (no droughts, no floods). */
export function dealFromBag(bag: number[], rand: () => number): { index: number; bag: number[] } {
  let next = bag
  if (next.length === 0) {
    next = TETRIS_PIECES.map((_, i) => i)
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[next[i], next[j]] = [next[j], next[i]]
    }
  }
  return { index: next[0], bag: next.slice(1) }
}

export function createPiece(index: number, targetWord: string, level: number, boss: boolean, rand: () => number, snareMult = 1): Piece {
  const t = TETRIS_PIECES[index]
  const size = t.shape === "I" ? 4 : t.shape === "O" ? 2 : 3
  return decoratePiece(
    {
      row: t.row,
      col: t.col,
      color: t.color,
      shape: t.shape,
      size,
      blocks: t.blocks.map((b) => ({ row: b.row, col: b.col, letter: letterFor(targetWord, rand) })),
    },
    level,
    rand,
    (boss ? 2 : 1) * snareMult,
  )
}

export function fits(piece: Piece, row: number, col: number, board: Board): boolean {
  return piece.blocks.every((b) => {
    const r = b.row + row
    const c = b.col + col
    return r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === null
  })
}

/** Clockwise rotation inside the piece's box, then the first wall kick that fits. Null if none does. */
export function rotate(piece: Piece, board: Board): Piece | null {
  const n = piece.size ?? 3
  const blocks = piece.blocks.map((b) => ({ ...b, row: b.col, col: n - 1 - b.row }))
  const turned = { ...piece, blocks }
  const kicks: [number, number][] = [[0, 0], [0, -1], [0, 1], [0, -2], [0, 2], [-1, 0]]
  for (const [dr, dc] of kicks) {
    if (fits(turned, piece.row + dr, piece.col + dc, board)) return { ...turned, row: piece.row + dr, col: piece.col + dc }
  }
  return null
}

// ── Moves, lock delay, Hold ──────────────────────────────────────────────

/** A grounded piece locks this long after it touched down or after the last move that restarted the timer (ms of play). */
export const LOCK_DELAY_MS = 500
/** Moves that may restart the lock timer at one depth. Reaching a lower row gives them back. */
export const LOCK_RESETS = 15

export const freshLock = (): LockState => ({ since: null, resets: 0, lowest: -1 })

const bottomOf = (p: Piece) => p.row + Math.max(...p.blocks.map((b) => b.row))

/** The falling piece rests on the stack or the floor. */
export function isGrounded(s: Pick<GameState, "currentPiece" | "board">): boolean {
  const p = s.currentPiece
  return !!p && !fits(p, p.row + 1, p.col, s.board)
}

/** The piece took a step (shift, turn, fall) at engine time `t`: keep the lock clock in step. */
function stepTo(s: GameState, piece: Piece, t: number): GameState {
  let { since, resets, lowest } = s.lock
  const bottom = bottomOf(piece)
  if (bottom > lowest) {
    lowest = bottom
    resets = 0
  }
  if (fits(piece, piece.row + 1, piece.col, s.board)) since = null // in the air again
  else if (since === null) since = t // just touched down
  else if (resets < LOCK_RESETS) {
    since = t // a move on the ground buys another full delay
    resets += 1
  }
  return { ...s, currentPiece: piece, lock: { since, resets, lowest } }
}

/** Move the falling piece one column (-1 left, +1 right). */
export function shift(s: GameState, dc: -1 | 1, t: number): GameState {
  const p = s.currentPiece
  if (!p || s.gameOver || !fits(p, p.row, p.col + dc, s.board)) return s
  return stepTo(s, { ...p, col: p.col + dc }, t)
}

/** Rotate the falling piece clockwise (with wall kicks). */
export function turn(s: GameState, t: number): GameState {
  const p = s.currentPiece
  if (!p || s.gameOver) return s
  const r = rotate(p, s.board)
  return r ? stepTo(s, r, t) : s
}

/** Gravity or a soft drop: one row down. A piece that can't fall waits out its lock delay instead of locking. */
export function fall(s: GameState, t: number): GameState {
  const p = s.currentPiece
  if (!p || s.gameOver) return s
  if (fits(p, p.row + 1, p.col, s.board)) return stepTo(s, { ...p, row: p.row + 1 }, t)
  return s.lock.since === null ? { ...s, lock: { ...s.lock, since: t } } : s
}

/** Does the lock clock need attention at time `t`? (Cheap check, so the timer loop only updates state when it does.) */
export function needsSettle(s: GameState, t: number): boolean {
  if (!s.currentPiece || s.gameOver) return false
  const grounded = isGrounded(s)
  if (s.lock.since === null) return grounded
  return !grounded || t - s.lock.since >= LOCK_DELAY_MS
}

/** Run the lock clock: start it on touch-down, stop it if the ground went away (a strike), lock when it runs out. */
export function settle(s: GameState, t: number, deps: Deps): GameState {
  if (!needsSettle(s, t)) return s
  if (!isGrounded(s)) return { ...s, lock: { ...s.lock, since: null } }
  if (s.lock.since === null) return { ...s, lock: { ...s.lock, since: t } }
  return lockPiece(s, deps)
}

/** The piece back in its spawn orientation and position, keeping its letters, gems and snares (for Hold). */
export function spawnForm(piece: Piece): Piece {
  const t = TETRIS_PIECES.find((x) => x.shape === piece.shape)
  if (!t || t.blocks.length !== piece.blocks.length) return { ...piece, row: 0 }
  // rotate() keeps block order, so block i of the piece is block i of its template.
  return { ...piece, row: t.row, col: t.col, blocks: t.blocks.map((b, i) => ({ ...piece.blocks[i], row: b.row, col: b.col })) }
}

/**
 * Hold: put the falling piece aside, once per piece. An empty hold lets the next piece in now; otherwise the held
 * piece swaps back in at the top. Refused (no change) if the piece coming in has no room. Burns no fuse.
 */
export function hold(s: GameState, deps: Deps): GameState {
  const p = s.currentPiece
  if (!p || s.gameOver || s.holdUsed) return s
  const stored = spawnForm(p)
  if (!s.holdPiece) {
    const next = s.nextPiece
    if (!next || !fits(next, next.row, next.col, s.board)) return s
    return { ...spawn({ ...s, currentPiece: null }, deps), holdPiece: stored, holdUsed: true }
  }
  const back = spawnForm(s.holdPiece)
  if (!fits(back, back.row, back.col, s.board)) return s
  return { ...s, currentPiece: back, holdPiece: stored, holdUsed: true, lock: freshLock() }
}

// ── Words ───────────────────────────────────────────────────────────────

const NEXT_TIER: Record<Difficulty, Difficulty> = { easy: "medium", medium: "hard", hard: "hard" }

/** The boss's word: a long word from the next tier up. */
export function bossWordFor(difficulty: Difficulty, rand: () => number, avoid?: string): WordData {
  const list = [...WORD_LISTS[NEXT_TIER[difficulty]]].sort((a, b) => b.word.length - a.word.length)
  const longest = list.slice(0, 5).filter((w) => w.word !== avoid)
  return longest[Math.floor(rand() * longest.length)] ?? list[0]
}

export function initialState(deps: Deps): GameState {
  const rand = deps.rand ?? Math.random
  const target = deps.pickWord([])
  const dealt = dealFromBag([], rand)
  const total = fuseTotal(1, false, deps)
  return {
    board: emptyBoard(),
    currentPiece: null,
    nextPiece: createPiece(dealt.index, target.word, 1, false, rand),
    holdPiece: null,
    holdUsed: false,
    lock: freshLock(),
    bag: dealt.bag,
    score: 0,
    level: 1,
    lines: 0,
    gameOver: false,
    targetWord: target,
    wordsCompleted: 0,
    streak: 0,
    learnedWords: [],
    completedWords: [],
    showWordAnimation: false,
    events: [{ id: 1, type: "word-summoned", intensity: 0.5, word: target.word, wordId: target.id }],
    eventSeq: 1,
    danger: false,
    combo: 0,
    wordSeq: 1,
    fuse: { left: total, total },
    courage: MAX_COURAGE,
    speakPoints: 0,
    speakMissed: 0,
    said: null,
    hype: 0,
    fever: false,
    boss: null,
    lastBossFloor: 0,
    realm: 0,
    spokenStreak: 0,
    history: [],
    bonusFinds: [],
    comeback: null,
    endReason: null,
    fevers: 0,
  }
}

/** Spawn the next piece (or end the game if it can't enter). */
export function spawn(s: GameState, deps: Deps): GameState {
  if (s.currentPiece || !s.nextPiece || s.gameOver) return s
  const rand = deps.rand ?? Math.random
  const piece = s.nextPiece
  const dealt = dealFromBag(s.bag, rand)
  const next = createPiece(dealt.index, s.targetWord.word, s.level, s.boss !== null, rand, snareMultOf(deps))
  const blocked = !fits(piece, piece.row, piece.col, s.board)
  return {
    ...s,
    currentPiece: blocked ? null : piece,
    nextPiece: next,
    bag: dealt.bag,
    holdUsed: false,
    lock: freshLock(),
    gameOver: blocked,
    endReason: blocked ? "buried" : s.endReason,
  }
}

/**
 * Begin the next encounter: choose the word (a queued comeback first, the boss word on a fresh boss floor),
 * bump `wordSeq`, refill the fuse, and maybe raise the boss. Mutates nothing; returns the patch and events.
 */
function nextEncounter(s: GameState, deps: Deps, learned: WordData[], level: number): { patch: Partial<GameState>; events: NewEvent[] } {
  const rand = deps.rand ?? Math.random
  const events: NewEvent[] = []
  let boss = s.boss
  let target: WordData
  let comeback = s.comeback
  if (!boss && isBossFloor(level) && level > s.lastBossFloor) {
    boss = { hp: 100, floor: level }
    target = bossWordFor(deps.difficulty, rand, s.targetWord.word)
    events.push({ type: "boss-spawn", intensity: 1, word: target.word, wordId: target.id, freezeMs: HIT_STOP_MS.boss })
  } else if (comeback && comeback.id !== s.targetWord.id) {
    target = comeback
    comeback = null
  } else {
    target = deps.pickWord(learned)
  }
  const total = fuseTotal(level, boss !== null, deps)
  events.push({ type: "word-summoned", intensity: boss ? 1 : 0.5, word: target.word, wordId: target.id })
  return { patch: { targetWord: target, wordSeq: s.wordSeq + 1, fuse: { left: total, total }, boss, comeback, said: null }, events }
}

function damageBoss(s: Pick<GameState, "boss">, amount: number, board: Board, events: NewEvent[]) {
  if (!s.boss) return { boss: null as GameState["boss"], board, defeated: false }
  const hp = Math.max(0, s.boss.hp - amount)
  if (hp > 0) {
    events.push({ type: "boss-hit", intensity: amount / 34, count: amount, freezeMs: amount >= BOSS_DAMAGE.voice ? HIT_STOP_MS.boss : undefined })
    return { boss: { ...s.boss, hp }, board, defeated: false }
  }
  const junk = junkCells(board)
  events.push({ type: "boss-defeated", intensity: 1, cells: snapshot(board, junk), count: junk.length, freezeMs: HIT_STOP_MS.boss * 2 })
  return { boss: null, board: removeCellsWithGravity(board, junk), defeated: true }
}

/** The encounter is ending: if the word was never said aloud, show the speaking points that just slipped away. */
function speakMissedEvent(s: GameState): { event: NewEvent | null; missed: number } {
  if (s.said) return { event: null, missed: 0 }
  const pts = speakPointsFor(s.targetWord.word)
  return { event: { type: "speak-missed", intensity: 0.3, points: pts, word: s.targetWord.word, wordId: s.targetWord.id }, missed: pts }
}

/**
 * A word was resolved. `cells` leave the board; gems pay out; a word in danger also brings the light (redemption);
 * then streak, hype, courage, boss damage, history and the next encounter.
 */
function resolveWord(s: GameState, board: Board, cells: Pos[], how: Exclude<WordHow, "missed" | "spoken" | "spelled">, deps: Deps, opts: { loud?: boolean; direction?: WordDirection } = {}) {
  const now = (deps.now ?? Date.now)()
  const events: NewEvent[] = []
  const target = s.targetWord
  const wasDanger = s.danger || isDanger(board)
  const streak = s.streak + 1
  const mult = s.fever ? FEVER_POINTS_MULT : 1
  // Saying the word earlier this encounter makes the build count as a voiced word (Courage streak, boss voice damage).
  const spoken = s.said === "spoken"

  const base = 500 * streak
  let points = base
  const type = how === "typed" ? "letter-strike" : "word-burst"
  events.push({
    type,
    intensity: Math.min(0.4 + cells.length * 0.08, 1),
    cells: snapshot(board, cells),
    points: base * mult,
    count: cells.length,
    word: target.word,
    wordId: target.id,
    direction: opts.direction,
  })
  const sm = speakMissedEvent(s)
  if (sm.event) events.push(sm.event)
  // Sharp Eyes: the word was found reading backwards or diagonally.
  if (how === "burst" && opts.direction && isSharpEyes(opts.direction)) {
    const bonus = Math.round(base * (SHARP_EYES_MULT - 1))
    points += bonus
    events.push({ type: "sharp-eyes", intensity: 0.8, points: bonus * mult, direction: opts.direction, word: target.word, wordId: target.id, cells: snapshot(board, cells) })
  }
  const gems = gemsAmong(board, cells)
  let next = removeCellsWithGravity(board, cells)

  if (wasDanger) {
    const wipe = bottomRowCells(next, REDEMPTION_ROWS)
    gems.push(...gemsAmong(next, wipe))
    const bonus = 1000 * s.level
    points += bonus
    events.push({ type: "redemption", intensity: 1, cells: snapshot(next, wipe), points: bonus * mult, count: wipe.length, word: target.word, wordId: target.id })
    next = removeCellsWithGravity(next, wipe)
  }
  if (gems.length > 0) {
    const gemPoints = 250 * s.level * gems.length
    points += gemPoints
    events.push({ type: "gem", intensity: 0.7, count: gems.length, points: gemPoints * mult })
  }

  // Hype: only the voice fills it, and speak() already paid it.
  const hype = s.hype
  const fever = s.fever

  // Courage: a gem blasted by voice, or every 5 words spoken in a row.
  let courage = s.courage
  const spokenStreak = s.said ? s.spokenStreak : 0
  if (courage < MAX_COURAGE && ((spoken && gems.length > 0) || (spoken && spokenStreak % SPOKEN_STREAK_FOR_COURAGE === 0))) {
    courage += 1
    events.push({ type: "courage-gained", intensity: 0.8, count: courage })
  }

  // Boss.
  const hit = damageBoss(s, BOSS_DAMAGE.word, next, events)
  next = hit.board
  let lastBossFloor = s.lastBossFloor
  let realm = s.realm
  if (hit.defeated && s.boss) {
    lastBossFloor = s.boss.floor
    realm = s.realm + 1
    if (courage < MAX_COURAGE) {
      courage += 1
      events.push({ type: "courage-gained", intensity: 1, count: courage })
    }
  }

  const wordsCompleted = s.wordsCompleted + 1
  const learnedWords = [...s.learnedWords, target]
  const level = levelFor(s.lines, wordsCompleted)
  const afterBoss = { ...s, boss: hit.boss, lastBossFloor }
  const enc = nextEncounter(afterBoss, deps, learnedWords, level)
  events.push(...enc.events)

  const danger = isDanger(next)
  if (danger !== s.danger) events.push(danger ? { type: "danger", intensity: 0.6 } : { type: "relief", intensity: 0.4 })

  const state: GameState = {
    ...s,
    ...enc.patch,
    board: next,
    score: s.score + points * mult,
    streak,
    spokenStreak,
    wordsCompleted,
    learnedWords,
    level,
    danger,
    hype,
    fever,
    courage,
    speakMissed: s.speakMissed + sm.missed,
    lastBossFloor,
    realm,
    history: [...s.history, { seq: s.wordSeq, wordId: target.id, word: target.word, how, at: now, ...(opts.direction ? { direction: opts.direction } : {}), ...(s.said ? { said: s.said } : {}) }],
    completedWords: [...s.completedWords, { word: target.word, positions: cells, direction: [0, 0], timestamp: now }],
    showWordAnimation: true,
  }
  return { state: { ...state, ...withEvents(s, events) } }
}

/**
 * The player said the word ("correct") or spelled it aloud ("spelled"): bank its speaking points (once per encounter).
 * Nothing leaves the board and the encounter goes on: the word still has to be built or typed.
 * Speaking fills Hype, grows the spoken streak (Courage) and hits a boss; it never ends the word.
 */
export function speak(s: GameState, verdict: "correct" | "spelled", deps: Deps, opts: { loud?: boolean } = {}): GameState {
  void deps
  if (s.gameOver || s.said) return s
  const how = verdict === "correct" ? "spoken" : "spelled"
  const spoken = how === "spoken"
  const target = s.targetWord
  const mult = s.fever ? FEVER_POINTS_MULT : 1
  const pts = speakPointsFor(target.word, how)
  const events: NewEvent[] = [
    { type: spoken ? "voice-blast" : "spell-cast", intensity: spoken ? 1 : 0.7, points: pts * mult, word: target.word, wordId: target.id, freezeMs: spoken ? HIT_STOP_MS.voice : undefined },
  ]
  const r = addHype(s.hype, (spoken ? HYPE.correct : HYPE.spelled) + (opts.loud ? HYPE.loud : 0), s.fever)
  if (r.fever) events.push({ type: "fever-start", intensity: 1 })
  let courage = s.courage
  const spokenStreak = spoken ? s.spokenStreak + 1 : s.spokenStreak
  if (courage < MAX_COURAGE && spoken && spokenStreak % SPOKEN_STREAK_FOR_COURAGE === 0) {
    courage += 1
    events.push({ type: "courage-gained", intensity: 0.8, count: courage })
  }
  const hit = damageBoss(s, spoken ? BOSS_DAMAGE.voice : BOSS_DAMAGE.word, s.board, events)
  const defeated = hit.defeated && s.boss
  return {
    ...s,
    board: hit.board,
    boss: hit.boss,
    lastBossFloor: defeated ? s.boss!.floor : s.lastBossFloor,
    realm: defeated ? s.realm + 1 : s.realm,
    said: how,
    score: s.score + pts * mult,
    speakPoints: s.speakPoints + pts * mult,
    hype: r.hype,
    fever: s.fever || r.fever,
    fevers: s.fevers + (r.fever ? 1 : 0),
    courage,
    spokenStreak,
    danger: defeated ? isDanger(hit.board) : s.danger,
    ...withEvents(s, events),
  }
}

/** A near miss: a little Hype for trying out loud, and the coach repeats it slowly. */
export function speakClose(s: GameState): GameState {
  if (s.gameOver) return s
  const r = addHype(s.hype, HYPE.close, s.fever)
  const events: NewEvent[] = [{ type: "speech-close", intensity: 0.4, word: s.targetWord.word, wordId: s.targetWord.id }]
  if (r.fever) events.push({ type: "fever-start", intensity: 1 })
  return { ...s, hype: r.hype, fever: s.fever || r.fever, fevers: s.fevers + (r.fever ? 1 : 0), ...withEvents(s, events) }
}

/** The whole target was typed: a Letter Strike. */
export function typed(s: GameState, deps: Deps): GameState {
  if (s.gameOver) return s
  const word = s.targetWord.word
  return resolveWord(s, s.board, pickStrikeCells(s.board, word, word.length), "typed", deps).state
}

export function endFever(s: GameState): GameState {
  if (!s.fever) return s
  return { ...s, fever: false, ...withEvents(s, [{ type: "fever-end", intensity: 0.4 }]) }
}

/** Lock the falling piece: lines, snares, Word Burst, the fuse, combos, danger. */
export function lockPiece(s: GameState, deps: Deps): GameState {
  if (!s.currentPiece) return s
  const rand = deps.rand ?? Math.random
  const now = (deps.now ?? Date.now)()
  const piece = s.currentPiece
  const events: NewEvent[] = []
  const mult = s.fever ? FEVER_POINTS_MULT : 1

  let board: Board = s.board.map((row) => [...row])
  let snareRow: number | null = null
  for (const b of piece.blocks) {
    const r = b.row + piece.row
    const c = b.col + piece.col
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
      board[r][c] = { letter: b.letter, color: piece.color, kind: b.kind }
      if (b.kind === "snare") snareRow = r
    }
  }

  // Bonus words: real words through the new cells (not the target), scored once per run, cells stay on the board.
  let bonusGained = 0
  let hype = s.hype
  let feverFromBonus = false
  const bonusFinds = [...s.bonusFinds]
  if (deps.isBonusWord) {
    const newCells = piece.blocks.map((b) => ({ row: b.row + piece.row, col: b.col + piece.col })).filter((p) => p.row >= 0 && p.row < ROWS && p.col >= 0 && p.col < COLS)
    const target = s.targetWord.word.toLowerCase()
    const matches = scanBonusWords(board, newCells, deps.isBonusWord, { exclude: new Set([target]) })
    let scored = 0
    let acknowledged = false
    for (const m of matches) {
      const repeat = bonusFinds.some((f) => f.word === m.word && !f.repeat)
      if (repeat) {
        if (acknowledged) continue
        acknowledged = true
        bonusFinds.push({ word: m.word, direction: m.direction, level: s.level, at: now, repeat: true })
        events.push({ type: "bonus-again", intensity: 0.3, word: m.word, direction: m.direction, cells: snapshot(board, m.cells) })
        continue
      }
      if (scored >= BONUS_PER_LOCK) break
      scored++
      const pts = bonusPoints(m.word, s.level)
      bonusGained += pts
      bonusFinds.push({ word: m.word, direction: m.direction, level: s.level, at: now, repeat: false })
      events.push({ type: "bonus-word", intensity: 0.6, word: m.word, direction: m.direction, cells: snapshot(board, m.cells), count: m.word.length, points: pts * mult })
      const h = addHype(hype, HYPE.bonus, s.fever || feverFromBonus)
      hype = h.hype
      if (h.fever) {
        feverFromBonus = true
        events.push({ type: "fever-start", intensity: 1 })
      }
    }
  }

  // Lines.
  const full: number[] = []
  for (let r = 0; r < ROWS; r++) if (board[r].every((c) => c !== null)) full.push(r)
  let gained = full.length * 100 * s.level + bonusGained
  if (full.length > 0) {
    const lineGems = gemsInRows(board, full)
    const cells = full.flatMap((r) => board[r].map((_, c) => ({ row: r, col: c })))
    events.push({ type: "lines", intensity: full.length / 4, count: full.length, cells: snapshot(board, cells), freezeMs: full.length === 4 ? HIT_STOP_MS.quake : undefined })
    if (lineGems.length > 0) {
      const gemPoints = 250 * s.level * lineGems.length
      gained += gemPoints
      events.push({ type: "gem", intensity: 0.7, count: lineGems.length, points: gemPoints * mult })
    }
    for (const r of full) {
      board.splice(r, 1)
      board.unshift(Array(COLS).fill(null))
    }
  }

  // The Snare springs, unless its own line cleared (defused). In danger it also costs Courage.
  let streak = s.streak
  let courage = s.courage
  let overflow = false
  // Only a buried stack ends a run (overflow). Courage never does.
  if (snareRow !== null && full.includes(snareRow)) {
    events.push({ type: "defused", intensity: 0.6, points: 300 * s.level * mult })
    gained += 300 * s.level
  } else if (snareRow !== null) {
    board = board.map((row) => row.map((c) => (c?.kind === "snare" ? { ...c, kind: undefined } : c)))
    const risen = riseJunkRow(board, rand)
    board = risen.board
    overflow = risen.overflow
    events.push({ type: "snare", intensity: 0.85, brokeStreak: streak > 0 })
    streak = 0
  }

  // Boss chip from line clears.
  let boss = s.boss
  let lastBossFloor = s.lastBossFloor
  let realm = s.realm
  if (full.length > 0 && boss) {
    const hit = damageBoss({ boss }, BOSS_DAMAGE.lines * full.length, board, events)
    board = hit.board
    if (hit.defeated) {
      lastBossFloor = boss.floor
      realm += 1
      if (courage < MAX_COURAGE && courage > 0) {
        courage += 1
        events.push({ type: "courage-gained", intensity: 1, count: courage })
      }
    }
    boss = hit.boss
  }

  const lines = s.lines + full.length
  const combo = full.length > 0 ? s.combo + 1 : 0
  if (combo >= 2) {
    const comboPoints = 100 * (combo - 1) * s.level
    gained += comboPoints
    events.push({ type: "combo", intensity: Math.min(0.4 + combo * 0.15, 1), count: combo, points: comboPoints * mult })
  }

  let state: GameState = {
    ...s,
    board,
    currentPiece: null,
    bonusFinds,
    hype,
    fever: s.fever || feverFromBonus,
    fevers: s.fevers + (feverFromBonus ? 1 : 0),
    score: s.score + gained * mult,
    lines,
    level: levelFor(lines, s.wordsCompleted),
    streak,
    combo,
    courage,
    boss,
    lastBossFloor,
    realm,
  }

  if (overflow) {
    const danger = isDanger(board)
    return { ...state, danger, gameOver: true, endReason: "buried", ...withEvents(s, [...events, ...dangerEvents(s.danger, danger)]) }
  }

  // Word Burst: spelled on the board.
  const match = findWordMatch(board, s.targetWord.word)
  if (match) {
    const burst = match.cells
    const withEv = { ...state, ...withEvents(s, events) }
    const r = resolveWord(withEv, board, burst, "burst", deps, { direction: match.direction })
    const st = r.state
    return { ...st, combo: st.combo + (full.length > 0 ? 0 : 1), completedWords: st.completedWords.map((w, i, all) => (i === all.length - 1 ? { ...w, positions: burst } : w)) }
  }

  // The fuse burns one piece down.
  const left = s.fuse.left - 1
  if (left === fuseWarnAt(s.fuse.total)) events.push({ type: "fuse-warning", intensity: 0.6, count: left })
  if (left > 0) {
    state = { ...state, fuse: { ...s.fuse, left } }
  } else {
    // The fuse burnt out. No penalty: nothing rises, no Courage lost. A word said aloud counts as learnt by voice
    // (its speaking points stay banked); a word never said shows the points that slipped away and comes back later.
    const missed = s.targetWord
    const said = s.said
    events.push({ type: "fuse-out", intensity: 0.4, word: missed.word, wordId: missed.id })
    const sm = speakMissedEvent(s)
    if (sm.event) events.push(sm.event)
    state = {
      ...state,
      streak: said ? state.streak : 0,
      speakMissed: s.speakMissed + sm.missed,
      history: [...s.history, { seq: s.wordSeq, wordId: missed.id, word: missed.word, how: said ?? "missed", at: now }],
    }
    const enc = nextEncounter({ ...state, comeback: null }, deps, said ? [...s.learnedWords, missed] : s.learnedWords, state.level)
    state = { ...state, ...enc.patch, comeback: said ? state.comeback : missed }
    events.push(...enc.events)
  }

  // Boss floor reached by lines alone.
  if (!state.boss && isBossFloor(state.level) && state.level > state.lastBossFloor) {
    const enc = nextEncounter(state, deps, state.learnedWords, state.level)
    state = { ...state, ...enc.patch, comeback: state.comeback ?? s.targetWord }
    events.push(...enc.events)
  }

  const danger = isDanger(board)
  events.push(...dangerEvents(s.danger, danger))
  return { ...state, danger, ...withEvents(s, events) }
}

function dangerEvents(was: boolean, now: boolean): NewEvent[] {
  if (now && !was) return [{ type: "danger", intensity: 0.6 }]
  if (!now && was) return [{ type: "relief", intensity: 0.4 }]
  return []
}

/** Total hit-stop requested by a batch of fresh events. */
export function freezeFor(events: GameEvent[], afterId: number): number {
  return events.filter((e) => e.id > afterId).reduce((m, e) => Math.max(m, e.freezeMs ?? 0), 0)
}
