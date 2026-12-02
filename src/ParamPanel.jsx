import { useEffect, useRef, useState } from 'react'
import { loadLooks, saveLooks as storeLooks, downloadJSON, pickJSON } from './storage.js'

// The slider panel on the right. Each test lists its own sliders (its `params`);
// this just draws them in groups, plus saving and loading named looks.

const fmt = (p, v) => {
  if (p.type === 'toggle' || p.type === 'color') return v
  const decimals = Math.max(0, -Math.floor(Math.log10(p.step || 1)))
  return Number(v).toFixed(Math.min(decimals, 4))
}

// a typed-in number: applied on Enter or when you click away, so half-typed values don't jump
function NumberBox({ p, value, disabled, onChange }) {
  const [text, setText] = useState(null) // null while not being edited
  const cancel = useRef(false)
  const commit = () => {
    const v = parseFloat(text)
    if (!cancel.current && text !== null && Number.isFinite(v)) onChange(p.key, v)
    cancel.current = false
    setText(null)
  }
  return (
    <input
      className="val"
      type="text"
      inputMode="decimal"
      value={text ?? fmt(p, value)}
      disabled={disabled}
      onFocus={(e) => { setText(fmt(p, value)); e.target.select() }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.target.blur()
        if (e.key === 'Escape') { cancel.current = true; e.target.blur() }
      }}
    />
  )
}

function Row({ p, value, onChange, disabled }) {
  const reset = () => onChange(p.key, p.value)
  const changed = value !== p.value
  return (
    <div className={`row ${changed ? 'changed' : ''}`}>
      <label title={`Double-click to reset (${p.value})${p.live ? '' : ' · regrows the organism'}`} onDoubleClick={reset}>
        {p.label}
        {!p.live && <i>●</i>}
      </label>
      {p.type === 'color' ? (
        <>
          <input type="color" value={value} disabled={disabled} onChange={(e) => onChange(p.key, e.target.value)} />
          <span className="val">{value}</span>
        </>
      ) : p.type === 'toggle' ? (
        <input type="checkbox" checked={!!value} disabled={disabled} onChange={(e) => onChange(p.key, e.target.checked ? 1 : 0)} />
      ) : (
        <>
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.step}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(p.key, parseFloat(e.target.value))}
          />
          <NumberBox p={p} value={value} disabled={disabled} onChange={onChange} />
        </>
      )}
    </div>
  )
}

export default function ParamPanel({ test, values, seed, look, setLook, disabled, onChange, onApply }) {
  const [looks, setLooks] = useState({})
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('121:open') || 'null') || { Growth: true, Look: true, Colour: true } } catch { return {} }
  })

  // saved looks: presets/<test>.json on your Mac, or this browser when online (see storage.js)
  useEffect(() => {
    loadLooks(test.id).then(setLooks)
  }, [test.id])
  const saveLooks = (next) => {
    setLooks(next)
    return storeLooks(test.id, next)
  }
  const exportLooks = () => downloadJSON(`121_${test.id}_looks.json`, looks)
  const importLooks = async () => {
    try {
      const data = await pickJSON()
      if (!data) return
      const added = Object.keys(data).filter((n) => data[n] && data[n].values)
      if (!added.length) return window.alert('No looks found in that file')
      saveLooks({ ...looks, ...Object.fromEntries(added.map((n) => [n, data[n]])) })
      window.alert(`Added ${added.length} look${added.length > 1 ? 's' : ''}: ${added.join(', ')}`)
    } catch (e) {
      window.alert(e.message)
    }
  }

  const saveAs = () => {
    const name = window.prompt('Name this look', look || '')
    if (!name) return
    saveLooks({ ...looks, [name]: { seed, values } })
    setLook(name)
  }
  const load = (name) => {
    if (!looks[name]) return
    setLook(name)
    onApply(looks[name].values, looks[name].seed)
  }
  const remove = () => {
    if (!look || !looks[look] || !window.confirm(`Delete the saved look "${look}"?`)) return
    const next = { ...looks }
    delete next[look]
    saveLooks(next)
    setLook('')
  }
  const toggle = (g) => {
    const next = { ...open, [g]: !open[g] }
    setOpen(next)
    localStorage.setItem('121:open', JSON.stringify(next))
  }

  const groups = []
  for (const p of test.params) {
    let g = groups.find((x) => x.name === p.group)
    if (!g) groups.push((g = { name: p.group, params: [] }))
    g.params.push(p)
  }

  return (
    <section className="panel">
      <div className="looks">
        <select value={looks[look] ? look : ''} disabled={disabled} onChange={(e) => load(e.target.value)}>
          <option value="">{Object.keys(looks).length ? 'Saved looks…' : 'No saved looks yet'}</option>
          {Object.keys(looks).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <div className="buttons">
          <button disabled={disabled} onClick={saveAs}>Save look…</button>
          <button disabled={disabled || !looks[look]} onClick={remove}>Delete</button>
          <button disabled={disabled} onClick={() => { setLook(''); onApply({}) }}>Reset all</button>
        </div>
        <div className="buttons">
          <button disabled={disabled || !Object.keys(looks).length} onClick={exportLooks}>Export looks</button>
          <button disabled={disabled} onClick={importLooks}>Import looks</button>
        </div>
        <p className="hint">● regrows the organism · double-click a name to reset it</p>
      </div>

      {groups.map((g) => (
        <div key={g.name} className="group">
          <button className="group-head" onClick={() => toggle(g.name)}>
            <span>{open[g.name] ? '▾' : '▸'}</span> {g.name}
          </button>
          {open[g.name] && g.params.map((p) => (
            <Row key={p.key} p={p} value={values[p.key] ?? p.value} onChange={onChange} disabled={disabled} />
          ))}
        </div>
      ))}
    </section>
  )
}
