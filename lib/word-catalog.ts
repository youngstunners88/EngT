/**
 * Every word the game can show, by id: the tiered list (ids 1–30), drill words (≥ 1000) and approved generated
 * words (data/words/approved.json, ≥ 1100). Also the Elo seed for a word: the last approved learning run
 * (data/tuning.json) if it rated the word, else its tier. Layer 3 helper; pure.
 */
import { WORD_LISTS } from "@/data/words"
import { DRILL_WORDS } from "@/data/drills"
import approved from "@/data/words/approved.json"
import tuning from "@/data/tuning.json"
import type { WordData } from "@/types/game"
import type { Difficulty } from "@/types/learner"
import { ELO_START, type ModelContext } from "./learner-model"

export interface CatalogWord extends WordData {
  tier: Difficulty
  source: "core" | "drill" | "generated"
}

const APPROVED = (approved as { words: (WordData & { tier: Difficulty })[] }).words

const ENTRIES: [string, CatalogWord][] = [
  ...(Object.entries(WORD_LISTS) as [Difficulty, WordData[]][]).flatMap(([tier, list]) =>
    list.map((w): [string, CatalogWord] => [w.id, { ...w, tier, source: "core" }]),
  ),
  ...DRILL_WORDS.map((w): [string, CatalogWord] => [w.id, { ...w, tier: "easy", source: "drill" }]),
  ...APPROVED.map((w): [string, CatalogWord] => [w.id, { ...w, source: "generated" }]),
]
export const CATALOG: Map<string, CatalogWord> = new Map(ENTRIES)

/** The pool for a tier: core words plus approved generated words of that tier (drills are inserted by the director). */
export function poolFor(tier: Difficulty): WordData[] {
  return [...WORD_LISTS[tier], ...APPROVED.filter((w) => w.tier === tier).map(({ id, word, definition }) => ({ id, word, definition }))]
}

const EASIER: Record<Difficulty, Difficulty | null> = { easy: null, medium: "easy", hard: "medium" }
const HARDER: Record<Difficulty, Difficulty | null> = { easy: "medium", medium: "hard", hard: null }

/** The tiers either side, for the director's word-mix knob. */
export function adjacentPools(tier: Difficulty): { easierPool: WordData[]; harderPool: WordData[] } {
  const e = EASIER[tier]
  const h = HARDER[tier]
  return { easierPool: e ? poolFor(e) : [], harderPool: h ? poolFor(h) : [] }
}

const TUNED = (tuning as { wordDifficulty: Record<string, number> }).wordDifficulty ?? {}

export const MODEL_CONTEXT: ModelContext = {
  seedRating: (id) => TUNED[id] ?? ELO_START[CATALOG.get(id)?.tier ?? "medium"],
}

export function lookupWord(id: string, fallback?: Partial<WordData>): WordData {
  const w = CATALOG.get(id)
  return w ? { id: w.id, word: w.word, definition: w.definition } : { id, word: fallback?.word ?? "", definition: fallback?.definition ?? "" }
}

const BY_TEXT = new Map<string, CatalogWord>()
for (const w of CATALOG.values()) if (!BY_TEXT.has(w.word.toLowerCase())) BY_TEXT.set(w.word.toLowerCase(), w)
/** A catalog word by its spelling (bonus words: reuse its voice clip and definition when the game knows the word). */
export function catalogByText(word: string): CatalogWord | undefined {
  return BY_TEXT.get(word.toLowerCase())
}
