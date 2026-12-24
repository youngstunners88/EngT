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
  /** Side of the square box the piece rotates in (4 for I, 2 for O, 3 otherwise). */
  size?: number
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
  | "word-burst" // target spelled on the board, those cells burst (direction = which way it read)
  | "sharp-eyes" // the burst read backwards or diagonally: a small bonus of its own
  | "bonus-word" // a real word (not the target) built on the board: score, popup, spoken
  | "bonus-again" // a bonus word already found this run: a small acknowledgement, no score
  | "letter-strike" // target typed, matching cells struck
  | "redemption" // word completed while in danger: the light wipes the bottom rows
  | "danger" // stack crossed the danger line
  | "relief" // stack fell back below it
  | "combo" // back-to-back drops that each cleared something (count = combo length)
  | "defused" // a snare's own line cleared in the drop it landed
  // ── Speak to Survive ──
  | "word-summoned" // a new word encounter starts (spell-out, then "Say it!")
  | "voice-blast" // the word was said aloud: speaking points banked; the word stays to be built
  | "spell-cast" // the word was spelled aloud letter by letter: speaking points banked
  | "speech-close" // a near miss: coach repeats it slowly, no cost
  | "fuse-warning" // the word's fuse is nearly burnt out
  | "gloom-surge" // legacy (no longer emitted): the fuse used to raise junk on a timeout
  | "speak-missed" // the encounter ended without the word said aloud: the speaking points it was worth are gone (points)
  | "fuse-out" // the fuse burnt out: no penalty, the word comes back later (unless it was said)
  | "courage-lost"
  | "courage-gained"
  | "fever-start"
  | "fever-end"
  | "boss-spawn"
  | "boss-hit"
  | "boss-defeated"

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
  /** Engine-requested hit-stop for this event, in ms (the fx layer may punch the camera for as long). */
  freezeMs?: number
  /** Word Burst / Sharp Eyes / bonus word: which way the word reads; `cells` are then in spelling order. */
  direction?: WordDirection
}

/** Which way a word reads on the board (Word Burst and bonus words): 8 directions. */
export type WordDirection = "right" | "down" | "left" | "up" | "down-right" | "up-left" | "down-left" | "up-right"

/** A bonus word the player built (not the target). One entry per find, repeats included. */
export interface BonusFind {
  word: string
  direction: WordDirection
  level: number
  at: number
  /** Already found earlier this run: acknowledged, not scored. */
  repeat: boolean
}

/** How a word encounter ended. */
export type WordHow = "spoken" | "spelled" | "typed" | "burst" | "missed"

export interface WordOutcome {
  seq: number
  wordId: string
  word: string
  how: WordHow
  at: number
  /** Word Burst only: which way it read. */
  direction?: WordDirection
  /** The player also said the word aloud during this encounter (speaking points banked). */
  said?: "spoken" | "spelled"
}

export interface BossState {
  /** 0..100 */
  hp: number
  /** The floor (level) it guards. */
  floor: number
}

/**
 * Lock delay for the falling piece (lib/engine/rules.ts). `since`: engine time (ms of unpaused play) when it last
 * touched down or a move restarted the timer; null while it can still fall. `resets`: moves that restarted it at
 * this depth. `lowest`: the lowest row its blocks have reached (a new low gives the resets back).
 */
export interface LockState {
  since: number | null
  resets: number
  lowest: number
}

export interface GameState {
  board: (BoardCell | null)[][]
  currentPiece: Piece | null
  nextPiece: Piece | null
  /** The piece put aside with Hold (Shift / the Hold button), kept with its letters; null when empty. */
  holdPiece: Piece | null
  /** Hold was used for the current piece (once per piece; cleared when the next piece enters). */
  holdUsed: boolean
  lock: LockState
  score: number
  level: number
  lines: number
  gameOver: boolean
  targetWord: WordData
  wordsCompleted: number
  streak: number
  learnedWords: WordData[]
  completedWords: CompletedWord[]
  /** Bonus words found this run (repeats included, flagged). Counted once per run; never touch SM-2 or Elo. */
  bonusFinds: BonusFind[]
  showWordAnimation: boolean
  /** Recent events (newest last, capped). Consumers track the highest id they have seen. */
  events: GameEvent[]
  eventSeq: number
  /** Stack is at or above the danger line. */
  danger: boolean
  /** Consecutive drops that cleared lines or burst a word. 0 = no combo running. */
  combo: number

  // ── Speak to Survive ──
  /** Increments with every new word encounter (also on misses), so observers can key on it. */
  wordSeq: number
  /** Pieces left to resolve the current word. */
  fuse: { left: number; total: number }
  /** Hearts. Cosmetic now: only a buried stack ends a run. */
  courage: number
  /** Speaking points banked this run (also added to score). */
  speakPoints: number
  /** Speaking points the player could have earned but didn't (shown, never recoverable). */
  speakMissed: number
  /** Whether the current word has been said aloud yet (speaking points are paid once per encounter). */
  said: "spoken" | "spelled" | null
  /** 0..100, filled only by speaking. */
  hype: number
  fever: boolean
  boss: BossState | null
  /** Highest boss floor beaten this run. */
  lastBossFloor: number
  /** Palette / background index; advances with each boss beaten. */
  realm: number
  /** Words said aloud in a row (typing or spelling on the board doesn't break it; a miss does). */
  spokenStreak: number
  /** Every resolved or missed word this run, oldest first (for the Word Book summary). */
  history: WordOutcome[]
  /** A missed word queued to come back after the next one. */
  comeback: WordData | null
  /** Why the run ended. */
  endReason: "buried" | "courage" | null /* "courage" is legacy: never set now */
  /** Fevers reached this run. */
  fevers: number
  /** 7-bag of piece indices still to deal. */
  bag: number[]
}
