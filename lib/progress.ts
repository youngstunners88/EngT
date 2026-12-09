/**
 * What the Progress screen and the teacher report show (E8). Pure: profile + event log in, view model out.
 * Every number here is something the learner did; every sentence is a reason the system acts on.
 */
import type { DailyAggregate } from "./event-log"
import type { LearnerEvent, LearnerProfile } from "@/types/learner"
import { emptyModel, playerSignals } from "./learner-model"
import { describePattern, toPhonemes } from "./phonetics"
import { DEFAULT_BOUNDS } from "./adaptation"

export type Family = "pop" | "hiss" | "hum" | "open"

export const FAMILIES: Record<Family, { label: string; hint: string }> = {
  pop: { label: "Pop sounds", hint: "p, b, t, d, k, g" },
  hiss: { label: "Hiss & buzz", hint: "s, z, f, v, th, sh, ch, h" },
  hum: { label: "Hum & flow", hint: "m, n, l, r, w, y" },
  open: { label: "Open vowels", hint: "words that start with a vowel" },
}

const POP = new Set(["P", "B", "T", "D", "K", "G"])
const HISS = new Set(["S", "Z", "F", "V", "TH", "DH", "SH", "ZH", "CH", "JH", "HH"])
const HUM = new Set(["M", "N", "NG", "L", "R", "W", "Y"])

/** Cluster a word by its first sound (the constellation groups stars this way). */
export function familyOf(word: string): Family {
  const first = toPhonemes(word)[0] ?? ""
  if (POP.has(first)) return "pop"
  if (HISS.has(first)) return "hiss"
  if (HUM.has(first)) return "hum"
  return "open"
}

export interface Star {
  id: string
  word: string
  family: Family
  /** 0–5 (SM-2 mastery). */
  mastery: number
  owned: boolean
}

export interface RadarPoint {
  phoneme: string
  label: string
  accuracy: number
  attempts: number
}

export interface ProgressView {
  stars: Star[]
  ownedCount: number
  /** Distinct bonus words found (real words the player built on their own), newest first, up to 12. */
  bonus: { count: number; recent: string[] }
  radar: RadarPoint[]
  /** Cumulative words owned (solved first try at least twice) by day. */
  timeline: { day: string; owned: number; firstTry: number | null }[]
  streak: { current: number; best: number }
  reasons: string[]
  week: WeekReport
}

export interface WeekReport {
  from: string
  to: string
  daysPlayed: number
  minutes: number
  encounters: number
  firstTryRate: number | null
  previousFirstTryRate: number | null
  newlyOwned: string[]
  practise: string[]
  soundHabits: string[]
  weakLetters: string[]
  drills: { pattern: string; label: string; tries: number; correct: number }[]
}

const SOUND_LABELS: Record<string, string> = {
  TH: "th (think)", DH: "th (this)", S: "s", Z: "z", F: "f", V: "v", W: "w", L: "l", R: "r", SH: "sh", CH: "ch",
  IH: "i (fish)", IY: "ee (sheep)", EH: "e (bed)", AE: "a (cat)", P: "p", B: "b", T: "t", D: "d", K: "k", G: "g", N: "n", M: "m",
}

const dayKey = (at: number) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const DAY = 86_400_000

type Resolved = Extract<LearnerEvent, { type: "resolved" }>

export function computeProgress(profile: LearnerProfile, events: LearnerEvent[], daily: DailyAggregate[], now = Date.now()): ProgressView {
  const model = profile.model ?? emptyModel()
  const sig = playerSignals(model)

  // Stars: every word the learner has met.
  const stars: Star[] = Object.values(profile.wordStats)
    .filter((s) => s.exposures > 0)
    .map((s) => ({ id: s.wordId, word: s.word, family: familyOf(s.word), mastery: s.mastery, owned: s.mastery >= 4 }))
    .sort((a, b) => b.mastery - a.mastery || a.word.localeCompare(b.word))

  // Radar: the six sounds attempted most, accuracy = 1 − confusions / opportunities.
  const wrong: Record<string, number> = {}
  for (const [pat, n] of Object.entries(model.confusions)) {
    const ph = pat.split(">")[0]
    if (ph !== "∅") wrong[ph] = (wrong[ph] ?? 0) + n
  }
  const radar = Object.entries(model.opportunities)
    .filter(([ph, n]) => n >= 2 && SOUND_LABELS[ph])
    .sort((a, b) => b[1] - a[1] || (wrong[b[0]] ?? 0) - (wrong[a[0]] ?? 0))
    .slice(0, 6)
    .map(([ph, n]) => ({ phoneme: ph, label: SOUND_LABELS[ph], attempts: n, accuracy: Math.max(0, 1 - (wrong[ph] ?? 0) / n) }))
  // Always show the sounds the learner struggles with, even if rarer.
  for (const w of sig.weakPatterns.slice(0, 2)) {
    const ph = w.pattern.split(">")[0]
    if (!radar.some((r) => r.phoneme === ph) && SOUND_LABELS[ph]) {
      const n = model.opportunities[ph] ?? w.count
      radar.push({ phoneme: ph, label: SOUND_LABELS[ph], attempts: n, accuracy: Math.max(0, 1 - (wrong[ph] ?? 0) / n) })
    }
  }

  // Timeline: words owned (≥ 2 first-try solves) by day.
  const resolved = events.filter((e): e is Resolved => e.type === "resolved")
  const ftCount = new Map<string, number>()
  const ownedOnDay = new Map<string, number>()
  for (const e of [...resolved].sort((a, b) => a.at - b.at)) {
    if (!e.firstTry) continue
    const n = (ftCount.get(e.wordId) ?? 0) + 1
    ftCount.set(e.wordId, n)
    if (n === 2) ownedOnDay.set(dayKey(e.at), (ownedOnDay.get(dayKey(e.at)) ?? 0) + 1)
  }
  const days = [...new Set([...daily.map((d) => d.day), ...ownedOnDay.keys()])].sort()
  let cum = 0
  const timeline = days.map((day) => {
    cum += ownedOnDay.get(day) ?? 0
    const d = daily.find((x) => x.day === day)
    const tried = d ? d.resolved + d.missed : 0
    return { day, owned: cum, firstTry: d && tried > 0 ? d.firstTry / tried : null }
  })

  // Streak: consecutive days with play, ending today or yesterday.
  const played = new Set(daily.filter((d) => d.sessions > 0 || d.resolved > 0).map((d) => d.day))
  let best = 0
  let run = 0
  let prev: number | null = null
  for (const day of [...played].sort()) {
    const t = new Date(`${day}T12:00:00`).getTime()
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = t
  }
  let current = 0
  for (let t = now; played.has(dayKey(t)) || (current === 0 && played.has(dayKey(t - DAY))); t -= DAY) {
    if (played.has(dayKey(t))) current++
    else if (current === 0) continue
    else break
  }

  return {
    stars,
    ownedCount: stars.filter((s) => s.owned).length,
    bonus: bonusSummary(events),
    radar,
    timeline,
    streak: { current, best },
    reasons: explain(profile),
    week: weekReport(profile, events, now),
  }
}

/** The director's reasoning in plain language, from the same signals it acts on. */
export function explain(profile: LearnerProfile): string[] {
  const model = profile.model ?? emptyModel()
  const s = playerSignals(model)
  const out: string[] = []
  const [lo, hi] = DEFAULT_BOUNDS.target
  if (s.firstTryRate === null) out.push("Play a few more words and the game will start tuning itself to you.")
  else {
    const pct = Math.round(s.firstTryRate * 100)
    if (s.firstTryRate < lo) out.push(`You got ${pct}% of words first try lately. The game aims for ${lo * 100}–${hi * 100}%, so it gives you longer fuses and friendlier words until you're back in the zone.`)
    else if (s.firstTryRate > hi) out.push(`You got ${pct}% of words first try lately: above the ${lo * 100}–${hi * 100}% zone, so the game adds harder words and a shorter fuse.`)
    else out.push(`You got ${pct}% of words first try lately: right in the ${lo * 100}–${hi * 100}% learning zone, so the game keeps things steady.`)
  }
  for (const w of s.weakPatterns.slice(0, 2)) {
    const tries = w.recent.n ? `${w.recent.k} of your last ${w.recent.n} tries` : `${w.count} times`
    out.push(`We heard ${w.label} in ${tries}, so Lumen mixes in sound drills and words with that sound.`)
  }
  if (s.weakLetters[0]) out.push(`The letter “${s.weakLetters[0].letter}” trips your typing (${s.weakLetters[0].errors} times), so words with it come back more often.`)
  if (s.frustrationRisk >= 0.5) out.push("The last few rounds were tough, so Lumen keeps it gentle for now.")
  if (s.hintDependency > 1) out.push("You often listen again before answering. Try saying it first, then listen: it builds memory faster.")
  for (const [pattern, d] of Object.entries(model.drills)) {
    if (d.tries >= 3) out.push(`Sound drill “${describePattern(pattern)}”: ${d.correct} of ${d.tries} right so far.`)
  }
  return out
}

export function weekReport(profile: LearnerProfile, events: LearnerEvent[], now = Date.now()): WeekReport {
  const from = now - 7 * DAY
  const inWeek = events.filter((e) => e.at >= from && e.at <= now)
  const before = events.filter((e) => e.at >= from - 7 * DAY && e.at < from)
  const rate = (es: LearnerEvent[]) => {
    const r = es.filter((e): e is Resolved => e.type === "resolved" && e.how !== "game_over")
    return r.length >= 3 ? r.filter((e) => e.firstTry).length / r.length : null
  }
  const ftAll = new Map<string, number>()
  const newlyOwned: string[] = []
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.type !== "resolved" || !e.firstTry) continue
    const n = (ftAll.get(e.word) ?? 0) + 1
    ftAll.set(e.word, n)
    if (n === 2 && e.at >= from) newlyOwned.push(e.word)
  }
  const sig = playerSignals(profile.model ?? emptyModel())
  const practise = Object.values(profile.wordStats)
    .filter((s) => s.exposures >= 2 && s.mastery < 4 && s.misses / s.exposures >= 0.3)
    .sort((a, b) => b.misses / b.exposures - a.misses / a.exposures)
    .slice(0, 5)
    .map((s) => s.word)
  const model = profile.model ?? emptyModel()
  return {
    from: dayKey(from),
    to: dayKey(now),
    daysPlayed: new Set(inWeek.filter((e) => e.type === "resolved").map((e) => dayKey(e.at))).size,
    minutes: Math.round(inWeek.reduce((a, e) => a + (e.type === "session_summary" ? e.durationMs : 0), 0) / 60_000),
    encounters: inWeek.filter((e) => e.type === "resolved").length,
    firstTryRate: rate(inWeek),
    previousFirstTryRate: rate(before),
    newlyOwned,
    practise,
    soundHabits: sig.weakPatterns.slice(0, 3).map((w) => w.label),
    weakLetters: sig.weakLetters.slice(0, 3).map((l) => l.letter),
    drills: Object.entries(model.drills).map(([pattern, d]) => ({ pattern, label: describePattern(pattern), ...d })),
  }
}

/** Discovered vocabulary: distinct bonus words found, newest first. */
export function bonusSummary(events: LearnerEvent[]): { count: number; recent: string[] } {
  const seen = new Set<string>()
  const recent: string[] = []
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.type !== "bonus_word" || seen.has(e.word)) continue
    seen.add(e.word)
    if (recent.length < 12) recent.push(e.word)
  }
  return { count: seen.size, recent }
}
