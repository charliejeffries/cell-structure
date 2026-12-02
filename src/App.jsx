import { useEffect, useRef, useState } from 'react'
import { FILM, makeRandom, timecode } from './film.js'
import ParamPanel from './ParamPanel.jsx'
import { openRenderTarget } from './storage.js'

// Every file in src/tests/ shows up in the list automatically, sorted by filename.
const modules = import.meta.glob('./tests/*.js', { eager: true })
const TESTS = Object.entries(modules)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([file, mod]) => ({ id: file.split('/').pop().replace('.js', ''), ...mod.default }))

const DT = 1 / FILM.fps

function paint(ctx, test, sim, w, h) {
  ctx.clearRect(0, 0, w, h)
  if (test.background && test.background !== 'transparent') {
    ctx.fillStyle = test.background
    ctx.fillRect(0, 0, w, h)
  }
  ctx.save()
  sim.draw(ctx)
  ctx.restore()
}

function runStamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// a test's slider values: its defaults, with whatever was last used in this browser on top
const defaultsOf = (test) => Object.fromEntries((test.params || []).map((p) => [p.key, p.value]))
const storeKey = (test) => `121:values:${test.id}`
function loadValues(test) {
  try {
    return { ...defaultsOf(test), ...JSON.parse(localStorage.getItem(storeKey(test)) || '{}') }
  } catch {
    return defaultsOf(test)
  }
}

export default function App() {
  const canvasRef = useRef(null)
  const simRef = useRef(null)
  const frameRef = useRef(0)
  const paramsRef = useRef({}) // the live settings object the running test reads every frame
  const rebuildTimer = useRef(0)
  const [testId, setTestId] = useState(TESTS[TESTS.length - 1]?.id)
  const [seed, setSeed] = useState(1)
  const [playing, setPlaying] = useState(true)
  const [frame, setFrame] = useState(0)
  const [half, setHalf] = useState(true) // preview at half size so heavy tests play smoothly
  const [render, setRender] = useState(null) // { done, total, folder } while/after rendering
  const [values, setValues] = useState({})
  const [look, setLook] = useState('') // name of the saved look last loaded or saved

  const test = TESTS.find((t) => t.id === testId)
  const totalFrames = Math.round(test.duration * FILM.fps)
  const rendering = render && !render.error && render.done < render.total
  const pw = half ? FILM.width / 2 : FILM.width
  const ph = half ? FILM.height / 2 : FILM.height

  const makeSim = (w, h) => test.create({ width: w, height: h, random: makeRandom(seed), params: paramsRef.current })

  // Rebuild the simulation and run it up to a frame, then show that frame.
  const goTo = (target) => {
    const sim = makeSim(pw, ph)
    for (let f = 0; f < target; f++) sim.update(DT)
    simRef.current = sim
    frameRef.current = target
    setFrame(target)
    paint(canvasRef.current.getContext('2d'), test, sim, pw, ph)
  }
  const reset = () => goTo(0)

  // switching test: load its settings
  useEffect(() => {
    const v = loadValues(test)
    paramsRef.current = { ...v }
    setValues(v)
    setLook('')
  }, [testId])

  useEffect(() => {
    goTo(Math.min(frameRef.current, totalFrames - 1))
  }, [testId, seed, half])

  // Jump to any frame: re-run the simulation from the start up to that frame.
  const scrubTo = (target) => {
    setPlaying(false)
    goTo(target)
  }

  // A slider moved. Live ones just change the next frame drawn; the others change
  // how the thing grows, so it's regrown up to the current frame (once dragging pauses).
  const setParam = (key, value) => {
    const def = test.params.find((p) => p.key === key)
    paramsRef.current[key] = value
    const next = { ...paramsRef.current }
    setValues(next)
    localStorage.setItem(storeKey(test), JSON.stringify(next))
    if (def.live) {
      if (!playing) paint(canvasRef.current.getContext('2d'), test, simRef.current, pw, ph)
    } else {
      clearTimeout(rebuildTimer.current)
      rebuildTimer.current = setTimeout(() => goTo(frameRef.current), 160)
    }
  }

  // Replace every setting at once (loading a saved look, or resetting).
  const applyAll = (v, newSeed) => {
    paramsRef.current = { ...defaultsOf(test), ...v }
    setValues({ ...paramsRef.current })
    localStorage.setItem(storeKey(test), JSON.stringify(paramsRef.current))
    if (newSeed !== undefined && newSeed !== seed) setSeed(newSeed) // the seed effect regrows it
    else goTo(frameRef.current)
  }

  // Preview playback: one simulation step per 1/30 s of real time, looping at the end.
  useEffect(() => {
    if (!playing || rendering) return
    let raf
    let last = performance.now()
    let acc = 0
    const tick = (now) => {
      acc += Math.min(now - last, 250) / 1000
      last = now
      let stepped = false
      while (acc >= DT) {
        acc -= DT
        if (frameRef.current >= totalFrames - 1) {
          simRef.current = makeSim(pw, ph)
          frameRef.current = 0
        } else {
          simRef.current.update(DT)
          frameRef.current++
        }
        stepped = true
      }
      if (stepped) {
        paint(canvasRef.current.getContext('2d'), test, simRef.current, pw, ph)
        setFrame(frameRef.current)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, rendering, testId, seed, totalFrames, half])

  // Render: always full size, on its own canvas, saving every frame as a PNG in order.
  // Where the frames go is up to storage.js (the project's renders/ folder on your Mac,
  // or a folder you pick when the tool is online). `resume` carries on a stopped
  // render into the same folder, from the frame it stopped at.
  const startRender = async (resume = null) => {
    setPlaying(false)
    const run = resume ? resume.run : `${runStamp()}_seed${seed}${look ? '_' + look.replace(/[^\w-]/g, '') : ''}`
    let target = resume?.target
    if (!target) {
      try {
        target = await openRenderTarget(test.id, run)
      } catch (e) {
        setRender({ done: 0, total: totalFrames, run, error: e.message, noResume: true })
        return
      }
      if (!target) return // folder picker cancelled
      // keep a record of exactly what made this render
      await target.writeSettings(JSON.stringify({ test: test.id, seed, look: look || null, values: paramsRef.current }, null, 2))
    }
    const folder = target.label
    const from = resume ? resume.done : 0
    const W = FILM.width, H = FILM.height
    const full = document.createElement('canvas')
    full.width = W
    full.height = H
    const fctx = full.getContext('2d', { willReadFrequently: true })
    const view = canvasRef.current.getContext('2d')
    const sim = makeSim(W, H)
    for (let f = 1; f <= from; f++) sim.update(DT) // catch the simulation up
    setRender({ done: from, total: totalFrames, folder, run, target })

    for (let f = from; f < totalFrames; f++) {
      if (f > 0 && f !== from) sim.update(DT)
      frameRef.current = f
      paint(fctx, test, sim, W, H)
      view.drawImage(full, 0, 0, pw, ph)
      try {
        await target.writeFrame(f + 1, fctx.getImageData(0, 0, W, H).data, W, H)
      } catch (e) {
        setRender({ done: f, total: totalFrames, folder, run, target, error: e.message || String(e) })
        return
      }
      setFrame(f)
      setRender({ done: f + 1, total: totalFrames, folder, run, target })
    }
    reset()
  }

  return (
    <div className="app">
      <aside>
        <h1>121 Film Tests</h1>
        <p className="spec">{FILM.width}×{FILM.height} · {FILM.fps} fps · PNG sequence</p>
        <ul>
          {TESTS.map((t) => (
            <li key={t.id}>
              <button className={t.id === testId ? 'active' : ''} disabled={rendering} onClick={() => setTestId(t.id)}>
                {t.name}
                <span>{t.duration}s · {Math.round(t.duration * FILM.fps)} frames</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main>
        <div className="stage">
          <canvas ref={canvasRef} width={pw} height={ph} className={test.background === 'transparent' ? 'checker' : ''} />
        </div>

        <input
          className="scrub"
          type="range"
          min={0}
          max={totalFrames - 1}
          value={frame}
          disabled={rendering}
          onChange={(e) => scrubTo(parseInt(e.target.value, 10))}
        />

        <div className="controls">
          <button disabled={rendering} onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
          <button disabled={rendering} onClick={reset}>Restart</button>
          <span className="tc">{timecode(frame)} <small>frame {frame + 1} / {totalFrames}</small></span>
          <label>
            Seed
            <input type="number" value={seed} disabled={rendering} onChange={(e) => setSeed(parseInt(e.target.value, 10) || 0)} />
          </label>
          <button disabled={rendering} onClick={() => setHalf((h) => !h)}>Preview: {half ? 'Half size' : 'Full size'}</button>
          {render?.error && !render.noResume && (
            <button disabled={rendering} onClick={() => startRender(render)}>Resume render</button>
          )}
          <button className="render" disabled={rendering} onClick={() => startRender()}>
            {rendering ? `Rendering ${render.done} / ${render.total}` : 'Render PNG sequence'}
          </button>
        </div>

        {render && (
          <p className="status">
            {render.error
              ? render.noResume ? render.error : `Render stopped at frame ${render.done + 1}: ${render.error}`
              : rendering
                ? `Saving frames into ${render.folder}`
                : `Done: ${render.total} frames saved in ${render.folder}`}
          </p>
        )}
      </main>

      {test.params && (
        <ParamPanel
          test={test}
          values={values}
          seed={seed}
          look={look}
          setLook={setLook}
          disabled={rendering}
          onChange={setParam}
          onApply={applyAll}
        />
      )}
    </div>
  )
}
