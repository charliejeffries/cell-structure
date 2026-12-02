// TEST 02: Colony
// A microscopic culture grows on a dark slide: spiky cell walls swell, green
// hyphae push outward and branch, ending in purple spore heads; yellow bodies
// gather in arcs; loose rods drift; a double-walled bridge reaches between cells.
// Growth comes in uneven bursts and the "microscope" drifts and slowly pushes in.

const COL = {
  green: '#5b9a3f',
  green2: '#7cae4c',
  purple: '#8655e0',
  yellow: '#e6e252',
  cream: '#efe8c6',
}

const TAU = Math.PI * 2
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3)
const easeInOut = (x) => { x = clamp01(x); return x * x * (3 - 2 * x) }
// pops past full size then settles, like something swelling into place
const pop = (x) => {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const c = 1.9
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
}

export default {
  name: 'Colony',
  duration: 20,
  background: '#07070a',

  create({ width: W, height: H, random }) {
    const S = W / 2560 // so sizes stay right if the frame size changes
    const R = random.range
    const gauss = () => (random() + random() + random() - 1.5) * 1.15

    // smooth wobbly noise, seeded so it is the same every render
    const table = Array.from({ length: 1024 }, () => random() * 2 - 1)
    const noise = (x) => {
      const i = Math.floor(x)
      const f = x - i
      const u = f * f * (3 - 2 * f)
      const a = table[((i % 1024) + 1024) % 1024]
      const b = table[(((i + 1) % 1024) + 1024) % 1024]
      return a + (b - a) * u
    }

    // a value that darts between random targets on a spring (erratic, not looping)
    const wanderer = (min, max, minWait, maxWait, k = 14, d = 4.5) => {
      const w = { v: R(min, max), vel: 0, target: R(min, max), wait: 0 }
      w.step = (dt) => {
        w.wait -= dt
        if (w.wait <= 0) { w.target = R(min, max); w.wait = R(minWait, maxWait) }
        w.vel += ((w.target - w.v) * k - w.vel * d) * dt
        w.v += w.vel * dt
      }
      return w
    }

    let T = 0
    const growth = wanderer(0.25, 1.7, 0.3, 1.6) // bursts of growth
    const camX = wanderer(-40 * S, 40 * S, 0.5, 2.2, 6, 3.2)
    const camY = wanderer(-40 * S, 40 * S, 0.5, 2.2, 6, 3.2)

    // ---------- cells (spiky cream walls) ----------
    const makeCell = (x, y, targetR, born, o = {}) => ({
      x, y, r: 0, vr: 0, targetR, born,
      spikes: Math.round(16 + 30 * (targetR / (300 * S)) + R(-3, 3)),
      seed: R(0, 500),
      inner: Array.from({ length: Math.round(targetR / (4.5 * S)) }, () => {
        const a = R(0, TAU)
        const d = Math.sqrt(random()) * 0.8
        return { x: Math.cos(a) * d, y: Math.sin(a) * d, a: R(0, TAU), l: R(0.08, 0.2), z: R(0.025, 0.06) }
      }),
      hyphaRate: o.hyphaRate ?? 5,
      bias: o.bias ?? R(0, TAU),
      spread: o.spread ?? 1.6,
      purple: o.purple ?? 0,
      purpleBias: o.purpleBias ?? 0,
      yellow: o.yellow ?? 0,
      yellowBias: o.yellowBias ?? 0,
      acc: { h: 0, p: 0, y: 0 },
    })

    const main = makeCell(0.6 * W, 0.63 * H, 300 * S, 0.0, {
      hyphaRate: 3.2, bias: -2.3, spread: 1.9, purple: 26, purpleBias: -0.9, yellow: 12, yellowBias: 2.5,
    })
    const cells = [
      main,
      makeCell(0.3 * W, 0.29 * H, 150 * S, 2.4, { hyphaRate: 1.2, bias: 0.6, spread: 1.4, purple: 4, purpleBias: 0.8 }),
      makeCell(0.215 * W, 0.37 * H, 105 * S, 3.1, { hyphaRate: 0.7, bias: 1.8, spread: 1.2 }),
      makeCell(0.385 * W, 0.215 * H, 82 * S, 4.0, { hyphaRate: 0.7, bias: -0.6, spread: 1.2 }),
      makeCell(0.82 * W, 0.27 * H, 125 * S, 10.5, { hyphaRate: 1.4, bias: 2.2, spread: 1.5, purple: 8, purpleBias: 2.6 }),
    ]
    const bridgeFrom = cells[1]

    // ---------- everything else ----------
    const hyphae = []
    const heads = []
    const purples = [] // stored relative to a cell (angle + distance in radii) so they expand with it
    const yellows = []
    const rods = []
    const bokeh = Array.from({ length: 7 }, () => ({
      x: R(0, W), y: R(0, H), r: R(14, 34) * S, vx: R(-12, 12) * S, vy: R(-12, 12) * S, a: R(0.35, 0.7),
    }))

    const MAX_HYPHAE = 240

    const addHypha = (x, y, ang, gen) => {
      if (hyphae.length >= MAX_HYPHAE) return
      hyphae.push({
        pts: [{ x, y }], x, y, ang, gen, len: 0, acc: 0, done: false,
        speed: R(110, 240) * S,
        maxLen: R(140, 520) * S * (gen ? 0.5 : 1),
        seed: R(0, 900),
        shade: random() < 0.5 ? 0 : 1,
      })
    }

    const addHead = (x, y, ang) => {
      const n = Math.round(R(7, 14))
      const fan = R(2.2, TAU)
      heads.push({
        x, y, born: T,
        spokes: Array.from({ length: n }, () => ({
          a: ang + (random() - 0.5) * fan,
          l: R(30, 72) * S,
          purple: random() < 0.5,
          r: R(5, 9) * S,
        })),
      })
    }

    const spawnRods = (n, cx, cy, spread) => {
      for (let i = 0; i < n; i++) {
        rods.push({
          x: cx + gauss() * spread, y: cy + gauss() * spread,
          vx: 0, vy: 0, ang: R(0, TAU), va: 0,
          l: R(14, 32) * S, born: T + R(0, 1.5), cx, cy,
        })
      }
    }
    spawnRods(40, 0.27 * W, 0.24 * H, 170 * S)

    return {
      update(dt) {
        T += dt
        growth.step(dt)
        camX.step(dt)
        camY.step(dt)
        const G = growth.v

        // cells swell toward their size on a soft spring, in bursts
        for (const c of cells) {
          if (T < c.born) continue
          const k = 3.2 * G
          c.vr += ((c.targetR - c.r) * k - c.vr * 2.6) * dt
          c.r = Math.max(0, c.r + c.vr * dt)
          const life = clamp01(c.r / c.targetR)

          c.acc.h += c.hyphaRate * life * G * dt
          while (c.acc.h >= 1) {
            c.acc.h--
            const a = c.bias + gauss() * c.spread
            addHypha(c.x + Math.cos(a) * c.r * 1.05, c.y + Math.sin(a) * c.r * 1.05, a + gauss() * 0.3, 0)
          }
          c.acc.p += c.purple * life * G * dt
          while (c.acc.p >= 1 && purples.length < 650) {
            c.acc.p--
            purples.push({ c, a: c.purpleBias + gauss() * 1.0, k: R(1.0, 1.55), born: T, r: R(6, 11) * S })
          }
          c.acc.y += c.yellow * life * G * dt
          while (c.acc.y >= 1 && yellows.length < 320) {
            c.acc.y--
            const ring = Math.floor(R(0, 5))
            yellows.push({ c, a: c.yellowBias + gauss() * 0.75, k: 1.12 + ring * 0.13 + R(-0.03, 0.03), born: T, r: R(5, 8) * S })
          }
        }

        // hyphae grow tip-first, wander, branch, and end in spore heads
        const count = hyphae.length
        for (let i = 0; i < count; i++) {
          const h = hyphae[i]
          if (h.done) continue
          h.ang += noise(h.seed + T * 1.4) * 2.2 * dt
          const d = h.speed * G * dt
          h.x += Math.cos(h.ang) * d
          h.y += Math.sin(h.ang) * d
          h.len += d
          h.acc += d
          if (h.acc > 9 * S) { h.pts.push({ x: h.x, y: h.y }); h.acc = 0 }
          if (h.gen < 2 && h.len > 40 * S && random() < dt * 0.45) {
            addHypha(h.x, h.y, h.ang + (random() < 0.5 ? -1 : 1) * R(0.35, 0.95), h.gen + 1)
          }
          if (h.len >= h.maxLen) {
            h.done = true
            h.pts.push({ x: h.x, y: h.y })
            if (random() < 0.78) addHead(h.x, h.y, h.ang)
          }
        }

        // rods jostle like things in liquid
        if (T > 5 && T < 16 && random() < dt * 2.5) spawnRods(2, 0.27 * W + R(-80, 80) * S, 0.24 * H + R(-80, 80) * S, 150 * S)
        for (const r of rods) {
          r.vx += (random() - 0.5) * 900 * S * dt + (r.cx - r.x) * 0.06 * dt
          r.vy += (random() - 0.5) * 900 * S * dt + (r.cy - r.y) * 0.06 * dt
          r.vx *= Math.pow(0.08, dt)
          r.vy *= Math.pow(0.08, dt)
          r.va += (random() - 0.5) * 14 * dt
          r.va *= Math.pow(0.1, dt)
          r.x += r.vx * dt
          r.y += r.vy * dt
          r.ang += r.va * dt
        }

        for (const b of bokeh) {
          b.x += b.vx * dt
          b.y += b.vy * dt
        }
      },

      draw(ctx) {
        // out-of-focus specks behind everything (not affected by the push-in)
        for (const b of bokeh) {
          const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r)
          g.addColorStop(0, `rgba(70,70,230,${b.a})`)
          g.addColorStop(0.5, `rgba(60,60,210,${b.a * 0.6})`)
          g.addColorStop(1, 'rgba(50,50,200,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(b.x, b.y, b.r, 0, TAU)
          ctx.fill()
        }

        // microscope: slow push-in plus a hand-drifted stage
        const zoom = 1 + 0.2 * easeInOut(T / 20)
        ctx.translate(W / 2 + camX.v, H / 2 + camY.v)
        ctx.scale(zoom, zoom)
        ctx.translate(-W / 2, -H / 2)
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'

        // hyphae
        ctx.lineWidth = 3.4 * S
        for (const shade of [0, 1]) {
          ctx.strokeStyle = shade ? COL.green2 : COL.green
          ctx.beginPath()
          for (const h of hyphae) {
            if (h.shade !== shade) continue
            ctx.moveTo(h.pts[0].x, h.pts[0].y)
            for (let i = 1; i < h.pts.length; i++) ctx.lineTo(h.pts[i].x, h.pts[i].y)
            if (!h.done) ctx.lineTo(h.x, h.y)
          }
          ctx.stroke()
        }

        // spore heads: spokes, then dots on the ends
        ctx.lineWidth = 2.6 * S
        ctx.strokeStyle = COL.green2
        ctx.beginPath()
        for (const hd of heads) {
          const g = easeOut((T - hd.born) / 0.7)
          for (const s of hd.spokes) {
            ctx.moveTo(hd.x, hd.y)
            ctx.lineTo(hd.x + Math.cos(s.a) * s.l * g, hd.y + Math.sin(s.a) * s.l * g)
          }
        }
        ctx.stroke()

        ctx.fillStyle = COL.purple
        ctx.beginPath()
        for (const hd of heads) {
          const g = easeOut((T - hd.born) / 0.7)
          const p = pop((T - hd.born - 0.35) / 0.4)
          if (p <= 0) continue
          for (const s of hd.spokes) {
            if (!s.purple) continue
            const x = hd.x + Math.cos(s.a) * s.l * g
            const y = hd.y + Math.sin(s.a) * s.l * g
            ctx.moveTo(x + s.r * p, y)
            ctx.arc(x, y, s.r * p, 0, TAU)
          }
        }
        for (const d of purples) {
          const p = pop((T - d.born) / 0.4)
          if (p <= 0) continue
          const x = d.c.x + Math.cos(d.a) * d.c.r * d.k
          const y = d.c.y + Math.sin(d.a) * d.c.r * d.k
          ctx.moveTo(x + d.r * p, y)
          ctx.arc(x, y, d.r * p, 0, TAU)
        }
        ctx.fill()

        // yellow bodies in arcs, each on a little green stalk
        ctx.strokeStyle = COL.green
        ctx.lineWidth = 2.4 * S
        ctx.beginPath()
        for (const d of yellows) {
          const g = easeOut((T - d.born) / 0.5)
          const x = d.c.x + Math.cos(d.a) * d.c.r * d.k
          const y = d.c.y + Math.sin(d.a) * d.c.r * d.k
          ctx.moveTo(x, y)
          ctx.lineTo(x - Math.cos(d.a) * 22 * S * g, y - Math.sin(d.a) * 22 * S * g)
        }
        ctx.stroke()
        ctx.fillStyle = COL.yellow
        ctx.beginPath()
        for (const d of yellows) {
          const p = pop((T - d.born) / 0.4)
          if (p <= 0) continue
          const x = d.c.x + Math.cos(d.a) * d.c.r * d.k
          const y = d.c.y + Math.sin(d.a) * d.c.r * d.k
          ctx.moveTo(x + d.r * p, y)
          ctx.arc(x, y, d.r * p, 0, TAU)
        }
        ctx.fill()

        ctx.strokeStyle = COL.cream

        // the bridge: two wavering walls reaching from the small cluster to the main cell
        const bp = easeInOut((T - 6) / 4.5)
        if (bp > 0) {
          const dx = main.x - bridgeFrom.x
          const dy = main.y - bridgeFrom.y
          const len = Math.hypot(dx, dy)
          const ux = dx / len, uy = dy / len
          const sx = bridgeFrom.x + ux * bridgeFrom.r
          const sy = bridgeFrom.y + uy * bridgeFrom.r
          const total = len - bridgeFrom.r - main.r
          ctx.lineWidth = 3.6 * S
          for (const side of [-1, 1]) {
            ctx.beginPath()
            const steps = 60
            for (let i = 0; i <= steps; i++) {
              const f = (i / steps) * bp
              const pinch = 0.55 + 0.45 * Math.sin(Math.PI * f) // narrows in the middle
              const off = side * 13 * S * pinch + noise(side * 50 + f * 9 + T * 0.7) * 9 * S
              const x = sx + ux * total * f - uy * off
              const y = sy + uy * total * f + ux * off
              if (i === 0) ctx.moveTo(x, y)
              else ctx.lineTo(x, y)
            }
            ctx.stroke()
          }
        }

        // cell walls: zigzag ring, outward ticks, tangled interior
        for (const c of cells) {
          if (c.r < 1) continue
          const life = clamp01(c.r / c.targetR)
          const n = c.spikes * 2
          const pts = []
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + c.seed
            const wob = 1 + 0.08 * noise(c.seed * 7 + i * 0.23 + T * 0.45)
            const rr = c.r * wob + (i % 2 ? 13 : -9) * S * life
            pts.push({ a, rr, x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr })
          }
          ctx.lineWidth = 5 * S
          ctx.beginPath()
          pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
          ctx.closePath()
          for (let i = 1; i < n; i += 4) {
            const p = pts[i]
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(c.x + Math.cos(p.a) * (p.rr + 30 * S * life), c.y + Math.sin(p.a) * (p.rr + 30 * S * life))
          }
          ctx.stroke()

          ctx.lineWidth = 3 * S
          ctx.beginPath()
          for (const s of c.inner) {
            const jx = noise(s.a * 30 + T * 0.6) * 0.02
            const x0 = c.x + (s.x + jx) * c.r
            const y0 = c.y + s.y * c.r
            const ca = Math.cos(s.a), sa = Math.sin(s.a)
            const L = s.l * c.r, Z = s.z * c.r
            ctx.moveTo(x0, y0)
            ctx.lineTo(x0 + ca * L * 0.33 - sa * Z, y0 + sa * L * 0.33 + ca * Z)
            ctx.lineTo(x0 + ca * L * 0.66 + sa * Z, y0 + sa * L * 0.66 - ca * Z)
            ctx.lineTo(x0 + ca * L, y0 + sa * L)
          }
          ctx.stroke()
        }

        // drifting rods
        ctx.lineWidth = 3.6 * S
        ctx.beginPath()
        for (const r of rods) {
          const g = easeOut((T - r.born) / 0.5)
          if (g <= 0) continue
          const hx = Math.cos(r.ang) * r.l * 0.5 * g
          const hy = Math.sin(r.ang) * r.l * 0.5 * g
          ctx.moveTo(r.x - hx, r.y - hy)
          ctx.lineTo(r.x + hx, r.y + hy)
        }
        ctx.stroke()
      },
    }
  },
}
