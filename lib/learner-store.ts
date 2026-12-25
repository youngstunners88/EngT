/**
 * Storage abstraction for the learner profile.
 *
 * The whole point of putting this behind an interface is the same point the coach makes:
 * we want to swap the layer below (localStorage now) for a richer one later (Supabase)
 * without touching any of the Layer 2 / Layer 3 code that uses it.
 */

import type { BriefingRecord, CoachBriefing, LearnerEvent, LearnerProfile, WordStat } from "@/types/learner"
import { type DailyAggregate, type EventLog, createEventLog } from "./event-log"
import { type LearnerModel, emptyModel, updateModel } from "./learner-model"
import { MODEL_CONTEXT } from "./word-catalog"

const STORAGE_KEY = "english-tetris.learner.v1"
const MAX_EVENTS = 200
export const PROFILE_VERSION = 3

/**
 * Seed a v3 model from v1/v2 progress: per-word stats become Elo evidence (completes vs misses), so a returning
 * player's ability and word difficulties start from what they already did, not from zero.
 */
export function seedModelFromStats(p: LearnerProfile): LearnerModel {
  // 1. Per-word stats become Elo evidence. Synthetic, so the recent-success windows are cleared afterwards.
  let m = emptyModel()
  for (const stat of Object.values(p.wordStats)) {
    const n = Math.min(stat.completes + stat.misses, 12)
    if (n === 0) continue
    const hits = Math.round((stat.completes / Math.max(1, stat.completes + stat.misses)) * n)
    for (let i = 0; i < n; i++) {
      m = updateModel(
        m,
        {
          type: "resolved", at: stat.lastSeenAt, wordId: stat.wordId, word: stat.word,
          how: i < hits ? "typed" : "timeout", firstTry: i < hits, latencyMs: stat.avgCompleteMs || 8000,
          fuseLeft: 0, fuseTotal: 0, danger: false, fever: false, boss: false,
        },
        MODEL_CONTEXT,
      )
    }
  }
  m = { ...m, firstTry: [], latencies: [], surgesInRow: 0, eventsSeen: 0 }
  // 2. Real recorded events on top (speech habits, typing errors, and any v3 outcomes keep their windows).
  return p.recentEvents.reduce((acc, e) => updateModel(acc, e, MODEL_CONTEXT), m)
}

/**
 * Bring any saved profile up to the current shape without losing progress.
 * v1 → v2: `spokenCorrect` on every word stat, `flags`, `version`.
 * v2 → v3: `model` (seeded from stats + events), `briefings`. Key, word ids and WordStat fields unchanged.
 */
export function migrateProfile(raw: Partial<LearnerProfile> & Record<string, unknown>): LearnerProfile {
  const p = raw as LearnerProfile
  if (!p.wordStats) p.wordStats = {}
  if (!p.recentEvents) p.recentEvents = []
  if (p.lastBriefing === undefined) p.lastBriefing = null
  if (!p.flags) p.flags = {}
  for (const stat of Object.values(p.wordStats)) if (typeof stat.spokenCorrect !== "number") stat.spokenCorrect = 0
  if (!p.briefings) p.briefings = []
  if (!p.model || p.model.version !== 3) p.model = seedModelFromStats(p)
  p.version = PROFILE_VERSION
  return p
}

/** What "Download my data" contains. No audio, no names: the profile and the event log. */
export interface LearnerExport {
  kind: "engt-learner-export"
  exportedAt: number
  profile: LearnerProfile
  events: LearnerEvent[]
  daily: DailyAggregate[]
}

export interface LearnerStore {
  load(): Promise<LearnerProfile>
  save(profile: LearnerProfile): Promise<void>
  reset(): Promise<LearnerProfile>
  appendEvent(event: LearnerEvent): Promise<LearnerProfile>
  /** The long log (IndexedDB, ~5,000 events) and its daily aggregates. */
  allEvents(): Promise<LearnerEvent[]>
  daily(): Promise<DailyAggregate[]>
  exportData(): Promise<LearnerExport>
  importData(data: LearnerExport): Promise<LearnerProfile>
  recordBriefing(rec: BriefingRecord): Promise<LearnerProfile>
  markBriefingMeasured(at: number): Promise<LearnerProfile>
  setCustomWords(words: NonNullable<LearnerProfile["customWords"]>): Promise<LearnerProfile>
  upsertWordStat(stat: WordStat): Promise<LearnerProfile>
  setBriefing(briefing: CoachBriefing | null): Promise<LearnerProfile>
  setFlag(flag: keyof LearnerProfile["flags"], value: boolean): Promise<LearnerProfile>
}

function emptyProfile(): LearnerProfile {
  const now = Date.now()
  return {
    id: cryptoRandomId(),
    createdAt: now,
    updatedAt: now,
    totalSessions: 0,
    totalWordsCompleted: 0,
    bestStreak: 0,
    wordStats: {},
    recentEvents: [],
    lastBriefing: null,
    version: PROFILE_VERSION,
    flags: {},
    model: emptyModel(),
    briefings: [],
  }
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `learner-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
}

/**
 * localStorage-backed implementation. Synchronous under the hood, but we wrap it
 * in promises so the call sites are already shaped for Supabase.
 */
class LocalLearnerStore implements LearnerStore {
  private log: EventLog = createEventLog()

  async load(): Promise<LearnerProfile> {
    if (typeof window === "undefined") return emptyProfile()
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        const profile = emptyProfile()
        await this.save(profile)
        return profile
      }
      return migrateProfile(JSON.parse(raw))
    } catch (error) {
      console.error("[v0] LearnerStore load failed, resetting:", error)
      const profile = emptyProfile()
      await this.save(profile)
      return profile
    }
  }

  async save(profile: LearnerProfile): Promise<void> {
    if (typeof window === "undefined") return
    profile.updatedAt = Date.now()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
    } catch (error) {
      console.error("[v0] LearnerStore save failed:", error)
    }
  }

  async reset(): Promise<LearnerProfile> {
    const profile = emptyProfile()
    await this.log.clear()
    await this.save(profile)
    return profile
  }

  async appendEvent(event: LearnerEvent): Promise<LearnerProfile> {
    const profile = await this.load()
    const next = [...profile.recentEvents, event]
    profile.recentEvents = next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next
    profile.model = updateModel(profile.model ?? emptyModel(), event, MODEL_CONTEXT)
    await this.save(profile)
    await this.log.append([event])
    return profile
  }

  /** A migrated (v1/v2) player's log starts empty: backfill it once from the profile's recent events. */
  private async backfill() {
    const events = await this.log.all()
    if (events.length > 0) return events
    const profile = await this.load()
    if (profile.recentEvents.length) await this.log.append(profile.recentEvents)
    return this.log.all()
  }
  allEvents() { return this.backfill() }
  async daily() {
    await this.backfill()
    return this.log.daily()
  }

  async exportData(): Promise<LearnerExport> {
    return { kind: "engt-learner-export", exportedAt: Date.now(), profile: await this.load(), events: await this.log.all(), daily: await this.log.daily() }
  }

  /** Replace this device's data with an export (after the UI confirmed). The model is rebuilt from the events. */
  async importData(data: LearnerExport): Promise<LearnerProfile> {
    if (data?.kind !== "engt-learner-export" || !data.profile) throw new Error("Not an EngT export file")
    const profile = migrateProfile({ ...data.profile, model: undefined })
    const events = Array.isArray(data.events) ? data.events.filter((e) => e && typeof e.type === "string" && typeof e.at === "number") : []
    if (events.length > profile.recentEvents.length) profile.model = seedModelFromStats({ ...profile, recentEvents: events })
    await this.log.replace(events)
    await this.save(profile)
    return profile
  }

  async recordBriefing(rec: BriefingRecord): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.briefings = [...(profile.briefings ?? []), rec].slice(-10)
    await this.save(profile)
    return profile
  }

  async setCustomWords(words: NonNullable<LearnerProfile["customWords"]>): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.customWords = words.slice(0, 60)
    await this.save(profile)
    return profile
  }

  async markBriefingMeasured(at: number): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.briefings = (profile.briefings ?? []).map((b) => (b.at === at ? { ...b, measured: true } : b))
    await this.save(profile)
    return profile
  }

  async upsertWordStat(stat: WordStat): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.wordStats[stat.wordId] = stat
    await this.save(profile)
    return profile
  }

  async setFlag(flag: keyof LearnerProfile["flags"], value: boolean): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.flags = { ...profile.flags, [flag]: value }
    await this.save(profile)
    return profile
  }

  async setBriefing(briefing: CoachBriefing | null): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.lastBriefing = briefing
    await this.save(profile)
    return profile
  }
}

/**
 * Supabase-ready stub. Swap this in once Supabase is connected:
 *
 *   1. Replace the localStorage calls with `supabase.from('learner_profiles')...`
 *   2. Authenticate the user in `app/layout.tsx` and pass `userId` into the store.
 *   3. Mirror this exact `LearnerStore` interface — no other code needs to change.
 *
 * The interface IS the contract. That is the Layer 2 abstraction at work.
 */
export function createLearnerStore(): LearnerStore {
  return new LocalLearnerStore()
}
