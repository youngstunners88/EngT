/** Engine types (layer 2). Never imports the learner model. */

/** Pacing tier. Mirrors the learner model's Difficulty without importing it (dependencies point down). */
export type GameDifficulty = "easy" | "medium" | "hard"

/** Special cells. gem = bonus when cleared; snare = springs a junk row when it lands; junk = what the snare pushes up. */
export type CellKind = "gem" | "snare" | "junk"

export type PieceShape = "I" | "O" | "T" | "S" | "Z" | "J" | "L"

/** Rotation state: 0 = spawn, 1 = clockwise (right), 2 = upside down, 3 = counter-clockwise (left). */
export type Rotation = 0 | 1 | 2 | 3

export interface Block {
  row: number
  col: number
  letter: string
  kind?: CellKind
}

export interface BoardCell {
  letter: string
  /** Tile class from app/globals.css (`tile-I` … `tile-L`, `tile-junk`). */
  color: string
  kind?: CellKind
}

export interface Piece {
  shape: PieceShape
  /** Block positions relative to (row, col), inside the shape's rotation box (see data/pieces.ts). */
  blocks: Block[]
  row: number
  col: number
  rot: Rotation
  /** Tile class, e.g. "tile-T". */
  color: string
}

export interface WordData {
  id: string
  word: string
  definition: string
  /** A short sentence that uses the word. Shown with the word blanked out as a recall cue. */
  example?: string
  /** Topic group, e.g. "animals". Used to show progress by area. */
  topic?: string
}

/** How a target word left play. */
export type WordOutcome = "burst" | "strike" | "timeout"

export interface WordResult {
  /** Increments once per resolved target. The learning bridge records each seq exactly once. */
  seq: number
  word: WordData
  how: WordOutcome
  boss: boolean
}

/**
 * Things that happened on the board, for the feedback layer to dramatise (shake, flash, sound, callouts).
 * The engine only reports them; it never plays sound or animates.
 */
export type GameEventType =
  | "lock" // a piece settled without a hard drop
  | "crash" // a hard drop hit the stack (count = rows fallen)
  | "hold" // the falling piece went into the hold slot
  | "lines" // full rows cleared (count 4 = quake)
  | "gem" // gem cells were cleared
  | "jackpot" // two or more gems in one clear: gem pay doubled
  | "snare" // a snare landed and the floor rose
  | "word-burst" // target spelled on the board, those cells burst
  | "letter-strike" // target typed, matching cells struck
  | "word-timeout" // the word's fuse ran out before it was spelled
  | "redemption" // word completed while in danger: the light wipes the bottom rows
  | "boss" // a boss word arrived (every 5 levels)
  | "boss-down" // the boss word was spelled: the light wipes three rows
  | "perfect" // the board was cleared completely
  | "danger" // stack crossed the danger line
  | "relief" // stack fell back below it
  | "combo" // back-to-back drops that each cleared something (count = combo length)
  | "defused" // a snare's own line cleared in the drop it landed

export interface GameEvent {
  id: number
  type: GameEventType
  /** 0..1, how hard the feedback should hit. */
  intensity: number
  /** Cells involved, with their letters, captured before removal (for burst ghosts). */
  cells?: { row: number; col: number; letter: string }[]
  points?: number
  /** Count for lines / strike / gems / combo / crash distance. */
  count?: number
  word?: string
  /** Id of `word`, so the feedback layer can pronounce it. */
  wordId?: string
  /** True when the snare broke a streak, or the timed-out word was a boss. */
  brokeStreak?: boolean
  boss?: boolean
}

/** Counters for the end-of-run report. */
export interface RunStats {
  pieces: number
  holds: number
  quakes: number
  gems: number
  jackpots: number
  snares: number
  defused: number
  redemptions: number
  bursts: number
  strikes: number
  timeouts: number
  bosses: number
  perfects: number
  maxCombo: number
  maxStreak: number
}

/** Engine clock bookkeeping (engine ms, which stop while paused). Internal to lib/engine/core.ts. */
export interface EngineTiming {
  /** Next gravity step. */
  gravityAt: number
  /** When the grounded piece locks. null = airborne. */
  lockAt: number | null
  /** Lock-delay resets used on the current piece (move reset, capped). */
  lockResets: number
  /** Lowest row the current piece has reached (a new low restores the resets). */
  lowestRow: number
  /** When the next piece appears after a lock. null = a piece is in play. */
  spawnAt: number | null
}

export interface GameState {
  board: (BoardCell | null)[][]
  currentPiece: Piece | null
  /** Upcoming pieces, next first. */
  queue: Piece[]
  /** The held piece (spawn orientation), or null. */
  hold: Piece | null
  /** Hold already used for the current piece. */
  holdUsed: boolean
  /** Shapes left in the current 7-bag. */
  bag: PieceShape[]
  score: number
  level: number
  lines: number
  gameOver: boolean
  targetWord: WordData
  /** The current target is a boss word. */
  boss: boolean
  /** A boss word arrives with the next target. */
  bossPending: boolean
  nextBossLevel: number
  /** Pieces left before the current target times out, and its starting value. */
  fuse: number
  fuseMax: number
  wordsCompleted: number
  streak: number
  /** Words completed this run, in order. */
  learnedWords: WordData[]
  /** Recent targets (any outcome), newest last: kept out of the next pick to avoid repeats. */
  recentTargets: WordData[]
  /** The last resolved target. */
  wordResult: WordResult | null
  /** Recent events (newest last, capped). Consumers track the highest id they have seen. */
  events: GameEvent[]
  eventSeq: number
  /** Stack is at or above the danger line. */
  danger: boolean
  /** Consecutive drops that cleared lines or burst a word. 0 = no combo running. */
  combo: number
  stats: RunStats
  timing: EngineTiming
}
