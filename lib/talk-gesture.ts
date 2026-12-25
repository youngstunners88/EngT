/**
 * "Say it!" press handling, as a pure state machine (tested in talk-gesture.test.ts).
 *
 * Root cause of "the mic never works" (2026-12-09, see the build log): the button was hold-only, and opening the mic is
 * async. A quick click released before `getUserMedia` resolved, the release was dropped, and on the first press the
 * permission prompt swallowed the release entirely. This machine fixes both:
 *   - a press shorter than TAP_MS is a **tap**: keep listening until a second tap, end of speech, or the time cap;
 *   - a longer press is **hold-to-talk**: stop on release;
 *   - a release that arrives while the mic is still opening is **remembered**, never dropped;
 *   - if the browser had to ask for permission during the press, the press always counts as a tap (the prompt ate it).
 */

export const TAP_MS = 250
/** A press while the mic has been "opening" this long (an ignored permission prompt) starts a fresh attempt. */
export const OPEN_STALE_MS = 6000

export type TalkPhase = "idle" | "opening" | "listening" | "checking"
export type TalkMode = "tap" | "hold" | null

export interface TalkState {
  phase: TalkPhase
  mode: TalkMode
  /** The finger / key is still down. */
  pressed: boolean
  pressAt: number
  /** A hold was released while the mic was still opening: stop as soon as it opens. */
  stopWanted: boolean
  /** Permission was already granted when the press began (no prompt in the way). */
  grantedAtPress: boolean
}

export type TalkEvent =
  | { type: "press"; now: number; granted: boolean }
  | { type: "release"; now: number }
  | { type: "opened" }
  | { type: "open-failed" }
  | { type: "end" } // end of speech, time cap, or a second tap → stop listening
  | { type: "done" } // the check finished

/** What the hook must do after a transition. */
export type TalkEffect = "open" | "stop" | null

export const initialTalk: TalkState = { phase: "idle", mode: null, pressed: false, pressAt: 0, stopWanted: false, grantedAtPress: false }

export function talkReduce(s: TalkState, e: TalkEvent): { state: TalkState; effect: TalkEffect } {
  switch (e.type) {
    case "press": {
      // A second tap while tap-listening ends it.
      if (s.phase === "listening" && s.mode === "tap") return { state: { ...s, phase: "checking", pressed: true }, effect: "stop" }
      const stale = s.phase === "opening" && e.now - s.pressAt >= OPEN_STALE_MS
      if (s.phase !== "idle" && !stale) return { state: s, effect: null }
      return {
        state: { phase: "opening", mode: null, pressed: true, pressAt: e.now, stopWanted: false, grantedAtPress: e.granted },
        effect: "open",
      }
    }
    case "release": {
      if (!s.pressed) return { state: s, effect: null }
      const held = e.now - s.pressAt
      const isTap = held < TAP_MS || !s.grantedAtPress
      const released = { ...s, pressed: false }
      if (s.phase === "checking") return { state: released, effect: null } // the release of a second tap
      if (isTap) return { state: { ...released, mode: s.mode ?? "tap" }, effect: null }
      if (s.phase === "opening") return { state: { ...released, mode: "hold", stopWanted: true }, effect: null }
      if (s.phase === "listening") return { state: { ...released, mode: "hold", phase: "checking" }, effect: "stop" }
      return { state: released, effect: null }
    }
    case "opened": {
      if (s.phase !== "opening") return { state: s, effect: null }
      if (s.stopWanted) return { state: { ...s, phase: "checking", stopWanted: false }, effect: "stop" }
      return { state: { ...s, phase: "listening" }, effect: null }
    }
    case "open-failed":
      return { state: initialTalk, effect: null }
    case "end":
      if (s.phase !== "listening") return { state: s, effect: null }
      return { state: { ...s, phase: "checking" }, effect: "stop" }
    case "done":
      // A release still to come (second tap, or a hold that hit the time cap) finds pressed=false and is ignored.
      return { state: initialTalk, effect: null }
  }
}

/**
 * End-of-speech detection from the mic level (0..1, the analyser RMS × 5). Speech starts when the level passes
 * `speak`; it has ended once it stays under `quiet` for `quietMs` after some speech. Pure: feed it (level, now).
 */
export function createSilenceGate(opts: { speak?: number; quiet?: number; quietMs?: number; minSpeechMs?: number } = {}) {
  const speak = opts.speak ?? 0.12
  const quiet = opts.quiet ?? 0.07
  const quietMs = opts.quietMs ?? 700
  const minSpeechMs = opts.minSpeechMs ?? 120
  let speechStart = 0
  let heardSpeech = false
  let quietSince = 0
  return {
    feed(level: number, now: number): "waiting" | "speaking" | "ended" {
      if (level >= speak) {
        if (!speechStart) speechStart = now
        if (now - speechStart >= minSpeechMs) heardSpeech = true
        quietSince = 0
        return "speaking"
      }
      if (!heardSpeech) {
        if (level < quiet) speechStart = 0
        return "waiting"
      }
      if (level < quiet) {
        if (!quietSince) quietSince = now
        if (now - quietSince >= quietMs) return "ended"
      } else quietSince = 0
      return "speaking"
    },
    get heardSpeech() {
      return heardSpeech
    },
  }
}

/** Browser family for voice-reliability stats (no version, no fingerprint). */
export function browserFamily(ua: string): string {
  if (/Edg\//.test(ua)) return "edge"
  if (/Firefox\//.test(ua)) return "firefox"
  if (/Claude\//.test(ua) || /Electron\//.test(ua)) return "app-webview"
  if (/Chrome\//.test(ua) || /CriOS\//.test(ua)) return /Mobile|Android/.test(ua) ? "chrome-mobile" : "chrome"
  if (/Safari\//.test(ua)) return /iPhone|iPad|Mobile/.test(ua) ? "safari-ios" : "safari"
  return "other"
}

export type MicPermission = "unknown" | "granted" | "denied" | "nodevice" | "busy" | "unsupported"

/** Map a getUserMedia failure to what we tell the player. */
export function micErrorToPermission(name: string | undefined): MicPermission {
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "denied"
    case "NotFoundError":
    case "OverconstrainedError":
    case "DevicesNotFoundError":
      return "nodevice"
    case "NotReadableError":
    case "AbortError":
    case "TrackStartError":
      return "busy"
    default:
      return "denied"
  }
}

/** The one line the player sees about the mic, by state. `framed` = running inside another site's frame (itch). */
export function micAdvice(p: MicPermission, ua: string, framed: boolean): string | null {
  switch (p) {
    case "denied":
      if (framed) return "The microphone is blocked here. Open the game in its own window to use your voice, or type the word."
      if (/Firefox\//.test(ua)) return "Mic blocked: click the mic icon in the address bar → Allow. Or type the word."
      if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return "Mic blocked: Safari → Settings for this website → Microphone → Allow. Or type the word."
      return "Mic blocked: click the 🔒 in the address bar → Microphone → Allow, then reload. Or type the word."
    case "nodevice":
      return "No microphone found. Plug one in, or type the word."
    case "busy":
      return "Another app is using the microphone. Close it, or type the word."
    case "unsupported":
      return "Voice isn't available in this browser. Type the word instead."
    default:
      return null
  }
}
