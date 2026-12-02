// Shared drawing tools and the "microscope" finish used by the detailed tests.
//
// - beadStroke(): draws lines as chains of lit beads (the beaded-strand look)
// - makeScope():  takes separately drawn depth layers and finishes them like a
//                 microscope camera: depth of field, soft edges, colour fringing,
//                 bloom/halation, exposure flicker, vignette and grain.

import { makeRandom } from './film.js'

export const TAU = Math.PI * 2
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x) }
export const lerp = (a, b, t) => a + (b - a) * t

export function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// big work canvases are reused between frames instead of re-created
const shared = {}
export function sharedCanvas(name, w, h) {
  let c = shared[name]
  if (!c || c.width !== w || c.height !== h) c = shared[name] = makeCanvas(w, h)
  return c
}

// smooth 2D noise, seeded
export function makeNoise2(random) {
  const perm = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[perm[i], perm[j]] = [perm[j], perm[i]]
  }
  const P = new Uint8Array(512)
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255]
  const G = Float32Array.from({ length: 256 }, () => random() * 2 - 1)
  const v = (ix, iy) => G[P[(ix & 255) + P[iy & 255]]]
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy)
    const a = v(ix, iy), b = v(ix + 1, iy), c = v(ix, iy + 1), d = v(ix + 1, iy + 1)
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w
  }
}

export function fbm(noise, x, y, octaves = 3) {
  let s = 0, amp = 1, f = 1, norm = 0
  for (let i = 0; i < octaves; i++) {
    s += amp * noise(x * f + i * 17.3, y * f - i * 9.1)
    norm += amp
    amp *= 0.5
    f *= 2.03
  }
  return s / norm
}

// a value that darts between random targets on a spring (erratic, not looping)
export function wanderer(random, min, max, minWait, maxWait, k = 10, d = 4) {
  const w = { v: min + random() * (max - min), vel: 0, target: 0, wait: 0 }
  w.step = (dt) => {
    w.wait -= dt
    if (w.wait <= 0) {
      w.target = min + random() * (max - min)
      w.wait = minWait + random() * (maxWait - minWait)
    }
    w.vel += ((w.target - w.v) * k - w.vel * d) * dt
    w.v += w.vel * dt
  }
  return w
}

// paths are flat arrays: [x0, y0, x1, y1, ...]
export function tracePaths(ctx, paths, closed = false) {
  ctx.beginPath()
  for (const p of paths) {
    if (p.length < 4) continue
    ctx.moveTo(p[0], p[1])
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
    if (closed) ctx.closePath()
  }
}

// A chain of beads: a thin thread, dark rims, the bead colour, then a small
// highlight up-left. `trace` builds the path (called twice: beads + highlight).
export function beadTrace(ctx, trace, { w, color, dark, hi, gap = 1.3, alpha = 1, thread = true }) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  trace(ctx)
  if (thread) {
    ctx.setLineDash([])
    ctx.lineWidth = w * 0.5
    ctx.strokeStyle = dark
    ctx.stroke()
  }
  ctx.setLineDash([0.01, w * gap])
  ctx.lineWidth = w * 1.4
  ctx.strokeStyle = dark
  ctx.stroke()
  ctx.lineWidth = w
  ctx.strokeStyle = color
  ctx.stroke()
  if (hi) {
    ctx.translate(-w * 0.17, -w * 0.17)
    trace(ctx)
    ctx.lineWidth = w * 0.4
    ctx.strokeStyle = hi
    ctx.stroke()
  }
  ctx.restore()
}

export function beadStroke(ctx, paths, opts) {
  beadTrace(ctx, (c) => tracePaths(c, paths, opts.closed), opts)
}

// Packed squiggly strands that fill a region (folded, crumpled tubes).
// Returns one item per strand: { pts, pal, x0, y0, box: [x0, y0, x1, y1] }
export function buildWorms(rnd, { count, sample, inside, step, minLen, maxLen, wiggle, freq, colorAt }) {
  const items = []
  for (let i = 0; i < count; i++) {
    const [x0, y0] = sample()
    if (!inside(x0, y0)) continue
    let x = x0, y = y0
    let head = rnd() * TAU
    const ph = rnd() * TAU
    const amp = wiggle * (0.6 + rnd() * 0.8)
    const fq = freq * (0.7 + rnd() * 0.6)
    const n = Math.round(minLen + rnd() * (maxLen - minLen))
    const pts = [x, y]
    let bx0 = x, by0 = y, bx1 = x, by1 = y
    for (let s = 0; s < n; s++) {
      const a = head + amp * Math.sin(s * fq + ph)
      head += (rnd() - 0.5) * 0.3
      const nx = x + Math.cos(a) * step
      const ny = y + Math.sin(a) * step
      if (!inside(nx, ny)) break
      x = nx
      y = ny
      pts.push(x, y)
      if (x < bx0) bx0 = x
      if (x > bx1) bx1 = x
      if (y < by0) by0 = y
      if (y > by1) by1 = y
    }
    if (pts.length < 8) continue
    items.push({ pts, pal: colorAt(x0, y0), x0, y0, box: [bx0, by0, bx1, by1], ph: rnd() * TAU })
  }
  return items
}

// Draw strands that grow on over time. Each item can carry `born` and `grow`
// (seconds); only strands inside `view` ([x0, y0, x1, y1]) are drawn.
// `map(x, y, out)` optionally moves every point (used to warp a growing shape);
// `swayT` is the clock used for the gentle sway (defaults to T).
export function drawGrowing(ctx, items, palette, w, T, view, { alpha = 1, rounds = 3, gap = 1.05, sway = 0, map = null, swayT = T } = {}) {
  const q = [0, 0]
  const lists = palette.map(() => Array.from({ length: rounds }, () => []))
  let idx = 0
  for (const it of items) {
    const b = it.box
    if (b[2] < view[0] || b[0] > view[2] || b[3] < view[1] || b[1] > view[3]) continue
    const born = it.born ?? 0
    if (T <= born) continue
    const total = it.pts.length / 2
    const k = it.grow ? Math.floor(total * clamp01((T - born) / it.grow)) : total
    if (k < 2) continue
    lists[it.pal][idx++ % rounds].push([it, k])
  }
  for (let r = 0; r < rounds; r++) {
    lists.forEach((byRound, pal) => {
      const list = byRound[r]
      if (!list.length) return
      beadTrace(ctx, (c) => {
        c.beginPath()
        for (const [it, k] of list) {
          const p = it.pts
          const dx = sway ? Math.sin(swayT * 0.6 + it.ph) * sway : 0
          const dy = sway ? Math.cos(swayT * 0.5 + it.ph * 1.3) * sway : 0
          if (map) {
            map(p[0] + dx, p[1] + dy, q)
            c.moveTo(q[0], q[1])
            for (let i = 1; i < k; i++) {
              map(p[i * 2] + dx, p[i * 2 + 1] + dy, q)
              c.lineTo(q[0], q[1])
            }
          } else {
            c.moveTo(p[0] + dx, p[1] + dy)
            for (let i = 1; i < k; i++) c.lineTo(p[i * 2] + dx, p[i * 2 + 1] + dy)
          }
        }
      }, { w, gap, alpha, ...palette[pal] })
    })
  }
}

// ---------------- the microscope finish ----------------

const grainCache = new Map()
function grainTiles(seed) {
  if (grainCache.has(seed)) return grainCache.get(seed)
  const rnd = makeRandom(seed * 7919 + 13)
  const tiles = Array.from({ length: 6 }, () => {
    const c = makeCanvas(512, 512)
    const g = c.getContext('2d')
    const img = g.createImageData(512, 512)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (rnd() + rnd() + rnd() - 1.5) * 95
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    return c
  })
  grainCache.set(seed, tiles)
  return tiles
}

const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

export function makeScope(W, H, seed = 1) {
  const comp = sharedCanvas('scope-comp', W, H)
  const tmp = sharedCanvas('scope-tmp', W, H)
  const small = sharedCanvas('scope-small', W / 4, H / 4)
  const tiny = sharedCanvas('scope-tiny', W / 16, H / 16)
  const tiles = grainTiles(seed)
  const S = W / 2560

  return {
    // layers: [{ canvas, blur (px), alpha }] back to front
    compose(ctx, layers, o = {}) {
      const {
        frame = 0, bg = '#040306', ca = 0.004, bloom = 0.5, halation = 0.35,
        grain = 0.2, vignette = 0.6, exposure = 1, lift = [8, 6, 10], curvature = 9,
      } = o
      const c = comp.getContext('2d')
      const t = tmp.getContext('2d')

      // 1. stack the depth layers, each with its own focus blur
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 1
      c.filter = 'none'
      c.fillStyle = bg
      c.fillRect(0, 0, W, H)
      for (const L of layers) {
        c.filter = L.blur > 0.3 ? `blur(${(L.blur * S).toFixed(2)}px)` : 'none'
        c.globalAlpha = L.alpha ?? 1
        c.drawImage(L.canvas, 0, 0)
      }
      c.filter = 'none'
      c.globalAlpha = 1

      // 2. lens field curvature: the edges and corners fall softer than the centre
      if (curvature > 0) {
        t.globalCompositeOperation = 'source-over'
        t.clearRect(0, 0, W, H)
        t.filter = `blur(${(curvature * S).toFixed(2)}px)`
        t.drawImage(comp, 0, 0)
        t.filter = 'none'
        t.globalCompositeOperation = 'destination-in'
        const g = t.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, W * 0.74)
        g.addColorStop(0, 'rgba(0,0,0,0)')
        g.addColorStop(1, 'rgba(0,0,0,1)')
        t.fillStyle = g
        t.fillRect(0, 0, W, H)
        t.globalCompositeOperation = 'source-over'
        c.drawImage(tmp, 0, 0)
      }

      // 3. chromatic aberration: red, green and blue each scaled slightly differently
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.filter = 'none'
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      const chans = [['#ff0000', 1 + ca], ['#00ff00', 1 + ca * 0.5], ['#0000ff', 1]]
      for (const [col, s] of chans) {
        t.globalCompositeOperation = 'source-over'
        t.drawImage(comp, 0, 0)
        t.globalCompositeOperation = 'multiply'
        t.fillStyle = col
        t.fillRect(0, 0, W, H)
        ctx.globalCompositeOperation = 'lighter'
        ctx.drawImage(tmp, (W - W * s) / 2, (H - H * s) / 2, W * s, H * s)
      }
      t.globalCompositeOperation = 'source-over'

      // 4. bloom + wide halation from the brightest areas
      const sm = small.getContext('2d')
      sm.filter = 'contrast(2.1) brightness(0.85) blur(2px)'
      sm.clearRect(0, 0, small.width, small.height)
      sm.drawImage(comp, 0, 0, small.width, small.height)
      sm.filter = 'none'
      const tn = tiny.getContext('2d')
      tn.filter = 'blur(2px)'
      tn.clearRect(0, 0, tiny.width, tiny.height)
      tn.drawImage(small, 0, 0, tiny.width, tiny.height)
      tn.filter = 'none'
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = bloom
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(small, 0, 0, W, H)
      ctx.globalAlpha = halation
      ctx.drawImage(tiny, 0, 0, W, H)
      ctx.globalAlpha = 1

      // 5. exposure flicker and lifted blacks (like real sensor/film)
      const e = Math.round(Math.min(1, exposure) * 255)
      ctx.globalCompositeOperation = 'multiply'
      ctx.fillStyle = `rgb(${e},${e},${e})`
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgb(${lift[0]},${lift[1]},${lift[2]})`
      ctx.fillRect(0, 0, W, H)
      if (exposure > 1) {
        ctx.globalAlpha = exposure - 1
        ctx.globalCompositeOperation = 'screen'
        ctx.drawImage(comp, 0, 0)
        ctx.globalAlpha = 1
      }

      // 6. vignette
      ctx.globalCompositeOperation = 'multiply'
      const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.75)
      const edge = Math.round(255 * (1 - vignette))
      v.addColorStop(0, '#ffffff')
      v.addColorStop(1, `rgb(${edge},${edge},${edge})`)
      ctx.fillStyle = v
      ctx.fillRect(0, 0, W, H)

      // 7. grain, different every frame (but the same every render)
      const tile = tiles[frame % tiles.length]
      const pat = ctx.createPattern(tile, 'repeat')
      pat.setTransform(new DOMMatrix().translate(hash(frame) * 512, hash(frame + 999) * 512).scale(1.5 * S))
      ctx.globalCompositeOperation = 'overlay'
      ctx.globalAlpha = grain
      ctx.fillStyle = pat
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    },
  }
}
