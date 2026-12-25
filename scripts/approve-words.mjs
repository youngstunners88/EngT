#!/usr/bin/env node
/**
 * Owner approval for generated words: moves the given ids from data/words/proposed.json to data/words/approved.json
 * (which the game reads), then reminds you to voice them. `npm run words:approve -- 1100 1101` or `-- --list`.
 */
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const qf = path.join(ROOT, "data/words/proposed.json")
const af = path.join(ROOT, "data/words/approved.json")
const queue = JSON.parse(readFileSync(qf, "utf8"))
const approved = JSON.parse(readFileSync(af, "utf8"))
const ids = process.argv.slice(2).filter((a) => /^\d+$/.test(a))
if (ids.length === 0) {
  for (const w of queue.words) console.log(`${w.id}  ${w.word.padEnd(12)} ${w.tier.padEnd(7)} ${w.forPattern.padEnd(6)} ${w.definition}`)
  console.log(`\n${queue.words.length} waiting. Approve with: npm run words:approve -- <ids…>`)
  process.exit(0)
}
const moving = queue.words.filter((w) => ids.includes(w.id))
approved.words.push(...moving.map(({ id, word, definition, tier, forPattern, source }) => ({ id, word, definition, tier, forPattern, source, approvedAt: new Date().toISOString() })))
queue.words = queue.words.filter((w) => !ids.includes(w.id))
writeFileSync(af, JSON.stringify(approved, null, 2) + "\n")
writeFileSync(qf, JSON.stringify(queue, null, 2) + "\n")
console.log(`Approved ${moving.length}: ${moving.map((w) => w.word).join(", ")}.\nNext: add each to data/phonemes.ts if the test asks, then npm run voice (Piper, free).`)
