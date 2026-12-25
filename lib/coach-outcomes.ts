/**
 * A coach that is measured (E5). Pure. After a briefing names focus words, later play on those words is compared
 * with the learner's first-try rate on them before the briefing. The results (`hook_outcome` events) go back into
 * the next briefing ("hooks that worked for you") and into the offline learning run (which prompt version wins).
 */
import type { BriefingRecord, LearnerEvent } from "@/types/learner"

/** Prompt versions in the A/B test. Promotion of a winner is the owner's decision (see the learning-run report). */
export const PROMPT_ARMS = ["v1", "v2", "v3"] as const
export type PromptArm = (typeof PROMPT_ARMS)[number]

/** Stable per learner and session: the same session always gets the same arm (FNV-1a hash). */
export function assignArm(learnerId: string, sessionIndex: number): PromptArm {
  let h = 0x811c9dc5
  for (const ch of `${learnerId}:${sessionIndex}`) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return PROMPT_ARMS[h % PROMPT_ARMS.length]
}

type Resolved = Extract<LearnerEvent, { type: "resolved" }>
type HookOutcome = Extract<LearnerEvent, { type: "hook_outcome" }>

const rate = (xs: Resolved[]) => (xs.length ? xs.filter((e) => e.firstTry).length / xs.length : null)

/**
 * Outcomes for one briefing. `done` once every focus word has been played after it, or two sessions have ended
 * since (words that never came up are left unmeasured rather than guessed).
 */
export function measureHookOutcomes(rec: BriefingRecord, events: LearnerEvent[], now: number): { outcomes: HookOutcome[]; done: boolean } {
  const resolved = events.filter((e): e is Resolved => e.type === "resolved" && e.how !== "game_over")
  const sessionsAfter = events.filter((e) => e.type === "session_summary" && e.at > rec.at).length
  const outcomes: HookOutcome[] = []
  let measured = 0
  for (const word of rec.focusWords) {
    const mine = resolved.filter((e) => e.word.toLowerCase() === word)
    const after = mine.filter((e) => e.at > rec.at)
    if (after.length === 0) continue
    measured++
    outcomes.push({
      type: "hook_outcome",
      at: now,
      promptVersion: rec.promptVersion,
      word,
      before: rate(mine.filter((e) => e.at <= rec.at)),
      after: rate(after)!,
      samples: after.length,
    })
  }
  const done = rec.focusWords.length === 0 || measured === rec.focusWords.length || sessionsAfter >= 2
  // Only report once, when done, so each briefing contributes one outcome per word.
  return { outcomes: done ? outcomes : [], done }
}

/** "Hooks that worked / didn't for you", for the next briefing prompt. */
export function hookHistory(events: LearnerEvent[]): { worked: string[]; didnt: string[] } {
  const latest = new Map<string, HookOutcome>()
  for (const e of events) if (e.type === "hook_outcome") latest.set(e.word, e)
  const worked: string[] = []
  const didnt: string[] = []
  for (const o of latest.values()) {
    const gain = o.after - (o.before ?? 0.5)
    if (gain > 0.1 || o.after >= 0.8) worked.push(o.word)
    else didnt.push(o.word)
  }
  return { worked, didnt }
}
