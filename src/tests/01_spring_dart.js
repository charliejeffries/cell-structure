// TEST 01: Spring Dart
// A handful of circles dart between random points on springs, overshooting
// and correcting, so the motion feels nudged and erratic rather than looping.
//
// Every test file in this folder follows the same shape:
//   name, duration (seconds), background ('transparent' for an alpha channel)
//   create() sets up the starting state and returns:
//     update(dt)  moves everything forward by one frame (dt = 1/30 s)
//     draw(ctx)   paints the current state onto the 2560x2560 canvas

export default {
  name: 'Spring Dart',
  duration: 10,
  background: '#000000',

  create({ width, height, random }) {
    const margin = width * 0.08
    const pick = () => ({
      x: random.range(margin, width - margin),
      y: random.range(margin, height - margin),
    })

    const dots = Array.from({ length: 7 }, () => {
      const p = pick()
      return {
        x: p.x, y: p.y, vx: 0, vy: 0,
        target: pick(),
        wait: random.range(0.2, 1.2),           // seconds until it picks a new target
        r: random.range(width * 0.015, width * 0.05),
        shade: Math.round(random.range(120, 255)),
      }
    })

    return {
      update(dt) {
        for (const d of dots) {
          d.wait -= dt
          if (d.wait <= 0) {
            d.target = pick()
            d.wait = random.range(0.3, 1.6)
          }
          // spring pulls toward the target, damping lets it overshoot a little
          const stiffness = 28
          const damping = 5.5
          d.vx += ((d.target.x - d.x) * stiffness - d.vx * damping) * dt
          d.vy += ((d.target.y - d.y) * stiffness - d.vy * damping) * dt
          d.x += d.vx * dt
          d.y += d.vy * dt
        }
      },

      draw(ctx) {
        for (const d of dots) {
          ctx.fillStyle = `rgb(${d.shade},${d.shade},${d.shade})`
          ctx.beginPath()
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
          ctx.fill()
        }
      },
    }
  },
}
