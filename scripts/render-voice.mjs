#!/usr/bin/env node
/**
 * Renders every announcer line (data/announcer.json) and every vocabulary word (data/words.ts)
 * to small mono MP3s with Piper (local, offline) + ffmpeg character filters.
 *
 *   npm run voice            # render missing files
 *   npm run voice -- --force # re-render everything
 *
 * Output: public/audio/voice/<lineId>.mp3, public/audio/words/<wordId>.mp3, public/audio/voice/manifest.json
 * Voice: Piper "en_GB-alba-medium" (dataset CC BY 4.0, attribution in LICENCES.md). Override with PIPER_MODEL.
 * Never use a voice whose dataset licence is NC (hfc_male, lessac) for shipped audio.
 */
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const force = process.argv.includes("--force")
const model = process.env.PIPER_MODEL || join(homedir(), ".local/share/piper/voices/en_GB-alba-medium.onnx")
const piper = process.env.PIPER_BIN || "piper"

if (!existsSync(model)) {
  console.error(`Piper model not found: ${model}\nDownload en_GB-alba-medium from huggingface.co/rhasspy/piper-voices or set PIPER_MODEL.`)
  process.exit(1)
}

const announcer = JSON.parse(readFileSync(join(root, "data/announcer.json"), "utf8"))
const wordsSrc = readFileSync(join(root, "data/words.ts"), "utf8")
const words = [...wordsSrc.matchAll(/id:\s*"([^"]+)",\s*word:\s*"([^"]+)"/g)].map((m) => ({ id: m[1], word: m[2] }))
// Layer 3: minimal-pair drill words (ids >= 1000) and owner-approved generated words (ids >= 1100).
const drillSrc = readFileSync(join(root, "data/drills.ts"), "utf8")
words.push(...[...drillSrc.matchAll(/w\((\d+),\s*"([^"]+)"/g)].map((m) => ({ id: m[1], word: m[2] })))
words.push(...JSON.parse(readFileSync(join(root, "data/words/approved.json"), "utf8")).words.map((w) => ({ id: w.id, word: w.word })))

const voiceDir = join(root, "public/audio/voice")
const wordDir = join(root, "public/audio/words")
const letterDir = join(root, "public/audio/letters")
mkdirSync(letterDir, { recursive: true })
mkdirSync(voiceDir, { recursive: true })
mkdirSync(wordDir, { recursive: true })
const tmp = join(tmpdir(), `engt-voice-${process.pid}.wav`)

function render(text, filter, out, lengthScale = 1) {
  if (!force && existsSync(out)) return "skip"
  const args = ["-m", model, "-f", tmp, "--sentence-silence", "0.05"]
  if (lengthScale !== 1) args.push("--length-scale", String(lengthScale))
  const p = spawnSync(piper, args, { input: text, encoding: "utf8" })
  if (p.status !== 0) throw new Error(`piper failed for "${text}": ${p.stderr}`)
  // Trim leading silence, apply the character, encode small mono MP3.
  const af = `silenceremove=start_periods=1:start_threshold=-45dB,${filter},loudnorm=I=-15:TP=-1.5:LRA=11`
  const f = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-af", af, "-ac", "1", "-b:a", "64k", out], { encoding: "utf8" })
  if (f.status !== 0) throw new Error(`ffmpeg failed for "${text}": ${f.stderr}`)
  return "ok"
}

const manifest = { lines: {}, words: {}, slow: {}, letters: {} }
let made = 0
for (const line of announcer.lines) {
  const ch = announcer.characters[line.character]
  if (!ch) throw new Error(`Unknown character ${line.character} on ${line.id}`)
  const out = join(voiceDir, `${line.id}.mp3`)
  if (render(line.text, ch.filter, out) === "ok") made++
  manifest.lines[line.id] = `/audio/voice/${line.id}.mp3`
}
for (const w of words) {
  const out = join(wordDir, `${w.id}.mp3`)
  if (render(w.word, announcer.characters.word.filter, out) === "ok") made++
  manifest.words[w.id] = `/audio/words/${w.id}.mp3`
}
// Slow pronunciation for "close" attempts, and Lumen's letter names for the spell-out.
for (const w of words) {
  const out = join(wordDir, `${w.id}-slow.mp3`)
  if (render(w.word, announcer.characters.word.filter, out, 1.6) === "ok") made++
  manifest.slow[w.id] = `/audio/words/${w.id}-slow.mp3`
}
for (const [letter, said] of Object.entries(announcer.letters ?? {})) {
  const out = join(letterDir, `${letter}.mp3`)
  if (render(said, announcer.characters.light.filter, out) === "ok") made++
  manifest.letters[letter] = `/audio/letters/${letter}.mp3`
}
writeFileSync(join(voiceDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n")
if (existsSync(tmp)) rmSync(tmp)

const all = [...Object.values(manifest.lines), ...Object.values(manifest.words), ...Object.values(manifest.slow), ...Object.values(manifest.letters)]
const size = all
  .reduce((n, p) => n + statSync(join(root, "public", p)).size, 0)
console.log(`voice: ${made} rendered, ${all.length} total, ${(size / 1024).toFixed(0)} KB`)
