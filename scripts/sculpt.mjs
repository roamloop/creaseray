// Offline orthographic sculpture baker. All units are local and +Z faces the lens.
// No premade art, texture downloads or training data. The paired PNG stores (height, mask, 0).
import sharp from 'sharp'
import { limitSlopes } from '../src/slope.js'
import { mkdir } from 'node:fs/promises'
export const {
  PI,
  sin,
  cos,
  tan,
  acos,
  asin,
  atan2,
  hypot,
  exp,
  pow,
  sqrt,
  min,
  max,
  abs,
  floor,
  ceil,
  round,
  sign
} = Math
export const TAU = PI * 2,
  sat = x => min(1, max(0, x)),
  lerp = (a, b, x) => a + (b - a) * x
export function smooth(a, b, v) {
  const x = sat((v - a) / (b - a))
  return x * x * (3 - 2 * x)
}
export const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
export const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]
export const norm = a => mul(a, 1 / (sqrt(dot(a, a)) || 1))
export const fract = a => a - floor(a)
export const gauss = x => exp(-x * x)
export const hash = (x, y) => fract(sin(x * 127.1 + y * 311.7) * 43758.5453123)
export function noise(x, y) {
  const a = floor(x),
    b = floor(y),
    u = smooth(0, 1, x - a),
    v = smooth(0, 1, y - b)
  return lerp(lerp(hash(a, b), hash(a + 1, b), u), lerp(hash(a, b + 1), hash(a + 1, b + 1), u), v)
}
export function curve(points, t) {
  const n = points.length - 1,
    p = sat(t) * n,
    i = min(n - 1, floor(p)),
    u = p - i
  const a = points[max(0, i - 1)],
    b = points[i],
    c = points[i + 1],
    d = points[min(n, i + 2)]
  return b.map(
    (q, k) =>
      q +
      u *
        0.5 *
        (c[k] - a[k] + u * (2 * a[k] - 5 * q + 4 * c[k] - d[k] + u * (3 * (q - c[k]) + d[k] - a[k])))
  )
}
export const spinY = ([x, y, z], t) => [x * cos(t) + z * sin(t), y, -x * sin(t) + z * cos(t)]
export const spinX = ([x, y, z], t) => [x, y * cos(t) - z * sin(t), y * sin(t) + z * cos(t)]
export const spinZ = ([x, y, z], t) => [x * cos(t) - y * sin(t), x * sin(t) + y * cos(t), z]
export const light = norm([-0.3, 0.8, 0.65]),
  fill = norm([0.85, 0.2, 0.45]),
  edge = norm([-0.85, 0.58, -0.2])
export const spec = (n, h, s) => pow(max(0, dot(n, h)), s)
export function studio(n, base, gloss = 0.35, metal = 0.1) {
  let [x, y, z] = n,
    ref = [2 * x * z, 2 * y * z, 2 * z * z - 1]
  const a = dot(n, light),
    b = dot(n, fill),
    l = dot(n, edge)
  const body = mul(base, 0.52 + 0.5 * max(-0.3, a) + 0.22 * max(0, b) + 0.23 * max(0, l))
  const white = [255, 251, 247],
    ice = [154, 221, 255]
  let env = mix([35, 20, 28], [131, 178, 224], smooth(-0.25, 0.8, ref[1]))
  env = add(
    env,
    white,
    1.25 * smooth(0.3, 0.35, ref[1]) * smooth(0.84, 0.79, ref[1]) * smooth(0.6, 0.4, ref[0])
  )
  env = add(
    env,
    white,
    1.8 * smooth(0.12, 0.07, abs(ref[0] - 0.77)) * smooth(-0.68, -0.3, ref[1]) * smooth(0.61, 0.38, ref[1])
  )
  env = add(env, ice, 0.9 * smooth(-0.01, -0.075, ref[1]) * smooth(-0.33, -0.24, ref[1]))
  env = add(env, white, 1.25 * pow(1 - z, 3))
  const bright =
    spec(n, [-0.29, 0.56, 0.776], 60) +
    spec(n, [0.65, 0.09, 0.756], 85) +
    0.55 * spec(n, [-0.6, -0.23, 0.765], 130)
  let c = mix(
    body,
    env.map((v, i) => (v * base[i]) / 220),
    metal
  )
  return add(
    add(c, white, gloss * (0.7 * bright + 0.14 * max(0, a) ** 4)),
    ice,
    gloss * (1 - z) ** 2 * 0.88
  )
}

export class Sculpture {
  constructor(name, W, H, width, range, ss = 2) {
    this.name = name
    this.W = W
    this.H = H
    this.ss = ss
    this.width = width
    this.range = range
    this.w = W * ss
    this.h = H * ss
    this.k = this.w / width
    this.depth = new Float32Array(this.w * this.h).fill(-1e5)
    this.color = new Uint8ClampedArray(this.w * this.h * 3)
  }
  surface(n, m, pos, paint) {
    const w = this.w,
      h = this.h,
      k = this.k,
      z = this.depth,
      col = this.color
    const pts = []
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          v = j / m,
          p = pos(u, v)
        pts.push({ p, x: p[0] * k + w / 2 - 0.5, y: h / 2 - p[1] * k - 0.5, u, v })
      }
    const stride = n + 1
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const q = j * stride + i,
          P = pts[q]
        const a = sub(pts[i < n ? q + 1 : q].p, pts[i ? q - 1 : q].p)
        const b = sub(pts[j < m ? q + stride : q].p, pts[j ? q - stride : q].p)
        P.n = norm(cross(a, b))
      }
    function tri(a, b, c) {
      const bx = b.x - a.x,
        by = b.y - a.y,
        cx = c.x - a.x,
        cy = c.y - a.y,
        den = bx * cy - by * cx
      if (abs(den) < 1e-9) return
      const xmin = max(0, ceil(min(a.x, b.x, c.x))),
        xmax = min(w - 1, floor(max(a.x, b.x, c.x)))
      const ymin = max(0, ceil(min(a.y, b.y, c.y))),
        ymax = min(h - 1, floor(max(a.y, b.y, c.y)))
      const x1 = cy / den,
        y1 = -cx / den,
        x2 = -by / den,
        y2 = bx / den
      const na = a.n,
        nb = b.n,
        nc = c.n
      for (let y = ymin; y <= ymax; y++)
        for (let x = xmin; x <= xmax; x++) {
          const s = (x - a.x) * x1 + (y - a.y) * y1,
            t = (x - a.x) * x2 + (y - a.y) * y2,
            r = 1 - s - t
          if (r < -0.000001 || s < -0.000001 || t < -0.000001) continue
          const ix = y * w + x,
            d = a.p[2] * r + b.p[2] * s + c.p[2] * t
          if (d < z[ix]) continue
          let N = norm([
            na[0] * r + nb[0] * s + nc[0] * t,
            na[1] * r + nb[1] * s + nc[1] * t,
            na[2] * r + nb[2] * s + nc[2] * t
          ])
          if (N[2] < 0) N = mul(N, -1)
          const C = paint(
            a.u * r + b.u * s + c.u * t,
            a.v * r + b.v * s + c.v * t,
            N,
            (x + 0.5 - w / 2) / k,
            (h / 2 - y - 0.5) / k,
            d
          )
          if (!C) continue
          z[ix] = d
          col[ix * 3] = C[0]
          col[ix * 3 + 1] = C[1]
          col[ix * 3 + 2] = C[2]
        }
    }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const q = j * stride + i
        tri(pts[q], pts[q + 1], pts[q + stride])
        tri(pts[q + stride], pts[q + 1], pts[q + 1 + stride])
      }
  }
  orb(c, r, shade, transform = p => p, res = 64) {
    if (typeof r === 'number') r = [r, r, r]
    this.surface(
      res,
      res / 2,
      (u, v) => {
        const a = u * TAU,
          b = (v - 0.5) * PI * 0.9999999
        return transform(plus(c, [r[0] * cos(a) * cos(b), r[1] * sin(b), r[2] * sin(a) * cos(b)]))
      },
      shade
    )
  }
  tube(line, radius, shade, n = 80, m = 14, up = [0, 0, 1]) {
    this.surface(
      n,
      m,
      (u, v) => {
        const dir = norm(sub(line(min(1, u + 0.0001)), line(max(0, u - 0.0001))))
        const a = norm(cross(dir, up)),
          b = cross(dir, a),
          r = typeof radius === 'number' ? radius : radius(u)
        return add(add(line(u), a, r * cos(v * TAU)), b, r * sin(v * TAU))
      },
      shade
    )
  }
  async finish() {
    const {
      ss,
      W,
      H,
      w,
      h,
      depth: z,
      color: col,
      name,
      range: [near, far]
    } = this
    const count = W * H,
      rgb = Buffer.alloc(count * 3),
      data = Buffer.alloc(count * 3),
      th = ss * ss
    const cover = new Uint8Array(count)
    let lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < count; i++) {
      const x = i % W,
        y = floor(i / W)
      let a = 0,
        d = 0,
        r = 0,
        g = 0,
        b = 0
      for (let j = 0; j < ss; j++)
        for (let k = 0; k < ss; k++) {
          const n = (ss * y + j) * w + x * ss + k
          if (z[n] < -1e4) continue
          a++
          d += z[n]
          r += col[3 * n]
          g += col[3 * n + 1]
          b += col[3 * n + 2]
        }
      if (a) {
        cover[i] = 1
        data[i * 3] = round(sat((d / a - near) / (far - near)) * 255)
        data[i * 3 + 1] = round((255 * a) / th)
        rgb[i * 3] = round(r / a)
        rgb[i * 3 + 1] = round(g / a)
        rgb[i * 3 + 2] = round(b / a)
        lo = min(lo, d / a)
        hi = max(hi, d / a)
      }
    }
    // Extend the boundary conditions past the mask. Displaced triangles that straddle
    // the silhouette keep their front depth even on a reduced mobile vertex grid.
    for (let pass = 1; pass <= 20; pass++) {
      const sign = pass % 2 ? 1 : -1
      for (let j = 0; j < count; j++) {
        const i = sign > 0 ? j : count - 1 - j
        if (cover[i]) continue
        for (const n of [i + 1, i - 1, i - W, i + W]) {
          if (!cover[n] || cover[n] > pass) continue
          cover[i] = pass + 1
          rgb[i * 3] = rgb[n * 3]
          rgb[i * 3 + 1] = rgb[n * 3 + 1]
          rgb[i * 3 + 2] = rgb[n * 3 + 2]
          data[i * 3] = data[n * 3]
          break
        }
      }
    }
    limitSlopes(data, cover, W, H, 3, 1.65)
    const raw = { width: W, height: H, channels: 3 }
    await mkdir('public/art', { recursive: true })
    await sharp(rgb, { raw })
      .webp({ quality: 96, smartSubsample: true })
      .toFile('public/art/' + name + '.webp')
    await sharp(data, { raw })
      .png({ compressionLevel: 9 })
      .toFile('public/art/' + name + '-da.png')
    console.log(name, 'depth', lo.toFixed(3), hi.toFixed(3))
  }
}
export async function contact(name, layers) {
  const inputs = []
  for (const layer of layers) {
    const mask = await sharp('public/art/' + layer + '-da.png')
      .extractChannel(1)
      .toBuffer()
    const rgba = await sharp('public/art/' + layer + '.webp')
      .joinChannel(mask)
      .png()
      .toBuffer()
    inputs.push({ input: rgba })
  }
  const { width, height } = await sharp(inputs[0].input).metadata()
  const comp = sharp({ create: { width, height, channels: 4, background: '#00000000' } }).composite(inputs)
  const combined = await comp.png().toBuffer()
  await sharp(combined)
    .trim({ threshold: 4 })
    .resize({ width: 168, height: 140, fit: 'contain', background: '#00000000' })
    .webp({ quality: 93 })
    .toFile('public/art/' + name + '-sm.webp')
  if (process.env.CR_PEEK)
    await sharp(combined)
      .flatten({ background: '#174153' })
      .resize({ width: 1040 })
      .png()
      .toFile(process.env.CR_PEEK + '/' + name + '.png')
}
