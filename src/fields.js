// The worker is the only place where raw input pixels and neural outputs meet.
import { limitSlopes } from './slope.js'
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export function fit(w, h) {
  if (!Number.isFinite(w + h) || w < 1 || h < 1) throw new Error('decode')
  const k = Math.min(1, 1024 / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}
export function dimensions(header) {
  const d = new DataView(header)
  if (d.byteLength < 32) return null
  if (d.getUint32(0) === 0x89504e47) return [d.getUint32(16), d.getUint32(20)]
  if (d.getUint16(0) === 0xffd8) {
    let offset = 2
    while (offset + 9 < d.byteLength && d.getUint8(offset) === 255) {
      const marker = d.getUint8(offset + 1)
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker))
        return [d.getUint16(offset + 7), d.getUint16(offset + 5)]
      if (marker === 218) break
      offset += 2 + d.getUint16(offset + 2)
    }
  }
  if (d.getUint32(0) === 0x52494646 && d.getUint32(8) === 0x57454250) {
    const kind = d.getUint32(12)
    if (kind === 0x56503858)
      return [1 + (d.getUint32(24, true) & 0xffffff), 1 + (d.getUint32(27, true) & 0xffffff)]
    if (kind === 0x56503820) return [d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff]
    if (kind === 0x5650384c) {
      const bits = d.getUint32(21, true)
      return [1 + (bits & 16383), 1 + ((bits >>> 14) & 16383)]
    }
  }
  if (d.getUint16(0) === 0x424d) return [d.getInt32(18, true), Math.abs(d.getInt32(22, true))]
  return null
}
export async function readPhoto(blob) {
  if (!blob || !blob.size || blob.size > 64 * 1024 * 1024) throw new Error('size')
  const meta = dimensions(await blob.slice(0, 131072).arrayBuffer())
  const options = { imageOrientation: 'from-image', resizeQuality: 'high' }
  if (meta) {
    if (meta[0] * meta[1] > 110e6) throw new Error('size')
    // Preserve rotated JPEG orientation by specifying a single decoder axis.
    if (Math.max(...meta) > 1024) {
      if (meta[0] >= meta[1]) options.resizeWidth = 1024
      else options.resizeHeight = 1024
    }
  }
  const image = await createImageBitmap(blob, options)
  try {
    // Some decoders round a single-axis resize up by one pixel. Match the
    // original ratio while respecting EXIF quarter turns.
    const rotated = meta && meta[0] > meta[1] !== image.width > image.height
    const [w, h] = meta ? fit(...(rotated ? [meta[1], meta[0]] : meta)) : fit(image.width, image.height)
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, w, h)
    const color = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer)
    let empty = 0,
      filled = 0
    for (let i = 3; i < color.length; i += 4) {
      if (color[i] < 96) empty++
      if (color[i] > 160) filled++
    }
    if (!filled) throw new Error('empty')
    return { width: w, height: h, color, alpha: empty > w * h * 0.002 }
  } finally {
    image.close()
  }
}
export function nativeMask(color) {
  const mask = new Uint8Array(color.length / 4)
  for (let i = 0; i < mask.length; i++) mask[i] = color[4 * i + 3]
  return mask
}
export function maskBounds(mask, w, h) {
  let left = w,
    right = -1,
    top = h,
    bottom = -1,
    count = 0
  for (let i = 0; i < w * h; i++)
    if (mask[i] >= 128) {
      const x = i % w,
        y = (i / w) | 0
      count++
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  return { left, right, bottom, top, count, ratio: count / (w * h) }
}
function percentile(hist, q) {
  let i = 0,
    sum = 0
  for (; i < 255; i++) {
    sum += hist[i]
    if (sum >= q) return i
  }
  return i
}
function distances(mask, w, h) {
  // Two chamfer sweeps close the volume of flat product photos. They also
  // allow discarding background depth readings right on the antialiased edge.
  const d = new Float32Array(w * h)
  let far = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = x + y * w
      if (mask[i] < 128) continue
      d[i] = Math.min(x ? d[i - 1] + 1 : 1, y ? d[i - w] + 1 : 1, x && y ? d[i - w - 1] + 1.414 : 2)
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = x + y * w
      d[i] = Math.min(
        d[i],
        x < w - 1 ? d[i + 1] + 1 : 1,
        y < h - 1 ? d[i + w] + 1 : 1,
        x < w - 1 && y < h - 1 ? d[i + w + 1] + 1.414 : 2
      )
      far = Math.max(far, d[i])
    }
  return [d, Math.max(1, far)]
}
// Separable, clamped edge filter with constant work per pixel. The broad
// field is only for an unbroken landscape or the fringe of an extracted
// subject. Fine surface normals still come from the GPU bilateral passes.
export function smoothDepth(values, w, h, radius) {
  const tmp = new Float32Array(w * h)
  function sweep(src, dst, length, rows, step, jump) {
    for (let row = 0; row < rows; row++) {
      const start = row * jump
      const at = k => src[start + clamp(k, 0, length - 1) * step]
      let sum = at(0) * radius
      for (let j = 0; j <= radius; j++) sum += at(j)
      for (let j = 0; j < length; j++) {
        dst[start + j * step] = sum / (radius * 2 + 1)
        sum += at(j + radius + 1) - at(j - radius)
      }
    }
  }
  const out = new Float32Array(w * h)
  for (let n = 0; n < 2; n++) {
    sweep(n ? out : values, tmp, w, h, 1, w)
    sweep(tmp, out, h, w, w, 1)
  }
  return out
}

// Protect a coherent cutout. If confidence is diffuse or the mask splinters
// into filaments, require independent depth evidence before lifting it.
export function selectMatte(mask, depth, w, h) {
  const n = w * h
  let count = 0,
    firm = 0,
    ambiguous = 0,
    perimeter = 0
  for (let i = 0; i < n; i++) {
    const a = mask[i]
    if (a >= 128) count++
    if (a >= 230) firm++
    if (a > 35 && a < 220) ambiguous++
    if (a >= 128 !== (i >= w && mask[i - w] >= 128)) perimeter++
    if (a >= 128 !== (i % w !== 0 && mask[i - 1] >= 128)) perimeter++
  }
  const scene = { mode: 'scene', mask }
  if (count < n * 0.01 || count > n * 0.955) return scene
  const ragged = perimeter / Math.sqrt(count)
  if (ambiguous < count * 0.35 && firm > count * 0.68 && ragged < 26) return { mode: 'model', mask }
  if (!depth) return scene

  // Otsu's split is helpful for a product at a distinct distance. The
  // near region must contain most of the original high confidence pixels
  // and substantial common area. A horizon or a stray lamp rarely qualifies.
  const bins = new Uint32Array(256)
  let sum = 0,
    squares = 0
  for (const z of depth) {
    bins[z]++
    sum += z
    squares += z * z
  }
  let best = 0,
    split = 0,
    pop = 0,
    total = 0
  for (let z = 0; z < 255; z++) {
    pop += bins[z]
    total += bins[z] * z
    if (!pop || pop === n) continue
    const diff = total / pop - (sum - total) / (n - pop)
    const gain = pop * (n - pop) * diff * diff
    if (gain > best) {
      best = gain
      split = z
    }
  }
  if (best < 0.68 * (n * squares - sum * sum) || !best) return scene
  let start = split + 1
  while (start < 255 && !bins[start]) start++
  split = (split + start) / 2
  let seeds = 0,
    overlap = 0,
    near = 0,
    both = 0,
    edge = 0
  for (let i = 0; i < n; i++) {
    const inside = depth[i] > split
    if (mask[i] > 175) {
      seeds++
      if (inside) overlap++
    }
    if (inside) {
      near++
      if (mask[i] >= 128) both++
    }
    if (inside !== (i >= w && depth[i - w] > split)) edge++
    if (inside !== (i % w !== 0 && depth[i - 1] > split)) edge++
  }
  if (
    near < n * 0.023 ||
    near > n * 0.9 ||
    seeds === 0 ||
    overlap < seeds * 0.86 ||
    both < near * 0.265 ||
    edge > 16 * Math.sqrt(near)
  )
    return scene
  const region = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const coverage = clamp(0.5 + (depth[i] - split) / 36)
    region[i] = Math.round(255 * coverage * coverage * (3 - 2 * coverage))
  }
  return { mode: 'depth-assisted', mask: region }
}

export function prepare(photo, mask, depth) {
  const { width: w, height: h, color } = photo
  const { mode, mask: accepted } = photo.alpha ? { mode: 'alpha', mask } : selectMatte(mask, depth, w, h)
  mask = accepted
  let box = maskBounds(mask, w, h)
  const picture = mode === 'scene'
  if (picture) {
    mask.fill(255)
    box = maskBounds(mask, w, h)
  }
  const { left, right, bottom, top, count } = box
  const cx = (left + right + 1) / (2 * w) - 0.5,
    cy = 0.5 - (top + bottom + 1) / (2 * h)
  const k = clamp(Math.min(w / (right - left + 1), h / (bottom - top + 1)), 1, 2.65)
  const [dist, far] = distances(mask, w, h)
  const hist = new Uint32Array(256)
  if (depth) for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) hist[depth[i]]++
  const low = percentile(hist, count * 0.049),
    high = percentile(hist, count * 0.974)
  const useDepth = depth && high - low > 5
  const fields = new Uint8Array(w * h * 4)
  // Never use a background reading at a hair or whisker as a height
  // sample. Grow reliable object depths out to the silhouette instead.
  const inset = Math.max(1, Math.min(far * 0.22, Math.min(w, h) * 0.033))
  const coverage = new Uint16Array(mask.length)
  const queue = new Int32Array(mask.length)
  let head = 0,
    tail = 0
  for (let i = 0; i < mask.length; i++) {
    const d = dist[i],
      j = i * 4
    const puff = Math.sqrt(clamp(d / far))
    const z = useDepth ? clamp((depth[i] - low) / (high - low)) : puff
    const shape = useDepth ? 0.77 * z + 0.23 * puff : puff
    fields[j] = Math.round(255 * (0.075 + 0.85 * shape))
    fields[j + 1] = mask[i]
    // Retain a separate, unclipped field for landscape / whole-scene mode.
    fields[j + 2] = depth ? depth[i] : Math.round(255 * puff)
    fields[j + 3] = 255
    if (d >= inset) {
      coverage[i] = 1
      queue[tail++] = i
    }
  }
  // Extend only depth over the contour so no off-object vertex dives backwards.
  // The render texture gets a separate colour extension in edgeColors().
  const grow = (n, from) => {
    if (coverage[n]) return
    coverage[n] = coverage[from] + 1
    fields[4 * n] = fields[4 * from]
    queue[tail++] = n
  }
  while (head < tail) {
    const i = queue[head++]
    if (coverage[i] > inset + 28) break
    if (i % w > 0) grow(i - 1, i)
    if (i % w !== w - 1) grow(i + 1, i)
    if (i >= w) grow(i - w, i)
    if (i < w * (h - 1)) grow(i + w, i)
  }
  if (useDepth && !picture) {
    const raw = new Uint8Array(w * h)
    for (let i = 0; i < raw.length; i++) raw[i] = fields[i * 4]
    const soft = smoothDepth(raw, w, h, Math.max(2, Math.round(inset * 0.87)))
    for (let i = 0; i < raw.length; i++) {
      const mix = clamp(1.42 - dist[i] / (2.22 * inset))
      fields[4 * i] = Math.round(raw[i] + mix * (soft[i] - raw[i]))
    }
  }
  if (!picture) limitSlopes(fields, coverage, w, h, 4, (1.47 * 1024) / Math.max(w, h))
  return { width: w, height: h, color, fields, focus: [cx, cy, k], picture, mode, alpha: photo.alpha }
}

// A few stray hairs at a border aren't a reason to reframe a photograph.
// Count connected edge runs with support just inside the image. These are
// crop flags only. An edge never supplies the subject's X coordinate.
export function cropEdges({ fields, width: w, height: h }) {
  const contact = (n, start, step, inward) => {
    let run = 0,
      total = 0
    for (let j = 0; j < n; j++) {
      const i = start + j * step
      if (fields[i * 4 + 1] > 90 && fields[(i + inward) * 4 + 1] > 110) {
        if (++run >= Math.max(3, Math.ceil(n * 0.014))) return 1
        total++
      } else run = 0
    }
    return +(total > n * 0.06)
  }
  const dx = Math.min(w - 1, 2),
    dy = Math.min(h - 1, 2) * w
  return [
    contact(h, 0, w, dx),
    contact(h, w - 1, w, -dx),
    contact(w, w * (h - 1), 1, -dy),
    contact(w, 0, 1, dy)
  ]
}

// Build a separate straight-colour texture before the GPU makes mipmaps.
// Search out from firm foreground to supply local colour on *both* sides
// of a hair. Preserve the original RGB for the backdrop, export and edits.
export function edgeColors({ width: w, height: h, fields, color, alpha, picture }) {
  if (picture) return color
  const out = color.slice()
  const distance = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let start = 0,
    end = 0
  for (let i = 0; i < w * h; i++) {
    if (fields[4 * i + 1] < 241) continue
    distance[i] = 1
    const x = i % w
    if (
      (x && fields[4 * i - 3] < 241) ||
      (x + 1 < w && fields[4 * i + 5] < 241) ||
      fields[4 * (i - w) + 1] < 241 ||
      fields[4 * (i + w) + 1] < 241
    )
      queue[end++] = i
  }
  // Interpolate a nearby clean colour; compensate less on nearly opaque
  // strands and on native PNG edges which already have independent alpha.
  const pad = (n, from) => {
    if (distance[n]) return
    const d = (distance[n] = distance[from] + 1)
    const a = fields[n * 4 + 1] / 255
    const mix = alpha ? clamp(1 - a * 4) : clamp((1 - a) * 1.18)
    for (let k = 0; k < 3; k++) {
      const x = 4 * n + k
      out[x] = Math.round(color[x] + mix * (out[4 * from + k] - color[x]))
    }
    if (d < 11) queue[end++] = n
  }
  while (start < end) {
    const i = queue[start++]
    if (i % w) pad(i - 1, i)
    if (i % w < w - 1) pad(i + 1, i)
    if (i >= w) pad(i - w, i)
    if (i < w * (h - 1)) pad(i + w, i)
  }
  return out
}

// When opposite sides or a head and a side are cropped there is no free
// contour to bring across the roof. Start with the whole relief inside
// the lip. Keep the matte so the photographer can still choose or edit it.
export function preferInset(photo) {
  if (photo.picture) return true
  if (photo.alpha) return false
  const [left, right, , top] = cropEdges(photo)
  return !!((left && right) || (top && (left || right)))
}

// Editing coverage must not re-centre the lens or change heights in the
// rest of the sculpture. Only new paint needs an extended depth reading.
export function refinedPhoto(photo, mask) {
  const { width, height, fields, color } = photo
  if (mask.length !== width * height) throw Error('mask')
  const depth = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    depth[i] = fields[4 * i + 2]
    if (photo.alpha) mask[i] = Math.min(mask[i], color[4 * i + 3])
  }
  if (!maskBounds(mask, width, height).count) throw Error('mask')
  const fresh = prepare({ width, height, color, alpha: true }, mask, depth)
  for (let i = 0; i < mask.length; i++) if (fields[4 * i + 1] > 20) fresh.fields[i * 4] = fields[i * 4]
  return { ...photo, fields: fresh.fields }
}
