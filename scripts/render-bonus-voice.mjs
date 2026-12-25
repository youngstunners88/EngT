#!/usr/bin/env node
/**
 * `npm run voice:bonus` — a spoken clip for every 3–4 letter bonus word (98% of the words players build by accident),
 * with the same Piper voice and filter as the vocabulary words.
 *
 * About 1,050 clips as separate files would pass itch.io's 1,000-file limit, so the MP3s are laid end to end in one
 * file, with an index of [offset, length]. The client slices a word out as a Blob (lib/bonus-voice.ts).
 *
 * Output: public/audio/bonus-words.bin, public/audio/bonus-words.json. Re-run after `npm run bonus-words`.
 */
import { spawn, spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { cpus, homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const MAX_LEN = 4
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const model = process.env.PIPER_MODEL || join(homedir(), ".local/share/piper/voices/en_GB-alba-medium.onnx")
if (!existsSync(model)) throw new Error(`Piper model not found: ${model}`)
const filter = JSON.parse(readFileSync(join(root, "data/announcer.json"), "utf8")).characters.word.filter
const words = readFileSync(join(root, "public/data/bonus-words.txt"), "utf8").split("\n").filter((w) => /^[a-z]+$/.test(w) && w.length >= 3 && w.length <= MAX_LEN)

const dir = mkdtempSync(join(tmpdir(), "engt-bonus-"))
try {
  // One Piper process for the whole list: the model loads once.
  const p = spawnSync(process.env.PIPER_BIN || "piper", ["-m", model, "-d", dir, "--output-dir-naming", "text", "--sentence-silence", "0.05"], { input: words.join("\n") + "\n", encoding: "utf8", maxBuffer: 1 << 28 })
  if (p.status !== 0) throw new Error(`piper failed: ${p.stderr?.slice(-500)}`)

  const af = `silenceremove=start_periods=1:start_threshold=-45dB,${filter},loudnorm=I=-15:TP=-1.5:LRA=11`
  const encode = (w) =>
    new Promise((ok, fail) => {
      const f = spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, `${w}.wav`), "-af", af, "-ac", "1", "-ar", "24000", "-b:a", "40k", "-map_metadata", "-1", "-id3v2_version", "0", "-write_xing", "0", join(dir, `${w}.mp3`)])
      let err = ""
      f.stderr.on("data", (d) => (err += d))
      f.on("close", (c) => (c === 0 ? ok() : fail(new Error(`ffmpeg "${w}": ${err}`))))
    })
  const queue = [...words]
  await Promise.all(Array.from({ length: Math.max(2, cpus().length) }, async () => { for (let w; (w = queue.shift()); ) await encode(w) }))

  const index = {}
  const parts = []
  let at = 0
  for (const w of words) {
    const b = readFileSync(join(dir, `${w}.mp3`))
    if (b.length < 500) throw new Error(`"${w}" rendered empty (${b.length} bytes)`)
    index[w] = [at, b.length]
    parts.push(b)
    at += b.length
  }
  writeFileSync(join(root, "public/audio/bonus-words.bin"), Buffer.concat(parts))
  writeFileSync(join(root, "public/audio/bonus-words.json"), JSON.stringify(index) + "\n")
  console.log(`bonus voice: ${words.length} words, ${(at / 1024).toFixed(0)} KB in one file`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
