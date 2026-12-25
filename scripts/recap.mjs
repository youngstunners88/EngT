#!/usr/bin/env node
/**
 * "Your week in words" (E8): a personal recap video from a learner's own data, rendered with HyperFrames from the
 * template in recap/. Generated on demand, never committed (public/recaps/ is git-ignored).
 *
 *   npm run recap -- path/to/word-tower-progress-YYYY-MM-DD.json [--dry]
 *
 * Input is the Progress screen's "Download my data" file. Only aggregate numbers and the game's own words go into the
 * video; no transcripts, no names.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import os from "node:os"
import path from "node:path"
import { weekReport } from "@/lib/progress"
import { migrateProfile } from "@/lib/learner-store"

const ROOT = path.resolve(import.meta.dirname, "..")
const file = process.argv.slice(2).find((a) => !a.startsWith("--"))
if (!file) {
  console.error("Usage: npm run recap -- <exported progress .json> [--dry]")
  process.exit(1)
}
const data = JSON.parse(readFileSync(file, "utf8"))
if (data?.kind !== "engt-learner-export") throw new Error("Not an English Blox export")
const profile = migrateProfile(data.profile)
const events = data.events?.length ? data.events : profile.recentEvents
const now = Math.max(...events.map((e) => e.at), Date.now() - 1)
const w = weekReport(profile, events, Math.min(now, Date.now()))
const pct = (x) => (x === null ? "—" : `${Math.round(x * 100)}%`)
const fmt = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
const owned = [...w.newlyOwned].slice(-6)
const drill = w.drills.sort((a, b) => b.tries - a.tries)[0]
const vars = {
  range: `${fmt(w.from)} – ${fmt(w.to)}`,
  days: String(w.daysPlayed),
  minutes: String(w.minutes),
  ownedCount: String(w.newlyOwned.length),
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`w${i + 1}`, owned[i] ?? ""])),
  firstTry: pct(w.firstTryRate),
  trend: w.previousFirstTryRate === null ? "your first week of data" : `${w.firstTryRate >= w.previousFirstTryRate ? "up" : "down"} from ${pct(w.previousFirstTryRate)} last week`,
  habit: w.soundHabits[0] ?? "every sound sounding clear",
  drill: drill ? `${drill.correct} of ${drill.tries} drills right` : "no drills needed this week",
  next: w.practise.slice(0, 3).join(" · ") || "brand-new words",
}
console.log(vars)
if (process.argv.includes("--dry")) process.exit(0)
const outDir = path.join(ROOT, "public/recaps")
mkdirSync(outDir, { recursive: true })
const id = createHash("sha256").update(`${profile.id}:${w.to}`).digest("hex").slice(0, 10)
const out = path.join(outDir, `week-${w.to}-${id}.mp4`)
const varsFile = path.join(os.tmpdir(), `engt-recap-${id}.json`)
writeFileSync(varsFile, JSON.stringify(vars))
const cli = path.join(os.homedir(), ".claude/skills/hyperframes/scripts/plugin-cli.mjs")
const r = spawnSync("node", [cli, "render", "--variables-file", varsFile, "--strict-variables", "--quality", "standard", "-o", out], { cwd: path.join(ROOT, "recap"), stdio: "inherit" })
if (r.status !== 0) process.exit(r.status ?? 1)
console.log(`Recap: ${path.relative(ROOT, out)}`)
