#!/usr/bin/env node
/**
 * Hero voices: renders the cast's lines, Lumen's letter names and every word (normal + slow) with ElevenLabs
 * into public/audio/voice-el/, so the game can prefer them and keep Piper (npm run voice) as the fallback.
 *
 *   npm run voice:el            # dry run: prints what would be rendered and the character count
 *   npm run voice:el -- --yes   # render missing files (spends credits; existing files are never re-rendered)
 *
 * Key: ELEVENLABS_API_KEY from .env.local (server/dev only, never shipped). Licence: paid Starter plan →
 * commercial use allowed, no attribution required (LICENCES.md). Only ElevenLabs premade voices are used.
 * Never called per play: the game only plays the files.
 */
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const go = process.argv.includes("--yes")
const BUDGET = Number(process.env.EL_BUDGET || 6000)

// Key from .env.local without printing it.
const envFile = join(root, ".env.local")
const key = process.env.ELEVENLABS_API_KEY || (existsSync(envFile) ? (readFileSync(envFile, "utf8").match(/^ELEVENLABS_API_KEY=(.*)$/m)?.[1] ?? "").trim().replace(/^["']|["']$/g, "") : "")

/** character → premade voice + a light ffmpeg finish (the heavy Piper chains aren't needed here). */
const CAST = {
  light: { voice: "cgSgspJ2msm6clMCkdW9", name: "Jessica", filter: "aecho=0.8:0.85:60|140:0.25|0.15" },
  word: { voice: "cgSgspJ2msm6clMCkdW9", name: "Jessica", filter: "anull" },
  snare: { voice: "N2lVS1w4EtoT3dr4eOWO", name: "Callum", filter: "aecho=0.8:0.5:40:0.2" },
  gem: { voice: "FGY2WhTYpPnrIDTdsKH5", name: "Laura", filter: "asetrate=44100*1.12,aresample=44100,atempo=0.95,aecho=0.8:0.6:25:0.2" },
  quake: { voice: "nPczCjzI2devNBz1zQrb", name: "Brian", filter: "asetrate=44100*0.86,aresample=44100,atempo=1.12,aecho=0.8:0.8:90|180:0.4|0.2" },
  stack: { voice: "cCYjmrGZaI86GUJ7F2Nn", name: "David", filter: "asetrate=44100*0.9,aresample=44100,atempo=1.08,tremolo=f=6:d=0.25,aecho=0.8:0.7:70:0.3" },
  announcer: { voice: "IKne3meq5aSn9XLyUdCD", name: "Charlie", filter: "acompressor=threshold=-20dB:ratio=4" },
}

const announcer = JSON.parse(readFileSync(join(root, "data/announcer.json"), "utf8"))
const wordsSrc = readFileSync(join(root, "data/words.ts"), "utf8")
const words = [...wordsSrc.matchAll(/id:\s*"([^"]+)",\s*word:\s*"([^"]+)"/g)].map((m) => ({ id: m[1], word: m[2] }))

const out = join(root, "public/audio/voice-el")
for (const d of ["", "letters", "words"]) mkdirSync(join(out, d), { recursive: true })

/** Every job: text, voice, output path, speed. */
const jobs = []
for (const l of announcer.lines) jobs.push({ text: l.text, cast: l.character, file: `${l.id}.mp3`, url: `/audio/voice-el/${l.id}.mp3`, kind: "lines", id: l.id })
for (const letter of Object.keys(announcer.letters)) jobs.push({ text: `${letter.toUpperCase()}.`, cast: "light", file: `letters/${letter}.mp3`, url: `/audio/voice-el/letters/${letter}.mp3`, kind: "letters", id: letter })
for (const w of words) {
  jobs.push({ text: `${w.word}.`, cast: "word", file: `words/${w.id}.mp3`, url: `/audio/voice-el/words/${w.id}.mp3`, kind: "words", id: w.id })
  jobs.push({ text: `${w.word}.`, cast: "word", file: `words/${w.id}-slow.mp3`, url: `/audio/voice-el/words/${w.id}-slow.mp3`, kind: "slow", id: w.id, speed: 0.7 })
}

const todo = jobs.filter((j) => !existsSync(join(out, j.file)))
const chars = todo.reduce((n, j) => n + j.text.length, 0)
console.log(`ElevenLabs: ${todo.length} of ${jobs.length} clips to render, ${chars} characters (budget ${BUDGET}).`)
for (const [c, v] of Object.entries(CAST)) console.log(`  ${c.padEnd(9)} → ${v.name}`)

if (!go) {
  console.log("Dry run. Re-run with --yes to render.")
} else {
  if (!key) throw new Error("ELEVENLABS_API_KEY missing (EngT/.env.local)")
  if (chars > BUDGET) throw new Error(`Over budget: ${chars} > ${BUDGET}`)
  const sub = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": key } }).then((r) => r.json())
  console.log(`Credit before: ${sub.character_count} / ${sub.character_limit} (${sub.tier})`)
  if (sub.character_limit - sub.character_count < chars) throw new Error("Not enough credit left")

  const tmp = join(tmpdir(), `engt-el-${process.pid}.mp3`)
  let done = 0
  for (const j of todo) {
    const cast = CAST[j.cast]
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cast.voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: j.text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: j.kind === "lines" ? 0.35 : 0.6, similarity_boost: 0.8, style: j.kind === "lines" ? 0.55 : 0.1, use_speaker_boost: true, ...(j.speed ? { speed: j.speed } : {}) },
      }),
    })
    if (!res.ok) throw new Error(`TTS failed for ${j.file}: ${res.status} ${await res.text()}`)
    writeFileSync(tmp, Buffer.from(await res.arrayBuffer()))
    const af = `silenceremove=start_periods=1:start_threshold=-45dB,${cast.filter},loudnorm=I=-15:TP=-1.5:LRA=11`
    const f = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-af", af, "-ac", "1", "-b:a", "64k", join(out, j.file)], { encoding: "utf8" })
    if (f.status !== 0) throw new Error(`ffmpeg failed for ${j.file}: ${f.stderr}`)
    done++
    if (done % 20 === 0) console.log(`  ${done}/${todo.length}`)
  }
  if (existsSync(tmp)) rmSync(tmp)
  const after = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers: { "xi-api-key": key } }).then((r) => r.json())
  console.log(`Rendered ${done}. Credit after: ${after.character_count} / ${after.character_limit}`)
}

// Manifest of what exists, so the game prefers these clips and falls back to Piper for anything missing.
const manifest = { lines: {}, letters: {}, words: {}, slow: {} }
for (const j of jobs) if (existsSync(join(out, j.file))) manifest[j.kind][j.id] = j.url
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n")
console.log(`manifest: ${Object.values(manifest).reduce((n, m) => n + Object.keys(m).length, 0)} clips`)
