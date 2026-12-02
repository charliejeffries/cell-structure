// Where renders and saved looks go.
//
// On your Mac (npm run dev) the little dev server writes them into the project:
// renders/ and presets/. Once the tool is hosted online there is no server to write
// files, so instead:
//   - renders: Chrome asks you to pick a folder, and the frames are written straight
//     into it on your own computer
//   - looks: kept in this browser, with Export / Import to pass them around as a file.
//     Looks saved in presets/ when the site was built are included for everyone.

export const HOSTED = !import.meta.env.DEV

// ---------- saved looks ----------

const bundled = import.meta.glob('../presets/*.json', { eager: true, import: 'default' })
const bundledLooks = (test) => bundled[`../presets/${test}.json`] || {}
const looksKey = (test) => `121:looks:${test}`

export async function loadLooks(test) {
  if (!HOSTED) {
    try {
      return await (await fetch(`/__presets?test=${test}`)).json()
    } catch {
      return {}
    }
  }
  let own = {}
  try {
    own = JSON.parse(localStorage.getItem(looksKey(test)) || '{}')
  } catch {}
  return { ...bundledLooks(test), ...own }
}

export async function saveLooks(test, looks) {
  if (!HOSTED) {
    await fetch(`/__presets?test=${test}`, { method: 'POST', body: JSON.stringify(looks) })
    return
  }
  localStorage.setItem(looksKey(test), JSON.stringify(looks))
}

// ---------- PNG encoding in the browser ----------

const CRC = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const crc32 = (bytes) => {
  let c = -1
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}
export async function encodePNG(rgba, w, h) {
  const stride = w * 4
  const raw = new Uint8Array((stride + 1) * h) // each row starts with a 0 ("no filter")
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  // 'deflate' here is the zlib format PNG wants
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const ihdr = new Uint8Array(13)
  const iv = new DataView(ihdr.buffer)
  iv.setUint32(0, w)
  iv.setUint32(4, h)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))]
}

// ---------- render destinations ----------

// Ask where this render should go. Returns an object with writeSettings / writeFrame,
// or null if you cancelled the folder picker.
export async function openRenderTarget(test, run) {
  if (!HOSTED) {
    return {
      label: `renders/${test}/${run}`,
      async writeSettings(text) {
        await fetch(`/__settings?test=${test}&run=${run}`, { method: 'POST', body: text })
      },
      async writeFrame(n, rgba, w, h) {
        const res = await fetch(`/__frames?test=${test}&run=${run}&frame=${n}&w=${w}&h=${h}`, { method: 'POST', body: rgba })
        if (!res.ok) throw new Error(await res.text())
      },
    }
  }

  if (!('showDirectoryPicker' in window)) throw new Error('Rendering online needs Chrome or Edge (they can save into a folder you pick)')
  let root
  try {
    root = await window.showDirectoryPicker({ id: '121-renders', mode: 'readwrite', startIn: 'documents' })
  } catch (e) {
    if (e.name === 'AbortError') return null
    throw e
  }
  const dir = await (await root.getDirectoryHandle(test, { create: true })).getDirectoryHandle(run, { create: true })
  const write = async (name, parts) => {
    const file = await dir.getFileHandle(name, { create: true })
    const out = await file.createWritable()
    for (const p of parts) await out.write(p)
    await out.close()
  }
  return {
    label: `${root.name}/${test}/${run}`,
    writeSettings: (text) => write('settings.json', [text]),
    async writeFrame(n, rgba, w, h) {
      await write(`${test}_${String(n).padStart(4, '0')}.png`, await encodePNG(rgba, w, h))
    },
  }
}

// ---------- export / import looks as a file ----------

export function downloadJSON(name, data) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function pickJSON() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = async () => {
      try {
        resolve(input.files[0] ? JSON.parse(await input.files[0].text()) : null)
      } catch {
        reject(new Error('That file isn’t a looks file'))
      }
    }
    input.click()
  })
}
