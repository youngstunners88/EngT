#!/usr/bin/env node
/**
 * Builds data/lexicon/lexicon.json (word → short definition [+ frequency band]) from a dictionary file the OWNER has
 * downloaded. This script never downloads anything.
 *
 *   node scripts/build-lexicon.mjs --oewn english-wordnet-2024.xml(.gz) [--freq words.tsv]
 *
 * Recommended source: Open English WordNet (WN-LMF XML), licence CC BY 4.0 → attribution in LICENCES.md and in the
 * Progress screen credits. Optional --freq: "word<TAB>count" lines from a licence-checked frequency list; it sets
 * f = 1 (top 2k) … 5 (rare), which decides the tier. Without it, tiers fall back to word length.
 * Keeps single words of 3–12 letters and the first (primary) sense's definition.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined)
const src = opt("--oewn")
if (!src) {
  console.error("Usage: node scripts/build-lexicon.mjs --oewn <english-wordnet.xml[.gz]> [--freq <word\\tcount file>]")
  process.exit(1)
}
const raw = readFileSync(src)
const xml = (src.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8")

const defs = new Map()
for (const m of xml.matchAll(/<Synset id="([^"]+)"[^>]*>[\s\S]*?<Definition>([\s\S]*?)<\/Definition>/g)) defs.set(m[1], m[2].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"))
const entries = {}
for (const m of xml.matchAll(/<LexicalEntry[^>]*>([\s\S]*?)<\/LexicalEntry>/g)) {
  const lemma = m[1].match(/<Lemma writtenForm="([^"]+)"/)?.[1]
  if (!lemma || !/^[a-z]{3,12}$/.test(lemma) || entries[lemma]) continue
  const synset = m[1].match(/<Sense[^>]*synset="([^"]+)"/)?.[1]
  const d = synset && defs.get(synset)
  if (!d) continue
  const short = d.split(";")[0].trim()
  entries[lemma] = { d: short.charAt(0).toUpperCase() + short.slice(1) }
}
const freq = opt("--freq")
if (freq) {
  const ranked = readFileSync(freq, "utf8").split("\n").map((l) => l.split("\t")[0]?.toLowerCase()).filter(Boolean)
  ranked.forEach((w, i) => {
    if (entries[w]) entries[w].f = i < 2000 ? 1 : i < 6000 ? 2 : i < 15000 ? 3 : i < 40000 ? 4 : 5
  })
}
mkdirSync(path.join(ROOT, "data/lexicon"), { recursive: true })
const out = { source: path.basename(src), licence: "CC BY 4.0 (Open English WordNet) — see LICENCES.md", entries }
writeFileSync(path.join(ROOT, "data/lexicon/lexicon.json"), JSON.stringify(out))
console.log(`Lexicon: ${Object.keys(entries).length} words → data/lexicon/lexicon.json`)
