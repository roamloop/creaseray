import { Vector3 } from 'three'
import { rigFor, panelPoint, unfold } from './rig.js'
import { paper } from './paper.js'
export async function printOrStrip({ kind, state, phase, view, signal, progress }) {
  const rig = rigFor(state)
  if (kind === 'rig')
    return {
      name: 'rig.json',
      blob: new Blob([JSON.stringify(rig, null, 2) + '\n'], { type: 'application/json' })
    }
  progress('saving', 15)
  const pixels = await view.printPlate(state, phase, rig)
  signal.throwIfAborted()
  progress('saving', 74)
  const [l, r, h] = rig.pixels,
    w = l + r
  if (kind === 'strip') {
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0)
    return { name: 'strip.png', blob: await canvas.convertToBlob({ type: 'image/png' }) }
  }
  const rgb = new Uint8Array(w * h * 3)
  for (let i = 0, j = 0; i < pixels.length; i += 4) {
    rgb[j++] = pixels[i]
    rgb[j++] = pixels[i + 1]
    rgb[j++] = pixels[i + 2]
  }
  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  signal.throwIfAborted()
  return {
    name: kind === 'letter' ? 'fold-letter.pdf' : 'fold.pdf',
    blob: new Blob([paper({ w, h }, rig, kind === 'letter' ? 'letter' : 'a4', data)], {
      type: 'application/pdf'
    })
  }
}

// A small inverse projection of the actual controller pixels. Use the same
// measured eye as the PDF and sample across both plates, even off axis.
export function designView(rig, width, height) {
  const [l, r, h] = rig.pixels,
    w = l + r
  const eye = new Vector3(...rig.eye)
  const forward = eye.clone().negate().normalize()
  const right = forward
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize()
  const up = right.clone().cross(forward)
  let focal = Infinity
  for (const s of [0, 0.5, 1])
    for (const t of [0, 1]) {
      const d = new Vector3(...panelPoint(rig, s, t)).sub(eye)
      const z = d.dot(forward)
      focal = Math.min(focal, (width * z) / Math.abs(d.dot(right)), (height * z) / Math.abs(d.dot(up)))
    }
  focal *= 0.456
  const point = new Vector3()
  const map = new Int32Array(width * height).fill(-1)
  const xyz = [0, 0, 0]
  for (let i = 0; i < map.length; i++) {
    point
      .copy(forward)
      .addScaledVector(right, ((i % width) + 0.5 - width * 0.5) / focal)
      .addScaledVector(up, (height * 0.5 - Math.floor(i / width) - 0.5) / focal)
      .multiplyScalar(8000)
      .add(eye)
      .toArray(xyz)
    const [u, v] = unfold(rig, xyz)
    if (u >= 0 && u < 1 && v >= 0 && v < 1) map[i] = Math.floor(v * h) * w + Math.floor(u * w)
  }
  return (canvas, strip) => {
    const image = new ImageData(width, height)
    const words = new Uint32Array(image.data.buffer)
    const pixels = new Uint32Array(strip.buffer, strip.byteOffset, strip.byteLength / 4)
    for (let i = 0; i < map.length; i++) if (map[i] >= 0) words[i] = pixels[map[i]]
    canvas.getContext('2d').putImageData(image, 0, 0)
  }
}
const projections = new WeakMap()
export async function previewPlate(view, state, phase, canvas, active) {
  const rig = rigFor(state)
  const job = await view.openPlate(state, rig)
  try {
    if (!active()) return
    const pixels = await job.draw(phase)
    if (!active()) return
    const key = JSON.stringify(rig)
    if (projections.get(canvas)?.key !== key)
      projections.set(canvas, { key, paint: designView(rig, canvas.width, canvas.height) })
    projections.get(canvas).paint(canvas, pixels)
    canvas.dataset.fit = job.fit.map(k => k.toFixed(6)).join(',')
    canvas.dataset.phase = String(Math.round(phase * 6000))
  } finally {
    job.dispose()
  }
}
