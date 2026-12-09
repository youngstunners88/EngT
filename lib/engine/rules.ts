/**
 * The game's state transitions as pure functions: lock a piece, resolve a word (spoken / spelled / typed /
 * burst), the fuse and Gloom Surge, Courage, Hype → Fever, boss floors, rotation with wall kicks, the 7-bag.
 * Layer 2 (engine). Randomness and word choice are injected (`Deps`) so tests can drive every branch.
 * `hooks/use-game-state.ts` owns only the timers and React state around these.
 */
import type { BoardCell, GameEvent, GameState, Piece, WordData, WordDirection, WordHow } from "@/types/game"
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
  GLOOM_SURGE_ROWS,
  HIT_STOP_MS,
  HYPE,
  MAX_COURAGE,
  SPOKEN_STREAK_FOR_COURAGE,
  VOICE_BLAST_POINTS,
  SHARP_EYES_MULT,
  addHype,
  fuseFor,
  fuseWarnAt,
  isBossFloor,
  junkCells,
  voiceBlastCells,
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
  return { ...s, currentPiece: blocked ? null : piece, nextPiece: next, bag: dealt.bag, gameOver: blocked, endReason: blocked ? "buried" : s.endReason }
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
  return { patch: { targetWord: target, wordSeq: s.wordSeq + 1, fuse: { left: total, total }, boss, comeback }, events }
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

/**
 * A word was resolved. `cells` leave the board; gems pay out; a word in danger also brings the light (redemption);
 * then streak, hype, courage, boss damage, history and the next encounter.
 */
function resolveWord(s: GameState, board: Board, cells: Pos[], how: Exclude<WordHow, "missed">, deps: Deps, opts: { loud?: boolean; direction?: WordDirection } = {}) {
  const now = (deps.now ?? Date.now)()
  const events: NewEvent[] = []
  const target = s.targetWord
  const wasDanger = s.danger || isDanger(board)
  const streak = s.streak + 1
  const mult = s.fever ? FEVER_POINTS_MULT : 1
  const spoken = how === "spoken"

  const base = spoken ? VOICE_BLAST_POINTS * streak : how === "spelled" ? 650 * streak : 500 * streak
  let points = base
  const type = spoken ? "voice-blast" : how === "spelled" ? "spell-cast" : how === "typed" ? "letter-strike" : "word-burst"
  events.push({
    type,
    intensity: spoken ? 1 : Math.min(0.4 + cells.length * 0.08, 1),
    cells: snapshot(board, cells),
    points: base * mult,
    count: cells.length,
    word: target.word,
    wordId: target.id,
    freezeMs: spoken ? HIT_STOP_MS.voice : undefined,
    direction: opts.direction,
  })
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

  // Hype: only the voice fills it.
  let hype = s.hype
  let fever = s.fever
  if (spoken || how === "spelled") {
    const r = addHype(hype, (spoken ? HYPE.correct : HYPE.spelled) + (opts.loud ? HYPE.loud : 0), fever)
    hype = r.hype
    if (r.fever) {
      fever = true
      events.push({ type: "fever-start", intensity: 1 })
    }
  }

  // Courage: a gem blasted by voice, or every 5 words spoken in a row.
  let courage = s.courage
  const spokenStreak = spoken ? s.spokenStreak + 1 : s.spokenStreak
  if (courage < MAX_COURAGE && ((spoken && gems.length > 0) || (spoken && spokenStreak % SPOKEN_STREAK_FOR_COURAGE === 0))) {
    courage += 1
    events.push({ type: "courage-gained", intensity: 0.8, count: courage })
  }

  // Boss.
  const hit = damageBoss(s, spoken ? BOSS_DAMAGE.voice : BOSS_DAMAGE.word, next, events)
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
    fevers: s.fevers + (fever && !s.fever ? 1 : 0),
    courage,
    lastBossFloor,
    realm,
    history: [...s.history, { seq: s.wordSeq, wordId: target.id, word: target.word, how, at: now, ...(opts.direction ? { direction: opts.direction } : {}) }],
    completedWords: [...s.completedWords, { word: target.word, positions: cells, direction: [0, 0], timestamp: now }],
    showWordAnimation: true,
  }
  return { state: { ...state, ...withEvents(s, events) } }
}

/** The player said the word ("correct") or spelled it aloud ("spelled"). */
export function speak(s: GameState, verdict: "correct" | "spelled", deps: Deps, opts: { loud?: boolean } = {}): GameState {
  if (s.gameOver) return s
  const word = s.targetWord.word
  const cells = verdict === "correct" ? voiceBlastCells(s.board, word) : pickStrikeCells(s.board, word, word.length + 2)
  return resolveWord(s, s.board, cells, verdict === "correct" ? "spoken" : "spelled", deps, opts).state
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
  if (snareRow !== null && full.includes(snareRow)) {
    events.push({ type: "defused", intensity: 0.6, points: 300 * s.level * mult })
    gained += 300 * s.level
  } else if (snareRow !== null) {
    board = board.map((row) => row.map((c) => (c?.kind === "snare" ? { ...c, kind: undefined } : c)))
    const risen = riseJunkRow(board, rand)
    board = risen.board
    overflow = risen.overflow
    events.push({ type: "snare", intensity: 0.85, brokeStreak: streak > 0 })
    if (s.danger || isDanger(board)) {
      courage -= 1
      events.push({ type: "courage-lost", intensity: 0.9, count: courage })
    }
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

  const dead = overflow || courage <= 0
  if (dead) {
    const danger = isDanger(board)
    return { ...state, danger, gameOver: true, endReason: courage <= 0 ? "courage" : "buried", ...withEvents(s, [...events, ...dangerEvents(s.danger, danger)]) }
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
    // Gloom Surge: junk rises, Courage cracks, the word is missed and will come back.
    for (let i = 0; i < GLOOM_SURGE_ROWS && !overflow; i++) {
      const r = riseJunkRow(board, rand)
      board = r.board
      overflow = r.overflow
    }
    courage -= 1
    events.push({ type: "gloom-surge", intensity: 1, word: s.targetWord.word, wordId: s.targetWord.id, count: GLOOM_SURGE_ROWS })
    events.push({ type: "courage-lost", intensity: 1, count: courage })
    const missed = s.targetWord
    state = {
      ...state,
      board,
      courage,
      streak: 0,
      spokenStreak: 0,
      history: [...s.history, { seq: s.wordSeq, wordId: missed.id, word: missed.word, how: "missed", at: now }],
    }
    if (overflow || courage <= 0) {
      const danger = isDanger(board)
      return { ...state, danger, gameOver: true, endReason: courage <= 0 ? "courage" : "buried", ...withEvents(s, [...events, ...dangerEvents(s.danger, danger)]) }
    }
    const enc = nextEncounter({ ...state, comeback: null }, deps, s.learnedWords, state.level)
    state = { ...state, ...enc.patch, comeback: missed }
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
