/**
 * Did the player say the word? Pure matching for "Say it!" (no React, no audio). Unit-tested.
 *
 * correct  — the word itself (exact after normalising)
 * spelled  — the letters spoken one by one ("f i s h", "eff eye ess aitch")
 * close    — within edit distance (≤1 for ≤5 letters, ≤2 longer) or the same sound code (Double Metaphone, primary)
 * wrong    — anything else, including silence
 */
export type SpeechVerdict = "correct" | "close" | "spelled" | "wrong"

export interface SpeechResult {
  verdict: SpeechVerdict
  heard: string
}

const LETTER_NAMES: Record<string, string> = {
  a: "a", ay: "a", eh: "a",
  b: "b", be: "b", bee: "b",
  c: "c", see: "c", sea: "c", cee: "c",
  d: "d", dee: "d",
  e: "e", ee: "e",
  f: "f", ef: "f", eff: "f",
  g: "g", gee: "g", jee: "g",
  h: "h", aitch: "h", haitch: "h", ach: "h",
  i: "i", eye: "i", aye: "i",
  j: "j", jay: "j",
  k: "k", kay: "k", okay: "k",
  l: "l", el: "l", ell: "l",
  m: "m", em: "m",
  n: "n", en: "n",
  o: "o", oh: "o", owe: "o",
  p: "p", pee: "p", pea: "p",
  q: "q", cue: "q", queue: "q", kew: "q",
  r: "r", ar: "r", are: "r",
  s: "s", es: "s", ess: "s",
  t: "t", tee: "t", tea: "t",
  u: "u", you: "u", yu: "u",
  v: "v", vee: "v",
  w: "w", doubleyou: "w", doubleu: "w",
  x: "x", ex: "x",
  y: "y", why: "y", wye: "y",
  z: "z", zed: "z", zee: "z",
}

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/double[\s-]+(you|u)/g, "doubleyou")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** Letters if the whole utterance is a sequence of letter names, else null. */
export function spelledLetters(text: string): string | null {
  const tokens = normalise(text).split(" ").filter(Boolean)
  if (tokens.length < 2) {
    // "f.i.s.h" or "f-i-s-h" collapses to one token after normalising dots; handle "fish" spelled as single letters only via spaces
    return null
  }
  let out = ""
  for (const t of tokens) {
    const l = LETTER_NAMES[t]
    if (!l) return null
    out += l
  }
  return out
}

/**
 * Primary code of a simplified Double Metaphone: enough to call "fesh" ≈ "fish" or "kat" ≈ "cat"
 * without shipping a dictionary. Vowels collapse (except a leading one), common digraphs map to one sound.
 */
export function soundCode(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, "")
  if (!w) return ""
  w = w
    .replace(/^kn|^gn|^pn|^wr/, (m) => m[1])
    .replace(/^x/, "s")
    .replace(/mb$/, "m")
    .replace(/ph/g, "f")
    .replace(/gh(?![aeiou])/g, "")
    .replace(/tch/g, "ch")
    .replace(/sch/g, "sk")
    .replace(/c(?=[iey])/g, "s")
    .replace(/ck/g, "k")
    .replace(/q/g, "k")
    .replace(/sh/g, "X")
    .replace(/ch/g, "X")
    .replace(/th/g, "0")
    .replace(/dg(?=[iey])/g, "j")
    .replace(/g(?=[iey])/g, "j")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/v/g, "f")
    .replace(/d/g, "t")
    .replace(/b/g, "p")
    .replace(/wh/g, "w")
  const first = w[0]
  const rest = w
    .slice(1)
    .replace(/[aeiouyhw]/g, "")
    .replace(/(.)\1+/g, "$1")
  return ("aeiouy".includes(first) ? "A" : first) + rest
}

function tolerance(len: number): number {
  return len <= 5 ? 1 : 2
}

/** Match one utterance (or several alternatives) against the target word. */
export function matchSpeech(target: string, heardAlternatives: string | string[]): SpeechResult {
  const goal = normalise(target).replace(/\s/g, "")
  const alts = (Array.isArray(heardAlternatives) ? heardAlternatives : [heardAlternatives]).filter((a) => a && a.trim())
  if (alts.length === 0 || !goal) return { verdict: "wrong", heard: "" }

  let best: SpeechResult = { verdict: "wrong", heard: alts[0].trim() }
  const rank: Record<SpeechVerdict, number> = { correct: 3, spelled: 2, close: 1, wrong: 0 }
  const consider = (r: SpeechResult) => {
    if (rank[r.verdict] > rank[best.verdict]) best = r
  }

  for (const raw of alts) {
    const heard = raw.trim()
    const norm = normalise(heard)
    const words = norm.split(" ").filter(Boolean)
    const joined = words.join("")

    // Spelled out letter by letter.
    const letters = spelledLetters(norm)
    if (letters === goal) {
      consider({ verdict: "spelled", heard })
      continue
    }
    // The word on its own, or inside a short phrase ("it's fish", "fish!").
    if (joined === goal || words.includes(goal)) {
      consider({ verdict: "correct", heard })
      continue
    }
    // Close: by spelling distance or by sound, on the nearest word in the phrase.
    const candidates = words.length > 0 ? [...words, joined] : [joined]
    for (const c of candidates) {
      if (!c) continue
      if (levenshtein(c, goal) <= tolerance(goal.length) || (c.length >= 2 && soundCode(c) === soundCode(goal))) {
        consider({ verdict: "close", heard })
        break
      }
    }
  }
  return best
}
