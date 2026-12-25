/**
 * Pronunciation analysis (E2): grapheme → phoneme, alignment of what was heard against the target, and the
 * named confusion patterns ("TH>S", "IH>EH", "T>∅"). Pure, no React, no network. Unit-tested.
 *
 * Phonemes are ARPAbet symbols without stress marks. `data/phonemes.ts` holds hand-transcribed entries for every
 * game word and drill word (no third-party dictionary is bundled; see LICENCES.md). Anything else, including what
 * a recogniser hears ("fesh"), goes through the letter-to-sound rules below. They are approximate by design: they
 * only need to be right about the contrasts drills target (TH/S, V/W, IH/IY/EH, L/R, SH/S/CH, P/B …).
 */
import { PRONUNCIATIONS } from "@/data/phonemes"

export type Phoneme = string

const VOWELS = new Set(["AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"])
export const isVowel = (p: Phoneme) => VOWELS.has(p)

// Longest grapheme first. Context rules (magic e, soft c/g) are handled in `letterToSound`.
const GRAPHEMES: [string, Phoneme[]][] = [
  ["tch", ["CH"]], ["igh", ["AY"]], ["dge", ["JH"]], ["sch", ["S", "K"]],
  ["th", ["TH"]], ["sh", ["SH"]], ["ch", ["CH"]], ["ph", ["F"]], ["ng", ["NG"]], ["ck", ["K"]], ["qu", ["K", "W"]],
  ["wh", ["W"]], ["ee", ["IY"]], ["ea", ["IY"]], ["ie", ["IY"]], ["oo", ["UW"]], ["ai", ["EY"]], ["ay", ["EY"]], ["ey", ["EY"]],
  ["oa", ["OW"]], ["oe", ["OW"]], ["ou", ["AW"]], ["ow", ["AW"]], ["oi", ["OY"]], ["oy", ["OY"]], ["au", ["AO"]], ["aw", ["AO"]],
  ["ew", ["UW"]], ["er", ["ER"]], ["ir", ["ER"]], ["ur", ["ER"]], ["ar", ["AA", "R"]], ["or", ["AO", "R"]],
]
const SINGLE: Record<string, Phoneme[]> = {
  a: ["AE"], b: ["B"], c: ["K"], d: ["D"], e: ["EH"], f: ["F"], g: ["G"], h: ["HH"], i: ["IH"], j: ["JH"], k: ["K"],
  l: ["L"], m: ["M"], n: ["N"], o: ["AA"], p: ["P"], q: ["K"], r: ["R"], s: ["S"], t: ["T"], u: ["AH"], v: ["V"],
  w: ["W"], x: ["K", "S"], y: ["Y"], z: ["Z"],
}
const LONG: Record<string, Phoneme> = { a: "EY", e: "IY", i: "AY", o: "OW", u: "UW" }
const isV = (c: string | undefined) => !!c && "aeiou".includes(c)

/** Approximate letter-to-sound rules for words the dictionary lacks. */
export function letterToSound(word: string): Phoneme[] {
  let w = word.toLowerCase().replace(/[^a-z]/g, "")
  if (!w) return []
  w = w.replace(/^kn/, "n").replace(/^wr/, "r").replace(/^gn/, "n").replace(/mb$/, "m")
  const out: Phoneme[] = []
  let i = 0
  while (i < w.length) {
    // Magic e: vowel + one consonant + final e → long vowel, silent e ("vine", "home").
    if (isV(w[i]) && !isV(w[i + 1]) && w[i + 1] && w[i + 2] === "e" && i + 3 === w.length && w[i] !== "e") {
      out.push(LONG[w[i]])
      out.push(...letterToSound(w[i + 1]))
      break
    }
    const g = GRAPHEMES.find(([k]) => w.startsWith(k, i))
    if (g) {
      out.push(...g[1])
      i += g[0].length
      continue
    }
    const c = w[i]
    const next = w[i + 1]
    if (c === next && !isV(c)) { i++; continue } // double consonant
    if (c === "e" && i === w.length - 1 && i > 0) break // silent final e
    if (c === "c" && (next === "e" || next === "i" || next === "y")) out.push("S")
    else if (c === "g" && (next === "e" || next === "i" || next === "y") && i > 0) out.push("JH")
    else if (c === "y") out.push(i === 0 ? "Y" : i === w.length - 1 ? (w.length <= 3 ? "AY" : "IY") : "IH")
    else out.push(...(SINGLE[c] ?? []))
    i++
  }
  return out
}

/** Dictionary first, rules second. */
export function toPhonemes(word: string): Phoneme[] {
  const key = word.toLowerCase().trim()
  const hit = PRONUNCIATIONS[key]
  return hit ? hit.split(" ") : letterToSound(key)
}

export type AlignOp =
  | { op: "match"; a: Phoneme; b: Phoneme; i: number }
  | { op: "sub"; a: Phoneme; b: Phoneme; i: number }
  | { op: "del"; a: Phoneme; i: number }
  | { op: "ins"; b: Phoneme; i: number }

/** Cheaper to substitute like for like (vowel↔vowel, consonant↔consonant): keeps alignments linguistically sane. */
function subCost(a: Phoneme, b: Phoneme): number {
  if (a === b) return 0
  return isVowel(a) === isVowel(b) ? 1 : 1.6
}

/** Minimum-edit alignment of target phonemes `a` against heard phonemes `b`. `i` = index in the target. */
export function alignPhonemes(a: Phoneme[], b: Phoneme[]): AlignOp[] {
  const n = a.length
  const m = b.length
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + subCost(a[i - 1], b[j - 1]))
  const ops: AlignOp[] = []
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + subCost(a[i - 1], b[j - 1])) {
      ops.push(a[i - 1] === b[j - 1] ? { op: "match", a: a[i - 1], b: b[j - 1], i: i - 1 } : { op: "sub", a: a[i - 1], b: b[j - 1], i: i - 1 })
      i--; j--
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ op: "del", a: a[i - 1], i: i - 1 }); i--
    } else {
      ops.push({ op: "ins", b: b[j - 1], i }); j--
    }
  }
  return ops.reverse()
}

export interface Analysis {
  /** Phonemes of the target word: each is one "opportunity" to say it right. */
  target: Phoneme[]
  heard: Phoneme[]
  /** Named confusions: "TH>S" (substitution), "T>∅" (dropped), "∅>AH" (inserted). */
  patterns: string[]
  /** True when the heard word is too far off to say anything about sounds (noise, a different word). */
  noise: boolean
}

/**
 * What did the learner do to the sounds of `target` when the recogniser heard `heard`?
 * Multi-word transcripts use the word closest to the target. Insertions are ignored except a trailing
 * vowel after a final consonant ("dog-uh"), which is a real learner pattern.
 */
export function analyseAttempt(target: string, heard: string): Analysis {
  const tp = toPhonemes(target)
  const words = heard.toLowerCase().replace(/[^a-z\s']/g, " ").split(/\s+/).filter(Boolean)
  if (words.length === 0 || tp.length === 0) return { target: tp, heard: [], patterns: [], noise: true }
  let best: { hp: Phoneme[]; ops: AlignOp[]; cost: number } | null = null
  for (const w of [...words, words.join("")]) {
    const hp = toPhonemes(w)
    const ops = alignPhonemes(tp, hp)
    const cost = ops.filter((o) => o.op !== "match").length
    if (!best || cost < best.cost) best = { hp, ops, cost }
  }
  const { hp, ops, cost } = best!
  const noise = cost > Math.max(2, Math.ceil(tp.length * 0.6))
  const patterns: string[] = []
  if (!noise) {
    for (const o of ops) {
      if (o.op === "sub") patterns.push(`${o.a}>${o.b}`)
      else if (o.op === "del") patterns.push(`${o.a}>∅`)
      else if (o.op === "ins" && o.i === tp.length && isVowel(o.b) && !isVowel(tp[tp.length - 1])) patterns.push(`∅>${o.b}`)
    }
  }
  return { target: tp, heard: hp, patterns, noise }
}

/** Phoneme the pattern is about (its target side), for counting opportunities. */
export function patternPhoneme(pattern: string): Phoneme {
  return pattern.split(">")[0]
}

const NAMES: Record<string, string> = {
  TH: "th (think)", DH: "th (this)", S: "s", Z: "z", F: "f", V: "v", W: "w", L: "l", R: "r", SH: "sh", CH: "ch", JH: "j",
  NG: "ng", P: "p", B: "b", T: "t", D: "d", K: "k", G: "g", HH: "h", M: "m", N: "n", Y: "y",
  IH: "short i (fish)", IY: "long ee (sheep)", EH: "short e (bed)", AE: "short a (cat)", AH: "uh (sun)", AA: "ah (car)",
  AO: "aw (dog)", UH: "oo (book)", UW: "oo (moon)", EY: "ay (day)", AY: "eye (night)", OW: "oh (home)", AW: "ow (now)",
  OY: "oy (boy)", ER: "er (bird)", "∅": "nothing",
}
/** "TH>S" → "th (think) → s". Plain-language label for the coach, the overlay and the Progress screen. */
export function describePattern(pattern: string): string {
  const [a, b] = pattern.split(">")
  if (b === "∅") return `dropping the ${NAMES[a] ?? a} sound`
  if (a === "∅") return `adding an extra ${NAMES[b] ?? b} sound`
  return `${NAMES[a] ?? a} sounding like ${NAMES[b] ?? b}`
}

/** Does `word` exercise the target side of `pattern`? (Used to schedule practice words.) */
export function wordHasPhoneme(word: string, phoneme: Phoneme): boolean {
  return toPhonemes(word).includes(phoneme)
}

/**
 * Vetted mouth cues for the sounds drills target (owner-reviewable content; the coach must quote these, never invent).
 * Keyed by the TARGET phoneme of a confusion pattern.
 */
export const ARTICULATION_TIPS: Record<string, string> = {
  TH: "Put the tip of your tongue lightly between your top and bottom teeth and blow gently.",
  DH: "Tongue tip between your teeth, then hum while you blow.",
  V: "Rest your top teeth on your bottom lip and buzz.",
  W: "Round your lips like a small circle; keep your teeth off your lip.",
  F: "Top teeth on your bottom lip, then blow without buzzing.",
  B: "Press your lips together and let your voice hum as they pop open.",
  IH: "Short and relaxed: the i in fish. Don't smile wide.",
  IY: "Long and smiling: the ee in sheep. Spread your lips.",
  EH: "Open your mouth a little more than for i: the e in bed.",
  R: "Pull your tongue back and don't let the tip touch the roof of your mouth.",
  L: "Touch the tip of your tongue to the bumpy ridge behind your top teeth.",
  SH: "Push your lips forward and make a quiet shh.",
  CH: "Start with your tongue on the ridge behind your teeth, then release a short ch.",
  Z: "Like s, but turn your voice on so it buzzes.",
  D: "Tap your tongue tip on the ridge behind your top teeth.",
  T: "Tap your tongue tip on the ridge, with a little puff of air.",
  K: "Lift the back of your tongue and let a little puff of air out.",
}

export function tipFor(pattern: string): string | null {
  return ARTICULATION_TIPS[patternPhoneme(pattern)] ?? null
}
