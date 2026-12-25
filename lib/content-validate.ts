/**
 * Generated-content gate (E6). Pure. A model may PROPOSE words; only this gate decides what can ship:
 *   - a real word in the licensed lexicon (the lexicon's definition is used; the model's is discarded),
 *   - letters only, 3–12 long, not already in the game, not on the blocklist,
 *   - it really contains the sound it was proposed for (checked with lib/phonetics, not trusted from the model),
 *   - a tier from the lexicon's frequency band (common → easy).
 * No lexicon → nothing passes (fail closed).
 */
import type { Difficulty } from "@/types/learner"
import { toPhonemes } from "./phonetics"

export interface LexEntry { d: string; f?: number }
export interface ProposedWord {
  id: string
  word: string
  definition: string
  tier: Difficulty
  /** The confusion pattern it was generated for, e.g. "TH>S". */
  forPattern: string
  source: string
  proposedAt: string
}

// Kept short on purpose: the lexicon is general English, the players may be children.
const BLOCK = /^(sex|sexy|kill|killer|drug|drugs|gun|guns|beer|wine|vodka|hell|damn|die|dead|death|blood|bomb|suicide|naked|nude)$/

export function validateCandidate(
  word: string,
  pattern: string,
  lexicon: ((w: string) => LexEntry | null) | null,
  existing: Set<string>,
): { ok: true; definition: string; tier: Difficulty } | { ok: false; reason: string } {
  const w = word.trim().toLowerCase()
  if (!lexicon) return { ok: false, reason: "no licensed lexicon installed" }
  if (!/^[a-z]{3,12}$/.test(w)) return { ok: false, reason: "not 3–12 plain letters" }
  if (existing.has(w)) return { ok: false, reason: "already in the game" }
  if (BLOCK.test(w)) return { ok: false, reason: "not suitable for children" }
  const entry = lexicon(w)
  if (!entry) return { ok: false, reason: "not in the lexicon" }
  const target = pattern.split(">")[0]
  if (!toPhonemes(w).includes(target)) return { ok: false, reason: `doesn't contain the ${target} sound` }
  const f = entry.f ?? 3
  const tier: Difficulty = f <= 2 && w.length <= 6 ? "easy" : f <= 3 ? "medium" : "hard"
  return { ok: true, definition: entry.d.slice(0, 120), tier }
}

/** Next free generated id: ≥ 1100, after everything proposed or approved (ids are never reused). */
export function nextId(used: string[]): string {
  return String(Math.max(1099, ...used.map(Number).filter((n) => n >= 1100)) + 1)
}
