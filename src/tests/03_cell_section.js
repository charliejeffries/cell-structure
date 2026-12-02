// TEST 03: Cell Section
// A fixed microscope lens watching a microorganism grow, timelapse style.
//
// Nothing is scaled up. The organism is a colony of soft lobes: it starts as one
// tiny bead and new lobes bud off the edge at different times, each swelling
// at its own pace, some overshooting and pulling back, merging into the mass.
// The outline is traced from the lobes every frame, so it changes shape as they
// join (the copper walls are contour lines of that shape). Pale threads wander
// out ahead of the edge and get swallowed; a fringe of fur leads the front;
// strands fill in behind it, growing outward; cilia sprout where a lobe has
// finished growing.
//
// Every number worth art-directing is in PARAMS below: the app shows each one
// as a slider. "live" ones change the picture instantly; the rest change how the
// organism grows, so the app regrows it from the start when they move.

import { makeRandom } from '../film.js'
import {
  TAU, clamp01, smooth, sharedCanvas, makeNoise2, fbm, wanderer,
  beadStroke, buildWorms, drawGrowing, makeScope,
} from '../optics.js'

const DURATION = 20

// ---------------------------------------------------------------------------
// The sliders. type: 'range' (default), 'color' or 'toggle'.
const PARAMS = [
  // growth: the shape of the colony and when each part appears
  { group: 'Growth', key: 'lobes', label: 'Lobes', min: 1, max: 160, step: 1, value: 72 },
  { group: 'Growth', key: 'reach', label: 'Max reach', min: 200, max: 1250, step: 10, value: 1050 },
  { group: 'Growth', key: 'rootSize', label: 'First bead size', min: 40, max: 450, step: 5, value: 150 },
  { group: 'Growth', key: 'childSize', label: 'Bud size vs parent', min: 0.3, max: 1.6, step: 0.01, value: 0.85 },
  { group: 'Growth', key: 'lobeMin', label: 'Smallest lobe', min: 20, max: 300, step: 5, value: 60 },
  { group: 'Growth', key: 'lobeMax', label: 'Largest lobe', min: 60, max: 500, step: 5, value: 235 },
  { group: 'Growth', key: 'branchAngle', label: 'Branch angle', min: 0, max: 3.14, step: 0.01, value: 1.15 },
  { group: 'Growth', key: 'budDistance', label: 'Bud distance', min: 0.3, max: 2, step: 0.01, value: 1 },
  { group: 'Growth', key: 'crowding', label: 'Lobe spacing', min: 0, max: 1.2, step: 0.01, value: 0.55 },
  { group: 'Growth', key: 'budsPerLobe', label: 'Buds per lobe', min: 1, max: 10, step: 1, value: 3 },
  { group: 'Growth', key: 'outward', label: 'Grow from the tips', min: 0, max: 4, step: 0.05, value: 2 },
  { group: 'Growth', key: 'budDelay', label: 'Time between buds', min: 0.1, max: 3, step: 0.01, value: 1 },
  { group: 'Growth', key: 'swell', label: 'Swell time (s)', min: 0.3, max: 8, step: 0.05, value: 3 },
  { group: 'Growth', key: 'lastBud', label: 'Last bud at (s)', min: 1, max: 19, step: 0.1, value: 14.2 },
  { group: 'Growth', key: 'retract', label: 'Pull-back chance', min: 0, max: 1, step: 0.01, value: 0.18 },
  { group: 'Growth', key: 'colourMix', label: 'Colour mixing', min: 0, max: 1, step: 0.01, value: 0.22 },
  { group: 'Growth', key: 'centre', label: 'Centre in frame', type: 'toggle', value: 1 },

  // texture: what fills the colony
  { group: 'Texture', key: 'strands', label: 'Inside strands', min: 0, max: 12000, step: 100, value: 4200 },
  { group: 'Texture', key: 'strandLen', label: 'Strand length', min: 4, max: 140, step: 1, value: 46 },
  { group: 'Texture', key: 'crumple', label: 'Strand crumple', min: 0, max: 3, step: 0.01, value: 1.55 },
  { group: 'Texture', key: 'fur', label: 'Fur strands', min: 0, max: 8000, step: 100, value: 2600 },
  { group: 'Texture', key: 'furLen', label: 'Fur length', min: 4, max: 100, step: 1, value: 34 },
  { group: 'Texture', key: 'threads', label: 'Threads', min: 0, max: 5, step: 0.05, value: 1 },
  { group: 'Texture', key: 'threadLen', label: 'Thread length', min: 5, max: 250, step: 1, value: 95 },
  { group: 'Texture', key: 'rings', label: 'Rings', min: 0, max: 1, step: 0.01, value: 0.55 },
  { group: 'Texture', key: 'cilia', label: 'Cilia per lobe', min: 0, max: 30, step: 0.5, value: 6 },
  { group: 'Texture', key: 'granules', label: 'Granules', min: 0, max: 2000, step: 10, value: 320 },

  // edge: how ragged and restless the outline is
  { group: 'Edge', key: 'edgeNoise', label: 'Raggedness', min: 0, max: 0.4, step: 0.005, value: 0.09 },
  { group: 'Edge', key: 'edgeScale', label: 'Raggedness scale', min: 0.1, max: 4, step: 0.01, value: 1 },
  { group: 'Edge', key: 'edgeDrift', label: 'Edge creep speed', min: 0, max: 2, step: 0.01, value: 0.25 },
  { group: 'Edge', key: 'breathe', label: 'Lobe breathing', min: 0, max: 0.2, step: 0.005, value: 0.035 },

  // look: how it's drawn (instant)
  { group: 'Look', key: 'beadSize', label: 'Bead size', min: 0.3, max: 3, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'beadGap', label: 'Bead spacing', min: 0.8, max: 3, step: 0.01, value: 1.02, live: true },
  { group: 'Look', key: 'highlights', label: 'Bead highlights', type: 'toggle', value: 1, live: true },
  { group: 'Look', key: 'insideAlpha', label: 'Inside strands', min: 0, max: 1, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'furAlpha', label: 'Fur', min: 0, max: 1, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'threadAlpha', label: 'Threads', min: 0, max: 1, step: 0.01, value: 0.85, live: true },
  { group: 'Look', key: 'bodyDark', label: 'Body darkness', min: 0, max: 1, step: 0.01, value: 0.96, live: true },
  { group: 'Look', key: 'tint', label: 'Lobe tint', min: 0, max: 1, step: 0.01, value: 0.2, live: true },
  { group: 'Look', key: 'coreGlow', label: 'Core glow', min: 0, max: 1.5, step: 0.01, value: 0.45, live: true },
  { group: 'Look', key: 'walls', label: 'Wall lines', min: 0, max: 5, step: 1, value: 3, live: true },
  { group: 'Look', key: 'wallSpacing', label: 'Wall spacing', min: 0.03, max: 0.5, step: 0.01, value: 0.14, live: true },
  { group: 'Look', key: 'wallAlpha', label: 'Walls', min: 0, max: 1, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'granuleSize', label: 'Granule size', min: 0, max: 4, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'sway', label: 'Strand sway', min: 0, max: 6, step: 0.05, value: 1, live: true },
  { group: 'Look', key: 'ciliaLen', label: 'Cilia length', min: 0, max: 3, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'ciliaBeat', label: 'Cilia beat speed', min: 0, max: 4, step: 0.01, value: 1, live: true },
  { group: 'Look', key: 'strobe', label: 'Cilia strobe', min: 0, max: 2, step: 0.01, value: 0.9, live: true },

  // colours (instant): each base colour makes a family of shades
  { group: 'Colour', key: 'cCore', label: 'Core', type: 'color', value: '#c8285f', live: true },
  { group: 'Colour', key: 'cTeal', label: 'Branch A', type: 'color', value: '#1f9e95', live: true },
  { group: 'Colour', key: 'cBlue', label: 'Branch B', type: 'color', value: '#2f7fd0', live: true },
  { group: 'Colour', key: 'cLilac', label: 'Branch C', type: 'color', value: '#8a8ee6', live: true },
  { group: 'Colour', key: 'cFur', label: 'Fur', type: 'color', value: '#2f7fd0', live: true },
  { group: 'Colour', key: 'cWall', label: 'Walls', type: 'color', value: '#d9823f', live: true },
  { group: 'Colour', key: 'cThread', label: 'Threads', type: 'color', value: '#dceaf5', live: true },
  { group: 'Colour', key: 'cCilia', label: 'Cilia', type: 'color', value: '#2f7fd0', live: true },
  { group: 'Colour', key: 'cBody', label: 'Body', type: 'color', value: '#140809', live: true },
  { group: 'Colour', key: 'cBg', label: 'Background', type: 'color', value: '#040306', live: true },

  // microscope and timelapse (instant, except creep)
  { group: 'Microscope', key: 'focus', label: 'Focus blur', min: 0, max: 30, step: 0.1, value: 0.7, live: true },
  { group: 'Microscope', key: 'hunt', label: 'Focus hunting', min: 0, max: 12, step: 0.1, value: 2.4, live: true },
  { group: 'Microscope', key: 'pulls', label: 'Focus slips', min: 0, max: 3, step: 0.01, value: 1, live: true },
  { group: 'Microscope', key: 'exposure', label: 'Exposure', min: 0.3, max: 2.5, step: 0.01, value: 1, live: true },
  { group: 'Microscope', key: 'flicker', label: 'Flicker', min: 0, max: 4, step: 0.01, value: 1, live: true },
  { group: 'Microscope', key: 'jitter', label: 'Frame jitter', min: 0, max: 6, step: 0.01, value: 1, live: true },
  { group: 'Microscope', key: 'creep', label: 'Specimen creep', min: 0, max: 80, step: 1, value: 12 },
  { group: 'Microscope', key: 'grain', label: 'Grain', min: 0, max: 1, step: 0.01, value: 0.2, live: true },
  { group: 'Microscope', key: 'bloom', label: 'Bloom', min: 0, max: 2, step: 0.01, value: 0.55, live: true },
  { group: 'Microscope', key: 'halation', label: 'Halation', min: 0, max: 2, step: 0.01, value: 0.35, live: true },
  { group: 'Microscope', key: 'ca', label: 'Colour fringing', min: 0, max: 0.03, step: 0.0005, value: 0.005, live: true },
  { group: 'Microscope', key: 'curvature', label: 'Soft edges', min: 0, max: 40, step: 0.5, value: 9, live: true },
  { group: 'Microscope', key: 'vignette', label: 'Vignette', min: 0, max: 1.5, step: 0.01, value: 0.6, live: true },
]
const DEFAULTS = Object.fromEntries(PARAMS.map((p) => [p.key, p.value]))
const PLAN_KEYS = PARAMS.filter((p) => !p.live).map((p) => p.key)

// ---------------------------------------------------------------------------
// colour families: one base colour -> four bead shades, each with its rim and highlight
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`
const BLACK = [0, 0, 0], WHITE = [255, 255, 255]
const bead = (c) => ({ color: css(c), dark: css(mix(c, BLACK, 0.86)), hi: css(mix(c, WHITE, 0.62)) })
const family = (hex) => {
  const c = hexRgb(hex)
  return [bead(c), bead(mix(c, WHITE, 0.22)), bead(mix(c, BLACK, 0.32)), bead(mix(c, WHITE, 0.78))]
}
let palKey = '', PAL = null
function palettes(p) {
  const k = [p.cCore, p.cTeal, p.cBlue, p.cLilac, p.cFur, p.cWall, p.cThread, p.cCilia].join()
  if (k === palKey) return PAL
  palKey = k
  const wall = hexRgb(p.cWall)
  PAL = {
    pink: family(p.cCore), teal: family(p.cTeal), blue: family(p.cBlue), lilac: family(p.cLilac),
    fur: family(p.cFur), cilia: family(p.cCilia),
    wall: bead(wall), wallDim: bead(mix(wall, BLACK, 0.25)),
    thread: bead(hexRgb(p.cThread)),
    tint: { pink: hexRgb(p.cCore), teal: hexRgb(p.cTeal), blue: hexRgb(p.cBlue), lilac: hexRgb(p.cLilac) },
    granules: [css(mix(hexRgb(p.cTeal), WHITE, 0.4)), css(mix(hexRgb(p.cCore), WHITE, 0.4)), '#e8f4ff', css(wall)],
  }
  return PAL
}
const TYPES = ['pink', 'teal', 'blue', 'lilac']

// metaball kernel: 1 at the lobe centre, 0 at its radius; the edge sits at 0.5
const kern = (u2) => (u2 >= 1 ? 0 : (1 - u2) * (1 - u2))
const EDGE = 0.5
const EDGE_K = Math.sqrt(1 - Math.sqrt(EDGE)) // where a lone lobe's edge sits, as a fraction of its radius

// a lobe's radius over time: swells fast then eases in; some overshoot and pull back
function lobeR(l, T, breathe) {
  const a = (T - l.born) / l.dur
  if (a <= 0) return 0
  const e = 1 - Math.pow(1 - clamp01(a), 2.3)
  const back = l.retract ? 1 - l.retract * smooth((a - 0.7) / 0.8) : 1
  return l.r * e * back * (1 + breathe * Math.sin(T * 0.9 + l.ph))
}

// ---------------------------------------------------------------------------
// The organism's plan is built once per seed, size and growth settings.
const cache = new Map()

function buildPlan(seed, W, H, q) {
  const key = `${seed}-${W}-${PLAN_KEYS.map((k) => q[k]).join(',')}`
  if (cache.has(key)) return cache.get(key)

  const rnd = makeRandom(seed * 104729 + 7)
  const R = (a, b) => a + rnd() * (b - a)
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
  const noise = makeNoise2(rnd)
  const S = W / 2560
  const mx = W / 2, my = H / 2
  const lobeMin = Math.min(q.lobeMin, q.lobeMax) * S, lobeMax = Math.max(q.lobeMin, q.lobeMax) * S

  // ---- lobes: a branching colony budding outward ----
  const lobes = []
  const root = { x: mx + R(-50, 50) * S, y: my + R(-50, 50) * S, r: q.rootSize * S / EDGE_K, born: 0, dur: q.swell * 1.07, type: 'pink', dir: R(0, TAU), gen: 0, kids: 0, ph: R(0, TAU) }
  lobes.push(root)
  const firstTypes = ['teal', 'blue', 'lilac', 'teal', 'blue', 'lilac']
  for (let tries = 0; tries < Math.max(1500, q.lobes * 20) && lobes.length < q.lobes; tries++) {
    // lobes further out are likelier to bud, so it keeps spreading
    let tot = 0
    const w = lobes.map((l) => {
      const v = l.kids < q.budsPerLobe ? 0.3 + (Math.hypot(l.x - mx, l.y - my) / (300 * S)) ** q.outward : 0
      tot += v
      return v
    })
    if (tot <= 0) break
    let k = rnd() * tot, parent = lobes[0]
    for (let i = 0; i < lobes.length; i++) { k -= w[i]; if (k <= 0) { parent = lobes[i]; break } }
    const dir = parent.gen === 0 ? R(0, TAU) : parent.dir + R(-q.branchAngle, q.branchAngle)
    const pr = parent.r * EDGE_K
    const rr = Math.max(lobeMin, Math.min(lobeMax, pr * R(0.6, 1.1) * (q.childSize / 0.85)))
    const dist = (pr * R(0.8, 1.1) + rr * R(0.5, 0.9)) * q.budDistance
    const x = parent.x + Math.cos(dir) * dist, y = parent.y + Math.sin(dir) * dist
    if (Math.hypot(x - mx, y - my) + rr > q.reach * S) continue
    // don't bury a new lobe inside ones that already exist
    if (lobes.some((o) => Math.hypot(o.x - x, o.y - y) < (o.r * EDGE_K + rr) * q.crowding)) continue
    const born = parent.born + (parent.dur * R(0.3, 0.6) + R(0, 0.8)) * q.budDelay
    if (born > q.lastBud) continue
    const type = parent.gen === 0 ? firstTypes[parent.kids % firstTypes.length] : rnd() < 1 - q.colourMix ? parent.type : pick(['teal', 'blue', 'lilac', 'pink'])
    parent.kids++
    lobes.push({
      x, y, r: rr / EDGE_K, born, dur: q.swell * R(0.6, 1.4), type, dir, gen: parent.gen + 1, kids: 0, ph: R(0, TAU),
      retract: rnd() < q.retract ? R(0.15, 0.35) : 0, parent,
    })
  }

  // centre the finished colony in frame (it starts from wherever that puts the first bead)
  if (q.centre) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const l of lobes) {
      const e = l.r * EDGE_K
      x0 = Math.min(x0, l.x - e); x1 = Math.max(x1, l.x + e)
      y0 = Math.min(y0, l.y - e); y1 = Math.max(y1, l.y + e)
    }
    const dx = mx - (x0 + x1) / 2, dy = my - (y0 + y1) / 2
    for (const l of lobes) { l.x += dx; l.y += dy }
  }

  // the field when everything is fully grown, and which lobe dominates a point
  const finalF = (x, y) => {
    let f = 0
    for (const l of lobes) {
      const rf = l.r * (l.retract ? 1 - l.retract : 1)
      const dx = x - l.x, dy = y - l.y
      f += kern((dx * dx + dy * dy) / (rf * rf))
    }
    return f
  }
  const owner = (x, y) => {
    let best = lobes[0], bv = -1
    for (const l of lobes) {
      const dx = x - l.x, dy = y - l.y
      const v = kern((dx * dx + dy * dy) / (l.r * l.r))
      if (v > bv) { bv = v; best = l }
    }
    return best
  }
  const byArea = []
  for (const l of lobes) for (let i = 0; i < Math.ceil((l.r / (100 * S)) ** 2); i++) byArea.push(l)
  const inLobe = (k0, k1) => () => {
    const l = pick(byArea)
    const a = R(0, TAU), d = l.r * Math.sqrt(R(k0 * k0, k1 * k1))
    return [l.x + Math.cos(a) * d, l.y + Math.sin(a) * d]
  }
  // strands start at the end nearer their lobe's centre, so they grow outward
  const orient = (it, l) => {
    const p = it.pts, n = p.length
    if (Math.hypot(p[n - 2] - l.x, p[n - 1] - l.y) < Math.hypot(p[0] - l.x, p[1] - l.y)) {
      const r = []
      for (let i = n - 2; i >= 0; i -= 2) r.push(p[i], p[i + 1])
      it.pts = r
      it.x0 = r[0]
      it.y0 = r[1]
    }
  }

  // ---- interior strands, coloured by the lobe they're in ----
  const interior = Object.fromEntries(TYPES.map((t) => [t, []]))
  for (const it of buildWorms(rnd, {
    count: q.strands, sample: inLobe(0, EDGE_K * 1.05), inside: (x, y) => finalF(x, y) > 0.56,
    step: 6.5 * S, minLen: Math.max(2, Math.round(q.strandLen * 0.26)), maxLen: q.strandLen, wiggle: q.crumple, freq: 0.7, colorAt: () => 0,
  })) {
    const l = owner(it.x0, it.y0)
    orient(it, l)
    const m = fbm(noise, it.x0 * 0.006 / S + 20, it.y0 * 0.006 / S, 3)
    it.pal = l.type === 'pink' ? (m > 0.5 ? 3 : m > 0.25 ? 1 : m > -0.05 ? 0 : 2) : m > 0.3 ? 3 : m > 0.05 ? 1 : m > -0.2 ? 0 : 2
    it.grow = R(0.7, 1.6)
    it.thr = 0.56
    interior[l.type].push(it)
  }

  // ---- fur: a fringe that leads the front (drawn under the body, so only the edge shows) ----
  const fur = buildWorms(rnd, {
    count: q.fur, sample: inLobe(EDGE_K * 0.6, 0.95), inside: (x, y) => { const f = finalF(x, y); return f > 0.14 && f < 0.7 },
    step: 7 * S, minLen: Math.max(2, Math.round(q.furLen * 0.3)), maxLen: q.furLen, wiggle: q.crumple, freq: 0.7,
    colorAt: (x, y) => { const m = fbm(noise, x * 0.004 / S, y * 0.004 / S, 2); return m > 0.28 ? 3 : m > 0.05 ? 1 : m > -0.2 ? 0 : 2 },
  })
  for (const it of fur) {
    orient(it, owner(it.x0, it.y0))
    it.grow = R(0.8, 1.8)
    it.thr = 0.3
  }

  // ---- threads: wander out ahead of a new lobe, later swallowed ----
  const threads = []
  for (const l of lobes) {
    const base = l.gen === 0 ? 4 : rnd() < 0.65 ? R(1, 3.99) : 0
    const n = Math.floor(base * q.threads)
    for (let i = 0; i < n; i++) {
      let h = (l.gen === 0 ? R(0, TAU) : l.dir) + R(-0.9, 0.9)
      let x = l.x + Math.cos(h) * l.r * 0.35, y = l.y + Math.sin(h) * l.r * 0.35
      const pts = [x, y]
      const sk = R(0, 300)
      const len = Math.round(R(0.3, 1) * q.threadLen)
      for (let s = 0; s < len; s++) {
        h += noise(sk, s * 0.07) * 0.22
        x += Math.cos(h) * 8 * S
        y += Math.sin(h) * 8 * S
        if (Math.hypot(x - mx, y - my) > 1220 * S) break
        pts.push(x, y)
      }
      threads.push({ pts, born: l.born + R(0, 0.6), dur: R(2.2, 4.5), sk })
    }
  }

  // ---- organelle rings, in some of the larger lobes ----
  const rings = []
  for (const l of lobes) {
    if (l.gen === 0 || l.type === 'pink' || l.r * EDGE_K < 120 * S || rnd() < 1 - q.rings) continue
    const rr = l.r * EDGE_K * R(0.28, 0.42)
    const lp = R(0, TAU)
    const ox = l.x + R(-0.15, 0.15) * l.r * EDGE_K, oy = l.y + R(-0.15, 0.15) * l.r * EDGE_K
    const paths = [0, 1].map((j) => {
      const pts = []
      for (let s = 0; s <= 100; s++) {
        const t = (s / 100) * TAU
        const d = rr * (1 + 0.12 * Math.sin(2 * t + lp) + 0.06 * Math.sin(3 * t)) - j * 13 * S
        pts.push(ox + Math.cos(t) * d * 1.15, oy + Math.sin(t) * d * 0.9)
      }
      return pts
    })
    rings.push({ paths, born: l.born + l.dur * 0.85 + R(0, 1) })
  }

  // ---- cilia on the outer lobes, once they've finished growing ----
  const cilia = []
  for (const l of lobes) {
    if (l.gen === 0) continue
    const n = Math.round(q.cilia * R(0.5, 1.5) * (l.kids ? 0.4 : 1))
    for (let i = 0; i < n; i++) {
      const a = l.dir + R(-1.4, 1.4)
      cilia.push({
        l, a, dir: a + R(-0.3, 0.3), len: R(90, 320) * S, bend: R(-0.5, 0.5), amp: R(0.12, 0.35),
        w: R(1.6, 3.4), ph: R(0, TAU), pal: rnd() < 0.8 ? 0 : 3, born: l.born + l.dur * R(0.7, 1.1),
      })
    }
  }

  // ---- static noise for the field, so the edges are ragged and creep ----
  const g = 12 * S
  const NX = Math.ceil(W / g) + 1, NY = Math.ceil(H / g) + 1
  const N0 = new Float32Array(NX * NY), N1 = new Float32Array(NX * NY)
  const ns = (0.006 / S) * q.edgeScale
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      N0[j * NX + i] = fbm(noise, i * g * ns, j * g * ns, 3)
      N1[j * NX + i] = fbm(noise, i * g * ns + 50, j * g * ns + 50, 3)
    }
  }
  const cellOf = (x, y) => Math.min(NY - 1, Math.max(0, Math.round(y / g))) * NX + Math.min(NX - 1, Math.max(0, Math.round(x / g)))
  for (const list of [...Object.values(interior), fur]) for (const it of list) it.cell = cellOf(it.x0, it.y0)

  const plan = { lobes, root, interior, fur, threads, rings, cilia, g, NX, NY, N0, N1, cellOf, finalF }
  cache.set(key, plan)
  // keep only the last few plans in memory
  while (cache.size > 6) cache.delete(cache.keys().next().value)
  return plan
}

// ---------------------------------------------------------------------------
// Marching squares: closed contour lines of the field at one level, as point lists.
function contours(F, NX, NY, g, lev) {
  const pt = new Map() // edge key -> [x, y]
  const adj = new Map() // edge key -> linked edge keys
  const at = (i, j) => F[j * NX + i]
  const hKey = (i, j) => (j * NX + i) * 2 // top edge of cell (i, j)
  const vKey = (i, j) => (j * NX + i) * 2 + 1 // left edge of cell (i, j)
  const edgePt = (k, i, j) => {
    if (pt.has(k)) return
    if (k & 1) { const a = at(i, j), b = at(i, j + 1); pt.set(k, [i * g, (j + (lev - a) / (b - a)) * g]) }
    else { const a = at(i, j), b = at(i + 1, j); pt.set(k, [(i + (lev - a) / (b - a)) * g, j * g]) }
  }
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, [])
    if (!adj.has(b)) adj.set(b, [])
    adj.get(a).push(b)
    adj.get(b).push(a)
  }
  for (let j = 0; j < NY - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const v0 = at(i, j), v1 = at(i + 1, j), v2 = at(i + 1, j + 1), v3 = at(i, j + 1)
      const c = (v0 > lev ? 8 : 0) | (v1 > lev ? 4 : 0) | (v2 > lev ? 2 : 0) | (v3 > lev ? 1 : 0)
      if (c === 0 || c === 15) continue
      const T = hKey(i, j), Rt = vKey(i + 1, j), B = hKey(i, j + 1), L = vKey(i, j)
      const E = new Map([[T, [i, j]], [Rt, [i + 1, j]], [B, [i, j + 1]], [L, [i, j]]])
      const seg = (a, b) => { edgePt(a, ...E.get(a)); edgePt(b, ...E.get(b)); link(a, b) }
      const mid = (v0 + v1 + v2 + v3) / 4 > lev
      switch (c) {
        case 1: case 14: seg(L, B); break
        case 2: case 13: seg(B, Rt); break
        case 3: case 12: seg(L, Rt); break
        case 4: case 11: seg(T, Rt); break
        case 6: case 9: seg(T, B); break
        case 7: case 8: seg(T, L); break
        case 5: if (mid) { seg(T, L); seg(B, Rt) } else { seg(T, Rt); seg(L, B) } break
        case 10: if (mid) { seg(T, Rt); seg(L, B) } else { seg(T, L); seg(B, Rt) } break
      }
    }
  }
  const seen = new Set()
  const loops = []
  for (const start of adj.keys()) {
    if (seen.has(start)) continue
    const out = []
    let prev = -1, cur = start
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur)
      const p = pt.get(cur)
      out.push(p[0], p[1])
      const nb = adj.get(cur)
      const next = nb[0] !== prev ? nb[0] : nb[1]
      prev = cur
      cur = next
    }
    if (out.length >= 8) {
      out.push(out[0], out[1])
      loops.push(out)
    }
  }
  return loops
}

// a short bump centred on t0
const pulse = (t, t0, width) => Math.exp(-(((t - t0) / width) ** 2))

// a repeatable 0..1 value per whole number (per-frame flicker without using random in draw)
const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

export default {
  name: 'Cell Section',
  duration: DURATION,
  background: '#040306',
  params: PARAMS,

  // `params` is the app's live settings object: "live" values are read every frame
  create({ width: W, height: H, random, params = {} }) {
    const p = params
    for (const k in DEFAULTS) if (p[k] === undefined) p[k] = DEFAULTS[k]
    const q = { ...p } // growth settings are fixed for this run
    const S = W / 2560
    const R = random.range
    const key = Math.floor(random() * 1e6)
    const PL = buildPlan(key, W, H, q)
    const { lobes, g, NX, NY, N0, N1, cellOf } = PL
    const noise = makeNoise2(makeRandom(key + 3))
    const scope = makeScope(W, H, key)
    const layerMain = sharedCanvas('cell-main', W, H)
    const ALL = [-1e9, -1e9, 1e9, 1e9]

    // this run's copies of the strands, so each can remember when it appeared
    const fresh = (list) => list.map((it) => ({ ...it, born: Infinity }))
    const interior = Object.fromEntries(TYPES.map((t) => [t, fresh(PL.interior[t])]))
    const fur = fresh(PL.fur)
    const watch = [...Object.values(interior).flat(), ...fur]

    const F = new Float32Array(NX * NY) // the living field, updated every step
    const fieldAt = (x, y) => F[cellOf(x, y)]

    let T = 0
    let frame = 0
    const creepX = wanderer(random, -q.creep * S, q.creep * S, 1.5, 4, 2, 2)
    const creepY = wanderer(random, -q.creep * S, q.creep * S, 1.5, 4, 2, 2)
    const hunt = wanderer(random, 0, 1, 0.5, 2.2, 7, 4)

    const particles = []
    for (let tries = 0; particles.length < q.granules && tries < q.granules * 60; tries++) {
      const x = R(0, W), y = R(0, H)
      if (PL.finalF(x, y) > 0.7) particles.push({ x, y, vx: 0, vy: 0, r: R(2.5, 7) * S, c: Math.floor(R(0, 4)), born: Infinity })
    }

    const updateField = () => {
      const cw = Math.cos(T * q.edgeDrift) * q.edgeNoise, sw = Math.sin(T * q.edgeDrift) * q.edgeNoise
      for (let i = 0; i < F.length; i++) F[i] = N0[i] * cw + N1[i] * sw
      for (const l of lobes) {
        const r = lobeR(l, T, q.breathe)
        if (r <= 0) continue
        const r2 = r * r
        const i0 = Math.max(0, Math.floor((l.x - r) / g)), i1 = Math.min(NX - 1, Math.ceil((l.x + r) / g))
        const j0 = Math.max(0, Math.floor((l.y - r) / g)), j1 = Math.min(NY - 1, Math.ceil((l.y + r) / g))
        for (let j = j0; j <= j1; j++) {
          const dy = j * g - l.y
          for (let i = i0; i <= i1; i++) {
            const dx = i * g - l.x
            F[j * NX + i] += kern((dx * dx + dy * dy) / r2)
          }
        }
      }
    }
    updateField()

    return {
      update(dt) {
        T += dt
        frame++
        creepX.step(dt)
        creepY.step(dt)
        hunt.step(dt)
        updateField()

        // strands appear once the living edge reaches them
        for (const it of watch) if (it.born === Infinity && F[it.cell] > it.thr) it.born = T

        for (const pt of particles) {
          if (pt.born === Infinity) { if (fieldAt(pt.x, pt.y) > 0.7) pt.born = T; continue }
          pt.vx += (random() - 0.5) * 900 * S * dt
          pt.vy += (random() - 0.5) * 900 * S * dt
          pt.vx *= Math.pow(0.08, dt)
          pt.vy *= Math.pow(0.08, dt)
          const nx = pt.x + pt.vx * dt, ny = pt.y + pt.vy * dt
          if (fieldAt(nx, ny) > 0.65) { pt.x = nx; pt.y = ny } else { pt.vx *= -0.5; pt.vy *= -0.5 }
        }
      },

      draw(ctx) {
        const C = palettes(p)
        const B = p.beadSize * S // bead size multiplier
        const hl = (pal) => (p.highlights ? pal : pal.map((c) => ({ ...c, hi: null })))
        const m = layerMain.getContext('2d')
        m.setTransform(1, 0, 0, 1, 0, 0)
        m.clearRect(0, 0, W, H)

        // specimen creep, and each timelapse frame sitting a hair off the last
        const jump = (hash(frame * 13 + 5) < 0.035 ? 9 : 1.6) * p.jitter
        m.translate(creepX.v + (hash(frame * 3 + 1) - 0.5) * jump * S, creepY.v + (hash(frame * 7 + 2) - 0.5) * jump * S)

        // threads wander out ahead (under everything, so the mass swallows them)
        if (p.threadAlpha > 0) {
          const th = []
          for (const t of PL.threads) {
            const k = smooth((T - t.born) / t.dur)
            if (k <= 0) continue
            const n = Math.max(2, Math.floor((t.pts.length / 2) * k))
            const pts = []
            for (let i = 0; i < n; i++) {
              const s = i / 40
              pts.push(t.pts[i * 2] + noise(t.sk + s, T * 0.4) * 6 * S * s, t.pts[i * 2 + 1] + noise(t.sk + 9 + s, T * 0.4) * 6 * S * s)
            }
            th.push(pts)
          }
          beadStroke(m, th, { w: 5 * B, ...hl([C.thread])[0], alpha: p.threadAlpha })
        }

        // the fur fringe leads the front
        if (p.furAlpha > 0) drawGrowing(m, fur, hl(C.fur), 8.5 * B, T, ALL, { alpha: p.furAlpha, gap: p.beadGap, sway: 1.5 * S * p.sway })

        // body: the current shape filled dark, with tinted patches per lobe
        const edge = contours(F, NX, NY, g, EDGE)
        const bodyPath = new Path2D()
        for (const L of edge) {
          bodyPath.moveTo(L[0], L[1])
          for (let i = 2; i < L.length; i += 2) bodyPath.lineTo(L[i], L[i + 1])
          bodyPath.closePath()
        }
        const bc = hexRgb(p.cBody)
        m.fillStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},${p.bodyDark})`
        m.fill(bodyPath, 'evenodd')
        m.save()
        m.clip(bodyPath, 'evenodd')
        if (p.tint > 0) {
          for (const l of lobes) {
            const r = lobeR(l, T, q.breathe)
            if (r <= 0) continue
            const c = C.tint[l.type]
            const gr = m.createRadialGradient(l.x, l.y, 0, l.x, l.y, r * 0.75)
            gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${p.tint})`)
            gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`)
            m.fillStyle = gr
            m.fillRect(l.x - r, l.y - r, r * 2, r * 2)
          }
        }
        // the core glows from underneath
        const rr = lobeR(PL.root, T, q.breathe) * EDGE_K
        if (rr > 0 && p.coreGlow > 0) {
          const c = C.tint.pink
          const hiC = mix(c, WHITE, 0.7)
          const glow = m.createRadialGradient(PL.root.x - rr * 0.3, PL.root.y - rr * 0.3, rr * 0.08, PL.root.x, PL.root.y, rr * 1.05)
          glow.addColorStop(0, `rgba(${hiC[0]},${hiC[1]},${hiC[2]},${Math.min(1, p.coreGlow)})`)
          glow.addColorStop(0.6, `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, p.coreGlow * 0.66)})`)
          glow.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`)
          m.fillStyle = glow
          m.fillRect(PL.root.x - rr * 1.1, PL.root.y - rr * 1.1, rr * 2.2, rr * 2.2)
        }
        m.restore()

        // interior strands, growing outward as the edge passes them
        if (p.insideAlpha > 0) {
          const o = { alpha: p.insideAlpha, gap: p.beadGap, sway: 1.2 * S * p.sway }
          drawGrowing(m, interior.teal, hl(C.teal), 7 * B, T, ALL, { ...o, alpha: p.insideAlpha * 0.95 })
          drawGrowing(m, interior.blue, hl(C.blue), 7.5 * B, T, ALL, o)
          drawGrowing(m, interior.lilac, hl(C.lilac), 6.5 * B, T, ALL, { ...o, alpha: p.insideAlpha * 0.9 })
          drawGrowing(m, interior.pink, hl(C.pink), 7.6 * B, T, ALL, o)
        }

        // granules
        if (p.granuleSize > 0) {
          C.granules.forEach((col, ci) => {
            m.fillStyle = col
            m.beginPath()
            for (const pt of particles) {
              if (pt.c !== ci) continue
              const k = smooth((T - pt.born) / 0.6) * p.granuleSize
              if (k <= 0) continue
              m.moveTo(pt.x + pt.r * k, pt.y)
              m.arc(pt.x, pt.y, pt.r * k, 0, TAU)
            }
            m.fill()
          })
        }

        // organelle rings draw round
        for (const r of PL.rings) {
          const k = smooth((T - r.born) / 1.4)
          if (k <= 0) continue
          beadStroke(m, r.paths.map((pts) => pts.slice(0, Math.max(4, Math.floor((pts.length / 2) * k)) * 2)), { w: 7.5 * B, ...hl([C.wall])[0], alpha: p.wallAlpha })
        }

        // walls: contour lines of the living shape, so they bend and merge as lobes join
        for (let i = Math.round(p.walls) - 1; i >= 0; i--) {
          const lines = i === 0 ? edge : contours(F, NX, NY, g, EDGE + i * p.wallSpacing)
          const fade = 1 - i * 0.18
          beadStroke(m, lines, { w: (8 - i) * B, ...hl([i > 1 ? C.wallDim : C.wall])[0], alpha: p.wallAlpha * fade })
        }

        // cilia sprout from finished lobes, beat fast and a bit strobed; they vanish if swallowed
        if (p.ciliaLen > 0) {
          const cil = [[], []]
          const strobe = (hash(frame * 11 + 3) - 0.5) * p.strobe
          for (const c of PL.cilia) {
            const gr = smooth((T - c.born) / 1.6)
            if (gr <= 0) continue
            const r0 = lobeR(c.l, T, q.breathe) * EDGE_K * 0.97
            let x = c.l.x + Math.cos(c.a) * r0, y = c.l.y + Math.sin(c.a) * r0
            if (fieldAt(x, y) > 0.68) continue
            const pts = [x, y]
            const segs = 24
            const step = (c.len * gr * p.ciliaLen) / segs
            const beat = smooth((T - c.born - 1) / 2)
            for (let j = 1; j <= segs; j++) {
              const s = j / segs
              const ang = c.dir + c.bend * s * gr + beat * c.amp * s * Math.sin(j * 0.32 - T * c.w * 2.2 * p.ciliaBeat + c.ph + strobe)
              x += Math.cos(ang) * step
              y += Math.sin(ang) * step
              pts.push(x, y)
            }
            cil[c.pal ? 1 : 0].push(pts)
          }
          const cp = hl(C.cilia)
          beadStroke(m, cil[0], { w: 6.5 * B, ...cp[0] })
          beadStroke(m, cil[1], { w: 6.5 * B, ...cp[3] })
        }

        // focus: autofocus drifting and correcting
        const mainBlur = p.focus + hunt.v * hunt.v * p.hunt
          + p.pulls * (6 * pulse(T, 6.4, 0.35) + 4 * pulse(T, 12.1, 0.3))
          + 2.5 * p.pulls * (1 - smooth(T / 1.2))

        // timelapse exposure flicker, with the odd brighter frame
        const flick = ((hash(frame * 17 + 9) - 0.5) * 0.05 + (hash(frame * 19 + 4) < 0.03 ? 0.07 : 0) + 0.04 * Math.sin(T * 0.7)) * p.flicker

        scope.compose(ctx, [{ canvas: layerMain, blur: mainBlur, alpha: 1 }], {
          frame,
          bg: p.cBg,
          exposure: p.exposure * (1 + flick),
          ca: p.ca,
          bloom: p.bloom,
          halation: p.halation,
          grain: p.grain,
          vignette: p.vignette,
          curvature: p.curvature,
        })
      },
    }
  },
}
