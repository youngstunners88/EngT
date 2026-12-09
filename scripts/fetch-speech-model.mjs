#!/usr/bin/env node
/**
 * Fetch the on-device speech model for "Say it!" (hooks/on-device-stt.ts) into public/models/.
 * Source: the Vosk project's official model page (alphacephei.com/vosk/models), vosk-model-small-en-us-0.15,
 * Apache-2.0 (LICENCES.md). vosk-browser loads a .tar.gz, so the official .zip is repacked with system `unzip`/`tar`.
 * Idempotent: does nothing if the model is already there. No credits, no account.
 */
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"

const NAME = "vosk-model-small-en-us-0.15"
const URL = `https://alphacephei.com/vosk/models/${NAME}.zip`
const outDir = join(process.cwd(), "public", "models")
const out = join(outDir, `${NAME}.tar.gz`)

if (existsSync(out) && statSync(out).size > 30_000_000) {
  console.log(`speech model present: ${out}`)
  process.exit(0)
}
mkdirSync(outDir, { recursive: true })
const work = join(process.env.SPEECH_MODEL_TMP || join(process.cwd(), ".cache"), "speech-model")
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
console.log(`downloading ${URL} …`)
const res = await fetch(URL)
if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`)
const zip = join(work, `${NAME}.zip`)
writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
execFileSync("unzip", ["-q", "-o", zip, "-d", work])
execFileSync("tar", ["-czf", out, "-C", work, NAME])
rmSync(work, { recursive: true, force: true })
console.log(`wrote ${out} (${(statSync(out).size / 1e6).toFixed(1)} MB)`)
