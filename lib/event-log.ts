/**
 * The long event log (E1): a rolling window of ~5,000 learner events plus daily aggregates, in IndexedDB.
 * Layer 3 (learner model storage). Only `lib/learner-store.ts` uses this; components never do.
 *
 * The profile in localStorage keeps its own short `recentEvents` (200) for the coach and the menu, so the game
 * still works when IndexedDB is unavailable (private mode, SSR, tests): the log then lives in memory.
 */
import type { LearnerEvent } from "@/types/learner"

export const MAX_LOG_EVENTS = 5000
const DB_NAME = "engt-learner"
const DB_VERSION = 1

/** Per-day counts that survive after the raw events roll off. */
export interface DailyAggregate {
  day: string // YYYY-MM-DD (local)
  shown: number
  resolved: number
  firstTry: number
  missed: number
  spoken: number
  spokenCorrect: number
  typedErrors: number
  sessions: number
  playMs: number
}

export interface EventLog {
  append(events: LearnerEvent[]): Promise<void>
  all(): Promise<LearnerEvent[]>
  daily(): Promise<DailyAggregate[]>
  replace(events: LearnerEvent[]): Promise<void>
  clear(): Promise<void>
}

export function dayOf(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function emptyDay(day: string): DailyAggregate {
  return { day, shown: 0, resolved: 0, firstTry: 0, missed: 0, spoken: 0, spokenCorrect: 0, typedErrors: 0, sessions: 0, playMs: 0 }
}

/** Fold one event into its day's aggregate (pure). */
export function foldDaily(agg: DailyAggregate, e: LearnerEvent): DailyAggregate {
  const a = { ...agg }
  switch (e.type) {
    case "word_shown": a.shown++; break
    case "resolved":
      if (e.how === "timeout" || e.how === "game_over") a.missed++
      else a.resolved++
      if (e.firstTry) a.firstTry++
      break
    case "spoken": a.spoken++; if (e.verdict === "correct") a.spokenCorrect++; break
    case "typed_error": a.typedErrors++; break
    case "session_summary": a.sessions++; a.playMs += e.durationMs; break
  }
  return a
}

/** Memory implementation: tests, SSR and browsers without IndexedDB. */
export class MemoryEventLog implements EventLog {
  private events: LearnerEvent[] = []
  private days = new Map<string, DailyAggregate>()
  async append(events: LearnerEvent[]) {
    for (const e of events) {
      const d = dayOf(e.at)
      this.days.set(d, foldDaily(this.days.get(d) ?? emptyDay(d), e))
    }
    this.events = [...this.events, ...events].slice(-MAX_LOG_EVENTS)
  }
  async all() { return [...this.events] }
  async daily() { return [...this.days.values()].sort((a, b) => a.day.localeCompare(b.day)) }
  async replace(events: LearnerEvent[]) {
    this.events = []
    this.days.clear()
    await this.append([...events].sort((a, b) => a.at - b.at))
  }
  async clear() { this.events = []; this.days.clear() }
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}

class IdbEventLog implements EventLog {
  private db: Promise<IDBDatabase>
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, DB_VERSION)
      open.onupgradeneeded = () => {
        const db = open.result
        if (!db.objectStoreNames.contains("events")) db.createObjectStore("events", { autoIncrement: true })
        if (!db.objectStoreNames.contains("daily")) db.createObjectStore("daily", { keyPath: "day" })
      }
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
  }
  async append(events: LearnerEvent[]) {
    if (events.length === 0) return
    const db = await this.db
    const tx = db.transaction(["events", "daily"], "readwrite")
    const ev = tx.objectStore("events")
    const daily = tx.objectStore("daily")
    for (const e of events) ev.add(e)
    const byDay = new Map<string, LearnerEvent[]>()
    for (const e of events) byDay.set(dayOf(e.at), [...(byDay.get(dayOf(e.at)) ?? []), e])
    for (const [day, list] of byDay) {
      const prev = ((await req(daily.get(day))) as DailyAggregate | undefined) ?? emptyDay(day)
      daily.put(list.reduce(foldDaily, prev))
    }
    // Roll the window: drop the oldest keys past the cap.
    const count = await req(ev.count())
    if (count > MAX_LOG_EVENTS) {
      const keys = (await req(ev.getAllKeys(undefined, count - MAX_LOG_EVENTS))) as IDBValidKey[]
      if (keys.length) ev.delete(IDBKeyRange.upperBound(keys[keys.length - 1]))
    }
    await done(tx)
  }
  async all() {
    const db = await this.db
    return (await req(db.transaction("events").objectStore("events").getAll())) as LearnerEvent[]
  }
  async daily() {
    const db = await this.db
    const rows = (await req(db.transaction("daily").objectStore("daily").getAll())) as DailyAggregate[]
    return rows.sort((a, b) => a.day.localeCompare(b.day))
  }
  async replace(events: LearnerEvent[]) {
    await this.clear()
    await this.append([...events].sort((a, b) => a.at - b.at).slice(-MAX_LOG_EVENTS))
  }
  async clear() {
    const db = await this.db
    const tx = db.transaction(["events", "daily"], "readwrite")
    tx.objectStore("events").clear()
    tx.objectStore("daily").clear()
    await done(tx)
  }
}

/** IndexedDB when it works, memory otherwise. Falls back on the first failure and stays there. */
class SafeEventLog implements EventLog {
  private inner: EventLog
  private mem = new MemoryEventLog()
  constructor() {
    this.inner = typeof indexedDB !== "undefined" ? new IdbEventLog() : this.mem
  }
  private async run<T>(fn: (l: EventLog) => Promise<T>): Promise<T> {
    try {
      return await fn(this.inner)
    } catch (error) {
      if (this.inner !== this.mem) {
        console.warn("[event-log] IndexedDB unavailable, using memory:", (error as Error)?.message)
        this.inner = this.mem
      }
      return fn(this.mem)
    }
  }
  append(e: LearnerEvent[]) { return this.run((l) => l.append(e)) }
  all() { return this.run((l) => l.all()) }
  daily() { return this.run((l) => l.daily()) }
  replace(e: LearnerEvent[]) { return this.run((l) => l.replace(e)) }
  clear() { return this.run((l) => l.clear()) }
}

export function createEventLog(): EventLog {
  return new SafeEventLog()
}
