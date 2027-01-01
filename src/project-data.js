// Import data only. Never mount, evaluate, or follow any URL from a dropped HTML file.
const format = 'creaseray/studio-1'
const numbers = {
  angle: [65, 135],
  relief: [0, 1.7],
  breakout: [0, 1.55],
  scale: [0.5, 1.44],
  x: [-1.7, 1.7],
  y: [-1.1, 1.1],
  yaw: [-18, 18],
  pitch: [-1.6, 1.6],
  zoom: [0.75, 1.45]
}
function check(valid) {
  if (!valid) throw Error('projectError')
}
function range(v, min, max) {
  check(Number.isFinite(v) && v >= min && v <= max)
  return v
}
function choice(v, values) {
  check(values.includes(v))
  return v
}
function encode(bytes) {
  const parts = []
  for (let i = 0; i < bytes.length; i += 24576)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))))
  return parts.join('')
}
function decode(str, n) {
  check(typeof str === 'string' && str.length === 4 * Math.ceil(n / 3))
  const raw = atob(str)
  check(raw.length === n)
  const bytes = new Uint8Array(n)
  for (let i = 0; i < n; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
export function snapshot({ art, state, phase, mode, language, playing, photo }) {
  const base = { format, art, state, phase, mode, language, playing }
  if (art === 'photo') {
    const { width, height, alpha, fields, color, picture, mode, focus } = photo
    base.photo = {
      width,
      height,
      alpha,
      picture,
      mode,
      focus,
      color: encode(color),
      fields: encode(fields)
    }
  }
  return base
}
export function restore(data) {
  check(data?.format === format)
  const { art, phase, language, mode, playing } = data
  choice(art, ['photo', 'silk', 'iris', 'frame'])
  choice(language, ['en', 'zh'])
  choice(mode, ['free', 'wide', 'vertical'])
  range(phase, 0, 1)
  check(typeof playing === 'boolean')
  const state = { stage: choice(data.state?.stage, ['dusk', 'gallery', 'night']) }
  for (const [key, bounds] of Object.entries(numbers)) state[key] = range(data.state[key], ...bounds)
  for (const key of ['whole', 'manual', 'background']) state[key] = choice(data.state[key], [true, false])
  let photo = null
  if (art === 'photo') {
    const { width, height, alpha, picture, mode, focus, color, fields } = data.photo
    for (const dim of [width, height]) check(Number.isInteger(dim) && dim >= 1 && dim <= 1024)
    check(typeof alpha === 'boolean' && typeof picture === 'boolean' && !(alpha && picture))
    check(!alpha || !state.whole)
    check(!picture || state.whole)
    check(Array.isArray(focus) && focus.length === 3)
    range(focus[0], -0.5, 0.5)
    range(focus[1], -0.5, 0.5)
    range(focus[2], 1, 2.65)
    choice(mode, ['alpha', 'model', 'depth-assisted', 'scene'])
    const n = width * height * 4
    photo = {
      width,
      height,
      alpha,
      picture,
      mode,
      focus,
      color: decode(color, n),
      fields: decode(fields, n)
    }
  }
  return { art, state, phase, language, mode, playing, photo }
}
export const marker = '<script type="application/json" id="studio-project">'
export async function readProject(file) {
  check(file.size > 0 && file.size < 24 * 1024 * 1024)
  const text = await file.text()
  const i = text.indexOf(marker),
    j = text.indexOf('</script>', i + marker.length)
  check(i >= 0 && j > i)
  return restore(JSON.parse(text.slice(i + marker.length, j)))
}
