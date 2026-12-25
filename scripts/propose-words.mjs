#!/usr/bin/env node
/**
 * E6: propose new words that exercise a confusion pattern, validated against the licensed lexicon, into the owner's
 * approval queue (data/words/proposed.json). Nothing reaches the game until `npm run words:approve`.
 *
 *   npm run words:propose -- TH>S [--count 12]        # patterns: see data/drills.ts (TH>S, V>W, IH>IY, R>L, …)
 *
 * Needs GROQ_API_KEY (EngT/.env.local) and data/lexicon/lexicon.json (scripts/build-lexicon.mjs). Without a lexicon
 * it stops: the model never ships a definition.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import path from "node:path"
import { validateCandidate, nextId } from "@/lib/content-validate"
import { CATALOG } from "@/lib/word-catalog"
import { describePattern } from "@/lib/phonetics"

const ROOT = path.resolve(import.meta.dirname, "..")
const args = process.argv.slice(2)
const pattern = args.find((a) => /^[A-Z∅]+>[A-Z∅]+$/.test(a))
const count = Number(args.includes("--count") ? args[args.indexOf("--count") + 1] : 12)
if (!pattern) {
  console.error("Usage: npm run words:propose -- TH>S [--count 12]")
  process.exit(1)
}
const lexFile = path.join(ROOT, "data/lexicon/lexicon.json")
if (!existsSync(lexFile)) {
  console.error("No licensed lexicon at data/lexicon/lexicon.json. Build one with scripts/build-lexicon.mjs (owner approves the download first).")
  process.exit(2)
}
const lex = JSON.parse(readFileSync(lexFile, "utf8"))
const env = Object.fromEntries(
  (existsSync(path.join(ROOT, ".env.local")) ? readFileSync(path.join(ROOT, ".env.local"), "utf8") : "")
    .split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^["']|["']$/g, "")]),
)
const key = process.env.GROQ_API_KEY ?? env.GROQ_API_KEY
if (!key) {
  console.error("GROQ_API_KEY missing.")
  process.exit(1)
}

const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model: env.GROQ_MODEL ?? "qwen/qwen3.8-27b",
    reasoning_format: "hidden",
    temperature: 0.8,
    messages: [
      { role: "system", content: "You suggest English vocabulary for a children's word game. Common, concrete, friendly words only. JSON only." },
      { role: "user", content: `Suggest ${count * 2} different common English words a child learner could practise that contain the sound in this habit: ${describePattern(pattern)}. Mix short and longer words.` },
    ],
    response_format: { type: "json_schema", json_schema: { name: "words", strict: true, schema: { type: "object", additionalProperties: false, required: ["words"], properties: { words: { type: "array", items: { type: "string" } } } } } },
    max_completion_tokens: 800,
  }),
  signal: AbortSignal.timeout(20_000),
})
if (!res.ok) throw new Error(`Groq HTTP ${res.status}`)
const suggested = JSON.parse((await res.json()).choices[0].message.content).words

const queueFile = path.join(ROOT, "data/words/proposed.json")
const approvedFile = path.join(ROOT, "data/words/approved.json")
const queue = JSON.parse(readFileSync(queueFile, "utf8"))
const approved = JSON.parse(readFileSync(approvedFile, "utf8"))
const existing = new Set([...[...CATALOG.values()].map((w) => w.word), ...queue.words.map((w) => w.word)])
const used = [...queue.words, ...approved.words].map((w) => w.id)
const lookup = (w) => lex.entries[w] ?? null
let added = 0
for (const word of suggested) {
  if (added >= count) break
  const v = validateCandidate(word, pattern, lookup, existing)
  if (!v.ok) {
    console.log(`  ✗ ${word}: ${v.reason}`)
    continue
  }
  const id = nextId(used)
  used.push(id)
  existing.add(word.toLowerCase())
  queue.words.push({ id, word: word.toLowerCase(), definition: v.definition, tier: v.tier, forPattern: pattern, source: `groq suggestion, ${lex.source} definition`, proposedAt: new Date().toISOString() })
  added++
  console.log(`  ✓ ${id} ${word} (${v.tier}): ${v.definition}`)
}
writeFileSync(queueFile, JSON.stringify(queue, null, 2) + "\n")
console.log(`${added} proposed into data/words/proposed.json. Review, then: npm run words:approve -- <ids…>`)
