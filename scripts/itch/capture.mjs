#!/usr/bin/env node
/**
 * Capture the itch.io page media from a running DEV server (it needs the dev-only `window.__engtBoard` hook to stage
 * moments): desktop + phone screenshots, a short video of a diagonal Word Burst and a bonus word (→ GIF), and raw
 * gameplay clips for the trailer. Audio is muted in the capture browser. Output: distribution/itch/assets/.
 *
 *   node scripts/itch/capture.mjs [http://localhost:3125]
 *
 * Uses Playwright with the system Chromium (dev tool only; not a game dependency).
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { createRequire } from "node:module"

const require = createRequire(path.join(process.env.HOME, "node_modules", "x.js"))
const { chromium } = require("playwright")
const BASE = process.argv[2] ?? "http://localhost:3125"
const OUT = path.resolve(import.meta.dirname, "../../distribution/itch/assets")
const RAW = path.join(OUT, "raw")
mkdirSync(RAW, { recursive: true })

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] })

/** A fresh context (fresh profile → the tutorial shows; we skip it). */
async function open({ width, height, mobile = false, video = false }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    userAgent: mobile ? "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" : undefined,
  })
  const page = await ctx.newPage()
  // Hard drop the same way a player would: Space on desktop, the Hard-drop button on a phone.
  await page.addInitScript(() => {
    window.__capDrop = () => {
      const b = document.querySelector('[aria-label="Hard drop"]')
      if (b) {
        b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
        b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }))
      } else window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }))
    }
  })
  await page.goto(BASE, { waitUntil: "load" })
  await page.waitForTimeout(1500)
  return { ctx, page, rec: video ? await screencast(ctx, page) : null }
}

/** Chrome's own screencast (no extra download): JPEG frames with timestamps → an MP4 via the system ffmpeg. */
async function screencast(ctx, page) {
  const cdp = await ctx.newCDPSession(page)
  const frames = []
  cdp.on("Page.screencastFrame", async (f) => {
    frames.push({ data: Buffer.from(f.data, "base64"), t: f.metadata.timestamp })
    await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined)
  })
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 })
  const marks = {}
  return {
    /** Remember "now" under a name: the GIF / trailer cut points. */
    mark(name) {
      marks[name] = Date.now() / 1000
    },
    async save(name) {
      await cdp.send("Page.stopScreencast").catch(() => undefined)
      const dir = path.join(RAW, name)
      mkdirSync(dir, { recursive: true })
      const list = []
      frames.forEach((f, i) => {
        const file = path.join(dir, `f${String(i).padStart(5, "0")}.jpg`)
        writeFileSync(file, f.data)
        const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - f.t) : 0.04
        list.push(`file '${file}'`, `duration ${dur.toFixed(3)}`)
      })
      writeFileSync(path.join(dir, "list.txt"), list.join("\n") + "\n")
      const mp4 = path.join(RAW, `${name}.mp4`)
      execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "18", mp4])
      execFileSync("rm", ["-rf", dir])
      const t0 = frames[0]?.t ?? 0
      writeFileSync(path.join(RAW, `${name}.marks.json`), JSON.stringify(Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, Math.max(0, +(v - t0).toFixed(2))])), null, 2))
      return mp4
    },
  }
}

async function startGame(page) {
  await page.getByRole("button", { name: /Start Learning/ }).click()
  await page.getByRole("button", { name: /Begin session/ }).click()
  await page.waitForTimeout(1200)
  const skip = page.getByRole("button", { name: /^Skip/ })
  if (await skip.count()) await skip.click()
  await page.waitForTimeout(4800) // 3-2-1-GO and the spell-out
}

const target = (page) => page.evaluate(() => document.querySelector("[data-letter]")?.parentElement?.getAttribute("aria-label") ?? "")

/** Stage a believable board with the target spelled diagonally (up-right) minus its last letter, then drop it. */
async function diagonalBurst(page, { drop = true } = {}) {
  const word = await target(page)
  await page.evaluate(
    ({ word, drop }) => {
      const n = word.length
      const fill = "RNSLTEAOID"
      const rows = {}
      for (let r = 14; r <= 19; r++) rows[r] = Array.from({ length: 10 }, (_, c) => ((r * 7 + c * 3) % 5 === 0 || r < 16 ? "." : fill[(r + c) % fill.length]))
      const c0 = 3
      for (let i = 0; i < n; i++) {
        const r = 19 - i
        for (let rr = r; rr <= 19; rr++) rows[rr][c0 + i] ??= "X"
        rows[r][c0 + i] = i < n - 1 ? word[i] : "."
        for (let rr = r + 1; rr <= 19; rr++) if (rows[rr][c0 + i] === ".") rows[rr][c0 + i] = fill[(rr + i) % fill.length]
      }
      // the last letter's column must be filled up to just below its landing row
      const lastC = c0 + n - 1
      const lastR = 19 - (n - 1)
      for (let rr = lastR + 1; rr <= 19; rr++) if (rows[rr][lastC] === ".") rows[rr][lastC] = "Q"
      for (let rr = 0; rr <= lastR; rr++) if (rows[rr]) rows[rr][lastC] = "."
      const out = Object.fromEntries(Object.entries(rows).map(([r, a]) => [r, a.join("")]))
      window.__engtBoard(out, word[n - 1], lastC)
      if (drop) setTimeout(() => window.__capDrop(), 500)
    },
    { word, drop },
  )
}

/** A bonus word built diagonally on a clean area (not the target). */
async function bonusWord(page, w = "SUN") {
  const word = (await target(page)).toLowerCase()
  const b = word === w.toLowerCase() ? "TIN" : w
  await page.evaluate((b) => {
    // b[0] at (17,0), b[1] at (18,1), the falling b[2] lands at (19,2): column 2 stays empty.
    const rows = { 16: "Q........L", 17: b[0] + "R.....OTE", 18: "E" + b[1] + ".R..SAN", 19: "NT.ODREST" }
    for (const r of [17, 18, 19]) rows[r] = rows[r].padEnd(10, ".").slice(0, 10)
    window.__engtBoard(rows, b[2], 2)
    setTimeout(() => window.__capDrop(), 400)
  }, b)
}

// ── 1. Desktop screenshots + video (1024×768) ─────────────────────────────
{
  const { ctx, page, rec } = await open({ width: 1024, height: 768, video: true })
  await page.screenshot({ path: path.join(OUT, "shot-1-menu-desktop.png") })
  await startGame(page)
  rec.mark("game")
  await diagonalBurst(page)
  rec.mark("diagonal")
  await page.waitForTimeout(820)
  await page.screenshot({ path: path.join(OUT, "shot-2-diagonal-burst-desktop.png") })
  await page.waitForTimeout(3200)
  rec.mark("bonus")
  await bonusWord(page)
  await page.waitForTimeout(700)
  await page.screenshot({ path: path.join(OUT, "shot-3-bonus-word-desktop.png") })
  await page.waitForTimeout(2500)
  rec.mark("diagonal2")
  await diagonalBurst(page)
  await page.waitForTimeout(3000)
  await rec.save("desktop")
  await ctx.close()
}
// ── 2. Phone (375×667 @2x) ───────────────────────────────────────────────
{
  const { ctx, page, rec } = await open({ width: 375, height: 667, mobile: true, video: true })
  await page.screenshot({ path: path.join(OUT, "shot-4-menu-phone.png") })
  await startGame(page)
  rec.mark("diagonal")
  await diagonalBurst(page)
  await page.waitForTimeout(820)
  await page.screenshot({ path: path.join(OUT, "shot-5-diagonal-burst-phone.png") })
  await page.waitForTimeout(2500)
  await rec.save("phone")
  await ctx.close()
}
// ── 3. Progress (desktop) ────────────────────────────────────────────────
{
  const { ctx, page } = await open({ width: 1024, height: 768 })
  await page.goto(`${BASE}/progress`, { waitUntil: "load" })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: path.join(OUT, "shot-6-progress-desktop.png") })
  await ctx.close()
}
await browser.close()
console.log("captured →", path.relative(process.cwd(), OUT))
