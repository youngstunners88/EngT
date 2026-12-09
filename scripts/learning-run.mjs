#!/usr/bin/env node
/**
 * The outer loop (E7): an offline, human-gated learning run over exported telemetry.
 *
 *   npm run learning-run                     # reads .telemetry/*.jsonl and any *.json learner exports in .telemetry/
 *   npm run learning-run -- path/a.jsonl x.json
 *   npm run learning-run -- --approve        # owner only: promote data/tuning.proposed.json → data/tuning.json
 *
 * Input rows: JSON Lines of { learner, event } (the dev sink and the simulator write this), or a "Download my data"
 * export ({ kind: "engt-learner-export", profile, events }). Learner ids are hashed before anything is written.
 * Output: data/tuning.proposed.json, reports/learning-run-YYYY-MM-DD.md and its SVG charts. Nothing ships until
 * the owner runs --approve.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync } from "node:fs"
import { createHash } from "node:crypto"
import path from "node:path"
import { recalibrate, spearman } from "@/lib/recalibrate"
import { MODEL_CONTEXT, CATALOG } from "@/lib/word-catalog"
import { analyseAttempt } from "@/lib/phonetics"
import { DEFAULT_BOUNDS } from "@/lib/adaptation"

const ROOT = path.resolve(import.meta.dirname, "..")
const args = process.argv.slice(2)
const today = new Date().toISOString().slice(0, 10)

if (args.includes("--approve")) {
  const proposed = path.join(ROOT, "data/tuning.proposed.json")
  if (!existsSync(proposed)) {
    console.error("No data/tuning.proposed.json: run the learning run first.")
    process.exit(1)
  }
  const t = JSON.parse(readFileSync(proposed, "utf8"))
  t.approvedAt = new Date().toISOString()
  writeFileSync(path.join(ROOT, "data/tuning.json"), JSON.stringify(t, null, 2) + "\n")
  console.log(`Approved: data/tuning.json now seeds ${Object.keys(t.wordDifficulty).length} word difficulties.`)
  process.exit(0)
}

// ── Load ─────────────────────────────────────────────────────────────────
const anon = (id) => createHash("sha256").update(`engt:${id}`).digest("hex").slice(0, 10)
const inputs = args.filter((a) => !a.startsWith("--"))
const telemetryDir = path.join(ROOT, ".telemetry")
const files = inputs.length ? inputs : existsSync(telemetryDir) ? readdirSync(telemetryDir).filter((f) => /\.(jsonl|json)$/.test(f)).map((f) => path.join(telemetryDir, f)) : []
if (files.length === 0) {
  console.error("No telemetry found. Run `npm run sim` or export data from the Progress screen into .telemetry/.")
  process.exit(1)
}
/** @type {{ learner: string; event: any; truth?: number }[]} */
const rows = []
for (const f of files) {
  const text = readFileSync(f, "utf8")
  if (f.endsWith(".jsonl")) {
    for (const line of text.split("\n")) {
      if (!line.trim()) continue
      try {
        const r = JSON.parse(line)
        if (r?.event?.type) rows.push({ learner: anon(r.learner ?? f), event: r.event, truth: r.truth })
      } catch { /* skip a bad line */ }
    }
  } else {
    const d = JSON.parse(text)
    if (d?.kind === "engt-learner-export") for (const e of d.events ?? []) rows.push({ learner: anon(d.profile?.id ?? f), event: e })
  }
}
const ev = (type) => rows.filter((r) => r.event.type === type)
const learners = new Set(rows.map((r) => r.learner))
const resolved = ev("resolved").filter((r) => r.event.how !== "game_over")
console.log(`${rows.length} events from ${learners.size} learners in ${files.length} file(s).`)

// ── Analyses ─────────────────────────────────────────────────────────────
const cal = recalibrate(rows, MODEL_CONTEXT.seedRating)
const wordName = (id) => CATALOG.get(id)?.word ?? id

// Per-word first-try, close and miss rates.
const perWord = new Map()
for (const { event: e } of resolved) {
  const w = perWord.get(e.wordId) ?? { id: e.wordId, n: 0, ft: 0, miss: 0, close: 0, spoken: 0 }
  w.n++
  if (e.firstTry) w.ft++
  if (e.how === "timeout") w.miss++
  perWord.set(e.wordId, w)
}
for (const { event: e } of ev("spoken")) {
  const w = perWord.get(e.wordId)
  if (!w) continue
  w.spoken++
  if (e.verdict === "close") w.close++
}
const words = [...perWord.values()].filter((w) => w.n >= 5).sort((a, b) => a.ft / a.n - b.ft / b.n)

// Phoneme confusion matrix (target phoneme → what was heard).
const conf = new Map()
for (const { event: e } of ev("spoken")) {
  if (!e.heard || e.verdict === "spelled") continue
  const a = analyseAttempt(e.word, e.heard)
  if (a.noise) continue
  for (const p of a.patterns) conf.set(p, (conf.get(p) ?? 0) + 1)
}
const topConf = [...conf.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)

// Success distribution: first-try rate per learner-session.
const sessions = new Map()
for (const r of resolved) {
  // Sessions are delimited by session_summary events per learner; approximate with the day+learner bucket.
  const key = `${r.learner}:${new Date(r.event.at).toISOString().slice(0, 13)}`
  const s = sessions.get(key) ?? { n: 0, ft: 0 }
  s.n++
  if (r.event.firstTry) s.ft++
  sessions.set(key, s)
}
const sessionRates = [...sessions.values()].filter((s) => s.n >= 5).map((s) => s.ft / s.n)
const inBand = sessionRates.filter((x) => x >= DEFAULT_BOUNDS.target[0] && x <= DEFAULT_BOUNDS.target[1]).length

// Coach prompt versions.
const arms = new Map()
for (const { event: e } of ev("hook_outcome")) {
  const a = arms.get(e.promptVersion) ?? { n: 0, gain: 0, after: 0 }
  a.n++
  a.gain += e.after - (e.before ?? 0.5)
  a.after += e.after
  arms.set(e.promptVersion, a)
}
const armByVersion = new Map()
for (const { event: e } of ev("session_summary")) {
  if (!e.promptVersion) continue
  const a = armByVersion.get(e.promptVersion) ?? { sessions: 0, words: 0, ms: 0 }
  a.sessions++
  a.words += e.wordsCompleted
  a.ms += e.durationMs
  armByVersion.set(e.promptVersion, a)
}

// Speech engines.
const engines = new Map()
for (const { event: e } of ev("spoken")) {
  const x = engines.get(e.engine) ?? { n: 0, correct: 0, close: 0, wrong: 0, silent: 0 }
  x.n++
  if (e.verdict === "correct" || e.verdict === "spelled") x.correct++
  else if (e.verdict === "close") x.close++
  else if (e.heard) x.wrong++
  else x.silent++
  engines.set(e.engine, x)
}

// Sessions: length and how they ended.
const summaries = ev("session_summary").map((r) => r.event)
const endCounts = summaries.reduce((m, s) => ({ ...m, [s.ended]: (m[s.ended] ?? 0) + 1 }), {})
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0)

// Fuse: timeout rate by fuse size (is the fuse curve fair?).
const byFuse = new Map()
for (const { event: e } of resolved) {
  if (!e.fuseTotal) continue
  const f = byFuse.get(e.fuseTotal) ?? { n: 0, timeouts: 0 }
  f.n++
  if (e.how === "timeout") f.timeouts++
  byFuse.set(e.fuseTotal, f)
}

// Ground truth (simulator rows carry it).
const truth = new Map()
for (const r of rows) if (typeof r.truth === "number") truth.set(r.event.wordId, r.truth)
const truthIds = Object.keys(cal.words).filter((id) => truth.has(id))
const rho = truthIds.length >= 5 ? spearman(truthIds.map((id) => cal.words[id].rating), truthIds.map((id) => truth.get(id))) : null
const mae = truthIds.length ? truthIds.reduce((a, id) => a + Math.abs(cal.words[id].rating - truth.get(id)), 0) / truthIds.length : null

// ── Charts (SVG, validated reference palette; dark mode via prefers-color-scheme) ──
const STYLE = `<style>
  .bg{fill:#fcfcfb} text{font:12px system-ui,sans-serif;fill:#52514e} .t{fill:#0b0b0b;font-weight:600;font-size:13px}
  .g{stroke:#e4e3df;stroke-width:1} .band{fill:#f0efec} .s1{fill:#2a78d6} .s2{fill:#eb6834}
  @media (prefers-color-scheme: dark){.bg{fill:#1a1a19} text{fill:#c3c2b7} .t{fill:#f0efec} .g{stroke:#383835} .band{fill:#2a2a28} .s1{fill:#3987e5} .s2{fill:#d95926}}
</style>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="s">${STYLE}<rect class="bg" width="${w}" height="${h}"/>${body}</svg>\n`
/** Horizontal bar with a 4px rounded data end anchored to the baseline. */
const hbar = (x, y, w, h, cls, title) =>
  w <= 0 ? "" : `<path class="${cls}" d="M${x},${y} h${Math.max(0, w - 4)} a4,4 0 0 1 4,4 v${h - 8} a4,4 0 0 1 -4,4 h${-Math.max(0, w - 4)} z"><title>${esc(title)}</title></path>`
const vbar = (x, base, w, h, cls, title) =>
  h <= 0 ? "" : `<path class="${cls}" d="M${x},${base} v${-Math.max(0, h - 4)} a4,4 0 0 1 4,-4 h${w - 8} a4,4 0 0 1 4,4 v${Math.max(0, h - 4)} z"><title>${esc(title)}</title></path>`

function wordChart() {
  const list = words.slice(0, 24)
  const W = 640, L = 110, R = 50, rowH = 18, top = 46
  const H = top + list.length * rowH + 30
  const x = (v) => L + v * (W - L - R)
  let b = `<text class="t" x="16" y="22">First-try success per word (words with ≥ 5 encounters, hardest first)</text>`
  b += `<rect class="band" x="${x(0.75)}" y="${top - 8}" width="${x(0.85) - x(0.75)}" height="${list.length * rowH + 8}"><title>Target 75–85%</title></rect>`
  b += `<text x="${x(0.8)}" y="${top - 12}" text-anchor="middle">target</text>`
  for (const t of [0, 0.25, 0.5, 0.75, 1]) b += `<line class="g" x1="${x(t)}" x2="${x(t)}" y1="${top - 8}" y2="${H - 26}"/><text x="${x(t)}" y="${H - 10}" text-anchor="middle">${t * 100}%</text>`
  list.forEach((w, i) => {
    const y = top + i * rowH
    const r = w.ft / w.n
    b += `<text x="${L - 8}" y="${y + 12}" text-anchor="end">${esc(wordName(w.id))}</text>`
    b += hbar(x(0), y + 2, x(r) - x(0), rowH - 4, "s1", `${wordName(w.id)}: ${Math.round(r * 100)}% first try, ${w.miss} timeouts, ${w.close} close calls, n=${w.n}`)
  })
  return svg(W, H, b)
}

function heatmap() {
  const targets = [...new Set(topConf.map(([p]) => p.split(">")[0]))].slice(0, 12)
  const heard = [...new Set(topConf.map(([p]) => p.split(">")[1]))].slice(0, 14)
  const cell = 30, L = 60, top = 70
  const W = L + heard.length * cell + 20, H = top + targets.length * cell + 20
  const max = Math.max(1, ...topConf.map(([, c]) => c))
  const ramp = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"]
  let b = `<text class="t" x="16" y="22">Sound confusions: target sound (row) heard as (column)</text><text x="16" y="40">darker = more often; ∅ = sound dropped</text>`
  heard.forEach((h, j) => (b += `<text x="${L + j * cell + cell / 2}" y="${top - 8}" text-anchor="middle">${esc(h)}</text>`))
  targets.forEach((t, i) => {
    b += `<text x="${L - 8}" y="${top + i * cell + 19}" text-anchor="end">${esc(t)}</text>`
    heard.forEach((h, j) => {
      const c = conf.get(`${t}>${h}`) ?? 0
      if (!c) return
      const step = ramp[Math.min(ramp.length - 1, Math.floor((c / max) * (ramp.length - 1) + 0.0001))]
      b += `<rect x="${L + j * cell + 1}" y="${top + i * cell + 1}" width="${cell - 2}" height="${cell - 2}" rx="3" fill="${step}"><title>${esc(t)} heard as ${esc(h)}: ${c}</title></rect>`
    })
  })
  return svg(W, H, b)
}

function distribution() {
  const bins = Array.from({ length: 10 }, (_, i) => sessionRates.filter((r) => (i === 9 ? r >= 0.9 : r >= i / 10 && r < (i + 1) / 10)).length)
  const W = 560, H = 240, L = 40, B = 200, top = 40
  const max = Math.max(1, ...bins)
  const bw = (W - L - 20) / 10
  let b = `<text class="t" x="16" y="22">First-try success per session (target band shaded)</text>`
  b += `<rect class="band" x="${L + 7.5 * bw}" y="${top}" width="${bw}" height="${B - top}"><title>Target 75–85%</title></rect>`
  b += `<line class="g" x1="${L}" x2="${W - 20}" y1="${B}" y2="${B}"/>`
  bins.forEach((n, i) => {
    const h = (n / max) * (B - top - 10)
    b += vbar(L + i * bw + 1, B, bw - 2, h, "s1", `${i * 10}–${i * 10 + 10}%: ${n} sessions`)
    b += `<text x="${L + i * bw + bw / 2}" y="${B + 16}" text-anchor="middle">${i * 10}</text>`
    if (n) b += `<text x="${L + i * bw + bw / 2}" y="${B - h - 4}" text-anchor="middle">${n}</text>`
  })
  b += `<text x="${W - 20}" y="${B + 32}" text-anchor="end">first-try %</text>`
  return svg(W, H, b)
}

function armsChart() {
  const list = [...arms.entries()].sort()
  const W = 480, L = 60, rowH = 34, top = 50, H = top + Math.max(1, list.length) * rowH + 30
  const x = (v) => L + ((v + 0.5) / 1) * (W - L - 60) // gain axis −0.5 … +0.5
  let b = `<text class="t" x="16" y="22">Coach prompt versions: mean change in first-try on focus words</text>`
  b += `<line class="g" x1="${x(0)}" x2="${x(0)}" y1="${top - 6}" y2="${H - 24}"/><text x="${x(0)}" y="${H - 8}" text-anchor="middle">0</text>`
  b += `<text x="${x(-0.5)}" y="${H - 8}">−50 pts</text><text x="${x(0.5)}" y="${H - 8}" text-anchor="end">+50 pts</text>`
  if (!list.length) b += `<text x="${L}" y="${top + 16}">No hook outcomes yet: they appear after briefed sessions.</text>`
  list.forEach(([v, a], i) => {
    const g = a.gain / a.n
    const y = top + i * rowH
    const x0 = Math.min(x(0), x(g)), w = Math.abs(x(g) - x(0))
    b += `<text x="${L - 8}" y="${y + 17}" text-anchor="end">${esc(v)}</text>`
    b += `<rect class="${i % 2 ? "s2" : "s1"}" x="${x0}" y="${y + 4}" width="${Math.max(2, w)}" height="${rowH - 12}" rx="4"><title>${esc(v)}: ${(g * 100).toFixed(1)} pts over ${a.n} outcomes</title></rect>`
    b += `<text x="${x(g) + (g >= 0 ? 6 : -6)}" y="${y + 17}" text-anchor="${g >= 0 ? "start" : "end"}">${(g * 100).toFixed(1)} pts (n=${a.n})</text>`
  })
  return svg(W, H, b)
}

// ── Discovered vocabulary (bonus words players built on their own) ──────
const bonusRows = ev("bonus_word")
const bonusWords = new Map() // word → { finds, learners:Set }
for (const { learner, event: e } of bonusRows) {
  const b = bonusWords.get(e.word) ?? { finds: 0, learners: new Set(), length: e.length }
  b.finds++
  b.learners.add(learner)
  bonusWords.set(e.word, b)
}
const known = new Set([...CATALOG.values()].map((w) => w.word.toLowerCase()))
const bonusTop = [...bonusWords.entries()].sort((a, b) => b[1].learners.size - a[1].learners.size || b[1].finds - a[1].finds)
/** Candidates for the word list: found by several players, 4+ letters, not already a game word. */
const bonusCandidates = bonusTop.filter(([w, b]) => b.learners.size >= Math.min(3, Math.max(1, learners.size)) && w.length >= 4 && !known.has(w)).slice(0, 20)

// ── Directions (Word Burst + bonus words) ─────────────────────────────────
const DIRS = ["right", "down", "left", "up", "down-right", "down-left", "up-right", "up-left"]
const kindOf = (d) => (d === "right" || d === "down" ? "normal" : d === "left" || d === "up" ? "reversed" : "diagonal")
const dirCount = Object.fromEntries(DIRS.map((d) => [d, 0]))
const kindByLearner = new Map()
for (const { learner, event: e } of [...resolved.filter((r) => r.event.how === "board" && r.event.direction), ...bonusRows]) {
  if (!e.direction || !(e.direction in dirCount)) continue
  dirCount[e.direction]++
  const k = kindByLearner.get(learner) ?? { normal: 0, reversed: 0, diagonal: 0 }
  k[kindOf(e.direction)]++
  kindByLearner.set(learner, k)
}
const dirTotal = Object.values(dirCount).reduce((a, b) => a + b, 0)
const neverDiagonal = [...kindByLearner.values()].filter((k) => k.normal + k.reversed >= 10 && k.diagonal === 0).length

// ── Voice reliability (engine × browser family; no audio, no transcripts used) ──
const voice = new Map()
for (const { event: e } of ev("spoken")) {
  if (e.engine === "simulated" || e.engine === "sim") continue
  const key = `${e.engine} · ${e.browser ?? "unknown"}`
  const v = voice.get(key) ?? { engine: e.engine, browser: e.browser ?? "unknown", n: 0, ok: 0, silent: 0, tap: 0 }
  v.n++
  if (e.verdict === "correct" || e.verdict === "spelled") v.ok++
  if (!e.heard && e.verdict === "wrong") v.silent++
  if (e.mode === "tap") v.tap++
  voice.set(key, v)
}
const voiceList = [...voice.values()].sort((a, b) => b.n - a.n)

// ── Proposals ────────────────────────────────────────────────────────────
const proposals = []
const changed = Object.entries(cal.words).filter(([id, w]) => Math.abs(w.rating - MODEL_CONTEXT.seedRating(id)) >= 60)
if (changed.length) proposals.push(`Re-seed ${changed.length} word difficulties (|Δ| ≥ 60 Elo), e.g. ${changed.slice(0, 5).map(([id, w]) => `${wordName(id)} ${MODEL_CONTEXT.seedRating(id)}→${w.rating}`).join(", ")}.`)
for (const [fuse, f] of [...byFuse.entries()].sort((a, b) => a[0] - b[0])) {
  if (f.n >= 30 && f.timeouts / f.n > 0.25) proposals.push(`Fuse ${fuse}: ${Math.round((f.timeouts / f.n) * 100)}% of words burn out (n=${f.n}). Consider raising the floor in fuseFor() or the director's easier ladder.`)
}
if (sessionRates.length >= 10) {
  const share = inBand / sessionRates.length
  if (share < 0.4) proposals.push(`Only ${Math.round(share * 100)}% of sessions land in the 75–85% band: review director bounds (cooldown ${DEFAULT_BOUNDS.cooldown}, fuse ${DEFAULT_BOUNDS.fuseDelta.join("…")}).`)
}
const armList = [...arms.entries()]
if (armList.length >= 2) {
  const [best] = armList.sort((a, b) => b[1].gain / b[1].n - a[1].gain / a[1].n)
  if (best[1].n >= 20) proposals.push(`Prompt ${best[0]} leads on hook outcomes (${((best[1].gain / best[1].n) * 100).toFixed(1)} pts, n=${best[1].n}). Promote only if the lead holds with n ≥ 50 per arm.`)
  else proposals.push(`Prompt A/B: not enough outcomes to call a winner (need ≥ 20 per arm; have ${armList.map(([v, a]) => `${v}=${a.n}`).join(", ")}).`)
}
if (bonusCandidates.length)
  proposals.push(`Discovered vocabulary: ${bonusCandidates.length} words players keep building on their own (${bonusCandidates.slice(0, 6).map(([w]) => w.toUpperCase()).join(", ")}…) → candidates in data/words/bonus-candidates.json; promote the useful, child-safe ones with \`npm run words:propose\` (needs the licensed lexicon for definitions).`)
if (neverDiagonal > 0)
  proposals.push(`Directions: ${neverDiagonal} player(s) with ≥ 10 finds have never found a diagonal → enable the coach tip "look diagonally" and let the director seed one diagonal for them.`)
const engineRank = [...voiceList.reduce((m, v) => m.set(v.engine, { n: (m.get(v.engine)?.n ?? 0) + v.n, ok: (m.get(v.engine)?.ok ?? 0) + v.ok }), new Map())].filter(([, x]) => x.n >= 20).sort((a, b) => b[1].ok / b[1].n - a[1].ok / a[1].n)
if (engineRank.length >= 2) proposals.push(`Voice: default engine order by success rate (n ≥ 20 each): ${engineRank.map(([k, x]) => `${k} ${Math.round((x.ok / x.n) * 100)}%`).join(" → ")}.`)
else proposals.push(`Voice reliability: not enough real attempts per engine yet to propose an order (need ≥ 20 for 2+ engines).`)
if (!proposals.length) proposals.push("No changes proposed: not enough evidence yet.")

const tuning = {
  version: 1,
  generatedAt: new Date().toISOString(),
  source: `learning run over ${rows.length} events from ${learners.size} learners`,
  wordDifficulty: Object.fromEntries(Object.entries(cal.words).map(([id, w]) => [id, w.rating])),
  /** First-try rate per word: the art pipeline renders cards for the hardest words first. */
  wordFirstTry: Object.fromEntries(Object.entries(cal.words).map(([id, w]) => [id, Math.round(w.firstTryRate * 100) / 100])),
  bounds: DEFAULT_BOUNDS,
}

// ── Write ────────────────────────────────────────────────────────────────
const chartDir = path.join(ROOT, "reports", `learning-run-${today}`)
mkdirSync(chartDir, { recursive: true })
writeFileSync(path.join(chartDir, "words.svg"), wordChart())
writeFileSync(path.join(chartDir, "confusions.svg"), heatmap())
writeFileSync(path.join(chartDir, "sessions.svg"), distribution())
writeFileSync(path.join(chartDir, "prompts.svg"), armsChart())
writeFileSync(path.join(ROOT, "data/tuning.proposed.json"), JSON.stringify(tuning, null, 2) + "\n")
// A proposal only: words:propose validates them against the lexicon and queues them for the owner.
writeFileSync(
  path.join(ROOT, "data/words/bonus-candidates.json"),
  JSON.stringify({ note: "Bonus words several players built on their own (learning run). A PROPOSAL: run `npm run words:propose` to validate and queue for owner approval.", generatedAt: new Date().toISOString(), words: bonusCandidates.map(([w, b]) => ({ word: w, learners: b.learners.size, finds: b.finds })) }, null, 2) + "\n",
)

const pct = (x) => `${Math.round(x * 100)}%`
const md = [
  `# Learning run — ${today}`,
  "",
  `Input: ${rows.length} events, ${learners.size} learners (ids hashed), ${summaries.length} sessions, from ${files.map((f) => path.relative(ROOT, f)).join(", ")}.`,
  "",
  "## Proposed changes (owner approves before anything ships)",
  "",
  ...proposals.map((p) => `- [ ] ${p}`),
  "",
  "Approve with `npm run learning-run -- --approve` (copies `data/tuning.proposed.json` to `data/tuning.json`, which seeds every learner's word difficulties).",
  "",
  "## Word difficulty",
  "",
  `![First-try success per word](learning-run-${today}/words.svg)`,
  "",
  "| Word | Encounters | First try | Timeouts | Close calls | Seed Elo | Learned Elo |" + (truth.size ? " Truth |" : ""),
  "|---|---|---|---|---|---|---|" + (truth.size ? "---|" : ""),
  ...words.slice(0, 15).map((w) => `| ${wordName(w.id)} | ${w.n} | ${pct(w.ft / w.n)} | ${w.miss} | ${w.close} | ${MODEL_CONTEXT.seedRating(w.id)} | ${cal.words[w.id]?.rating ?? "—"} |` + (truth.size ? ` ${truth.get(w.id) ?? "—"} |` : "")),
  "",
  rho !== null ? `Recalibration vs ground truth (simulated data): Spearman ρ = ${rho.toFixed(2)}, mean absolute error ${Math.round(mae)} Elo over ${truthIds.length} words.` : "No ground truth in this data (real players): recalibration is judged by next-run prediction instead.",
  "",
  "## Sound confusions",
  "",
  `![Sound confusion heatmap](learning-run-${today}/confusions.svg)`,
  "",
  topConf.slice(0, 8).map(([p, c]) => `\`${p}\` ×${c}`).join(" · ") || "No analysable speech attempts yet.",
  "",
  "## Success vs the 75–85 % target",
  "",
  `![First-try success per session](learning-run-${today}/sessions.svg)`,
  "",
  sessionRates.length ? `${inBand} of ${sessionRates.length} sessions (${pct(inBand / sessionRates.length)}) landed in the band; median ${pct(median(sessionRates))}.` : "Not enough sessions yet.",
  "",
  "Timeouts by fuse size: " + ([...byFuse.entries()].sort((a, b) => a[0] - b[0]).map(([f, x]) => `${f} pieces ${pct(x.timeouts / x.n)} (n=${x.n})`).join(", ") || "—"),
  "",
  "## Coach prompt versions",
  "",
  `![Prompt-version outcomes](learning-run-${today}/prompts.svg)`,
  "",
  "| Version | Hook outcomes | Mean first-try after | Sessions | Words per session |",
  "|---|---|---|---|---|",
  ...[...new Set([...arms.keys(), ...armByVersion.keys()])].sort().map((v) => {
    const a = arms.get(v), s = armByVersion.get(v)
    return `| ${v} | ${a?.n ?? 0} | ${a ? pct(a.after / a.n) : "—"} | ${s?.sessions ?? 0} | ${s ? (s.words / s.sessions).toFixed(1) : "—"} |`
  }),
  "",
  "## Speech engines",
  "",
  "| Engine | Attempts | Correct | Close | Wrong (heard) | Nothing heard |",
  "|---|---|---|---|---|---|",
  ...[...engines.entries()].map(([k, x]) => `| ${k} | ${x.n} | ${pct(x.correct / x.n)} | ${pct(x.close / x.n)} | ${pct(x.wrong / x.n)} | ${pct(x.silent / x.n)} |`),
  "",
  "Whisper-vs-Web-Speech agreement needs both engines on the same attempt; the client sends one engine's result per attempt today, so this table compares engines across attempts only.",
  "",
  "## Discovered vocabulary (bonus words)",
  "",
  bonusRows.length
    ? `${bonusRows.length} bonus-word finds, ${bonusWords.size} distinct words. Most-found (players · finds): ${bonusTop.slice(0, 15).map(([w, b]) => `${w} (${b.learners.size} · ${b.finds})`).join(", ")}.`
    : "No bonus words recorded yet.",
  "",
  bonusCandidates.length ? `Word-list candidates (4+ letters, not yet game words): ${bonusCandidates.map(([w]) => w).join(", ")}.` : "No word-list candidates yet.",
  "",
  "## Directions",
  "",
  dirTotal
    ? "| Direction | Finds | Share |\n|---|---|---|\n" + DIRS.map((d) => `| ${d} | ${dirCount[d]} | ${pct(dirCount[d] / dirTotal)} |`).join("\n")
    : "No Word Burst or bonus-word directions recorded yet.",
  "",
  dirTotal ? `Players with ≥ 10 finds and no diagonal yet: ${neverDiagonal}.` : "",
  "",
  "## Voice reliability (engine × browser family)",
  "",
  voiceList.length
    ? "| Engine | Browser | Attempts | Heard right | Nothing heard | Tap share |\n|---|---|---|---|---|---|\n" +
      voiceList.map((v) => `| ${v.engine} | ${v.browser} | ${v.n} | ${pct(v.ok / v.n)} | ${pct(v.silent / v.n)} | ${pct(v.tap / v.n)} |`).join("\n")
    : "No real (non-simulated) speech attempts yet.",
  "",
  "## Sessions",
  "",
  `Median length ${Math.round(median(summaries.map((s) => s.durationMs)) / 1000)} s; ended by ${Object.entries(endCounts).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}; median Courage lost ${median(summaries.map((s) => s.courageLost))}.`,
  "",
].join("\n")
const reportPath = path.join(ROOT, "reports", `learning-run-${today}.md`)
writeFileSync(reportPath, md)
console.log(`Report: ${path.relative(ROOT, reportPath)}\nProposed tuning: data/tuning.proposed.json (${Object.keys(tuning.wordDifficulty).length} words)`)
if (rho !== null) console.log(`Ground-truth check: rho=${rho.toFixed(2)}, MAE=${Math.round(mae)}`)
