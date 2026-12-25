/**
 * Bonus-word content safety (children: fail closed). One parser for the build (scripts/build-bonus-words.mjs) and the
 * runtime. The runtime ships only **hashes** of the entries (lib/blocklist.generated.ts), so the game's JavaScript never
 * contains the offensive words in plain text. Pure; tested in bonus-words.test.ts.
 *
 * File format (data/lexicon/blocklist.txt): one word per line = exact; "~root" = any word containing it;
 * "@both" / "@forward" switch whether an exact entry also blocks words that are its REVERSE; "#" comments.
 */

export interface BlockRules {
  /** Exact entries that also block their reverse. */
  both: Set<number>
  /** Exact entries, forward only. */
  forward: Set<number>
  /** Root hashes grouped by root length (a word is blocked if any substring of that length hashes into the set). */
  roots: Map<number, Set<number>>
}

/** FNV-1a, 32-bit. Collisions only ever block more (fail closed). */
export function hashWord(w: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < w.length; i++) {
    h ^= w.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export function parseBlocklist(text: string): BlockRules {
  const rules: BlockRules = { both: new Set(), forward: new Set(), roots: new Map() }
  let mode: "both" | "forward" = "both"
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*/, "").trim().toLowerCase()
    if (!line) continue
    if (line === "@both" || line === "@forward") {
      mode = line === "@both" ? "both" : "forward"
      continue
    }
    if (line.startsWith("~")) {
      const root = line.slice(1)
      if (!rules.roots.has(root.length)) rules.roots.set(root.length, new Set())
      rules.roots.get(root.length)!.add(hashWord(root))
    } else (mode === "both" ? rules.both : rules.forward).add(hashWord(line))
  }
  return rules
}

const reverse = (w: string) => w.split("").reverse().join("")

export function isBlocked(rules: BlockRules, word: string): boolean {
  const w = word.toLowerCase()
  const h = hashWord(w)
  if (rules.both.has(h) || rules.forward.has(h) || rules.both.has(hashWord(reverse(w)))) return true
  for (const [len, set] of rules.roots) {
    for (let i = 0; i + len <= w.length; i++) if (set.has(hashWord(w.slice(i, i + len)))) return true
  }
  return false
}

/** Serialise rules as hashes only (for the generated runtime module). */
export function rulesToJson(r: BlockRules) {
  return { both: [...r.both], forward: [...r.forward], roots: [...r.roots].map(([len, s]) => [len, [...s]] as [number, number[]]) }
}
export function rulesFromJson(j: ReturnType<typeof rulesToJson>): BlockRules {
  return { both: new Set(j.both), forward: new Set(j.forward), roots: new Map(j.roots.map(([len, s]) => [len, new Set(s)])) }
}
