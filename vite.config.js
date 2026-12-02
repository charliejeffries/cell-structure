import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

// Turn raw RGBA pixels into a PNG file (done here rather than in the browser,
// because the browser runs out of memory holding hundreds of big PNGs).
const CRC = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
const crc32 = (buf) => {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function encodePNG(rgba, w, h) {
  const stride = w * 4
  const raw = Buffer.alloc((stride + 1) * h)
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// A browser page can't write files onto your computer by itself.
// This small plugin gives the dev server a "/__frames" address: the page
// sends it one PNG per frame, and it saves the PNG into the renders/ folder.
function frameSaver() {
  const clean = (s) => String(s || '').replace(/[^\w-]/g, '')

  return {
    name: 'frame-saver',
    configureServer(server) {
      server.middlewares.use('/__frames', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        const url = new URL(req.url, 'http://localhost')
        const test = clean(url.searchParams.get('test'))
        const run = clean(url.searchParams.get('run'))
        const frame = parseInt(url.searchParams.get('frame'), 10)
        if (!test || !run || !Number.isFinite(frame)) {
          res.statusCode = 400
          return res.end('missing test, run or frame')
        }

        const chunks = []
        req.on('data', (c) => chunks.push(c))
        req.on('end', () => {
          // e.g. renders/01_spring_dart/2026-11-26_1150/01_spring_dart_0001.png
          const dir = path.resolve('renders', test, run)
          fs.mkdirSync(dir, { recursive: true })
          const file = path.join(dir, `${test}_${String(frame).padStart(4, '0')}.png`)
          const body = Buffer.concat(chunks)
          const w = parseInt(url.searchParams.get('w'), 10), h = parseInt(url.searchParams.get('h'), 10)
          // with w and h, the page sent raw pixels; otherwise it sent a finished PNG
          fs.writeFileSync(file, w && h ? encodePNG(body, w, h) : body)
          res.end(path.relative(process.cwd(), file))
        })
      })

      // The settings a render was made with, saved next to its frames.
      server.middlewares.use('/__settings', (req, res) => {
        const url = new URL(req.url, 'http://localhost')
        const test = clean(url.searchParams.get('test'))
        const run = clean(url.searchParams.get('run'))
        if (req.method !== 'POST' || !test || !run) {
          res.statusCode = 400
          return res.end()
        }
        const chunks = []
        req.on('data', (c) => chunks.push(c))
        req.on('end', () => {
          const dir = path.resolve('renders', test, run)
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, 'settings.json'), Buffer.concat(chunks))
          res.end('ok')
        })
      })

      // Saved looks for each test, kept in presets/<test>.json in the project.
      server.middlewares.use('/__presets', (req, res) => {
        const url = new URL(req.url, 'http://localhost')
        const test = clean(url.searchParams.get('test'))
        if (!test) {
          res.statusCode = 400
          return res.end()
        }
        const file = path.resolve('presets', `${test}.json`)
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          return res.end(fs.existsSync(file) ? fs.readFileSync(file) : '{}')
        }
        if (req.method === 'POST') {
          const chunks = []
          req.on('data', (c) => chunks.push(c))
          req.on('end', () => {
            let data
            try {
              data = JSON.parse(Buffer.concat(chunks).toString())
            } catch {
              res.statusCode = 400
              return res.end('not valid JSON')
            }
            fs.mkdirSync(path.dirname(file), { recursive: true })
            fs.writeFileSync(file, JSON.stringify(data, null, 2))
            res.end('ok')
          })
          return
        }
        res.statusCode = 405
        res.end()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), frameSaver()],
})
