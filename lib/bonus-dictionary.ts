/**
 * The bonus-word dictionary on the client: `public/data/bonus-words.txt` (SCOWL levels 10–35, blocklist-filtered at
 * build time by scripts/build-bonus-words.mjs), fetched once, lazily, after play starts — so bonus words work with no
 * server (itch). A second, runtime blocklist check uses hashes only (lib/blocklist.generated.ts). Until it has loaded,
 * every lookup is false (the feature is simply off for the first few pieces). A commodity module: swap the file, not
 * the code.
 */
import { isBlocked, rulesFromJson } from "./blocklist"
import { BLOCKLIST_HASHES } from "./blocklist.generated"
import { asset } from "./static-build"

const RULES = rulesFromJson(BLOCKLIST_HASHES as Parameters<typeof rulesFromJson>[0])
let words: Set<string> | null = null
let loading: Promise<void> | null = null

export const BONUS_MIN_LEN = 3

/** Start loading (idempotent). */
export function loadBonusDictionary(): Promise<void> {
  if (words || typeof fetch === "undefined") return Promise.resolve()
  loading ??= fetch(asset("/data/bonus-words.txt"))
    .then((r) => (r.ok ? r.text() : ""))
    .then((t) => {
      words = new Set(t.split("\n").filter((w) => w.length >= BONUS_MIN_LEN))
    })
    .catch(() => {
      loading = null // try again next game
    })
  return loading
}

/** For tests and the sim: use a word list directly. */
export function setBonusDictionary(list: Iterable<string>) {
  words = new Set(list)
}

/** Is this a real, child-safe word for a bonus? False until the dictionary has loaded. */
export function isBonusWord(word: string): boolean {
  if (!words || word.length < BONUS_MIN_LEN) return false
  const w = word.toLowerCase()
  return words.has(w) && !isBlocked(RULES, w)
}

export const bonusDictionaryReady = () => words !== null
