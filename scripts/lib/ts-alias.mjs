/**
 * Lets plain Node scripts import the game's pure TypeScript modules (lib/*.ts) exactly as the app does:
 * resolves the "@/..." alias and extensionless imports to .ts, and loads .json as a default export.
 * Node 26 strips TypeScript types itself. Usage: `node --import ./scripts/lib/ts-alias.mjs scripts/x.mjs`.
 */
import { registerHooks } from "node:module"
import { existsSync, readFileSync, statSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"

const ROOT = new URL("../../", import.meta.url).href
const isFile = (p) => existsSync(p) && statSync(p).isFile()

registerHooks({
  resolve(spec, ctx, next) {
    let url = null
    if (spec.startsWith("@/")) url = new URL(spec.slice(2), ROOT)
    else if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith(ROOT)) url = new URL(spec, ctx.parentURL)
    if (url) {
      const p = fileURLToPath(url)
      for (const cand of [p, `${p}.ts`, `${p}/index.ts`]) if (isFile(cand)) return { url: pathToFileURL(cand).href, shortCircuit: true }
    }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith(ROOT) && url.endsWith(".json")) {
      return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true }
    }
    if (url.startsWith(ROOT) && url.endsWith(".ts")) {
      return { format: "module-typescript", source: readFileSync(fileURLToPath(url), "utf8"), shortCircuit: true }
    }
    return next(url, ctx)
  },
})
