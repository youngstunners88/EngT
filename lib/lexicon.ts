/**
 * Server-side lexicon lookup (E6, E8). Reads data/lexicon/lexicon.json, built from a licence-clean dictionary by
 * scripts/build-lexicon.mjs (see LICENCES.md). Until the owner approves downloading one, there is no lexicon and
 * every lookup returns null: generated and imported words then need a human-written definition (fail closed).
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export interface LexiconFile {
  source: string
  licence: string
  /** word → { d: short definition, f?: frequency band 1 (common) … 5 (rare) } */
  entries: Record<string, { d: string; f?: number }>
}

let cache: LexiconFile | null | undefined

export function loadLexicon(): LexiconFile | null {
  if (cache !== undefined) return cache
  const file = path.join(process.cwd(), "data/lexicon/lexicon.json")
  cache = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as LexiconFile) : null
  return cache
}

export function lookupDefinition(word: string): string | null {
  return loadLexicon()?.entries[word.toLowerCase()]?.d ?? null
}
