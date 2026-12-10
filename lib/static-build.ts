/**
 * The static (itch.io) build has no server: no `/api/*` routes. Every client call to `/api/…` checks this first and
 * uses its local fallback instead. Set by `npm run build:itch` (NEXT_PUBLIC_STATIC=1).
 */
export const IS_STATIC = process.env.NEXT_PUBLIC_STATIC === "1"

/**
 * Base path the game is served under. itch serves the game from a nested sub-path, so the static build uses
 * *relative* asset URLs: every `public/` URL in client code goes through `asset()` instead of a root-absolute string.
 * On the normal server build it returns the path unchanged.
 */
export function asset(path: string): string {
  const p = path.startsWith("/") ? path.slice(1) : path
  if (!IS_STATIC) return `/${p}`
  if (typeof window === "undefined") return `./${p}`
  return new URL(p, assetBase()).href
}

/**
 * Link to another page of the game. In the static build pages are folders with an index.html, and itch answers 403 for
 * a URL ending in "/", so links name the file explicitly and are relative to the current page.
 */
export function pageHref(page: "" | "progress", from: "" | "progress" = ""): string {
  if (!IS_STATIC) return page ? `/${page}` : "/"
  const up = from ? "../" : "./"
  return page ? `${up}${page}/index.html` : `${up}index.html`
}

let base: string | null = null
/** The folder that holds index.html (the export's root), worked out once from this script's own URL. */
function assetBase(): string {
  if (base) return base
  // Next's runtime chunks live under <root>/_next/…; anything before that is the export root.
  const src = (document.currentScript as HTMLScriptElement | null)?.src || Array.from(document.scripts).map((s) => s.src).find((s) => s.includes("/_next/"))
  if (src && src.includes("/_next/")) base = src.slice(0, src.indexOf("/_next/") + 1)
  else base = new URL(".", window.location.href).href
  return base
}
