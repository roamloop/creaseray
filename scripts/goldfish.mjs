// Veiltail. The body is swept along a curved spine. Fins have individually
// modelled lobes, scalloped edges and branching rays. No image inputs.
import {
  Sculpture,
  contact,
  PI,
  TAU,
  atan2,
  sin,
  cos,
  floor,
  max,
  min,
  abs,
  exp,
  sqrt,
  pow,
  hypot,
  lerp,
  sat,
  smooth,
  mix,
  curve,
  mul,
  add,
  dot,
  norm,
  noise,
  hash,
  gauss,
  fract,
  light,
  spec
} from './sculpt.mjs'
const quality = Number(process.env.CR_SS || 3)
const gold = [255, 126, 12],
  sun = [255, 221, 120],
  cream = [255, 249, 217],
  red = [239, 35, 4],
  blood = [129, 6, 9]
const cast = name => new Sculpture(name, 1440, 960, 10, [-2.94, 3.04], quality)
const spine = [
  [-1.926, -0.102, -1.426, 0.327, 0.172],
  [-1.38, -0.13, -1.39, 0.506, 0.46],
  [-0.69, -0.1, -1.13, 0.84, 0.66],
  [0.03, 0.12, -0.71, 1.31, 1.13],
  [0.86, 0.24, -0.32, 1.68, 1.47],
  [1.61, 0.19, 0.1, 1.67, 1.54],
  [2.28, 0.13, 0.67, 1.42, 1.39],
  [2.86, 0.06, 1.23, 1.14, 1.17],
  [3.26, 0.06, 1.75, 0.76, 0.81],
  [3.42, -0.05, 2.06, 0.37, 0.45],
  [3.45, -0.11, 2.2, 0.045, 0.045]
]
function body(u, a) {
  const [x, y, z, h, r] = curve(spine, u)
  const yaw = lerp(0.43, 0.94, smooth(0.48, 1, u))
  const vertical = sin(a),
    wide = cos(a) * r
  // A shallow crescent overlaps the fork. Avoid a flat cap where
  // the last row of scales meets the upper and lower rays.
  const fork = (1 - smooth(0, 0.124, u)) * (0.184 - 0.46 * vertical * vertical)
  return [x + fork - sin(yaw) * wide, y + h * vertical, z + cos(yaw) * wide]
}
function shimmer(N, base, s = 0.5) {
  const x = N[0],
    y = N[1],
    z = N[2]
  const diffuse = 0.75 + 0.38 * dot(N, light) + 0.085 * max(0, -x)
  const soft = spec(N, [-0.34, 0.62, 0.7074], 15)
  const glare = spec(N, [0.355, 0.71, 0.608], 180) + 0.67 * spec(N, [-0.48, 0.56, 0.675], 65)
  const blue = [148, 233, 255]
  let c = mul(base, diffuse)
  c = add(c, sun, max(0, 0.175 * y))
  c = add(c, [255, 244, 225], s * (glare + 0.16 * soft))
  c = add(c, blue, s * (0.07 + pow(1 - z, 3)) * (0.26 + 0.85 * max(0, -y)))
  c = add(c, cream, s * 0.6 * smooth(0.35, 0.03, z) * smooth(-0.6, 0.42, y))
  return c
}
function scales(u, v, N, x, y) {
  const a = (v - 0.5) * TAU,
    sa = sin(a)
  const behind = smooth(0.63, 0.568, u + 0.024 * cos(2.5 * a))
  const row = a * 11.72 + u * 1.26 + sin(u * 8) * 0.42 + 0.39 * noise(u * 14, a * 4.1)
  const col = (u * 0.73 + 0.27 * (1 - (1 - u) ** 2)) * 36.7 - 1.35 * sa + 0.52 * noise(22 * u, a * 4.7)
  const i = floor(row),
    j = floor(col + 0.5 * (i % 2))
  let ry = fract(row) - 0.5,
    rx = fract(col + 0.5 * (i % 2))
  let dist = rx - 1.44 * ry * ry
  if (dist < 0) {
    dist++
    rx++
  }
  const id = hash(j - (rx >= 1 ? 1 : 0), i)
  const g = hash(x * 2e3, y * 2e3)
  const feather = noise(x * 42, y * 49) - 0.5
  const seam = gauss((dist - 0.04 + 0.058 * feather) * (14 + 5 * id))
  const specular = gauss((dist - 0.13) * 8) * (0.3 + 0.7 * id)
  const under = gauss((dist - 0.96) * 10)
  const local = (0.066 + 0.154 * id) * behind
  const H = norm([N[0] + local * (0.9 - dist - 0.4 * seam), N[1] - 0.27 * behind * ry, N[2]])
  // Benigoi red cap, mother-of-pearl belly and irregular white islands.
  const n =
    noise(u * 13, sa * 3.2) * 0.52 +
    noise(u * 33, sa * 7) * 0.23 +
    noise(u * 55, sa * 17) * 0.12 +
    0.16 * id * behind
  const cap = smooth(0.36, 0.53, u) * smooth(0.23, 0.48, sa + u * 0.42)
  let white = smooth(
    0.68,
    0.803,
    n + 0.2 * gauss((u - 0.46) * 14) - 0.06 * gauss((u - 0.72) * 20) - 0.3 * cap
  )
  white = max(white, smooth(-0.33, -0.61, sa + 0.15 * sin(u * 11) + 0.33 * (n - 0.47)))
  const tint = 0.34 + 0.24 * sin(13 * u + sa * 4) + 0.32 * sa + 0.38 * (n - 0.4)
  const saturation = sat(tint + 0.074 * g + 0.38 * id * behind)
  let C = mix([197, 12, 2], [255, 88, 2], saturation)
  C = mix(C, [199, 19, 8], 0.42 * smooth(0.65, 1, sa) + 0.16 * gauss((u - 0.59) * 21))
  C = mix(C, mix([194, 120, 71], cream, 0.49 + 0.49 * sa + 0.21 * id), white)
  // The gill plate overlaps the scale lattice.
  const gill = u - 0.643 + 0.095 * (1 - cos(2 * a)) - 0.016 * sin(3 * a)
  const etch = gauss(gill * 190) * smooth(-0.61, 0.04, sa) * smooth(0.78, 0.1, sa)
  C = mul(C, 1 - 0.37 * etch + 0.11 * gauss((gill - 0.018) * 64))
  // Mottled pigment and a second arc under the translucent gill cover.
  // Both follow the body rather than a circle pasted onto the portrait.
  const cheek = smooth(0.56, 0.69, u)
  const freckles = noise(x * 16 + y * 5, y * 24) * 0.72 + noise(x * 47, y * 54) * 0.28
  const membrane = smooth(-0.75, -0.18, sa) * smooth(0.4, -0.08, sa)
  const fold = gill - 0.084 + 0.014 * sin(3.1 * a)
  C = mul(C, 1 + cheek * (0.149 * (freckles - 0.5) + 0.2 * (n - 0.39)) - 0.16 * membrane * gauss(fold * 92))
  C = add(
    C,
    cream,
    membrane * (0.149 * gauss((fold - 0.007) * 142) + 0.36 * cheek * smooth(0.722, 0.955, freckles))
  )
  const brow = hypot((x - 2.35) * 1.04, y - 0.412)
  const arc = smooth(0.29, 0.68, y)
  C = add(C, sun, cheek * gauss((brow - 0.459) * 14) * 0.17 * (arc + 0.2))
  C = mul(C, 1 - 0.143 * cheek * gauss((brow - 0.36) * 10) * (1 - arc))
  C = mul(
    C,
    1 +
      behind * (-0.172 * seam - 0.071 * under + 0.11 * specular + 0.268 * (id - 0.5) + 0.153 * feather) +
      0.038 * (g - 0.5)
  )
  C = shimmer(H, C, 0.58)
  const sheen =
    spec(H, [-0.28, 0.58, 0.764], 10) +
    0.62 * spec(H, [0.56, 0.43, 0.708], 19) +
    0.5 * spec(H, [-0.55, -0.38, 0.742], 6)
  C = add(C, mix([255, 154, 43], cream, id), behind * (0.053 + 0.48 * sheen) * specular)
  C = add(C, [201, 235, 245], behind * pow(id, 8) * smooth(0.28, 0.8, dist) * 0.31 * sheen)
  C = add(
    C,
    cream,
    behind * gauss((dist - 0.17) * 22) * gauss((ry + 0.14) * 8) * (0.032 + 0.62 * id) * (0.31 + sheen)
  )
  // Pinpoint glints on individual ridges. The belly catches cool light
  // bounced back from the water while the back stays warm.
  const sparkle = smooth(0.18, 0.5, feather) * gauss((dist - 0.31) * 6) * behind
  C = add(C, [199, 240, 255], (0.16 + 0.67 * sheen) * sparkle + 0.109 * white * gauss((sa + 0.68) * 4))
  C = mul(
    C,
    1 -
      0.263 * gauss((hypot(x - 2.37, y - 0.43) - 0.336) * 5.5) -
      0.38 * gauss((x - 1.39) * 3 + (y + 0.72) * 1.4) * gauss((y + 0.81) * 3)
  )
  C = add(C, cream, 0.183 * gauss((gill - 0.005) * 210))
  return C
}
const lobelight = (t, s) => sin(22 * s + 3 * t) + 0.47 * sin(36 * s - 2 * t)
function fan(mesh, base, tip, ribs, bend, ruff, kind = 0) {
  function sample(t, s) {
    const start = curve(base, s)
    const end = curve(tip, s)
    const lobes = sin(s * 18 + t * 2) + 0.46 * sin(s * 41 - t * 3) + 0.18 * sin(s * 92 + t * 2)
    const edge = sin(s * TAU * ribs + 0.3 * sin(s * 28))
    const k = t * (1 + 0.006 * edge * t * t + 0.026 * lobes)
    const P = mix(start, end, k)
    const p = sin(t * PI)
    P[0] += bend[0] * p + ruff * t * t * 0.07 * lobes
    P[1] += bend[1] * p + ruff * t * t * 0.12 * lobes
    P[2] += bend[2] * p + ruff * (0.32 * lobes + 0.027 * edge) * t
    return P
  }
  mesh.surface(110, ribs * 10, sample, (t, s, N, x, y) => {
    const f = s * ribs + 0.16 * noise(3 * t, 11 * s) + 0.094 * sin(t * 8 + s * 18)
    // Fine paired bones diverge near each fin tip.
    const mid = abs(fract(f) - 0.48)
    const stripe = gauss((mid - 0.19 * smooth(0.48, 0.93, t)) * 16)
    const split = gauss(mid * 14) * smooth(0.54, 0.82, t)
    const thread = gauss((fract(f * 3 + sin(t * 3) * 0.12) - 0.45) * 6.5)
    const edge = gauss((1 - t) * 110)
    const hue = noise(5 * t, s * 8) * 0.67 + noise(t * 9, s * 29) * 0.33
    const airy =
      smooth(0.19, 1.1, t + 0.2 * hue) * (0.4 + 0.6 * smooth(0.1, 0.9, sin(s * 17 + 1) * 0.5 + 0.5))
    const pale = smooth(0.48, 0.85, t + 0.21 * sin(s * 7) + 0.26 * (hue - 0.3))
    let base = mix(blood, red, 0.38 + 0.51 * t + hue * 0.13)
    base = mix(base, gold, 0.09 + 0.4 * hue + 0.21 * sin(s * 7 + 0.16))
    if (kind === 1) base = mix(base, [255, 132, 87], 0.38)
    base = mix(base, kind === 2 ? [255, 205, 142] : [255, 163, 98], 0.53 * pale)
    const ridge = 0.36 + 0.64 * hash(floor(f), 2)
    const bright = pow(abs(N[0] * 0.45 + N[1] * 0.85 + N[2] * 0.5), 3)
    const shade =
      0.535 + 0.35 * N[2] + 0.14 * bright + 0.15 * sat(N[1]) - 0.29 * (1 - t) ** 3 + 0.132 * lobelight(t, s)
    const c = mul(base, shade * (1 - 0.088 * cos(f * TAU) - 0.098 * split))
    const shine =
      (stripe * 0.252 * ridge + thread * 0.063 + edge * 0.34 + 0.091 * airy + 0.092 * bright) *
      (0.45 + 0.71 * t)
    return add(c, cream, shine + 0.052 * hash(x * 1e3, y * 1e3))
  })
}
function eyes(mesh) {
  // Curved cornea, radial gold iris filaments and two cool softbox reflections.
  const eye = [2.346, 0.403, 2.232],
    radius = 0.33
  function disc(r, z, c) {
    mesh.orb([eye[0], eye[1], eye[2] + z], [r * 0.964, r, r * 0.397], c, p => p, 96)
  }
  // A shaded socket under the brow, gold at the lower lid. Vary the
  // limbus, not the pupil, so the reflection reads as a curved window.
  disc(radius + 0.046, -0.047, (u, v, N, x, y) => {
    const warm = sat(0.64 + (eye[1] - y) * 0.46)
    return shimmer(N, mix([118, 25, 1], [229, 69, 19], warm), 0.285)
  })
  disc(radius, 0.027, (u, v, N, x, y) => {
    const a = atan2(y - eye[1], x - eye[0])
    const h = hypot((x - eye[0]) / 0.964, y - eye[1]) / radius
    const t = noise(a * 39, h * 4) * 0.56 + noise(109 * a, h * 16) * 0.44
    const ochre = sat(0.264 + 0.97 * (t - 0.26) - 0.37 * sin(a))
    let c = mix([60, 27, 15], [247, 183, 62], ochre)
    c = add(c, [241, 229, 139], gauss((h - 0.746) * 17) * 0.815 * pow(t, 1.8))
    c = mix(c, [21, 10, 8], smooth(0.85 + 0.049 * t, 0.989, h))
    c = mul(c, 1 - 0.39 * smooth(0.13, 0.74, sin(a)))
    return shimmer(N, c, 0.36)
  })
  const pupil = [eye[0] + 0.017, eye[1] + 0.012, eye[2] + 0.127]
  mesh.orb(pupil, [0.218, 0.231, 0.104], (u, v, N, x, y) => {
    const vx = (x - pupil[0]) / 0.218,
      vy = (y - pupil[1]) / 0.231
    const d = hypot(vx, vy)
    const horizon = vy - 0.398 + 0.52 * vx * vx - 0.14 * vx
    let c = mix([3, 7, 9], [32, 55, 73], smooth(-0.21, 0.11, horizon))
    c = add(c, [187, 121, 48], 0.49 * gauss((d - 0.88) * 13) * sat(-vy))
    c = add(c, [101, 188, 255], 0.2 * pow(1 - N[2], 1.55))
    const highlight = smooth(0.345, 0.096, abs(vx + 0.368)) * smooth(0.173, 0.054, abs(horizon - 0.15))
    c = add(c, cream, highlight * (1 - 0.82 * gauss((vx + 0.27) * 46)))
    c = add(c, [195, 221, 255], 0.22 * gauss(horizon * 17) * gauss(vx * 1.6))
    c = add(c, cream, smooth(0.081, 0.057, hypot(vx - 0.35, vy - 0.56)))
    return c
  })
}
export async function fish() {
  const tail = cast('silk-back')
  const front = cast('silk-tail')
  // Paired halves of the fork have different roots, sweep and depth.
  // Leave water visible between the blades all the way to the peduncle.
  const upper = [
    [-1.27, 0.16, -1.47],
    [-1.6, 0.104, -1.55],
    [-1.76, -0.03, -1.59],
    [-1.51, -0.18, -1.58]
  ]
  const lower = [
    [-1.58, -0.045, -1.6],
    [-1.81, -0.13, -1.51],
    [-1.65, -0.29, -1.45],
    [-1.4, -0.34, -1.41]
  ]
  fan(
    tail,
    upper,
    [
      [-2.17, 1.28, -1.63],
      [-2.85, 2.08, -1.94],
      [-3.49, 2.74, -2.18],
      [-4.38, 2.57, -1.83],
      [-4.56, 2.06, -1.97],
      [-3.78, 1.75, -2.05],
      [-3.58, 1.05, -1.9],
      [-2.95, 0.69, -1.82],
      [-2.12, 0.24, -1.78]
    ],
    19,
    [0.084, 0.24, -0.09],
    0.59,
    1
  )
  fan(
    front,
    upper,
    [
      [-2.55, 1.47, -0.94],
      [-3.19, 2.46, -1.03],
      [-3.92, 2.6, -1.16],
      [-4.46, 2.23, -1.02],
      [-4.84, 1.51, -0.68],
      [-4.46, 1.19, -0.56],
      [-3.86, 1.04, -0.62],
      [-3.24, 0.64, -0.77],
      [-2.69, 0.42, -1.09],
      [-2.15, 0.17, -1.34]
    ],
    23,
    [0.19, -0.045, 0.28],
    0.73
  )
  fan(
    tail,
    lower,
    [
      [-2.04, -0.33, -1.85],
      [-2.89, -0.69, -2.16],
      [-3.88, -0.93, -2.3],
      [-4.14, -1.67, -1.95],
      [-4.35, -2.17, -1.82],
      [-3.84, -2.58, -1.87],
      [-3.09, -2.16, -1.97],
      [-2.74, -1.56, -1.82],
      [-2.24, -0.87, -1.67]
    ],
    20,
    [-0.15, -0.16, -0.03],
    0.47,
    1
  )
  fan(
    front,
    lower,
    [
      [-2.23, -0.33, -1.29],
      [-2.94, -0.55, -1.02],
      [-3.85, -0.68, -0.86],
      [-4.5, -1.17, -0.68],
      [-4.72, -1.74, -0.45],
      [-4.28, -2.15, -0.29],
      [-3.62, -2.04, -0.24],
      [-3.46, -2.37, -0.15],
      [-2.97, -2.27, -0.27],
      [-2.58, -1.72, -0.38],
      [-2.32, -1.15, -0.76],
      [-1.967, -0.687, -1.399]
    ],
    26,
    [0.015, -0.079, 0.261],
    0.64
  )
  // Dorsal, ventral and far pectoral fins.
  fan(
    tail,
    [
      [1.7, 1.32, 0.16],
      [0.38, 1.22, -0.52],
      [-0.83, 0.17, -1.16]
    ],
    [
      [1.54, 1.9, 0.07],
      [0.89, 2.54, -0.06],
      [0.08, 2.76, -0.24],
      [-0.86, 2.55, -0.51],
      [-1.56, 2.74, -0.69],
      [-1.79, 2.54, -0.62],
      [-1.75, 2.17, -0.55],
      [-1.42, 1.47, -0.44],
      [-1.54, 0.87, -0.89]
    ],
    30,
    [0.04, 0.18, 0],
    0.45
  )
  fan(
    tail,
    [
      [0.88, -0.66, -0.1],
      [0.08, -0.61, -0.24],
      [-0.62, -0.47, -0.62]
    ],
    [
      [-0.86, -2.42, -0.25],
      [-1.28, -2.89, -0.39],
      [-1.99, -2.64, -0.51],
      [-1.98, -1.99, -0.66],
      [-1.79, -1.24, -0.78]
    ],
    15,
    [-0.21, -0.16, 0.22],
    0.4,
    2
  )
  fan(
    tail,
    [
      [2.49, -0.51, 0.16],
      [2.61, -0.54, 0.31],
      [2.53, -0.84, 0.28]
    ],
    [
      [4.64, -0.86, 0.53],
      [4.47, -1.52, 0.4],
      [3.78, -1.81, 0.44],
      [3.15, -1.83, 0.5],
      [2.51, -1.5, 0.42]
    ],
    16,
    [0.05, 0.05, 0.22],
    0.26,
    2
  )
  await tail.finish()
  await front.finish()
  const main = cast('silk')
  main.surface(304, 282, (u, v) => body(u, (v - 0.5) * TAU), scales)
  eyes(main)
  const lip = (u, v, N) => shimmer(N, mix([192, 46, 7], [253, 141, 58], 0.43 + 0.37 * sin(u * TAU)), 0.58)
  main.orb([3.387, -0.062, 2.439], [0.218, 0.096, 0.078], (u, v, N) => mul([80, 19, 12], 1 + 0.26 * N[1]))
  main.tube(
    t => [
      3.388 + 0.248 * cos(t * TAU),
      -0.053 + 0.095 * sin(t * TAU) + 0.008 * cos(t * TAU * 2) + 0.04 * cos(t * TAU),
      2.474 - 0.029 * cos(t * TAU)
    ],
    t => 0.037 + 0.025 * (1 + sin(t * TAU)) * 0.5,
    lip
  )
  main.orb([3.126, 0.25, 2.307], [0.076, 0.035, 0.041], (u, v, N) => shimmer(N, [149, 44, 9], 0.43))
  await main.finish()
  const near = cast('silk-fin')
  fan(
    near,
    [
      [1.57, -0.59, 1.8],
      [1.53, -0.66, 1.77],
      [1.48, -0.94, 1.72]
    ],
    [
      [-0.69, -1.15, 2],
      [-1.31, -1.59, 2.01],
      [-1.55, -2.22, 2.09],
      [-1.36, -2.52, 2.17],
      [-0.52, -2.54, 2.31],
      [0.23, -2.83, 2.38],
      [0.83, -2.66, 2.18],
      [1.4, -2.03, 2.02]
    ],
    26,
    [0.11, -0.18, 0.18],
    0.48,
    2
  )
  await near.finish()
  await contact('silk', ['silk-back', 'silk-tail', 'silk', 'silk-fin'])
}
await fish()
