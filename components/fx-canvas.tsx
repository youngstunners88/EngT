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

/** 0 = spark (a streak stretched along its velocity), 1 = glow puff (soft, slow, grows), 2 = star (twinkles, spins). */
type Kind = 0 | 1 | 2

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  kind: Kind
  /** Final colour; every particle is born white-hot and cools toward it. */
  color: number
  spin: number
}

/** Mix two 0xRRGGBB colours (t = 0 → a, 1 → b). */
function mix(a: number, b: number, t: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) + ((((b >> sh) & 255) - ((a >> sh) & 255)) * t))
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** Effect textures drawn once at boot on a 2D canvas: no image files, crisp at any DPR. */
function drawTexture(kind: Kind): HTMLCanvasElement {
  const S = 64
  const c = document.createElement("canvas")
  c.width = S
  c.height = S
  const g = c.getContext("2d")!
  const m = S / 2
  if (kind === 1) {
    const r = g.createRadialGradient(m, m, 0, m, m, m)
    r.addColorStop(0, "rgba(255,255,255,1)")
    r.addColorStop(0.25, "rgba(255,255,255,0.55)")
    r.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = r
    g.fillRect(0, 0, S, S)
  } else if (kind === 0) {
    // Horizontal streak: bright core, soft falloff. Stretched along velocity at draw time.
    const r = g.createRadialGradient(m, m, 0, m, m, m)
    r.addColorStop(0, "rgba(255,255,255,1)")
    r.addColorStop(0.4, "rgba(255,255,255,0.5)")
    r.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = r
    g.beginPath()
    g.ellipse(m, m, m, m * 0.32, 0, 0, Math.PI * 2)
    g.fill()
  } else {
    // Four-point star with a glow.
    const r = g.createRadialGradient(m, m, 0, m, m, m * 0.5)
    r.addColorStop(0, "rgba(255,255,255,0.9)")
    r.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = r
    g.fillRect(0, 0, S, S)
    g.fillStyle = "#fff"
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2
      const d = i % 2 === 0 ? m : m * 0.16
      g.lineTo(m + Math.cos(a) * d, m + Math.sin(a) * d)
    }
    g.closePath()
    g.fill()
  }
  return c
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
    /** A blade of light across a full row. */
    blade: (x: number, y: number, w: number, h: number, tone: FxTone) => void
    /** Run on the FX clock (stops with the game when paused). */
    after: (ms: number, fn: () => void) => void
    fly: (word: string, from: DOMRect | { x: number; y: number }[], to: DOMRect, tone: FxTone) => void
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
        const TEX = ([0, 1, 2] as Kind[]).map((k) => PIXI.Texture.from(drawTexture(k)))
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
          pool.push({ sprite, p: { x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, kind: 1, color: 0xffffff, spin: 0 }, alive: false })
        }
        let cursor = 0
        const spawn = (x: number, y: number, vx: number, vy: number, life: number, size: number, color: number, kind: Kind = 1) => {
          for (let k = 0; k < pool.length; k++) {
            const slot = pool[(cursor + k) % pool.length]
            if (slot.alive) continue
            cursor = (cursor + k + 1) % pool.length
            slot.alive = true
            Object.assign(slot.p, { x, y, vx, vy, life, max: life, size, kind, color, spin: (Math.random() - 0.5) * 8 })
            slot.sprite.texture = TEX[kind]
            slot.sprite.tint = 0xffffff
            slot.sprite.rotation = 0
            // Placed and invisible until its first tick; otherwise it shows for a frame wherever the pool last left it.
            slot.sprite.position.set(x, y)
            slot.sprite.alpha = 0
            slot.sprite.visible = true
            return
          }
        }
        /** A short-lived bloom at a point: the "flash" at the heart of every burst and arrival. */
        /** Effects are sized to the blocks (1 = a 30 px cell), so a phone's small board isn't buried in light. */
        const unit = () => {
          const w = document.querySelector(boardSelector)?.getBoundingClientRect().width ?? 300
          return Math.max(0.5, Math.min(1.3, w / 300))
        }
        const bloom = (x: number, y: number, size: number, color: number, life = 0.28) => spawn(x, y, 0, 0, life, size, color, 1)

        const ringList: { g: InstanceType<PixiModule["Graphics"]>; x: number; y: number; t: number; max: number; color: number; power: number }[] = []
        const flyList: {
          t: InstanceType<PixiModule["Text"]>
          halo: InstanceType<PixiModule["Sprite"]>
          x0: number
          y0: number
          x1: number
          y1: number
          cx: number
          cy: number
          age: number
          delay: number
          dur: number
          color: number
          dir: number
        }[] = []
        /** Bonus words: letters lift off their cells, line up above the board, hold, then fly (see `fly`). */
        const liftList: { t: InstanceType<PixiModule["Text"]>; halo: InstanceType<PixiModule["Sprite"]>; sx: number; sy: number; tx: number; ty: number; age: number; delay: number; then: () => void }[] = []
        let feverOn = false
        // Mastery celebration (technique ported from the hub's threejs/gold-particles sketch, in Pixi): particles fly in
        // from random points, settle on the pixels of the word, twinkle, then burst out as normal particles.
        const formList: { sprite: InstanceType<PixiModule["Sprite"]>; sx: number; sy: number; tx: number; ty: number; age: number; delay: number }[] = []
        const formLayer = new PIXI.Container()
        app.stage.addChild(formLayer)

        const bladeList: { s: InstanceType<PixiModule["Sprite"]>; w: number; h: number; t: number }[] = []
        const queue: { at: number; fn: () => void }[] = []

        app.ticker.add((ticker) => {
          const dt = Math.min(ticker.deltaMS, 50) / 1000
          for (let i = queue.length - 1; i >= 0; i--) {
            if ((queue[i].at -= dt) <= 0) queue.splice(i, 1)[0].fn()
          }
          for (let i = bladeList.length - 1; i >= 0; i--) {
            const b = bladeList[i]
            b.t += dt
            const open = 1 - Math.pow(1 - Math.min(1, b.t / 0.12), 3)
            const k = Math.min(1, b.t / 0.38)
            b.s.scale.set((b.w * 1.5 * open) / 64, (b.h * 3 * (1 - k * k)) / 64)
            b.s.alpha = 1 - k * k
            if (k >= 1) {
              b.s.destroy()
              bladeList.splice(i, 1)
            }
          }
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
            const k = p.life / p.max // 1 → 0 over the particle's life
            const sp = slot.sprite
            if (p.kind === 0) {
              // Sparks: heavy, quick drag, stretched along their path like embers.
              p.vy += 1100 * dt
              p.vx *= 0.96
              p.vy *= 0.97
              const v = Math.hypot(p.vx, p.vy)
              sp.rotation = Math.atan2(p.vy, p.vx)
              sp.scale.set((p.size * (1 + Math.min(v / 140, 4))) / 32, (p.size * (0.5 + k * 0.5)) / 32)
              sp.alpha = Math.min(1, k * 1.6)
            } else if (p.kind === 2) {
              // Stars: float, spin and twinkle.
              p.vy += 120 * dt
              p.vx *= 0.97
              p.vy *= 0.97
              sp.rotation += p.spin * dt
              const tw = 0.55 + 0.45 * Math.sin((p.max - p.life) * 22 + p.spin)
              sp.scale.set((p.size * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, (1 - k) * 1.4 + 0.15)))) / 32)
              sp.alpha = k * tw
            } else {
              // Glow puffs: drift up, swell, fade.
              p.vy += (p.vx === 0 && p.vy === 0 ? 0 : -60) * dt
              p.vx *= 0.93
              p.vy *= 0.93
              sp.scale.set((p.size * (1.6 - k * 0.6)) / 32)
              sp.alpha = k * k * 0.8
            }
            p.x += p.vx * dt
            p.y += p.vy * dt
            sp.position.set(p.x, p.y)
            // White-hot at birth, cooling to its colour by mid-life.
            sp.tint = mix(0xffffff, p.color, Math.min(1, 0.35 + (1 - k) * 2.2))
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
            const e = 1 - Math.pow(1 - k, 4) // ease-out: fast shock, slow settle
            const R = 16 + e * 300 * r.power
            r.g
              .clear()
              .circle(r.x, r.y, R * 0.82)
              .stroke({ width: 26 * (1 - k) + 2, color: r.color, alpha: (1 - k) * 0.18 })
              .circle(r.x, r.y, R)
              .stroke({ width: 7 * (1 - k) + 1, color: mix(0xffffff, r.color, k), alpha: (1 - k) * 0.95 })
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
            f.halo.visible = true
            f.t.position.set(x, y)
            f.halo.position.set(x, y)
            f.t.scale.set(1.4 - e * 0.9)
            f.halo.scale.set((1.7 - e * 1.1) * (0.9 + 0.1 * Math.sin(f.age * 30)))
            f.t.rotation = (1 - e) * 0.6 * f.dir
            // Comet tail: a star every frame or so, plus the odd spark thrown off the curve.
            if (Math.random() < 0.8) spawn(x, y, (Math.random() - 0.5) * 50, (Math.random() - 0.5) * 50, 0.45, 10 + Math.random() * 8, f.color, 2)
            if (Math.random() < 0.25) spawn(x, y, (Math.random() - 0.5) * 220, -60 - Math.random() * 120, 0.4, 6, f.color, 0)
            if (t >= 1) {
              // Arrival: a bloom and a little crown of sparks where the letter lands.
              bloom(x, y, 34, f.color)
              for (let k = 0; k < (reduced ? 2 : 7); k++) {
                const a = Math.random() * Math.PI * 2
                spawn(x, y, Math.cos(a) * 260, Math.sin(a) * 260 - 80, 0.35, 7, f.color, 0)
              }
              f.t.destroy()
              f.halo.destroy()
              flyList.splice(i, 1)
            }
          }
          for (let i = liftList.length - 1; i >= 0; i--) {
            const l = liftList[i]
            l.age += dt
            const t = Math.max(0, l.age - l.delay)
            const UP = reduced ? 0.05 : 0.45
            const e = Math.min(1, t / UP)
            const back = 1 + 2.4 * Math.pow(e - 1, 3) + 1.4 * Math.pow(e - 1, 2) // ease-out-back: overshoot, settle
            const x = l.sx + (l.tx - l.sx) * back
            const y = l.sy + (l.ty - l.sy) * back
            l.t.visible = l.halo.visible = true
            l.t.position.set(x, y)
            l.halo.position.set(x, y)
            l.t.scale.set(0.6 + 0.6 * e)
            l.halo.scale.set(1.2 + 0.3 * Math.sin(l.age * 14))
            if (t < UP && Math.random() < 0.5) spawn(x, y, (Math.random() - 0.5) * 40, 40, 0.35, 9, 0xe879f9, 2)
            if (t >= UP + (reduced ? 0.2 : 0.55)) {
              l.t.destroy()
              l.halo.destroy()
              liftList.splice(i, 1)
              l.then()
            }
          }
          if (feverOn && Math.random() < 0.7) {
            const board = document.querySelector(boardSelector)?.getBoundingClientRect()
            if (board) spawn(board.left + Math.random() * board.width, board.bottom, (Math.random() - 0.5) * 40, -300 - Math.random() * 300, 1.3, 10 + Math.random() * 10, [0xe879f9, 0xfde047, 0xa78bfa][Math.floor(Math.random() * 3)], 2)
          }
        })

        apiRef.current = {
          burst: (x, y, n, tone, speed) => {
            const cols = TONE_HEX[tone]
            const u = unit()
            speed *= u
            const count = Math.max(1, Math.round(n * (reduced ? 0.2 : 1)))
            bloom(x, y, 24 * u, cols[1], 0.2)
            for (let i = 0; i < count; i++) {
              const a = Math.random() * Math.PI * 2
              const roll = Math.random()
              const kind: Kind = roll < 0.6 ? 0 : roll < 0.85 ? 2 : 1
              const v = (kind === 0 ? 260 + Math.random() * 520 : kind === 2 ? 80 + Math.random() * 220 : 30 + Math.random() * 90) * speed
              const life = kind === 0 ? 0.35 + Math.random() * 0.4 : kind === 2 ? 0.7 + Math.random() * 0.6 : 0.5 + Math.random() * 0.4
              const size = u * (kind === 0 ? 5 + Math.random() * 4 : kind === 2 ? 9 + Math.random() * 9 : 14 + Math.random() * 12)
              spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - (kind === 0 ? 220 : 120) * speed, life, size, cols[i % cols.length], kind)
            }
          },
          ring: (x, y, tone, power) => {
            if (reduced) return
            const g = new PIXI.Graphics()
            rings.addChild(g)
            ringList.push({ g, x, y, t: 0, max: 0.55, color: TONE_HEX[tone][0], power: power * 0.7 * unit() })
          },
          blade: (x, y, w, h, tone) => {
            if (reduced) return
            const s = new PIXI.Sprite(TEX[1])
            s.anchor.set(0.5)
            s.blendMode = "add"
            s.tint = mix(0xffffff, TONE_HEX[tone][1], 0.25)
            s.position.set(x, y)
            s.scale.set(0)
            rings.addChild(s)
            bladeList.push({ s, w, h, t: 0 })
          },
          after: (ms, fn) => queue.push({ at: ms / 1000, fn }),
          fly: (word, from, to, tone) => {
            const chars = word.toUpperCase().split("")
            const color = TONE_HEX[tone][0]
            const u = Math.max(0.65, Math.min(1, unit()))
            const glyph = (ch: string) => {
              const halo = new PIXI.Sprite(TEX[1])
              halo.anchor.set(0.5)
              halo.tint = color
              halo.alpha = 0.55
              halo.blendMode = "add"
              halo.visible = false
              const t = new PIXI.Text({ text: ch, style: { fontFamily: "system-ui, sans-serif", fontWeight: "900", fontSize: Math.round(34 * u), fill: 0xffffff, stroke: { color: mix(color, 0x000000, 0.65), width: 5 }, dropShadow: { color, blur: 10, distance: 0, alpha: 0.9 } } })
              t.anchor.set(0.5)
              t.visible = false
              letters.addChild(halo, t)
              return { t, halo }
            }
            const x1 = to.left + to.width / 2
            const y1 = to.top + Math.min(24, to.height / 2)
            const launch = (i: number, x0: number, y0: number, g: { t: InstanceType<PixiModule["Text"]>; halo: InstanceType<PixiModule["Sprite"]> }, delay: number) => {
              const dir = i % 2 === 0 ? 1 : -1
              const lift = 120 + Math.random() * 80
              flyList.push({ ...g, x0, y0, x1, y1, cx: (x0 + x1) / 2 + dir * 40, cy: Math.min(y0, y1) - lift, age: 0, delay, dur: reduced ? 0.3 : 0.8 + Math.random() * 0.15, color, dir })
            }
            if (Array.isArray(from)) {
              // From board cells: lift into a line above the word, hold a beat, then fly.
              const cx = from.reduce((a, p) => a + p.x, 0) / Math.max(1, from.length)
              const top = Math.min(...from.map((p) => p.y)) - 70 * u
              const gap = 38 * u
              chars.forEach((ch, i) => {
                const g = glyph(ch)
                const p = from[i] ?? from[from.length - 1]
                const tx = cx + (i - (chars.length - 1) / 2) * gap
                liftList.push({ ...g, sx: p.x, sy: p.y, tx, ty: Math.max(40, top), age: 0, delay: i * 0.05, then: () => launch(i, tx, Math.max(40, top), glyph(ch), 0) })
              })
              return
            }
            chars.forEach((ch, i) => launch(i, from.left + ((i + 0.5) / chars.length) * from.width, from.top + from.height / 2, glyph(ch), i * 0.06))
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
    // One budget for the whole batch: clearing 40 cells is a bigger shape, not 10× the light.
    const cellsInBatch = b.items.reduce((a, i) => a + i.cells.length, 0)
    for (const item of b.items) {
      const each = Math.max(3, (30 + item.power * 110) / Math.max(3, cellsInBatch))
      let sx = 0
      let sy = 0
      for (const c of item.cells) {
        const x = r.left + (c.col + 0.5) * cw
        const y = r.top + (c.row + 0.5) * ch
        sx += x
        sy += y
        const go = () => api.burst(x, y, each, item.tone, 0.6 + item.power * 0.8)
        if (item.rows) api.after(40 + Math.abs(c.col - 4.5) * 26, go)
        else go()
      }
      if (item.rows) for (const row of new Set(item.cells.map((c) => c.row))) api.blade(r.left + r.width / 2, r.top + (row + 0.5) * ch, r.width, ch, item.tone)
      if (item.ring && item.cells.length) api.ring(sx / item.cells.length, sy / item.cells.length, item.tone, 0.5 + item.power)
    }
  }, [fx.bursts, boardSelector])

  // Letters fly into the Word Book.
  useEffect(() => {
    const api = apiRef.current
    const f = fx.fly
    if (!api || !f) return
    const spokenFly = f.how === "spoken" || f.how === "spelled"
    const to = (spokenFly ? document.querySelector("[data-speakbank]") : null)?.getBoundingClientRect() ?? document.querySelector("[data-wordbook]")?.getBoundingClientRect()
    const grid = document.querySelector(boardSelector)?.getBoundingClientRect()
    const from = f.cells?.length && grid
      ? f.cells.map((c) => ({ x: grid.left + ((c.col + 0.5) * grid.width) / 10, y: grid.top + ((c.row + 0.5) * grid.height) / 20 }))
      : document.querySelector("[data-banner]")?.getBoundingClientRect() ?? grid
    if (!to || !from) return
    api.fly(f.word, from, to, f.how === "spoken" ? "gold" : f.how === "spelled" ? "cyan" : f.how === "bonus" ? "violet" : "white")
  }, [fx.fly, boardSelector])

  return <div ref={hostRef} className="fixed inset-0 pointer-events-none z-40" aria-hidden />
}
