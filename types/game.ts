/** Special cells. gem = bonus when cleared; snare = springs a junk row when it lands; junk = what the snare pushes up. */
export type CellKind = "gem" | "snare" | "junk"

export interface Block {
  row: number
  col: number
  letter: string
  kind?: CellKind
}

export interface BoardCell {
  letter: string
  color: string
  kind?: CellKind
  isPartOfWord?: boolean
  wordId?: string
}

export interface Piece {
  blocks: Block[]
  row: number
  col: number
  color: string
  shape?: string
}

export interface WordData {
  id: string
  word: string
  definition: string
}

export interface CompletedWord {
  word: string
  positions: { row: number; col: number }[]
  direction: [number, number]
  timestamp: number
}

/**
 * Things that happened on the board, for the feedback layer to dramatise (shake, flash, sound, callouts).
 * The engine only reports them; it never plays sound or animates.
 */
export type GameEventType =
  | "crash" // a hard drop hit the stack
  | "lines" // full rows cleared (count 4 = quake)
  | "gem" // gem cells were cleared
  | "snare" // a snare landed and the floor rose
  | "word-burst" // target spelled on the board, those cells burst
  | "letter-strike" // target typed, matching cells struck
  | "redemption" // word completed while in danger: the light wipes the bottom rows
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
  /** Count for lines / strike / gems. */
  count?: number
  word?: string
  /** Id of `word`, so the feedback layer can pronounce it. */
  wordId?: string
  /** True when the snare broke a streak. */
  brokeStreak?: boolean
}

export interface GameState {
  board: (BoardCell | null)[][]
  currentPiece: Piece | null
  nextPiece: Piece | null
  score: number
  level: number
  lines: number
  gameOver: boolean
  targetWord: WordData
  wordsCompleted: number
  streak: number
  learnedWords: WordData[]
  completedWords: CompletedWord[]
  showWordAnimation: boolean
  /** Recent events (newest last, capped). Consumers track the highest id they have seen. */
  events: GameEvent[]
  eventSeq: number
  /** Stack is at or above the danger line. */
  danger: boolean
  /** Consecutive drops that cleared lines or burst a word. 0 = no combo running. */
  combo: number
}
