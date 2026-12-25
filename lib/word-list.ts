/**
 * Teacher word lists (E8): OCR text → candidate words → validated custom set. Pure.
 * Nothing the OCR reads becomes playable unchecked: a word is playable when it is already a game word, when a
 * licensed lexicon (data/lexicon/, see LICENCES.md) knows it, or when the grown-up types its definition themselves.
 */
import type { WordData } from "@/types/game"
import { CATALOG } from "./word-catalog"

export interface CustomWord extends WordData {
  /** Where the definition came from. */
  source: "game" | "lexicon" | "teacher"
  addedAt: number
}

export interface Candidate {
  word: string
  status: "game" | "lexicon" | "needs-definition" | "rejected"
  definition?: string
  reason?: string
}

export type Lexicon = (word: string) => string | null

const BY_WORD = new Map([...CATALOG.values()].map((w) => [w.word, w]))
const STOP = new Set(["the", "and", "a", "an", "of", "to", "in", "is", "it", "for", "on", "with", "as", "at", "by", "or", "be", "list", "words", "week", "spelling", "name", "date"])

/** Pull plausible vocabulary words out of OCR text (one per line or separated by commas / numbers / bullets). */
export function parseWordList(text: string, max = 40): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n,;•·|]+|\s{2,}|\b\d+[.)]\s*/)) {
    const w = raw.toLowerCase().replace(/[^a-z' -]/g, " ").trim()
    for (const token of w.split(/\s+/)) {
      const t = token.replace(/^'+|'+$/g, "")
      if (t.length < 2 || t.length > 16 || STOP.has(t) || seen.has(t) || !/^[a-z']+$/.test(t)) continue
      seen.add(t)
      out.push(t)
      if (out.length >= max) return out
    }
  }
  return out
}

/** Classify each candidate. Never invents a definition. */
export function validateWords(words: string[], lexicon: Lexicon | null): Candidate[] {
  return words.map((word) => {
    if (!/[aeiouy]/.test(word)) return { word, status: "rejected", reason: "doesn't look like a word (no vowel)" }
    const game = BY_WORD.get(word)
    if (game) return { word, status: "game", definition: game.definition }
    const def = lexicon?.(word) ?? null
    if (def) return { word, status: "lexicon", definition: def }
    return { word, status: "needs-definition", reason: lexicon ? "not in the dictionary: add a definition to use it" : "no dictionary installed yet: add a definition to use it" }
  })
}

/** Stable per-learner ids for custom words: "t" + a short hash of the word (never collides with numeric ids). */
export function customId(word: string): string {
  let h = 2166136261
  for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return `t${h.toString(36)}`
}

export function toCustomWord(c: Candidate, now: number, teacherDefinition?: string): CustomWord | null {
  const definition = (c.definition ?? teacherDefinition ?? "").trim().slice(0, 140)
  if (c.status === "rejected" || !definition) return null
  const game = BY_WORD.get(c.word)
  return {
    id: game?.id ?? customId(c.word),
    word: c.word,
    definition,
    source: c.status === "game" ? "game" : c.status === "lexicon" ? "lexicon" : "teacher",
    addedAt: now,
  }
}
