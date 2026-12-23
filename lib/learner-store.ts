/**
 * Storage abstraction for the learner profile — and the only code in the app that touches localStorage.
 *
 * The whole point of putting this behind an interface is the same point the coach makes:
 * we want to swap the layer below (localStorage now) for a richer one later (Supabase)
 * without touching any of the Layer 2 / Layer 3 code that uses it.
 */

import type { CoachBriefing, LearnerEvent, LearnerProfile, WordStat } from "@/types/learner"

/** The player's saved progress. Never rename: see CLAUDE.md §5. */
const STORAGE_KEY = "english-tetris.learner.v1"
/** Where an unreadable profile is copied before a fresh one replaces it, so progress can still be recovered. */
const BACKUP_KEY = `${STORAGE_KEY}.corrupt-backup`
const SETTINGS_KEY = "english-tetris.settings.v1"
const MAX_EVENTS = 200

export interface LearnerStore {
  load(): Promise<LearnerProfile>
  save(profile: LearnerProfile): Promise<void>
  reset(): Promise<LearnerProfile>
  appendEvent(event: LearnerEvent): Promise<LearnerProfile>
  upsertWordStat(stat: WordStat): Promise<LearnerProfile>
  setBriefing(briefing: CoachBriefing | null): Promise<LearnerProfile>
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
    bestScores: {},
    dayStreak: 0,
    bestDayStreak: 0,
    lastPlayedDay: null,
    totalPlayMs: 0,
  }
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `learner-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback)

/**
 * Bring a stored profile up to the current shape. Every field added since v1 gets a default here, so profiles
 * saved by older versions keep loading (and keep their progress). Throws if it isn't a profile at all.
 */
export function migrateProfile(raw: unknown): LearnerProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("not a learner profile")
  const p = raw as Partial<LearnerProfile> & Record<string, unknown>
  const base = emptyProfile()
  const wordStats = p.wordStats && typeof p.wordStats === "object" ? p.wordStats : {}
  return {
    ...base,
    ...p,
    id: typeof p.id === "string" ? p.id : base.id,
    totalSessions: num(p.totalSessions, 0),
    totalWordsCompleted: num(p.totalWordsCompleted, 0),
    bestStreak: num(p.bestStreak, 0),
    wordStats,
    recentEvents: Array.isArray(p.recentEvents) ? p.recentEvents : [],
    lastBriefing: p.lastBriefing ?? null,
    bestScores: p.bestScores && typeof p.bestScores === "object" ? p.bestScores : {},
    dayStreak: num(p.dayStreak, 0),
    bestDayStreak: num(p.bestDayStreak, num(p.dayStreak, 0)),
    lastPlayedDay: typeof p.lastPlayedDay === "string" ? p.lastPlayedDay : null,
    totalPlayMs: num(p.totalPlayMs, 0),
  }
}

/**
 * localStorage-backed implementation. Synchronous under the hood, but we wrap it
 * in promises so the call sites are already shaped for Supabase.
 */
class LocalLearnerStore implements LearnerStore {
  async load(): Promise<LearnerProfile> {
    if (typeof window === "undefined") return emptyProfile()
    let raw: string | null = null
    try {
      raw = window.localStorage.getItem(STORAGE_KEY)
      if (!raw) {
        const profile = emptyProfile()
        await this.save(profile)
        return profile
      }
      return migrateProfile(JSON.parse(raw))
    } catch (error) {
      console.error("[learner] stored profile unreadable; keeping a backup and starting fresh:", error)
      try {
        if (raw) window.localStorage.setItem(BACKUP_KEY, raw)
      } catch {
        /* storage full or blocked: nothing more we can do */
      }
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
      console.error("[learner] save failed:", error)
    }
  }

  async reset(): Promise<LearnerProfile> {
    const profile = emptyProfile()
    await this.save(profile)
    return profile
  }

  async appendEvent(event: LearnerEvent): Promise<LearnerProfile> {
    const profile = await this.load()
    const next = [...profile.recentEvents, event]
    profile.recentEvents = next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next
    await this.save(profile)
    return profile
  }

  async upsertWordStat(stat: WordStat): Promise<LearnerProfile> {
    const profile = await this.load()
    profile.wordStats[stat.wordId] = stat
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

// ── Player settings (sound, music, voice) ──────────────────────────────────────────────────

export interface PlayerSettings {
  /** Sound effects. */
  sfx: boolean
  music: boolean
  /** The announcer and word pronunciations. */
  voice: boolean
}

export const DEFAULT_SETTINGS: PlayerSettings = { sfx: true, music: true, voice: true }

/** Saved settings, or the defaults. Synchronous: safe for screens that mount after a click, not during hydration. */
export function loadSettings(): PlayerSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const s = JSON.parse(raw) as Partial<PlayerSettings>
    return {
      sfx: typeof s.sfx === "boolean" ? s.sfx : DEFAULT_SETTINGS.sfx,
      music: typeof s.music === "boolean" ? s.music : DEFAULT_SETTINGS.music,
      voice: typeof s.voice === "boolean" ? s.voice : DEFAULT_SETTINGS.voice,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: PlayerSettings): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* private mode or full storage: settings just won't persist */
  }
}
