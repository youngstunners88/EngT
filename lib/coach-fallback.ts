/**
 * The coach's deterministic briefing: built straight from the learner's data, no AI. The server route uses it when every
 * provider is down; the static (itch) build calls it in the browser. Pure. Still personal — just rule-based.
 */
import type { BriefingRequest } from "./coach-request"

/**
 * Deterministic briefing built straight from the learner's data.
 * Used when the AI layer is unavailable. Still personalized — just rule-based.
 */
export function buildDeterministicBriefing(body: BriefingRequest) {
  const isFirstSession = body.totalSessions === 0
  const hasStruggles = body.strugglingWords.length > 0
  const hasMastery = body.masteredCount > 0

  let message: string
  if (isFirstSession) {
    message =
      "Welcome. The system hasn't seen you play yet, so this first session is calibration — every word you complete or miss teaches it what to show you next."
  } else if (hasStruggles && hasMastery) {
    message =
      `You've completed ${body.totalWordsCompleted} words across ${body.totalSessions} session${body.totalSessions === 1 ? "" : "s"}, ` +
      `with ${body.masteredCount} mastered and a best streak of ${body.bestStreak}. ` +
      `A few words are still tripping you up — today's session will weight them heavier so they actually stick.`
  } else if (hasMastery) {
    message =
      `${body.masteredCount} words mastered and a best streak of ${body.bestStreak}. ` +
      `No clear struggle pattern right now, so the system will mix in fresh words to push your range.`
  } else {
    message =
      `${body.totalSessions} session${body.totalSessions === 1 ? "" : "s"} so far, ${body.totalWordsCompleted} words completed. ` +
      `Keep going — the system needs a few more reps before the picture sharpens.`
  }

  const sound = body.soundPatterns[0]
  if (sound && !isFirstSession) message += ` One habit to watch: ${sound.label} (${sound.recent}). Lumen will slip in a few sound drills for it.`
  if (body.hooksWorked.length > 0) message += ` Your memory tricks for ${body.hooksWorked.slice(0, 2).join(" and ")} worked, so keep using them.`
  const found = (body.bonusWordsFound ?? []).slice(0, 3).map((w) => w.toUpperCase())
  if (found.length > 0 && !isFirstSession) message += ` Last time you found ${listAnd(found)} by yourself. Keep your eyes open: words hide in every direction.`

  let todayFocus: string
  if (sound && body.promptVersion === "v2") {
    todayFocus = `Say three words with that sound right on your first try.`
  } else if (body.dueForReviewCount > 0) {
    todayFocus = `${body.dueForReviewCount} word${body.dueForReviewCount === 1 ? " is" : "s are"} due for review — they'll show up first.`
  } else if (hasStruggles) {
    todayFocus = `Locking in the words you've been missing: ${body.strugglingWords
      .slice(0, 3)
      .map((w) => w.word)
      .join(", ")}.`
  } else {
    todayFocus = "Stretching your range with new words while the system watches for patterns."
  }

  const focusWords = focusList(body).map((w) => ({
    word: w.word,
    definition: w.definition,
    exampleSentence: `Try using "${w.word}" in a sentence today — for example: "${capitalize(w.word)} matters here."`,
    memoryHook: `Miss rate ${Math.round(w.missRate * 100)}% — your brain keeps slipping on this one. Slow down when it falls.`,
  }))

  return { message, todayFocus, focusWords }
}

function focusList(body: BriefingRequest) {
  return body.strugglingWords.slice(0, 4)
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1)
}


function listAnd(xs: string[]): string {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`
}
