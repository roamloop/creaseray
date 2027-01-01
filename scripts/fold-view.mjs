import sharp from 'sharp'
import { Vector3 } from 'three'
import { panelPoint, unfold } from '../src/rig.js'

// Offline optical check. Only the exported pixels and JSON enter this view.
// Cast rays through a virtual image plane and sample the intersected panel.
// No studio meshes, city, light field, crop correction or retouching.
export async function foldedPhoto(strip, rig, path, width = 1440, height = 780) {
  const { data, info } = await sharp(strip).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width,
    h = info.height
  const rgb = Buffer.alloc(width * height * 3)
  const origin = new Vector3(...rig.eye)
  const forward = origin.clone().negate().normalize()
  const right = forward
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize()
  const up = right.clone().cross(forward).normalize()
  let focal = Infinity
  for (const u of [0, 0.5, 1])
    for (const v of [0, 1]) {
      const d = new Vector3(...panelPoint(rig, u, v)).sub(origin)
      const z = d.dot(forward)
      focal = Math.min(focal, (width * z) / Math.abs(d.dot(right)), (height * z) / Math.abs(d.dot(up)))
    }
  focal *= 0.456
  const raster = new Vector3()
  const point = [0, 0, 0]
  const background = [16, 18, 24]
  const read = (x, y, c) => data[3 * (x + y * w) + c]
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      raster.copy(forward)
      raster.addScaledVector(right, (i + 0.5 - width / 2) / focal)
      raster.addScaledVector(up, (height / 2 - j - 0.5) / focal)
      raster.multiplyScalar(8000).add(origin).toArray(point)
      const [u, v] = unfold(rig, point)
      const at = 3 * (j * width + i)
      if (u < 0 || u > 1 || v < 0 || v > 1) {
        for (let c = 0; c < 3; c++) rgb[at + c] = background[c]
        continue
      }
      const x = Math.max(0, Math.min(w - 1, u * w - 0.5)),
        y = Math.max(0, Math.min(h - 1, v * h - 0.5))
      const x0 = Math.floor(x),
        x1 = Math.min(x0 + 1, w - 1),
        fx = x - x0
      const y0 = Math.floor(y),
        y1 = Math.min(y0 + 1, h - 1),
        fy = y - y0
      for (let c = 0; c < 3; c++) {
        const top = read(x0, y0, c) * (1 - fx) + read(x1, y0, c) * fx
        const bottom = read(x0, y1, c) * (1 - fx) + read(x1, y1, c) * fx
        rgb[at + c] = Math.round(top * (1 - fy) + bottom * fy)
      }
    }
  await sharp(rgb, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(path)
}
