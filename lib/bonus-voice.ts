/**
 * Recorded clips for the 3–4 letter bonus words (98% of accidental words), so a found word is heard on every device.
 * All clips are laid end to end in `public/audio/bonus-words.bin` (one file: itch.io caps the file count), with
 * [offset, length] per word in the .json; `npm run voice:bonus` builds both. Loaded once, after play starts. Until then,
 * and for longer words, `bonusClip` is null and the caller falls back to an on-device voice.
 */
import { asset } from "./static-build"

let index: Record<string, [number, number]> | null = null
let bytes: ArrayBuffer | null = null
let loading: Promise<void> | null = null
const urls = new Map<string, string>()

async function get(path: string) {
  const r = await fetch(asset(path))
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r
}

export function loadBonusVoice(): Promise<void> {
  loading ??= Promise.all([get("/audio/bonus-words.json").then((r) => r.json()), get("/audio/bonus-words.bin").then((r) => r.arrayBuffer())])
    .then(([i, b]) => {
      index = i
      bytes = b
    })
    .catch(() => {
      loading = null // try again next game
    })
  return loading
}

/** A playable URL for the word, or null when there is no clip. */
export function bonusClip(word: string): string | null {
  const w = word.toLowerCase()
  const known = urls.get(w)
  if (known) return known
  const at = index && Object.hasOwn(index, w) ? index[w] : null
  if (!at || !bytes) return null
  const url = URL.createObjectURL(new Blob([bytes.slice(at[0], at[0] + at[1])], { type: "audio/mpeg" }))
  urls.set(w, url)
  return url
}
