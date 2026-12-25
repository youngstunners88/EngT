"use client"

/**
 * One transparent WebGL canvas (Pixi 8) over the whole arena, for what the DOM can't do cheaply:
 * pooled particle bursts from cleared cells, shockwave rings, Fever embers, and the letters of a won word
 * flying in an arc into the Word Book. Pixi is loaded lazily; if WebGL fails the game simply has no canvas FX.
 *
 * Positions come from the DOM (the board grid and `[data-wordbook]` / `[data-banner]` rects), so the DOM stays
 * the source of truth for layout. The ticker pauses when the game is paused or the tab is hidden.
 * Reduced motion: particles ×0.2, no rings.
 */
import { useEffect, useRef } from "react"
import type { FxState, FxTone } from "@/hooks/use-game-fx"
import { prefersReducedMotion } from "@/hooks/use-reduced-motion"

const TONE_HEX: Record<FxTone, number[]> = {
  gold: [0xfde047, 0xf59e0b, 0xfffbeb],
  red: [0xf43f5e, 0xb91c1c, 0xfda4af],
  white: [0xffffff, 0xfef3c7, 0xbae6fd],
  cyan: [0x22d3ee, 0x67e8f9, 0xecfeff],
  violet: [0xa78bfa, 0xe879f9, 0xf5d0fe],
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
}

type PixiModule = typeof import("pixi.js")

export function FxCanvas({
  fx,
  paused,
  fever,
  boardSelector = ".board-grid",
  mastered = null,
}: {
  fx: FxState
  paused: boolean
  fever: boolean
  boardSelector?: string
  /** A word the learner just came to own (mastery ≥ 4): gold particles gather into it, then scatter. */
  mastered?: { key: number; word: string } | null
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<{
    burst: (x: number, y: number, n: number, tone: FxTone, speed: number) => void
    ring: (x: number, y: number, tone: FxTone, power: number) => void
    fly: (word: string, from: DOMRect, to: DOMRect, tone: FxTone) => void
    setPaused: (p: boolean) => void
    setFever: (f: boolean) => void
    form: (word: string, cx: number, cy: number) => void
  } | null>(null)

  // Boot Pixi once.
  useEffect(() => {
    let destroyed = false
    let cleanup = () => {}
    const host = hostRef.current
    if (!host) return
    const reduced = prefersReducedMotion()
    const phone = window.innerWidth < 640
    const CAP = Math.round((phone ? 1500 : 3000) * (reduced ? 0.2 : 1))

    import("pixi.js")
      .then(async (PIXI: PixiModule) => {
        if (destroyed) return
        const app = new PIXI.Application()
        await app.init({ backgroundAlpha: 0, resizeTo: window, antialias: false, resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true })
        if (destroyed) {
          app.destroy(true)
          return
        }
        app.canvas.style.position = "absolute"
        app.canvas.style.inset = "0"
        app.canvas.style.pointerEvents = "none"
        host.appendChild(app.canvas)

        const dot = new PIXI.Graphics().circle(0, 0, 8).fill(0xffffff)
        const tex = app.renderer.generateTexture(dot)
        const layer = new PIXI.Container()
        const rings = new PIXI.Container()
        const letters = new PIXI.Container()
        app.stage.addChild(rings, layer, letters)

        // Particle pool.
        const pool: { sprite: InstanceType<PixiModule["Sprite"]>; p: Particle; alive: boolean }[] = []
        for (let i = 0; i < CAP; i++) {
          const sprite = new PIXI.Sprite(tex)
          sprite.anchor.set(0.5)
          sprite.visible = false
          sprite.blendMode = "add"
          layer.addChild(sprite)
          pool.push({ sprite, p: { x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1 }, alive: false })
        }
        let cursor = 0
        const spawn = (x: number, y: number, vx: number, vy: number, life: number, size: number, color: number) => {
          for (let k = 0; k < pool.length; k++) {
            const slot = pool[(cursor + k) % pool.length]
            if (slot.alive) continue
            cursor = (cursor + k + 1) % pool.length
            slot.alive = true
            Object.assign(slot.p, { x, y, vx, vy, life, max: life, size })
            slot.sprite.tint = color
            slot.sprite.visible = true
            return
          }
        }

        const ringList: { g: InstanceType<PixiModule["Graphics"]>; x: number; y: number; t: number; max: number; color: number; power: number }[] = []
        const flyList: { t: InstanceType<PixiModule["Text"]>; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; age: number; delay: number; dur: number }[] = []
        let feverOn = false
        // Mastery celebration (technique ported from the hub's threejs/gold-particles sketch, in Pixi): particles fly in
        // from random points, settle on the pixels of the word, twinkle, then burst out as normal particles.
        const formList: { sprite: InstanceType<PixiModule["Sprite"]>; sx: number; sy: number; tx: number; ty: number; age: number; delay: number }[] = []
        const formLayer = new PIXI.Container()
        app.stage.addChild(formLayer)

        app.ticker.add((ticker) => {
          const dt = Math.min(ticker.deltaMS, 50) / 1000
          for (let i = formList.length - 1; i >= 0; i--) {
            const f = formList[i]
            f.age += dt
            const t = Math.max(0, f.age - f.delay)
            const IN = reduced ? 0.01 : 0.9
            const HOLD = 0.8
            if (t <= IN) {
              const e = 1 - Math.pow(1 - t / IN, 3)
              f.sprite.position.set(f.sx + (f.tx - f.sx) * e, f.sy + (f.ty - f.sy) * e)
              f.sprite.alpha = 0.3 + 0.7 * e
            } else if (t <= IN + HOLD) {
              f.sprite.alpha = 0.75 + 0.25 * Math.sin((f.age + i) * 18)
            } else {
              if (!reduced) spawn(f.tx, f.ty, (Math.random() - 0.5) * 260, -120 - Math.random() * 220, 0.7, 3, 0xfde68a)
              f.sprite.destroy()
              formList.splice(i, 1)
            }
          }
          for (const slot of pool) {
            if (!slot.alive) continue
            const p = slot.p
            p.life -= dt
            if (p.life <= 0) {
              slot.alive = false
              slot.sprite.visible = false
              continue
            }
            p.vy += 900 * dt
            p.vx *= 0.985
            p.x += p.vx * dt
            p.y += p.vy * dt
            const k = p.life / p.max
            slot.sprite.position.set(p.x, p.y)
            slot.sprite.alpha = k
            slot.sprite.scale.set((p.size * (0.4 + k * 0.6)) / 8)
          }
          for (let i = ringList.length - 1; i >= 0; i--) {
            const r = ringList[i]
            r.t += dt
            const k = r.t / r.max
            if (k >= 1) {
              r.g.destroy()
              ringList.splice(i, 1)
              continue
            }
            r.g.clear().circle(r.x, r.y, 20 + k * 320 * r.power).stroke({ width: 10 * (1 - k) + 1, color: r.color, alpha: 1 - k })
          }
          for (let i = flyList.length - 1; i >= 0; i--) {
            const f = flyList[i]
            f.age += dt
            const raw = (f.age - f.delay) / f.dur
            if (raw < 0) continue
            const t = Math.min(1, raw)
            const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
            const x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * f.cx + e * e * f.x1
            const y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * f.cy + e * e * f.y1
            f.t.visible = true
            f.t.position.set(x, y)
            f.t.scale.set(1.4 - e * 0.9)
            f.t.rotation = (1 - e) * 0.6
            if (Math.random() < 0.6) spawn(x, y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 0.35, 3, 0xfde047)
            if (t >= 1) {
              f.t.destroy()
              flyList.splice(i, 1)
            }
          }
          if (feverOn && Math.random() < 0.7) {
            const board = document.querySelector(boardSelector)?.getBoundingClientRect()
            if (board) spawn(board.left + Math.random() * board.width, board.bottom, (Math.random() - 0.5) * 40, -300 - Math.random() * 300, 1.2, 4, [0xe879f9, 0xfde047, 0xa78bfa][Math.floor(Math.random() * 3)])
          }
        })

        apiRef.current = {
          burst: (x, y, n, tone, speed) => {
            const cols = TONE_HEX[tone]
            const count = Math.max(1, Math.round(n * (reduced ? 0.2 : 1)))
            for (let i = 0; i < count; i++) {
              const a = Math.random() * Math.PI * 2
              const v = (120 + Math.random() * 420) * speed
              spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - 260 * speed, 0.5 + Math.random() * 0.7, 2 + Math.random() * 5, cols[i % cols.length])
            }
          },
          ring: (x, y, tone, power) => {
            if (reduced) return
            const g = new PIXI.Graphics()
            rings.addChild(g)
            ringList.push({ g, x, y, t: 0, max: 0.55, color: TONE_HEX[tone][0], power })
          },
          fly: (word, from, to, tone) => {
            const chars = word.toUpperCase().split("")
            chars.forEach((ch, i) => {
              const t = new PIXI.Text({ text: ch, style: { fontFamily: "system-ui, sans-serif", fontWeight: "900", fontSize: 34, fill: TONE_HEX[tone][0], stroke: { color: 0x000000, width: 4 } } })
              t.anchor.set(0.5)
              t.visible = false
              letters.addChild(t)
              const x0 = from.left + ((i + 0.5) / chars.length) * from.width
              const y0 = from.top + from.height / 2
              const x1 = to.left + to.width / 2
              const y1 = to.top + Math.min(24, to.height / 2)
              flyList.push({ t, x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: Math.min(y0, y1) - 160, age: 0, delay: i * 0.06, dur: reduced ? 0.3 : 0.85 })
            })
          },
          form: (word, cx, cy) => {
            const c = document.createElement("canvas")
            const fontPx = 64
            const ctx = c.getContext("2d")
            if (!ctx) return
            ctx.font = `900 ${fontPx}px system-ui, sans-serif`
            const w = Math.ceil(ctx.measureText(word.toUpperCase()).width) + 8
            c.width = w
            c.height = fontPx + 16
            ctx.font = `900 ${fontPx}px system-ui, sans-serif`
            ctx.fillStyle = "#fff"
            ctx.textBaseline = "middle"
            ctx.fillText(word.toUpperCase(), 4, c.height / 2)
            const data = ctx.getImageData(0, 0, c.width, c.height).data
            const scale = Math.min(1, (window.innerWidth * 0.8) / c.width)
            const step = phone ? 5 : 4
            const pts: [number, number][] = []
            for (let y = 0; y < c.height; y += step) for (let x = 0; x < c.width; x += step) if (data[(y * c.width + x) * 4 + 3] > 128) pts.push([x, y])
            const max = Math.round((phone ? 260 : 420) * (reduced ? 0.3 : 1))
            const pick = pts.length > max ? pts.filter((_, i) => i % Math.ceil(pts.length / max) === 0) : pts
            for (const [x, y] of pick) {
              const sprite = new PIXI.Sprite(tex)
              sprite.anchor.set(0.5)
              sprite.blendMode = "add"
              sprite.tint = Math.random() < 0.7 ? 0xfcd34d : 0xfff7d6
              sprite.scale.set(0.28)
              const a = Math.random() * Math.PI * 2
              const d = 220 + Math.random() * 260
              const sx = cx + Math.cos(a) * d
              const sy = cy + Math.sin(a) * d
              sprite.position.set(sx, sy)
              formLayer.addChild(sprite)
              formList.push({ sprite, sx, sy, tx: cx + (x - c.width / 2) * scale, ty: cy + (y - c.height / 2) * scale, age: 0, delay: Math.random() * 0.25 })
            }
          },
          setPaused: (p) => (p ? app.ticker.stop() : app.ticker.start()),
          setFever: (f) => {
            feverOn = f && !reduced
          },
        }

        const onVis = () => (document.hidden ? app.ticker.stop() : app.ticker.start())
        document.addEventListener("visibilitychange", onVis)
        cleanup = () => {
          document.removeEventListener("visibilitychange", onVis)
          apiRef.current = null
          app.destroy(true, { children: true, texture: true })
        }
      })
      .catch((e) => console.warn("[fx] canvas unavailable:", e?.message ?? e))

    return () => {
      destroyed = true
      cleanup()
    }
  }, [boardSelector])

  useEffect(() => apiRef.current?.setPaused(paused), [paused])
  useEffect(() => apiRef.current?.setFever(fever), [fever])

  useEffect(() => {
    if (!mastered) return
    const board = document.querySelector(boardSelector)?.getBoundingClientRect()
    const cx = board ? board.left + board.width / 2 : window.innerWidth / 2
    const cy = board ? board.top + board.height * 0.35 : window.innerHeight / 3
    apiRef.current?.form(mastered.word, cx, cy)
  }, [mastered, boardSelector])

  // Bursts and rings from cleared cells.
  useEffect(() => {
    const api = apiRef.current
    const b = fx.bursts
    const grid = document.querySelector(boardSelector)
    if (!api || !b || !grid) return
    const r = grid.getBoundingClientRect()
    const cw = r.width / 10
    const ch = r.height / 20
    for (const item of b.items) {
      let sx = 0
      let sy = 0
      for (const c of item.cells) {
        const x = r.left + (c.col + 0.5) * cw
        const y = r.top + (c.row + 0.5) * ch
        sx += x
        sy += y
        api.burst(x, y, 10 + item.power * 26, item.tone, 0.6 + item.power * 0.8)
      }
      if (item.ring && item.cells.length) api.ring(sx / item.cells.length, sy / item.cells.length, item.tone, 0.5 + item.power)
    }
  }, [fx.bursts, boardSelector])

  // Letters fly into the Word Book.
  useEffect(() => {
    const api = apiRef.current
    const f = fx.fly
    if (!api || !f) return
    const to = document.querySelector("[data-wordbook]")?.getBoundingClientRect()
    const from = document.querySelector("[data-banner]")?.getBoundingClientRect() ?? document.querySelector(boardSelector)?.getBoundingClientRect()
    if (!to || !from) return
    api.fly(f.word, from, to, f.how === "spoken" ? "gold" : f.how === "spelled" ? "cyan" : "white")
  }, [fx.fly, boardSelector])

  return <div ref={hostRef} className="fixed inset-0 pointer-events-none z-40" aria-hidden />
}
