#!/usr/bin/env node
/**
 * Word illustration cards (E6 / §5) with ComfyUI (SD 1.5, low VRAM). Data-driven order: the words learners get right
 * first try least often (data/tuning.proposed.json from the learning run) are drawn first.
 *
 *   ComfyUI must be running. On this machine the installed PyTorch has no kernels for the 920MX (CC 5.0), so use CPU:
 *     cd ~/ComfyUI && .venv/bin/python main.py --cpu --disable-dynamic-vram --listen 127.0.0.1 --port 8188
 *   npm run art:words -- [--limit 12] [--ids 1,7,21] [--force]
 *
 * Output: public/art/words/<id>.webp (384 px, ≤ 60 KB) and reports/art/word-cards-contact.png for review before
 * committing. Stop the Next dev server first (2 GB VRAM, 7 GB RAM).
 */
import { existsSync, mkdirSync, readFileSync, statSync, copyFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import path from "node:path"
import os from "node:os"

const ROOT = path.resolve(import.meta.dirname, "../..")
const COMFY = process.env.COMFY_URL ?? "http://127.0.0.1:8188"
const COMFY_OUT = path.join(os.homedir(), "ComfyUI/output")
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined)
const limit = Number(opt("--limit") ?? 999)
const force = args.includes("--force")
// CPU mode (this machine's PyTorch has no kernels for the 920MX): smaller and fewer steps keep a card to minutes.
const size = Number(opt("--size") ?? 448)
const steps = Number(opt("--steps") ?? 20)
const art = JSON.parse(readFileSync(path.join(ROOT, "data/word-art.json"), "utf8"))
const tuningFile = existsSync(path.join(ROOT, "data/tuning.proposed.json")) ? "data/tuning.proposed.json" : "data/tuning.json"
const firstTry = JSON.parse(readFileSync(path.join(ROOT, tuningFile), "utf8")).wordFirstTry ?? {}
const tierOf = (id) => (Number(id) >= 1000 ? "drill" : Number(id) <= 10 ? "easy" : Number(id) <= 20 ? "medium" : "hard")

let ids = opt("--ids")?.split(",") ?? Object.keys(art.scenes)
ids.sort((a, b) => (firstTry[a] ?? 2) - (firstTry[b] ?? 2) || Number(a) - Number(b))
const outDir = path.join(ROOT, "public/art/words")
mkdirSync(outDir, { recursive: true })
ids = ids.filter((id) => force || !existsSync(path.join(outDir, `${id}.webp`))).slice(0, limit)
console.log(`Order (hardest first, from ${tuningFile}): ${ids.join(", ")}`)

const workflow = (id) => ({
  "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "v1-5-pruned-emaonly.safetensors" } },
  "2": { class_type: "CLIPTextEncode", inputs: { clip: ["1", 1], text: `${art.scenes[id]}, ${art.style}` } },
  "3": { class_type: "CLIPTextEncode", inputs: { clip: ["1", 1], text: art.negative } },
  "4": { class_type: "EmptyLatentImage", inputs: { width: size, height: size, batch_size: 1 } },
  "5": { class_type: "KSampler", inputs: { model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0], seed: art.seeds[tierOf(id)] + Number(id), steps, cfg: 6.5, sampler_name: "euler_ancestral", scheduler: "normal", denoise: 1 } },
  "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
  "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: `engt-word-${id}` } },
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const made = []
for (const id of ids) {
  const t0 = Date.now()
  const res = await fetch(`${COMFY}/prompt`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: workflow(id) }) })
  if (!res.ok) throw new Error(`ComfyUI refused the prompt for ${id}: ${res.status} ${await res.text()}`)
  const { prompt_id } = await res.json()
  let file = null
  while (!file) {
    await sleep(3000)
    const h = await fetch(`${COMFY}/history/${prompt_id}`).then((r) => r.json())
    const entry = h[prompt_id]
    if (entry?.status?.status_str === "error") throw new Error(`ComfyUI failed on ${id}`)
    file = entry?.outputs?.["7"]?.images?.[0]?.filename ?? null
  }
  const src = path.join(COMFY_OUT, file)
  const out = path.join(outDir, `${id}.webp`)
  // 384 px, then step quality down until ≤ 60 KB.
  for (const q of [80, 72, 64, 56, 48]) {
    spawnSync("magick", [src, "-resize", "384x384", "-strip", "-quality", String(q), out])
    if (statSync(out).size <= 60_000) break
  }
  made.push(id)
  console.log(`${id} ${art.scenes[id]} → ${Math.round(statSync(out).size / 1024)} KB in ${Math.round((Date.now() - t0) / 1000)} s`)
}
if (made.length) {
  mkdirSync(path.join(ROOT, "reports/art"), { recursive: true })
  const all = Object.keys(art.scenes).filter((id) => existsSync(path.join(outDir, `${id}.webp`)))
  spawnSync("magick", ["montage", ...all.map((id) => path.join(outDir, `${id}.webp`)), "-tile", "8x", "-geometry", "160x160+4+4", "-background", "#1e1b2e", path.join(ROOT, "reports/art/word-cards-contact.png")])
  console.log(`Contact sheet: reports/art/word-cards-contact.png (${all.length} cards). Review it before committing.`)
}
