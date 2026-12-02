// Film settings shared by every test. Change them here and every test follows.
export const FILM = {
  width: 2560,
  height: 2560,
  fps: 30,
}

// Seeded random numbers. The same seed always gives the same "random" numbers,
// so a render matches the preview exactly and re-rendering gives identical frames.
export function makeRandom(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.range = (min, max) => min + next() * (max - min)
  return next
}

// 0-based frame number -> edit-style timecode, e.g. 00:03:17 (seconds:frames)
export function timecode(frame, fps = FILM.fps) {
  const s = Math.floor(frame / fps)
  const f = frame % fps
  const m = Math.floor(s / 60)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(m)}:${pad(s % 60)}:${pad(f)}`
}
