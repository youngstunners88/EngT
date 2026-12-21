import { readFileSync } from "node:fs"
import { scanBonusWords } from "@/lib/engine/bonus-words"
/**
 * Headless simulation (E9): a persona plays the REAL engine (lib/engine/rules.ts) with the REAL learner model
 * (lib/learner-model.ts, lib/mastery.ts) and either the REAL director (lib/adaptation.ts) or the old SM-2 picker
 * with neutral knobs (the baseline). Seeded and deterministic. Emits the same events the bridge records in play.
 */
import * as R from "@/lib/engine/rules"
import { COLS, type Board } from "@/lib/engine/hazards"
import type { GameState, Piece, WordData } from "@/types/game"
import type { LearnerEvent, LearnerProfile } from "@/types/learner"
import { applyCompletion, applyExposure, applyMiss, ensureWordStat, selectNextWord } from "@/lib/mastery"
import { type DirectorState, NEUTRAL_TUNE, directEncounter, initialDirector } from "@/lib/adaptation"
import { emptyModel, expectedSuccess, playerSignals, updateModel } from "@/lib/learner-model"
import { MODEL_CONTEXT, adjacentPools, lookupWord, poolFor } from "@/lib/word-catalog"
import { type Persona, prng, trueDifficulty } from "./personas"

const PIECE_MS = 1500
const MAX_ENCOUNTERS = 30

export interface SessionStats {
  /** Pieces locked and bonus words found (first finds) → bonus words per 100 pieces. */
  pieces: number
  bonusWords: number
  encounters: number
  firstTry: number
  timeouts: number
  ended: "quit" | "game_over"
  rageQuit: boolean
  durationMs: number
  drills: number
  knobChanges: { dir: -1 | 1; text: string }[]
  tune: typeof NEUTRAL_TUNE
  /** Frustration risk read from the model at the end of this session. */
  frustration: number
}

export interface SimResult {
  persona: Persona
  director: boolean
  sessions: SessionStats[]
  profile: LearnerProfile
  events: LearnerEvent[]
  /** Encounter index (across sessions) at which the persona's substitution was first a weak pattern. */
  detectedAt: number | null
  firstDrillAt: number | null
}

function newProfile(): LearnerProfile {
  return {
    id: "sim", createdAt: 0, updatedAt: 0, totalSessions: 0, totalWordsCompleted: 0, bestStreak: 0,
    wordStats: {}, recentEvents: [], lastBriefing: null, version: 3, flags: { tutorialDone: true }, model: emptyModel(), briefings: [],
  }
}

/** The real game's dictionary (built by `npm run bonus-words`), so the sim plays with bonus words on, like players do. */
let simDict: Set<string> | null = null
function simIsBonusWord(w: string): boolean {
  if (!simDict) {
    try {
      simDict = new Set(readFileSync("public/data/bonus-words.txt", "utf8").split("\n").filter(Boolean))
    } catch {
      simDict = new Set()
    }
  }
  return simDict.has(w)
}

/** Greedy placement: try every rotation and column, keep the lowest, flattest, hole-free landing. A bonus hunter also
 *  values landings that spell a real word. */
function place(s: GameState, hunter = false): GameState {
  const p0 = s.currentPiece
  if (!p0) return s
  let best: { piece: Piece; score: number } | null = null
  let rot: Piece | null = p0
  for (let r = 0; r < 4 && rot; r++) {
    for (let dc = -COLS; dc <= COLS; dc++) {
      if (!R.fits(rot, rot.row, rot.col + dc, s.board)) continue
      let row = rot.row
      while (R.fits(rot, row + 1, rot.col + dc, s.board)) row++
      const piece = { ...rot, row, col: rot.col + dc }
      let score = scoreBoard(s.board, piece)
      if (hunter) score -= 4 * bonusWordsAt(s, piece)
      if (!best || score < best.score) best = { piece, score }
    }
    rot = R.rotate(rot, s.board)
  }
  return best ? R.lockPiece({ ...s, currentPiece: best.piece }, depsHolder.deps!) : R.lockPiece(s, depsHolder.deps!)
}

function bonusWordsAt(s: GameState, piece: Piece): number {
  const board = s.board.map((row) => [...row])
  const cells: { row: number; col: number }[] = []
  for (const b of piece.blocks) {
    const r = b.row + piece.row
    const c = b.col + piece.col
    if (r >= 0) {
      board[r][c] = { letter: b.letter, color: "x" }
      cells.push({ row: r, col: c })
    }
  }
  const found = new Set(s.bonusFinds.map((f) => f.word))
  return scanBonusWords(board, cells, simIsBonusWord, { exclude: new Set([s.targetWord.word]) }).filter((m) => !found.has(m.word)).length
}

function scoreBoard(board: Board, piece: Piece): number {
  const b = board.map((row) => row.map((c) => c !== null))
  for (const blk of piece.blocks) {
    const r = blk.row + piece.row
    const c = blk.col + piece.col
    if (r >= 0) b[r][c] = true
  }
  const full = b.filter((row) => row.every(Boolean)).length
  let holes = 0
  let agg = 0
  let bump = 0
  let prev = -1
  for (let c = 0; c < COLS; c++) {
    let top = b.length
    for (let r = 0; r < b.length; r++) if (b[r][c]) { top = r; break }
    const h = b.length - top
    agg += h
    if (prev >= 0) bump += Math.abs(h - prev)
    prev = h
    for (let r = top + 1; r < b.length; r++) if (!b[r][c]) holes++
  }
  return agg * 0.5 + holes * 3.5 + bump * 0.35 - full * 8
}

// The engine's Deps are rebuilt per run; `place` needs them.
const depsHolder: { deps: R.Deps | null } = { deps: null }

export function runPersona(persona: Persona, opts: { director: boolean; sessions: number }): SimResult {
  const rand = prng(persona.seed * (opts.director ? 7 : 13))
  let clock = Date.UTC(2026, 11, 1)
  let profile = newProfile()
  let events: LearnerEvent[] = []
  const ability = { ...persona.ability }
  let subProb = persona.substitution?.prob ?? 0
  let dstate: DirectorState = initialDirector()
  const drillByWord = new Map<string, { pattern: string; foil: string }>()
  let encounterIndex = 0
  let detectedAt: number | null = null
  let firstDrillAt: number | null = null
  const sessions: SessionStats[] = []

  const emit = (e: LearnerEvent) => {
    events.push(e)
    profile = { ...profile, model: updateModel(profile.model!, e, MODEL_CONTEXT) }
  }

  for (let sIdx = 0; sIdx < opts.sessions; sIdx++) {
    const start = clock
    emit({ type: "session_started", at: clock, difficulty: persona.difficulty })
    profile.totalSessions++
    dstate = { ...initialDirector(), tune: dstate.tune } // knobs carry over between runs; cooldowns reset
    const knobChanges: SessionStats["knobChanges"] = []
    const deps: R.Deps = {
      difficulty: persona.difficulty,
      rand,
      now: () => clock,
      tune: () => (opts.director ? dstate.tune : NEUTRAL_TUNE),
      isBonusWord: simIsBonusWord,
      pickWord: (exclude: WordData[]) => {
        if (!opts.director) return selectNextWord(persona.difficulty, profile, exclude.map((w) => w.id), rand, clock)
        const r = directEncounter(dstate, {
          difficulty: persona.difficulty, pool: poolFor(persona.difficulty), ...adjacentPools(persona.difficulty), profile, model: profile.model!, ctx: MODEL_CONTEXT,
          exclude: exclude.map((w) => w.id), rand, now: clock,
        })
        if (r.knobReason) {
          const before = dstate.tune
          const after = r.state.tune
          const easier = after.fuseDelta > before.fuseDelta || after.snareMult < before.snareMult || after.gravityScale < before.gravityScale
          knobChanges.push({ dir: easier ? -1 : 1, text: r.knobReason.text })
        }
        dstate = r.state
        if (r.choice.drill) drillByWord.set(r.choice.word.id, { pattern: r.choice.drill.pattern, foil: r.choice.drill.foil.word })
        else drillByWord.delete(r.choice.word.id)
        return r.choice.word
      },
    }
    depsHolder.deps = deps
    let s = R.initialState(deps)
    let seenSeq = 0
    let historySeen = 0
    let surges = 0
    let rageQuit = false
    const stats = { encounters: 0, firstTry: 0, timeouts: 0, drills: 0, pieces: 0, bonusWords: 0 }
    // Per-encounter plan.
    let plan = { need: 0, clean: true, mode: "voice" as "voice" | "typed", success: false, attempts: 0 }
    let piecesThisWord = 0
    let shownAt = clock

    const startEncounter = () => {
      const w = s.targetWord
      encounterIndex++
      stats.encounters++
      shownAt = clock
      piecesThisWord = 0
      const stat = ensureWordStat(profile, w, persona.difficulty, clock)
      profile.wordStats[w.id] = applyExposure(stat, clock)
      emit({ type: "word_shown", at: clock, wordId: w.id, word: w.word })
      const drill = drillByWord.get(w.id)
      if (drill) {
        stats.drills++
        firstDrillAt ??= encounterIndex
      }
      const mode: "voice" | "typed" = rand() < persona.voiceShare ? "voice" : "typed"
      const rush = Math.min(1, s.fuse.total / persona.comfortPieces)
      const p0 = expectedSuccess(mode === "voice" ? ability.spoken : ability.typed, trueDifficulty(w.id)) * rush
      const subs = mode === "voice" && persona.substitution && w.word.includes(persona.substitution.from) && rand() < subProb
      let clean = rand() < p0 && !subs
      let attempts = 1
      // Failed first try: up to 2 retries, each costs pieces; substitutions persist on retries less often.
      let success = clean
      while (!success && attempts < 3) {
        if (mode === "voice") {
          const word = w.word
          const heard = subs && attempts === 1 ? word.replaceAll(persona.substitution!.from, persona.substitution!.to) : mutate(word, rand)
          emit({ type: "spoken", at: clock, wordId: w.id, word: w.word, verdict: "close", attempts, engine: "sim", heard, attemptIndex: attempts, latencyMs: clock - shownAt, hintsBefore: attempts - 1 })
          if (drill) {
            emit({ type: "drill", at: clock, pattern: drill.pattern, target: w.word, foil: drill.foil, verdict: "close", heard })
            subProb *= 0.85 // practising the pair helps
          }
        } else {
          const pos = Math.floor(rand() * w.word.length)
          emit({ type: "typed_error", at: clock, wordId: w.id, word: w.word, position: pos, expected: w.word[pos], got: "x" })
        }
        attempts++
        success = rand() < 0.6
      }
      if (success && mode === "voice") {
        emit({ type: "spoken", at: clock, wordId: w.id, word: w.word, verdict: "correct", attempts, engine: "sim", heard: w.word, attemptIndex: attempts, latencyMs: clock - shownAt, hintsBefore: attempts - 1 })
        if (drill) emit({ type: "drill", at: clock, pattern: drill.pattern, target: w.word, foil: drill.foil, verdict: "correct", heard: w.word })
      }
      if (attempts > 1) clean = false
      plan = { need: persona.speedPieces + (attempts - 1) * 2 + (rand() < 0.3 ? 1 : 0), clean, mode, success, attempts }
    }

    while (!s.gameOver) {
      if (s.wordSeq > seenSeq) {
        seenSeq = s.wordSeq
        startEncounter()
      }
      // Resolve the word when the persona is ready (and still has fuse).
      if (plan.success && piecesThisWord >= plan.need && s.fuse.left > 0) {
        // A voice player banks speaking points, then finishes the word (saying it no longer clears it).
        s = plan.mode === "voice" ? R.typed(R.speak(s, "correct", deps), deps) : R.typed(s, deps)
        plan.success = false
      } else {
        s = R.spawn(s, deps)
        if (s.gameOver) break
        const before = s.bonusFinds.length
        s = place(s, !!persona.bonusHunter)
        stats.pieces++
        for (const f of s.bonusFinds.slice(before)) {
          if (f.repeat) continue
          stats.bonusWords++
          emit({ type: "bonus_word", at: clock, word: f.word, length: f.word.length, direction: f.direction, level: f.level })
        }
        piecesThisWord++
        clock += PIECE_MS
      }
      // Record resolutions from the engine's history (spoken / typed / burst / missed).
      for (const h of s.history.slice(historySeen)) {
        const w = lookupWord(h.wordId, h)
        const latencyMs = h.at - shownAt
        const stat = ensureWordStat(profile, w, persona.difficulty, clock)
        const firstTry = h.how !== "missed" && plan.clean
        if (h.how === "missed") {
          profile.wordStats[w.id] = applyMiss(stat, clock)
          emit({ type: "word_missed", at: clock, wordId: w.id, word: w.word, reason: "timeout" })
          stats.timeouts++
          surges++
        } else {
          profile.wordStats[w.id] = applyCompletion(stat, latencyMs, clock, h.how === "spoken" || h.said === "spoken" ? 5 : 4)
          emit({ type: "word_completed", at: clock, wordId: w.id, word: w.word, timeToCompleteMs: latencyMs })
          surges = 0
          if (firstTry) {
            stats.firstTry++
            ability.spoken += persona.learnRate
            ability.typed += persona.learnRate
          }
        }
        emit({
          type: "resolved", at: clock, wordId: w.id, word: w.word,
          how: h.how === "spoken" || h.said === "spoken" ? "voice" : h.how === "spelled" ? "spell-cast" : h.how === "typed" ? "typed" : h.how === "burst" ? "board" : "timeout",
          firstTry, latencyMs, fuseLeft: h.how === "missed" ? 0 : s.fuse.left, fuseTotal: s.fuse.total, danger: s.danger, fever: s.fever, boss: s.boss !== null,
          ...(h.direction ? { direction: h.direction } : {}),
        })
      }
      historySeen = s.history.length
      if (persona.substitution && detectedAt === null && playerSignals(profile.model!).weakPatterns.some((w) => w.pattern === persona.substitution!.pattern)) detectedAt = encounterIndex
      if (persona.quitAfterSurges !== null && surges >= persona.quitAfterSurges) {
        rageQuit = true
        break
      }
      if (s.history.length >= MAX_ENCOUNTERS) break
    }
    const durationMs = clock - start
    const ended: "quit" | "game_over" = s.gameOver ? "game_over" : "quit"
    if (s.gameOver) emit({ type: "resolved", at: clock, wordId: s.targetWord.id, word: s.targetWord.word, how: "game_over", firstTry: false, latencyMs: clock - shownAt, fuseLeft: 0, fuseTotal: s.fuse.total, danger: true, fever: s.fever, boss: s.boss !== null })
    emit({ type: "session_summary", at: clock, difficulty: persona.difficulty, durationMs, ended, wordsCompleted: s.wordsCompleted, courageLost: 3 - s.courage, fevers: s.fevers, avgLatencyMs: 0 })
    sessions.push({ ...stats, ended, rageQuit, durationMs, knobChanges, tune: { ...dstate.tune }, frustration: playerSignals(profile.model!).frustrationRisk })
    clock += 6 * 3600_000 // next session later that day
  }
  return { persona, director: opts.director, sessions, profile, events, detectedAt, firstDrillAt }
}

/** A plausible mis-hearing that is not the persona's pattern: swap one vowel. */
function mutate(word: string, rand: () => number): string {
  const vowels = [...word].map((c, i) => ("aeiou".includes(c) ? i : -1)).filter((i) => i >= 0)
  if (!vowels.length) return word + "e"
  const i = vowels[Math.floor(rand() * vowels.length)]
  const swap = "aeiou".replace(word[i], "")
  return word.slice(0, i) + swap[Math.floor(rand() * swap.length)] + word.slice(i + 1)
}
