/**
 * Outer loop (E7): pooled word-difficulty recalibration across many learners. Pure.
 * Batch Elo over every `resolved` event from every learner: each learner has their own ability, each word one
 * difficulty. Several passes with a shrinking K settle the ratings; the result is anchored so the mean of the
 * rated words equals the mean of their seeds (ratings stay on the game's scale).
 * Used by `scripts/learning-run.mjs` (real telemetry) and the simulation (proof against a hidden ground truth).
 */
import type { LearnerEvent } from "@/types/learner"
import { expectedSuccess, outcomeScore } from "./learner-model"

export interface Telemetry {
  learner: string
  event: LearnerEvent
}

export interface Recalibration {
  words: Record<string, { rating: number; n: number; firstTryRate: number }>
  abilities: Record<string, number>
}

export function recalibrate(rows: Telemetry[], seed: (wordId: string) => number, passes = 12, minSamples = 5): Recalibration {
  const res = rows.filter(
    (r): r is { learner: string; event: Extract<LearnerEvent, { type: "resolved" }> } => r.event.type === "resolved" && r.event.how !== "game_over",
  )
  const words: Record<string, number> = {}
  const counts: Record<string, { n: number; ft: number }> = {}
  const ability: Record<string, number> = {}
  for (const r of res) {
    const id = r.event.wordId
    words[id] ??= seed(id)
    ability[r.learner] ??= 1000
    counts[id] ??= { n: 0, ft: 0 }
    counts[id].n++
    if (r.event.firstTry) counts[id].ft++
  }
  for (let pass = 0; pass < passes; pass++) {
    const k = 32 / (1 + pass * 0.6)
    for (const r of res) {
      const id = r.event.wordId
      const e = expectedSuccess(ability[r.learner], words[id])
      const s = outcomeScore(r.event)
      ability[r.learner] += k * (s - e)
      words[id] -= (k * (s - e)) / Math.max(1, Math.sqrt(counts[id].n / 10))
    }
  }
  const rated = Object.keys(words).filter((id) => counts[id].n >= minSamples)
  const shift = rated.length ? rated.reduce((a, id) => a + seed(id) - words[id], 0) / rated.length : 0
  const out: Recalibration["words"] = {}
  for (const id of rated) out[id] = { rating: Math.round(words[id] + shift), n: counts[id].n, firstTryRate: counts[id].ft / counts[id].n }
  const abilities: Record<string, number> = {}
  for (const [l, a] of Object.entries(ability)) abilities[l] = Math.round(a + shift)
  return { words: out, abilities }
}

/** Spearman rank correlation (ties averaged). */
export function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]) => {
    const idx = xs.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0])
    const r = new Array<number>(xs.length)
    for (let i = 0; i < idx.length; ) {
      let j = i
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2
      i = j + 1
    }
    return r
  }
  const ra = rank(a)
  const rb = rank(b)
  const n = a.length
  const ma = ra.reduce((x, y) => x + y, 0) / n
  const mb = rb.reduce((x, y) => x + y, 0) / n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb)
    da += (ra[i] - ma) ** 2
    db += (rb[i] - mb) ** 2
  }
  return num / Math.sqrt(da * db || 1)
}
