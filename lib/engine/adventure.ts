/**
 * Pure rules for "Speak to Survive": the word fuse, Voice Blast, Courage, Hype → Fever and boss floors.
 * Layer 2 (engine). No React, no timers, no audio, no learner model. Tuning numbers live here.
 */
import { type Board, type Pos, ROWS, COLS, pickStrikeCells } from "./hazards"

// ── Tuning ──────────────────────────────────────────────────────────────
export const MAX_COURAGE = 3
export const FEVER_MS = 10_000
/** Fever slows gravity by 40%: the drop interval is divided by this. */
export const FEVER_TIME_SCALE = 0.6
export const FEVER_POINTS_MULT = 2
export const HYPE = { correct: 35, close: 10, spelled: 25, loud: 10, /** a new bonus word: one visible notch */ bonus: 5 } as const
export const BOSS_EVERY = 3
export const BOSS_DAMAGE = { voice: 34, word: 12, lines: 5 } as const
export const SPOKEN_STREAK_FOR_COURAGE = 5
export const VOICE_BLAST_POINTS = 800
/** Word Burst read backwards or diagonally: the base burst score × this ("Sharp Eyes"; owner-tunable). */
export const SHARP_EYES_MULT = 1.25
export const GLOOM_SURGE_ROWS = 2
/** Speaking points per letter: said whole vs spelled aloud. Paid once per encounter; the word stays to be built. */
export const SPEAK_POINTS_PER_LETTER = { spoken: 100, spelled: 60 } as const

/** Speaking points a word is worth (what the player banks, or sees slip away if they never say it). */
export function speakPointsFor(word: string, how: "spoken" | "spelled" = "spoken"): number {
  return word.length * SPEAK_POINTS_PER_LETTER[how]
}
export const HIT_STOP_MS = { voice: 90, quake: 70, boss: 120 } as const

/** Pieces the player has to resolve a word: 10, −1 every two levels, min 6; boss floors −2. */
export function fuseFor(level: number, boss: boolean): number {
  const base = Math.max(6, 10 - Math.floor((level - 1) / 2))
  return boss ? Math.max(4, base - 2) : base
}

/** Fuse warning when this many pieces (or fewer) are left. */
export function fuseWarnAt(total: number): number {
  return Math.max(2, Math.round(total * 0.3))
}

/** How long the Summon (spell-out) slows gravity for a word of `len` letters. */
export function summonMs(len: number): number {
  return Math.min(600 + len * 420 + 1200, 5600)
}

export function isBossFloor(level: number): boolean {
  return level % BOSS_EVERY === 0
}

/**
 * Voice Blast: every occupied cell carrying one of the word's letters in the bottom half of the board,
 * and at least 2× the word's length cells (topped up lowest-first with matching letters, then any cell).
 */
export function voiceBlastCells(board: Board, word: string): Pos[] {
  const letters = new Set(word.toUpperCase().split(""))
  const want = word.length * 2
  const picked = new Map<string, Pos>()
  const add = (p: Pos) => picked.set(`${p.row}:${p.col}`, p)
  for (let row = ROWS - 1; row >= ROWS / 2; row--) {
    for (let col = 0; col < COLS; col++) {
      const cell = board[row][col]
      if (cell && letters.has(cell.letter.toUpperCase())) add({ row, col })
    }
  }
  if (picked.size < want) {
    for (const p of pickStrikeCells(board, word, ROWS * COLS)) {
      if (picked.size >= want) break
      add(p)
    }
  }
  for (let row = ROWS - 1; row >= 0 && picked.size < want; row--) {
    for (let col = 0; col < COLS && picked.size < want; col++) if (board[row][col]) add({ row, col })
  }
  return [...picked.values()]
}

/** Every junk cell on the board (the boss-defeat cinematic bursts them all). */
export function junkCells(board: Board): Pos[] {
  const out: Pos[] = []
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) if (board[row][col]?.kind === "junk") out.push({ row, col })
  return out
}

/** Hype after an addition, and whether it tipped into Fever (which empties the meter). */
export function addHype(hype: number, amount: number, inFever: boolean): { hype: number; fever: boolean } {
  if (inFever) return { hype, fever: false }
  const next = hype + amount
  if (next >= 100) return { hype: 0, fever: true }
  return { hype: Math.max(0, next), fever: false }
}

/** The realm (palette / background) for a floor: changes after each boss. */
export function realmFor(level: number): number {
  return Math.floor((level - 1) / BOSS_EVERY) % 4
}
