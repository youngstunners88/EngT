"use client"

import { useCallback, useEffect, useState } from "react"
import { type PlayerSettings, loadSettings, saveSettings } from "@/lib/learner-store"

/**
 * Sound, music and voice preferences, remembered between sessions.
 * Reads synchronously on mount, so use it in screens that appear after a click (the game), not the first page.
 */
export function useSettings() {
  const [settings, setSettings] = useState<PlayerSettings>(loadSettings)
  useEffect(() => saveSettings(settings), [settings])
  const update = useCallback((patch: Partial<PlayerSettings>) => setSettings((s) => ({ ...s, ...patch })), [])
  return { settings, update }
}
