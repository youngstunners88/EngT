import { appendFile, mkdir } from "node:fs/promises"
import { createHash } from "node:crypto"
import path from "node:path"

/**
 * Dev-only telemetry sink for the offline learning run (E7). The owner chose "local only": this route exists only
 * in `next dev`, writes to the git-ignored EngT/.telemetry/ on this computer, and is only ever called by an explicit
 * "Add to the learning run" press on the Progress screen (never in the background; learners may be children).
 *
 * Anonymised: the learner id is hashed, events are reduced to an allowlist of play fields, transcripts are capped
 * at 60 characters and only kept for the target attempt. No audio exists anywhere in this pipeline.
 */
export const runtime = "nodejs"

const MAX_BYTES = 2_000_000
const MAX_EVENTS = 5000
const TYPES = new Set(["session_started", "session_ended", "word_shown", "word_completed", "word_missed", "spoken", "typed_error", "resolved", "session_summary", "drill", "hook_outcome"])
const FIELDS = new Set([
  "type", "at", "difficulty", "promptVersion", "wordsCompleted", "durationMs", "wordId", "word", "timeToCompleteMs", "reason", "verdict",
  "attempts", "engine", "heard", "latencyMs", "loud", "attemptIndex", "hintsBefore", "position", "expected", "got", "how", "firstTry",
  "fuseLeft", "fuseTotal", "danger", "fever", "boss", "ended", "courageLost", "fevers", "avgLatencyMs", "pattern", "target", "foil",
  "before", "after", "samples",
])

function clean(e: unknown): Record<string, unknown> | null {
  if (!e || typeof e !== "object") return null
  const src = e as Record<string, unknown>
  if (typeof src.type !== "string" || !TYPES.has(src.type) || typeof src.at !== "number") return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(src)) {
    if (!FIELDS.has(k)) continue
    if (typeof v === "string") out[k] = v.slice(0, k === "heard" ? 60 : 40)
    else if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v
  }
  return out
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 })
  const len = Number(req.headers.get("content-length") ?? 0)
  if (len > MAX_BYTES) return Response.json({ error: "Too large" }, { status: 413 })
  let body: { learner?: unknown; events?: unknown }
  try {
    const text = await req.text()
    if (text.length > MAX_BYTES) return Response.json({ error: "Too large" }, { status: 413 })
    body = JSON.parse(text)
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 })
  }
  if (typeof body.learner !== "string" || !Array.isArray(body.events)) return Response.json({ error: "Expected { learner, events[] }" }, { status: 400 })
  const learner = createHash("sha256").update(`engt:${body.learner.slice(0, 80)}`).digest("hex").slice(0, 10)
  const events = body.events.slice(-MAX_EVENTS).map(clean).filter((e): e is Record<string, unknown> => e !== null)
  const dir = path.join(process.cwd(), ".telemetry")
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, `learners-${new Date().toISOString().slice(0, 10)}.jsonl`)
  await appendFile(file, events.map((event) => JSON.stringify({ learner, event })).join("\n") + (events.length ? "\n" : ""))
  return Response.json({ ok: true, stored: events.length })
}
