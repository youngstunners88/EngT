"use client"

/**
 * Where the cast lives around the board. Presentational: reads the announcer (who is talking, amplitude)
 * and the fx mood cue; changes nothing.
 *
 *   BoardCast  — overlays around the board box (both shells): the Gloom in the pit below the rows (fog and a face
 *                that swells with menace), Snag popping from the right edge, Glint zipping in, Rumble on the
 *                frame, and on phones a small Lumen portrait that pops when she talks.
 *   LumenPanel — Lumen's big portrait for the desktop left column.
 */
import { useEffect, useRef, useState } from "react"
import type { GameState } from "@/types/game"
import type { AnnouncerApi, CastKey } from "@/hooks/use-announcer"
import type { FxState } from "@/hooks/use-game-fx"
import { Glint, Gloom, Lumen, Rumble, Snag } from "./characters"
import { moodFor } from "./rig"

/** Visible while talking or for `hold` ms after a mood cue. */
function usePresence(cast: CastKey, announcer: AnnouncerApi, fx: FxState | undefined, hold = 2200) {
  const [shown, setShown] = useState(false)
  const talking = announcer.speaker === cast
  const mood = fx?.mood?.cast === cast ? fx.mood.key : null
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (talking || mood !== null) {
      setShown(true)
      if (t.current) clearTimeout(t.current)
      t.current = setTimeout(() => setShown(false), hold)
    }
  }, [talking, mood, hold])
  useEffect(() => () => void (t.current && clearTimeout(t.current)), [])
  return shown || talking
}

export function BoardCast({ gameState, announcer, fx, compact = false }: { gameState: GameState; announcer: AnnouncerApi; fx?: FxState; compact?: boolean }) {
  const mood = fx?.mood ?? null
  const snag = usePresence("snare", announcer, fx)
  const glint = usePresence("gem", announcer, fx, 1800)
  const rumble = usePresence("quake", announcer, fx, 1800)
  const lumen = usePresence("light", announcer, fx, 1500)
  const boss = gameState.boss !== null
  const menace = boss ? 1 : gameState.danger ? 0.8 : Math.min(0.6, 0.15 + (1 - gameState.fuse.left / gameState.fuse.total) * 0.5)
  const gloomTalking = announcer.speaker === "stack"
  // It watches the falling piece.
  const p = gameState.currentPiece
  const look = p ? Math.max(-1, Math.min(1, (p.col + (p.size ?? 3) / 2 - 5) / 4)) : 0

  return (
    <div className="absolute inset-0 pointer-events-none overflow-visible z-20">
      {/* The Gloom lives in the pit BELOW the board (never over the rows): fog across the pit, its face peering up.
          It swells with menace (danger, a burning fuse, boss floors) but stays under the floor line. */}
      <div className="board-pit overflow-visible">
        <div className="gloom-pit-fog absolute inset-x-[-8%] inset-y-0" style={{ opacity: 0.45 + menace * 0.55 }} />
        <div
          className="absolute left-1/2 bottom-0 h-full transition-transform duration-700 ease-out"
          style={{ transform: `translateX(-50%) scale(${boss ? 1.12 : 0.88 + menace * 0.16})`, transformOrigin: "50% 100%", aspectRatio: "320 / 112" }}
        >
          <Gloom talking={gloomTalking} level={announcer.level} mood={moodFor("stack", mood)} menace={menace} look={look} className="w-full h-full gloom-drift" />
        </div>
      </div>

      {/* Snag pops out of the right edge */}
      <div className={`absolute right-[-14%] top-[38%] w-[34%] transition-transform duration-300 ${snag ? "translate-x-0 rotate-[-8deg] opacity-100" : "translate-x-[40%] rotate-[20deg] opacity-0"}`}>
        <Snag talking={announcer.speaker === "snare"} level={announcer.level} mood={moodFor("snare", mood)} className="w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]" />
      </div>

      {/* Glint zips across */}
      <div className={`absolute top-[55%] w-[22%] transition-all duration-500 ease-out ${glint ? "left-[64%] opacity-100" : "left-[-30%] opacity-0"}`}>
        <Glint talking={announcer.speaker === "gem"} level={announcer.level} mood={moodFor("gem", mood)} className="w-full drop-shadow-[0_0_14px_rgba(34,211,238,0.9)]" />
      </div>

      {/* Rumble: the frame itself grows a face */}
      <div className={`absolute left-1/2 -translate-x-1/2 top-[-7%] w-[30%] transition-all duration-300 ${rumble ? "opacity-100 scale-100" : "opacity-0 scale-50"}`}>
        <Rumble talking={announcer.speaker === "quake"} level={announcer.level} mood={moodFor("quake", mood)} className="w-full drop-shadow-[0_4px_12px_rgba(251,146,60,0.7)]" />
      </div>

      {/* Phone: Lumen pops in at the top-left when she talks */}
      {compact && (
        <div className={`absolute left-[-4%] top-[-4%] w-[30%] transition-all duration-300 ${lumen ? "opacity-100 scale-100" : "opacity-0 scale-50"}`}>
          <Lumen talking={announcer.speaker === "light"} level={announcer.level} mood={moodFor("light", mood)} glow={gameState.fever ? 1 : 0.3} className="w-full" />
        </div>
      )}
    </div>
  )
}

export function LumenPanel({ gameState, announcer, fx, listening }: { gameState: GameState; announcer: AnnouncerApi; fx?: FxState; listening: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Lumen
        talking={announcer.speaker === "light" || announcer.speaker === "word"}
        level={announcer.level}
        mood={moodFor("light", fx?.mood ?? null)}
        glow={gameState.fever ? 1 : listening ? 0.8 : 0.3}
        className="w-20 h-20 xl:w-24 xl:h-24 shrink-0"
      />
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-[0.25em] text-amber-200/70 font-bold">Lumen · your guide</div>
        <div className="text-sm text-white/80 leading-snug">
          {gameState.boss ? "Speak to wound the Gloom!" : gameState.fever ? "FEVER! Every clear counts double." : listening ? "I'm listening…" : "Words spoken aloud are light."}
        </div>
      </div>
    </div>
  )
}
