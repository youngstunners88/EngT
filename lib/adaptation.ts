/**
 * The Director (E4): dynamic difficulty with reasons. Pure, unit-tested, driven by the learner model.
 * Layer 3. Its output is injected into the engine (`pickWord` + `tune`) by the bridge, the same way SM-2 always was.
 *
 * Aim: first-try success in a flow zone of 75–85 %. Rules that keep it fair ("predictable enough to feel fair"):
 *   - at most ONE knob moves per encounter, by one step, inside hard bounds;
 *   - nothing moves until 3 encounters have passed since the last change (no oscillation);
 *   - every decision carries a one-sentence reason a player or teacher can read.
 */
import type { WordData } from "@/types/game"
import type { Difficulty, LearnerProfile, WordStat } from "@/types/learner"
import { DRILL_PAIRS, type DrillPair } from "@/data/drills"
import { type LearnerModel, type ModelContext, expectedSuccess, playerSignals, wordRating } from "./learner-model"
import { toPhonemes } from "./phonetics"

export interface Tune {
  /** Pieces added to (or taken from) every fuse. */
  fuseDelta: number
  /** Multiplies the snare chance. */
  snareMult: number
  /** > 1 = faster gravity. */
  gravityScale: number
  /** Word mix: -1 = mix in the easier tier, +1 = mix in the harder tier. The director's own knob (not the engine's). */
  tierShift: number
}

export interface DirectorBounds {
  fuseDelta: [number, number]
  snareMult: [number, number]
  gravityScale: [number, number]
  tierShift: [number, number]
  /** First-try success band the director steers into. */
  target: [number, number]
  /** Encounters between knob changes. */
  cooldown: number
}

export const DEFAULT_BOUNDS: DirectorBounds = {
  fuseDelta: [-2, 2],
  snareMult: [0.6, 1.4],
  gravityScale: [0.85, 1.15],
  tierShift: [-1, 1],
  target: [0.75, 0.85],
  cooldown: 4,
}

/** Extra margin needed to move the knobs the opposite way from the last change (hysteresis against see-sawing). */
export const REVERSAL_MARGIN = 0.07
/** The harder ladder never pushes more than this many knobs above neutral at once. */
export const MAX_PRESSURE_KNOBS = 2
/** Encounters after a drill during which the fuse never tightens. */
export const DRILL_CALM = 6

/** How many knobs are set harder than neutral (shorter fuse, harder words, more snares, faster blocks). */
export function pressureKnobs(t: Tune): number {
  return Number(t.fuseDelta < 0) + Number(t.tierShift > 0) + Number(t.snareMult > 1) + Number(t.gravityScale > 1)
}

export const NEUTRAL_TUNE: Tune = { fuseDelta: 0, snareMult: 1, gravityScale: 1, tierShift: 0 }

export type Tone = "gentle" | "warm" | "challenge"
export type HintLevel = "more" | "normal" | "less"

export interface DirectorState {
  tune: Tune
  /** Encounters since the last knob change. */
  sinceChange: number
  /** Direction of the last knob change (-1 easier, 1 harder, 0 none): reversing needs a wider margin. */
  lastDir: -1 | 0 | 1
  /** Encounters since the last drill. */
  sinceDrill: number
  /** Ids recently picked (avoid repeats inside the director even when the engine forgets). */
  recent: string[]
  /** Latest reasons, newest first (debug overlay, coach, Progress). */
  log: Reason[]
  /**
   * A bonus-word challenge offered to a strong player instead of more pressure ("find a 4-letter word in any
   * direction"). Earned challenge, not imposed difficulty. Cleared by the bridge when met (or replaced).
   */
  challenge?: Challenge | null
}

export interface Challenge {
  /** Minimum length of the bonus word that completes it. */
  minLen: number
  text: string
}

export interface Reason {
  kind: "word" | "knob" | "drill" | "tone" | "hint" | "challenge"
  text: string
}

export function initialDirector(): DirectorState {
  return { tune: { ...NEUTRAL_TUNE }, sinceChange: 99, lastDir: 0, sinceDrill: 99, recent: [], log: [], challenge: null }
}

const clamp = (n: number, [lo, hi]: [number, number]) => Math.max(lo, Math.min(hi, n))
const round2 = (n: number) => Math.round(n * 100) / 100

// ── Knobs ────────────────────────────────────────────────────────────────

/**
 * Move at most one knob toward the flow zone. Easier: longer fuse → fewer snares → slower gravity.
 * Harder: the same ladder in reverse. Frustration risk ≥ 0.6 forces "easier" even inside the band.
 */
export function adjustKnobs(state: DirectorState, model: LearnerModel, bounds = DEFAULT_BOUNDS): { state: DirectorState; reason: Reason | null } {
  const sig = playerSignals(model)
  const next = { ...state, sinceChange: state.sinceChange + 1 }
  const rate = sig.firstTryRate
  if (rate === null || next.sinceChange <= bounds.cooldown) return { state: next, reason: null }
  const pct = Math.round(rate * 100)
  let dir: -1 | 0 | 1 = 0
  let why = ""
  if (sig.frustrationRisk >= 0.6) {
    dir = -1
    why = `you've had a rough patch (frustration risk ${Math.round(sig.frustrationRisk * 100)}%)`
  } else if (rate < bounds.target[0] - (state.lastDir === 1 ? REVERSAL_MARGIN : 0)) {
    dir = -1
    why = `you got ${pct}% first try lately; the sweet spot is ${bounds.target[0] * 100}–${bounds.target[1] * 100}%`
  } else if (rate > bounds.target[1] + (state.lastDir === -1 ? REVERSAL_MARGIN : 0)) {
    dir = 1
    why = `you got ${pct}% first try lately: time for a little more challenge`
  }
  if (dir === 0) return { state: next, reason: null }
  // A reversal (easier → harder or back) waits twice the cooldown: a borderline player sat near the band edge
  // otherwise see-saws (sim, 2026-12-09: the average learner reached 5 flip-flops once bursts could read 8 ways).
  if (state.lastDir !== 0 && dir !== state.lastDir && next.sinceChange <= bounds.cooldown * 2) return { state: next, reason: null }

  const t = { ...state.tune }
  let text = ""
  if (dir < 0) {
    // Easier ladder: a longer fuse, then easier words, then fewer snares, a longer fuse again, then slower blocks.
    if (t.fuseDelta < 1) { t.fuseDelta += 1; text = `Fuse +1 piece because ${why}.` }
    else if (t.tierShift > bounds.tierShift[0]) { t.tierShift -= 1; text = t.tierShift < 0 ? `Some easier words mixed in because ${why}.` : `Back to your own word list because ${why}.` }
    else if (t.snareMult > bounds.snareMult[0]) { t.snareMult = round2(clamp(t.snareMult - 0.2, bounds.snareMult)); text = `Fewer snares because ${why}.` }
    else if (t.fuseDelta < bounds.fuseDelta[1]) { t.fuseDelta += 1; text = `Fuse +1 piece because ${why}.` }
    else if (t.gravityScale > bounds.gravityScale[0]) { t.gravityScale = round2(clamp(t.gravityScale - 0.05, bounds.gravityScale)); text = `Blocks fall a little slower because ${why}.` }
  } else {
    // Harder ladder, gentler since 2026-12-09 (sim: the advanced persona was pushed to fuse −2, harder words, snares ×1.4
    // and gravity ×1.15 at once → 16 timeouts). Take help away first; then add at most TWO pressure knobs above neutral,
    // one step at a time. Beyond that, strong players earn challenge through bonus-word challenges, not more pressure.
    // During a drill (and just after) the fuse never tightens: a drill should feel like a gift, not a penalty.
    const drilling = state.sinceDrill < DRILL_CALM
    const pressure = pressureKnobs(t)
    if (t.gravityScale < 1) { t.gravityScale = round2(clamp(t.gravityScale + 0.05, bounds.gravityScale)); text = `Blocks back up to speed because ${why}.` }
    else if (t.snareMult < 1) { t.snareMult = round2(clamp(t.snareMult + 0.2, bounds.snareMult)); text = `Snares return because ${why}.` }
    else if (t.tierShift < 0) { t.tierShift += 1; text = `Back to your own word list because ${why}.` }
    else if (t.fuseDelta > 0 && !drilling) { t.fuseDelta -= 1; text = `Fuse −1 piece because ${why}.` }
    else if (pressure >= MAX_PRESSURE_KNOBS || drilling) {
      // Capped (or drilling): offer a bonus-word challenge instead — strong players earn challenge, they aren't pushed.
      if (!drilling && !state.challenge) {
        const challenge: Challenge = { minLen: 4, text: "Challenge: find a 4-letter word in any direction" }
        const reason: Reason = { kind: "challenge", text: `${challenge.text}, because ${why}.` }
        return { state: { ...next, sinceChange: 0, lastDir: 1, challenge }, reason }
      }
    }
    else if (t.tierShift < bounds.tierShift[1] && t.tierShift === 0) { t.tierShift += 1; text = `Some harder words mixed in because ${why}.` }
    else if (t.fuseDelta === 0 && !drilling && bounds.fuseDelta[0] < 0) { t.fuseDelta -= 1; text = `Fuse −1 piece because ${why}.` }
    else if (t.snareMult === 1 && bounds.snareMult[1] > 1) { t.snareMult = round2(clamp(t.snareMult + 0.2, bounds.snareMult)); text = `More snares because ${why}.` }
  }
  if (!text) return { state: next, reason: null } // already at the bound
  const reason: Reason = { kind: "knob", text }
  return { state: { ...next, tune: t, sinceChange: 0, lastDir: dir }, reason }
}

// ── Words ────────────────────────────────────────────────────────────────

export interface WordChoice {
  word: WordData
  /** Set when the director inserted a minimal-pair drill. */
  drill?: DrillPair
  reason: Reason
}

/** Weight of SM-2 category (same ladder as the old picker). */
function sm2Weight(stat: WordStat | undefined, now: number): { w: number; cat: string } {
  if (!stat || stat.exposures === 0) return { w: 3, cat: "new" }
  const missRate = stat.misses / Math.max(1, stat.exposures)
  if (missRate >= 0.34 && stat.mastery < 4) return { w: 6, cat: "struggling" }
  if (stat.mastery >= 4) return { w: 0.5, cat: "mastered" }
  if (stat.nextDueAt <= now) return { w: 4, cat: "due" }
  return { w: 2, cat: "learning" }
}

/** Highest for words the learner should get first try ~80 % of the time. */
export function flowFit(p: number, centre = 0.8): number {
  return Math.exp(-(((p - centre) / 0.18) ** 2))
}

/** Pick a drill if a confusion pattern is clearly established and no drill ran recently. */
export function chooseDrill(model: LearnerModel, state: DirectorState, rand: () => number, minCount = 3): { pair: DrillPair; reason: Reason } | null {
  if (state.sinceDrill < 5) return null
  // Systematic, not noise: seen often AND it is what usually happens to that sound lately (≥ 3 of the last ≤ 6 tries).
  const weak = playerSignals(model).weakPatterns.filter((w) => w.count >= minCount && w.recent.k >= 3 && w.recent.k / Math.max(1, w.recent.n) >= 0.5)
  for (const w of weak) {
    const pairs = DRILL_PAIRS.filter((p) => p.pattern === w.pattern)
    if (pairs.length === 0) continue
    const fresh = pairs.filter((p) => !state.recent.includes(p.target.id))
    const pool = fresh.length ? fresh : pairs
    const pair = pool[Math.floor(rand() * pool.length)]
    const tries = w.recent.n ? `${w.recent.k} of your last ${w.recent.n} tries` : `${w.count} times`
    return { pair, reason: { kind: "drill", text: `Drill “${pair.target.word} / ${pair.foil.word}” because your ${w.label} in ${tries}.` } }
  }
  return null
}

export interface ChooseOptions {
  difficulty: Difficulty
  pool: WordData[]
  /** A grown-up's word list: always in the pool, weighted like due words. */
  assigned?: WordData[]
  /** Adjacent tiers, mixed in when the director's `tierShift` asks for them. */
  easierPool?: WordData[]
  harderPool?: WordData[]
  profile: LearnerProfile
  model: LearnerModel
  ctx: ModelContext
  exclude: string[]
  rand?: () => number
  now?: number
}

/**
 * Next word: SM-2 category × flow fit (Elo-predicted success near 80 %) × phoneme targeting (words that contain a
 * weak sound get a boost), with a minimal-pair drill inserted when a confusion is established.
 */
export function chooseWord(state: DirectorState, o: ChooseOptions): { state: DirectorState; choice: WordChoice } {
  const rand = o.rand ?? Math.random
  const now = o.now ?? Date.now()
  const drill = chooseDrill(o.model, state, rand)
  if (drill) {
    const choice: WordChoice = { word: drill.pair.target, drill: drill.pair, reason: drill.reason }
    return { state: remember({ ...state, sinceDrill: 0 }, choice), choice }
  }

  const avoid = new Set([...o.exclude, ...state.recent.slice(-3)])
  const shift = state.tune.tierShift
  const assigned = new Set((o.assigned ?? []).map((w) => w.id))
  const mixed = [...o.pool, ...(o.assigned ?? []).filter((w) => !o.pool.some((p) => p.id === w.id)), ...(shift < 0 ? o.easierPool ?? [] : shift > 0 ? o.harderPool ?? [] : [])]
  const usable = mixed.filter((w) => !avoid.has(w.id))
  const pool = usable.length ? usable : mixed
  const weak = playerSignals(o.model).weakPatterns.slice(0, 2)
  const weakPh = weak.map((w) => w.pattern.split(">")[0])

  const scored = pool.map((word) => {
    const { w, cat } = sm2Weight(o.profile.wordStats[word.id], now)
    const p = expectedSuccess(o.model.ability.overall, wordRating(o.model, word.id, o.ctx))
    const fit = 0.35 + flowFit(p)
    const phs = toPhonemes(word.word)
    const hit = weakPh.find((ph) => phs.includes(ph))
    const boost = (hit ? 2 : 1) * (assigned.has(word.id) ? 1.5 : 1)
    return { word, weight: w * fit * boost, cat, p, hit, mine: assigned.has(word.id) }
  })
  const total = scored.reduce((s, x) => s + x.weight, 0)
  let r = rand() * total
  let pick = scored[scored.length - 1]
  for (const x of scored) {
    r -= x.weight
    if (r <= 0) { pick = x; break }
  }
  const odds = `you have about a ${Math.round(pick.p * 100)}% chance first try`
  let text: string
  if (pick.mine && pick.cat !== "mastered") text = `“${pick.word.word}” is on your teacher's list; ${odds}.`
  else if (pick.hit) {
    const w = weak.find((x) => x.pattern.startsWith(pick.hit + ">"))!
    text = `“${pick.word.word}” practises the sound you're working on (${w.label}); ${odds}.`
  } else if (pick.cat === "struggling") text = `“${pick.word.word}” is back because you've missed it before; ${odds}.`
  else if (pick.cat === "due") text = `“${pick.word.word}” is due for review; ${odds}.`
  else if (pick.cat === "new") text = `“${pick.word.word}” is new to you; ${odds}.`
  else if (pick.cat === "mastered") text = `“${pick.word.word}” is a quick check on a word you own.`
  else text = `“${pick.word.word}” keeps a learning word warm; ${odds}.`
  const choice: WordChoice = { word: pick.word, reason: { kind: "word", text } }
  return { state: remember({ ...state, sinceDrill: state.sinceDrill + 1 }, choice), choice }
}

function remember(state: DirectorState, choice: WordChoice): DirectorState {
  return { ...state, recent: [...state.recent, choice.word.id].slice(-8), log: [choice.reason, ...state.log].slice(0, 12) }
}

// ── Tone & hints ─────────────────────────────────────────────────────────

export function feedbackTone(model: LearnerModel): { tone: Tone; hints: HintLevel; reasons: Reason[] } {
  const s = playerSignals(model)
  const reasons: Reason[] = []
  let tone: Tone = "warm"
  if (s.frustrationRisk >= 0.5) {
    tone = "gentle"
    reasons.push({ kind: "tone", text: "Lumen keeps it gentle: the last few words were tough." })
  } else if (s.firstTryRate !== null && s.firstTryRate > 0.85) {
    tone = "challenge"
    reasons.push({ kind: "tone", text: "Lumen dares you: you're on a roll." })
  }
  let hints: HintLevel = "normal"
  if (s.firstTryRate !== null && s.firstTryRate < 0.6) {
    hints = "more"
    reasons.push({ kind: "hint", text: "Slow replays come sooner while you find your feet." })
  } else if (s.hintDependency > 1 && (s.firstTryRate ?? 0) > 0.8) {
    hints = "less"
    reasons.push({ kind: "hint", text: "Fewer replays: you're ready to try first, then listen." })
  }
  return { tone, hints, reasons }
}

/** One step of the director per encounter: knobs first (≤ 1 change), then the word. */
export function directEncounter(state: DirectorState, o: ChooseOptions, bounds = DEFAULT_BOUNDS) {
  const k = adjustKnobs(state, o.model, bounds)
  const w = chooseWord(k.state, o)
  const log = k.reason ? [k.reason, ...w.state.log].slice(0, 12) : w.state.log
  return { state: { ...w.state, log }, choice: w.choice, knobReason: k.reason }
}
