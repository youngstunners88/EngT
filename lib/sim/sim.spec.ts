/**
 * `npm run sim` — the proof for the north star: "a returning player should see a different experience because the
 * system has learned from them." Every persona plays N sessions twice: with the Director (Layer 3) and with the old
 * SM-2 picker + neutral knobs (baseline). Writes reports/sim/latest.md and .telemetry/sim.jsonl (learning-run input).
 */
import { afterAll, describe, expect, it } from "vitest"
import { mkdirSync, writeFileSync } from "node:fs"
import { PERSONAS, trueDifficulty } from "./personas"
import { type SimResult, runPersona } from "./run"
import { playerSignals } from "@/lib/learner-model"
import { MODEL_CONTEXT } from "@/lib/word-catalog"
import { recalibrate, spearman } from "@/lib/recalibrate"

const SESSIONS = 8
const results = new Map<string, { on: SimResult; off: SimResult }>()
for (const p of PERSONAS) results.set(p.id, { on: runPersona(p, { director: true, sessions: SESSIONS }), off: runPersona(p, { director: false, sessions: SESSIONS }) })

const rate = (r: SimResult, from = 0) => {
  const ss = r.sessions.slice(from)
  const enc = ss.reduce((a, s) => a + s.encounters, 0)
  return enc ? ss.reduce((a, s) => a + s.firstTry, 0) / enc : 0
}
const pct = (x: number) => `${Math.round(x * 100)}%`
/** Mean frustration risk over every session end (a single end-of-run snapshot is too noisy). */
const frustration = (r: SimResult) => r.sessions.reduce((a, s) => a + s.frustration, 0) / r.sessions.length
const get = (id: string) => results.get(id)!

const ROBUST_SEEDS = 20
/** Means over several seeds for one persona, director on and off. */
function robust(p: (typeof PERSONAS)[number]) {
  const agg = (director: boolean) => {
    const runs = Array.from({ length: ROBUST_SEEDS }, (_, k) => runPersona({ ...p, seed: p.seed + 1000 * (k + 1) }, { director, sessions: SESSIONS }))
    const mean = (f: (r: SimResult) => number) => runs.reduce((a, r) => a + f(r), 0) / runs.length
    return {
      firstTry: mean((r) => rate(r)),
      timeouts: mean((r) => r.sessions.reduce((a, s) => a + s.timeouts, 0)),
      quits: mean((r) => r.sessions.filter((s) => s.rageQuit).length),
      flips: mean((r) => reversals(r)),
      frustration: mean((r) => frustration(r)),
      bonusPer100: mean((r) => (100 * r.sessions.reduce((a, x) => a + x.bonusWords, 0)) / Math.max(1, r.sessions.reduce((a, x) => a + x.pieces, 0))),
    }
  }
  return { on: agg(true), off: agg(false) }
}

/** Flip-flops: three consecutive knob changes that go A → B → A (easier, harder, easier). The oscillation measure. */
const reversals = (r: SimResult) => {
  const dirs = r.sessions.flatMap((s) => s.knobChanges.map((k) => k.dir))
  return dirs.slice(2).filter((d, i) => d === dirs[i] && d !== dirs[i + 1]).length
}

describe("simulated learners", () => {
  it("TH→S speaker: the weakness is detected and drills appear", () => {
    const r = get("th-speaker").on
    expect(r.detectedAt, "detected").not.toBeNull()
    expect(r.detectedAt!).toBeLessThanOrEqual(60)
    expect(r.firstDrillAt, "drilled").not.toBeNull()
    expect(r.sessions.reduce((a, s) => a + s.drills, 0)).toBeGreaterThanOrEqual(3)
    expect(get("th-speaker").off.sessions.reduce((a, s) => a + s.drills, 0)).toBe(0)
  })

  it("slow typer, fast speaker: skill ratings separate", () => {
    const a = get("fast-speaker").on.profile.model!.ability
    expect(a.spoken - a.typed).toBeGreaterThan(60)
  })

  it("average learner: first-try success converges into the flow zone without flip-flopping", () => {
    const r = get("average").on
    // Mean over 6 seeds: since a run only ends when buried (2026-12-21), runs go longer and one seed alone swings
    // ±8 points (0.66–0.81 over 12 seeds, mean 0.74). Same band, less noise.
    const p = PERSONAS.find((x) => x.id === "average")!
    const seeds = [r, ...Array.from({ length: 5 }, (_, k) => runPersona({ ...p, seed: p.seed + 1000 * (k + 1) }, { director: true, sessions: SESSIONS }))]
    const late = seeds.reduce((a, x) => a + rate(x, SESSIONS - 4), 0) / seeds.length
    expect(late).toBeGreaterThanOrEqual(0.7)
    expect(late).toBeLessThanOrEqual(0.9)
    expect(reversals(r)).toBeLessThanOrEqual(3)
  })

  it("quitter: fewer rage quits and lower frustration risk than the baseline", () => {
    const { on, off } = get("quitter")
    const quits = (r: SimResult) => r.sessions.filter((s) => s.rageQuit).length
    expect(quits(on)).toBeLessThan(quits(off))
    expect(frustration(on)).toBeLessThan(frustration(off))
  })

  it("advanced player at easy: the director raises the challenge but keeps success high", () => {
    const r = get("advanced").on
    const t = r.sessions.at(-1)!.tune
    expect(t.fuseDelta < 0 || t.tierShift > 0 || t.snareMult > 1 || t.gravityScale > 1).toBe(true)
    expect(rate(r, SESSIONS - 4)).toBeGreaterThanOrEqual(0.7)
  })

  it("returning players get a measurably different game than the baseline", () => {
    let differs = 0
    for (const { on, off } of results.values()) {
      const t = on.sessions.at(-1)!.tune
      const tuned = t.fuseDelta !== 0 || t.tierShift !== 0 || t.snareMult !== 1 || t.gravityScale !== 1
      const drilled = on.sessions.some((s) => s.drills > 0)
      if (tuned || drilled || Math.abs(rate(on) - rate(off)) > 0.05) differs++
    }
    expect(differs).toBe(PERSONAS.length)
  })

  it("pooled recalibration recovers the hidden word difficulties (outer loop)", () => {
    const rows = [...results.values()].flatMap(({ on, off }) => [on, off].flatMap((r) => r.events.map((event) => ({ learner: `${r.persona.id}-${r.director ? "on" : "off"}`, event }))))
    const cal = recalibrate(rows, MODEL_CONTEXT.seedRating)
    const ids = Object.keys(cal.words)
    expect(ids.length).toBeGreaterThanOrEqual(20)
    const rho = spearman(ids.map((id) => cal.words[id].rating), ids.map(trueDifficulty))
    expect(rho).toBeGreaterThanOrEqual(0.6)
  })
})

afterAll(() => {
  const lines = [
    `# Simulated learners — ${new Date().toISOString().slice(0, 10)}`,
    "",
    `${SESSIONS} sessions per persona, real engine + model; Director (Layer 3) vs the old SM-2 picker with neutral knobs.`,
    "",
    "| Persona | First-try (director) | First-try (baseline) | Last 4 sessions (director) | Timeouts on / off | Rage quits on / off | Drills | Detected at | Final knobs | Mean frustration on / off |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ]
  for (const { on, off } of results.values()) {
    const sum = (r: SimResult, k: "timeouts" | "drills") => r.sessions.reduce((a, s) => a + s[k], 0)
    const t = on.sessions.at(-1)!.tune
    lines.push(
      `| ${on.persona.label} | ${pct(rate(on))} | ${pct(rate(off))} | ${pct(rate(on, SESSIONS - 4))} | ${sum(on, "timeouts")} / ${sum(off, "timeouts")} | ` +
        `${on.sessions.filter((s) => s.rageQuit).length} / ${off.sessions.filter((s) => s.rageQuit).length} | ${sum(on, "drills")} | ` +
        `${on.detectedAt ?? "—"} | fuse ${t.fuseDelta >= 0 ? "+" : ""}${t.fuseDelta}, words ${t.tierShift < 0 ? "easier" : t.tierShift > 0 ? "harder" : "own tier"}, snares ×${t.snareMult}, gravity ×${t.gravityScale}; ${reversals(on)} flip-flops | ` +
        `${pct(frustration(on))} / ${pct(frustration(off))} |`,
    )
  }
  // Robustness: one seed per persona is noisy (small rule changes reshuffle every random draw). The same personas over
  // ROBUST_SEEDS seeds, means only — this is the table to judge a tuning change by.
  lines.push(
    "",
    `**Robustness: mean over ${ROBUST_SEEDS} seeds** (judge tuning changes here; the table above is one seed).`,
    "",
    "| Persona | First-try on / off | Timeouts on / off | Rage quits on / off | Flip-flops (director) | Mean frustration on / off | Bonus words / 100 pieces |",
    "|---|---|---|---|---|---|---|",
  )
  const hunter = { ...PERSONAS.find((p) => p.id === "average")!, id: "average-hunter", label: "average learner + bonus hunter", bonusHunter: true }
  for (const p of [...PERSONAS, hunter]) {
    const r = robust(p)
    lines.push(
      `| ${p.label} | ${pct(r.on.firstTry)} / ${pct(r.off.firstTry)} | ${r.on.timeouts.toFixed(1)} / ${r.off.timeouts.toFixed(1)} | ${r.on.quits.toFixed(1)} / ${r.off.quits.toFixed(1)} | ` +
        `${r.on.flips.toFixed(1)} | ${pct(r.on.frustration)} / ${pct(r.off.frustration)} | ${r.on.bonusPer100.toFixed(1)} |`,
    )
  }
  const rows = [...results.values()].flatMap(({ on, off }) => [on, off].flatMap((r) => r.events.map((event) => ({ learner: `${r.persona.id}-${r.director ? "on" : "off"}`, event }))))
  const cal = recalibrate(rows, MODEL_CONTEXT.seedRating)
  const ids = Object.keys(cal.words)
  lines.push("", `Recalibrated ${ids.length} words; Spearman ρ vs hidden truth = ${spearman(ids.map((id) => cal.words[id].rating), ids.map(trueDifficulty)).toFixed(2)}.`)
  const sample = [...results.values()][0].on.sessions.flatMap((s) => s.knobChanges.map((k) => k.text)).slice(0, 3)
  if (sample.length) lines.push("", "Example director reasons:", ...sample.map((t) => `- ${t}`))
  mkdirSync("reports/sim", { recursive: true })
  writeFileSync("reports/sim/latest.md", lines.join("\n") + "\n")
  mkdirSync(".telemetry", { recursive: true })
  writeFileSync(".telemetry/sim.jsonl", rows.map((r) => JSON.stringify({ ...r, truth: r.event.type === "resolved" ? trueDifficulty(r.event.wordId) : undefined })).join("\n") + "\n")
  console.log(lines.join("\n"))
}, 180_000) // the report runs the ROBUST_SEEDS sweep: far past vitest's 10 s hook default on a busy machine
