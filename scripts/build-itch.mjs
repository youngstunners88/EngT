#!/usr/bin/env node
/**
 * `npm run build:itch` → out-itch/ (a static HTML5 build that runs with NO server) + dist-itch/engt-itch.zip.
 *
 * Why a staging copy: Next can't statically export route handlers with POST (`app/api/*`), and the normal server build
 * must not change. So the project is copied to .cache/itch-src/ WITHOUT app/api (and without reports, recap renders,
 * telemetry), node_modules is linked, and `next build` runs there with ITCH=1 (output: "export") and
 * NEXT_PUBLIC_STATIC=1 (every client `/api` call takes its local fallback). Chosen over a pageExtensions scheme because
 * it needs no file renames and leaves the dev/server build byte-for-byte alone.
 *
 * Why the post-process: itch serves the game from a sub-folder of its HTML CDN, where root-absolute URLs ("/_next/…",
 * "/icon.svg") 404, and a URL ending in "/" answers 403. So every page gets relative URLs for its depth, the webpack
 * runtime works out its public path from its own <script> URL, and CSS font URLs point at ../media/.
 */
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const STAGE = path.join(ROOT, ".cache", "itch-src")
const OUT = path.join(ROOT, "out-itch")
const DIST = path.join(ROOT, "dist-itch")
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: ROOT, ...opts })

// 0. Content the build ships but git doesn't hold.
if (!existsSync(path.join(ROOT, "public/models/vosk-model-small-en-us-0.15.tar.gz"))) run("node", ["scripts/fetch-speech-model.mjs"])
if (!existsSync(path.join(ROOT, "public/data/bonus-words.txt"))) run("node", ["--no-warnings", "scripts/build-bonus-words.mjs"])

// 1. Staging copy without the server routes.
rmSync(STAGE, { recursive: true, force: true })
mkdirSync(STAGE, { recursive: true })
const exclude = ["node_modules", ".next", ".next-*", ".cache", ".git", "app/api", "reports", "recap", ".telemetry", "out-itch", "dist-itch", "public/recaps", "*.test.ts", "lib/sim", "tsconfig.tsbuildinfo"]
run("rsync", ["-a", ...exclude.flatMap((e) => ["--exclude", e]), `${ROOT}/`, `${STAGE}/`])
symlinkSync(path.join(ROOT, "node_modules"), path.join(STAGE, "node_modules"), "dir")

// 2. Static export.
run("npx", ["next", "build"], { cwd: STAGE, env: { ...process.env, ITCH: "1", NEXT_PUBLIC_STATIC: "1", NEXT_TELEMETRY_DISABLED: "1" } })

// 3. Post-process into out-itch/.
rmSync(OUT, { recursive: true, force: true })
cpSync(path.join(STAGE, "out"), OUT, { recursive: true })
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : [path.join(dir, f)]))
const PUBLIC_ROOTS = ["_next/", "audio/", "art/", "data/", "models/", "icon", "apple-icon", "placeholder"]
let pages = 0
for (const file of walk(OUT)) {
  const rel = path.relative(OUT, file)
  if (file.endsWith(".html")) {
    const depth = rel.split(path.sep).length - 1
    const up = depth === 0 ? "./" : "../".repeat(depth)
    let html = readFileSync(file, "utf8")
    // Attribute values and the inline RSC payload (which escapes quotes as \").
    for (const r of PUBLIC_ROOTS) {
      html = html.replaceAll(`"/${r}`, `"${up}${r}`).replaceAll(`\\"/${r}`, `\\"${up}${r}`).replaceAll(`'/${r}`, `'${up}${r}`)
    }
    writeFileSync(file, html)
    pages++
  } else if (file.endsWith(".css")) {
    // CSS lives in _next/static/css/: fonts are next door in _next/static/media/.
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("url(/_next/static/media/", "url(../media/"))
  } else if (/_next\/static\/chunks\/webpack-[^/]+\.js$/.test(rel.split(path.sep).join("/"))) {
    // Webpack's public path: derive it from this script's own URL (…/<root>/_next/) instead of "/_next/".
    const js = readFileSync(file, "utf8")
    const fixed = js.replace(/\.p="\/_next\/"/, '.p=(function(){try{var s=document.currentScript&&document.currentScript.src||"";var i=s.indexOf("/_next/");if(i>=0)return s.slice(0,i+7)}catch(e){}return"./_next/"})()')
    if (fixed === js) throw new Error(`webpack public path not found in ${rel}: the post-process needs updating for this Next version`)
    writeFileSync(file, fixed)
  }
}
// RSC navigation payloads aren't used (pages link with plain anchors), so drop them: fewer files.
for (const file of walk(OUT)) if (file.endsWith(".txt") && !file.includes(`${path.sep}data${path.sep}`)) rmSync(file)

// 4. Zip + a size / count report against itch's limits (1,000 files, 500 MB extracted, 200 MB per file).
rmSync(DIST, { recursive: true, force: true })
mkdirSync(DIST, { recursive: true })
const zip = path.join(DIST, "engt-itch.zip")
run("zip", ["-q", "-r", "-9", zip, "."], { cwd: OUT })
const files = walk(OUT)
const total = files.reduce((a, f) => a + statSync(f).size, 0)
const biggest = files.map((f) => [path.relative(OUT, f), statSync(f).size]).sort((a, b) => b[1] - a[1]).slice(0, 5)
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`
console.log(`\nitch build: ${pages} pages, ${files.length} files (limit 1,000), ${mb(total)} extracted (limit 500 MB), zip ${mb(statSync(zip).size)}`)
console.log("largest:", biggest.map(([f, s]) => `${f} ${mb(s)}`).join(", "))
if (files.length > 1000 || total > 500e6 || biggest[0][1] > 200e6) throw new Error("Over an itch.io HTML5 limit")
