// Two more original models built from swept profiles. The camera and lens
// use separate depths. Petals spiral around a phyllotactic seed head.
import {
  Sculpture,
  contact,
  PI,
  TAU,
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
  plus,
  dot,
  norm,
  sub,
  noise,
  hash,
  gauss,
  fract,
  studio,
  light,
  spec,
  spinX,
  spinY,
  spinZ
} from './sculpt.mjs'
const ss = Number(process.env.CR_SS || 3)
const metal = [207, 206, 192],
  paper = [255, 250, 227],
  graphite = [39, 41, 43],
  black = [17, 18, 24],
  brass = [255, 179, 69],
  scarlet = [246, 51, 15]
const silver = (u, v, n) => studio(n, metal, 0.43, 0.49)
const dark = (u, v, n) => studio(n, graphite, 0.28, 0.25)
const voided = (u, v, n) => studio(n, black, 0.16, 0.11)
const red = (u, v, n) => studio(n, scarlet, 0.42, 0.17)
const scan = (u, v, n) => studio(n, brass, 0.42, 0.34)
const make = name => new Sculpture(name, 1280, 960, 8.63, [-3.2, 3.85], ss)
async function camera() {
  const body = make('frame-body'),
    lens = make('frame')
  const pose = p => plus(spinZ(spinX(spinY(p, -0.435), 0.229), -0.164), [0.14, 0.25, -0.06])
  // A rounded shell is drawn as a series of nested rounded rectangles.
  function shell(c, d, r, b, shader) {
    function loc(u, dh, z) {
      const seg = min(7, floor(u * 8)),
        k = u * 8 - seg,
        block = seg >> 1
      const fraction = seg % 2 === 0 ? k : 1,
        level = seg % 2 === 0 ? 0 : k
      const angle = (block + fraction) * PI * 0.5
      const sx = [1, -1, -1, 1, 1],
        sy = [1, 1, -1, -1, 1]
      const x = (d[0] * 0.5 - r) * lerp(sx[block], sx[block + 1], level) + (r - dh) * cos(angle)
      const y = (d[1] * 0.5 - r) * lerp(sy[block], sy[block + 1], level) + (r - dh) * sin(angle)
      return pose(plus(c, [x, y, z]))
    }
    function ring(t) {
      const a = (t * 2 - 1) * PI * 0.5
      return [b * (1 - cos(a)), (t >= 0.5 ? 1 : -1) * (d[2] * 0.5 - b) + b * sin(a)]
    }
    body.surface(224, 13, (u, v) => loc(u, ...ring(v)), shader)
    body.surface(
      224,
      1,
      (u, v) => {
        const p = loc(u, b, d[2] * 0.5)
        return mix(p, pose(plus(c, [0, 0, d[2] * 0.5])), v)
      },
      (u, v, n, x, y, z) => shader(u, 1, n, x, y, z)
    )
  }
  const metalCoat = (u, v, n, x, y, z) => {
    const speckle = hash(x * 440, y * 410)
    const grain = sin(y * 715 + sin(x * 7))
    const cast = 0.24 * gauss((hypot(x + 0.72, y + 0.56) - 1.55) * 2.68)
    const s = studio(n, [207, 209, 199], 0.18, 0.3)
    return mul(s, (0.97 + 0.063 * speckle + 0.03 * grain - cast) * (0.57 + 0.39 * n[2] + 0.18 * n[1]))
  }
  const leather = (u, v, n, x, y, z) => {
    const grain = noise(x * 47, y * 47)
    const indent = hash(x * 350, y * 350)
    const r = hypot(x + 0.76, y + 0.48)
    const base = mix([12, 65, 66], [39, 149, 131], grain * 0.44 + 0.21 * indent)
    const occlusion = 0.61 * gauss((r - 1.61) * 2.9)
    return mul(studio(n, base, 0.17, 0.05), 1.1 - occlusion + 0.19 * grain)
  }
  shell([0, 0, 0], [6.69, 3.9, 1.91], 0.32, 0.14, metalCoat)
  shell([0, -0.41, 0], [6.736, 2.68, 1.977], 0.16, 0.066, dark)
  shell([0, -0.41, 0.012], [6.747, 2.59, 2.002], 0.144, 0.041, leather)
  shell([0, -1.824, 0], [6.61, 0.062, 1.89], 0.028, 0.012, voided)
  shell([0, 1.011, 0], [6.656, 0.044, 1.924], 0.018, 0.009, silver)
  // Knurled top dials, shutter release, cold shoe.
  function dial(x, z, r, y, h, shader, grooves = 0) {
    body.surface(
      248,
      8,
      (u, v) => {
        const a = u * TAU
        const rr = r - 0.026 * smooth(0.31, 0.5, abs(v - 0.5)) + (grooves ? 0.012 * sin(a * grooves) : 0)
        return pose([x + rr * cos(a), y + v * h, z + rr * sin(a)])
      },
      (u, v, n) => mul(shader(u, v, n), grooves ? 0.77 + 0.23 * sin(TAU * u * grooves) : 1)
    )
    body.surface(
      128,
      1,
      (u, v) => pose([x + r * 0.965 * v * cos(u * TAU), y + h, z + r * 0.965 * v * sin(u * TAU)]),
      shader
    )
  }
  dial(-2.44, 0, 0.574, 1.89, 0.077, dark)
  dial(-2.44, 0, 0.555, 1.965, 0.218, silver, 67)
  dial(-2.44, 0, 0.469, 2.18, 0.02, dark)
  dial(-2.44, 0, 0.272, 2.2, 0.04, red)
  dial(2.15, 0.11, 0.607, 1.9, 0.163, dark, 56)
  dial(2.15, 0.11, 0.463, 2.057, 0.094, silver)
  dial(2.15, 0.11, 0.312, 2.15, 0.158, red)
  dial(1.1, -0.35, 0.415, 1.94, 0.21, voided, 40)
  shell([-0.28, 1.975, -0.15], [1.23, 0.13, 0.92], 0.051, 0.035, dark)
  for (const i of [-1, 1]) shell([-0.28 + 0.49 * i, 2.08, -0.15], [0.2, 0.12, 0.91], 0.04, 0.03, silver)
  // Flash module, rangefinder windows and fluted grip.
  shell([-2.227, 1.43, 1.002], [1.59, 0.708, 0.233], 0.12, 0.067, dark)
  shell([-2.227, 1.43, 1.126], [1.395, 0.533, 0.043], 0.077, 0.018, (u, v, n, x, y) => {
    const bars = 0.79 + 0.21 * sin(115 * (x * cos(0.164) - y * sin(0.164)))
    return mul(paper, bars)
  })
  shell([2.365, 1.419, 1.021], [1.355, 0.705, 0.275], 0.099, 0.07, voided)
  shell([2.365, 1.419, 1.174], [1.129, 0.527, 0.042], 0.064, 0.021, (u, v, n, x, y) => {
    return add(
      mix([17, 19, 30], [62, 121, 196], smooth(0.83, 0.7, y)),
      [162, 225, 243],
      0.48 * gauss((x - y - 0.17) * 14)
    )
  })
  shell([1.132, 1.42, 1], [0.528, 0.485, 0.143], 0.072, 0.04, voided)
  shell([1.132, 1.42, 1.08], [0.38, 0.34, 0.046], 0.039, 0.017, (u, v, n, x, y) =>
    mix([7, 28, 39], [116, 206, 186], fract(y * 2.6) * 0.75)
  )
  for (let k = 0; k < 7; k++)
    shell([2.157 + 0.128 * k, -0.47, 1.02], [0.061, 1.583, 0.068], 0.03, 0.025, dark)
  for (const sign of [-1, 1]) body.orb([3.387 * sign, 0.45, 0.03], [0.23, 0.147, 0.16], silver, pose)
  // A recessed mechanical timer with a knurled brass thumb slide.
  shell([-2.61, 0.19, 1.031], [0.316, 0.886, 0.089], 0.123, 0.034, silver)
  shell([-2.61, 0.19, 1.078], [0.232, 0.788, 0.04], 0.098, 0.018, voided)
  shell([-2.61, 0.32, 1.148], [0.326, 0.248, 0.152], 0.049, 0.041, scan)
  for (let k = -1; k <= 1; k++)
    shell([-2.61, 0.32 + k * 0.055, 1.225], [0.26, 0.022, 0.022], 0.009, 0.007, dark)
  // Rotationally machined objective, scale lines and anti-reflective glass.
  const cx = -0.067,
    cy = -0.216
  function ring(r, z, r2, z2, shade, n = 384) {
    lens.surface(
      n,
      6,
      (u, v) => {
        const radius = lerp(r, r2, v)
        return pose([cx + radius * cos(TAU * u), cy + radius * sin(TAU * u), lerp(z, z2, v)])
      },
      shade
    )
  }
  function knurl(u, v, n) {
    const q = fract(u * 143)
    return mul(
      studio(n, [49, 47, 48], 0.24, 0.25),
      0.51 + 0.78 * smooth(0.16, 0.31, q) * smooth(0.96, 0.79, q)
    )
  }
  function marks(u, v, n) {
    let c = dark(u, v, n)
    const d = fract(88 * u)
    const isLong = floor(88 * u) % 4 === 0
    if (d < 0.15 && v < (isLong ? 0.82 : 0.42)) c = isLong ? brass : paper
    return c
  }
  const profile = [
    [1.78, 0.82],
    [1.78, 1.102, dark],
    [1.69, 1.188, silver],
    [1.681, 1.259, voided],
    [1.65, 1.34, scan],
    [1.64, 1.715, marks],
    [1.61, 1.771, dark],
    [1.61, 1.802, silver],
    [1.61, 1.863, voided],
    [1.637, 1.93, dark],
    [1.637, 2.389, knurl],
    [1.58, 2.434, dark],
    [1.576, 2.565, voided],
    [1.558, 2.594, silver],
    [1.524, 2.623, dark],
    [1.49, 2.623, silver],
    [1.465, 2.629, voided],
    [1.257, 2.648, marks],
    [1.189, 2.611, voided],
    [1.175, 2.577, silver],
    [1.104, 2.438, voided],
    [1.082, 2.446, scan],
    [0.987, 2.42, voided],
    [0.94, 2.367, dark]
  ]
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = profile[i - 1],
      [c, d, shade] = profile[i]
    ring(a, b, c, d, shade)
  }
  lens.surface(
    180,
    96,
    (u, v) => pose([cx + v * 0.942 * cos(u * TAU), cy + v * 0.942 * sin(u * TAU), 2.53 - 0.16 * v * v]),
    (u, r, n) => {
      const x = cos(u * TAU) * r,
        y = sin(u * TAU) * r
      const radius = hypot(x + 0.11, y + 0.03)
      const glint = gauss((x + 0.37) * 3.16) * gauss((y - 0.44 + 0.63 * (x + 0.37) * (x + 0.37)) * 9)
      let c = mix([7, 4, 23], [73, 25, 128], 0.61 * gauss((radius - 0.74) * 4))
      c = add(c, [12, 174, 194], 0.87 * gauss((r - 0.81) * 14) * smooth(0.35, -0.46, y))
      c = add(c, [72, 36, 143], 0.51 * gauss((radius - 0.48) * 43) + 0.46 * gauss((radius - 0.33) * 55))
      c = add(c, [168, 224, 252], 0.83 * glint)
      c = add(c, [254, 255, 245], 0.93 * smooth(0.115, 0.09, hypot((x + 0.29) * 0.76, y - 0.475)))
      c = add(c, [125, 213, 188], 0.56 * gauss((r - 0.47) * 8) * smooth(0.21, -0.43, x))
      c = add(c, [225, 157, 248], 0.71 * gauss((x - 0.325) * 9) * gauss((y + 0.41) * 10))
      return c
    }
  )
  await body.finish()
  await lens.finish()
  await contact('frame', ['frame-body', 'frame'])
}

async function iris() {
  const names = ['iris-outer', 'iris-middle', 'iris', 'iris-heart']
  const layer = name => new Sculpture(name, 1232, 1120, 8.36, [-2.55, 2.72], ss)
  let mesh = layer(names[0])
  const tilt = p => spinZ(spinX(spinY(p, 0.29), 0.37), -0.21)
  const violet = [45, 12, 196],
    lavender = [201, 166, 255],
    blue = [19, 109, 251],
    rose = [232, 60, 185]
  for (let row = 0; row < 5; row++) {
    if (row === 2 || row === 4) {
      await mesh.finish()
      mesh = layer(names[row / 2])
    }
    const count = [16, 14, 12, 10, 8][row]
    const distance = [3.83, 3.26, 2.53, 1.84, 1.24][row]
    const spread = [0.766, 0.76, 0.61, 0.476, 0.381][row]
    for (let i = 0; i < count; i++) {
      const theta = (TAU * (i + 0.12 * row + hash(i, row) * 0.21)) / count + 0.23 * row
      const bend = hash(i + 9, row)
      const h = distance * (0.89 + 0.11 * hash(i, row + 2))
      const tint = hash(i * 14 + 3, row * 11)
      const tip = 0.4 + 0.88 * bend
      const base = [-0.61, -0.21, 0.14, 0.44, 0.68][row]
      mesh.surface(
        91,
        69,
        (u, v) => {
          const t = v * 2 - 1,
            s = sin(u * PI)
          const w = spread * t * pow(max(0.0001, s), 0.615) * (0.73 + 0.58 * u)
          const r = 0.092 + h * u - 0.28 * t * t * u * u + 0.07 * cos(t * 14) * u * u * u
          const z =
            base +
            0.17 * s +
            t * t * s * 0.236 +
            0.16 * sin(v * 18) * s * 0.24 +
            u * u * (tip + 0.29 * row) * 0.69 +
            0.28 * t * s * sin(theta * 3) -
            0.56 * pow(u, 5) * (1 - row / 6)
          return tilt(
            spinZ([r, w + 0.136 * sin(PI * u) * sin(theta * 6), z], theta + 0.13 * u * sin(4 * theta))
          )
        },
        (u, v, n, x, y) => {
          const shade = pow(smooth(0.035, 0.96, u), 0.56)
          const ribs = sin(160 * v + 4 * sin(v * 36) * u)
          const fiber = 0.058 * ribs + 0.039 * sin(v * 371 + u * 6) + 0.062 * hash(x * 900, y * 900)
          let c = mix(violet, tint > 0.55 ? blue : rose, 0.35 + (0.53 * row) / 4)
          c = mix(c, lavender, smooth(0.12, 1, u) * (0.39 + 0.27 * tint))
          c = mix(c, [244, 219, 255], 0.59 * smooth(0.73, 1, u))
          c = mul(c, (0.13 + 0.68 * shade + 0.24 * dot(n, light) + fiber) * (0.95 + 0.011 * row))
          c = add(
            c,
            [223, 202, 241],
            0.3 * gauss((v - 0.5) * 35) * u + 0.28 * smooth(0.42, 0.5, abs(v - 0.5)) * u
          )
          c = add(c, [152, 225, 255], 0.21 * spec(n, [-0.28, 0.51, 0.812], 17))
          return c
        }
      )
    }
  }
  await mesh.finish()
  mesh = layer(names[3])
  // Golden-angle packing of the pollen heads, each with its own highlight.
  for (let i = 0; i < 231; i++) {
    const a = i * 2.399963,
      r = sqrt(i / 231) * 0.74
    const z = 1.09 + 0.49 * sqrt(1 - (r * r) / 0.55) + hash(i, 7) * 0.12
    const q = tilt([r * cos(a), r * sin(a), z])
    const size = 0.047 + 0.035 * hash(i, 6)
    mesh.orb(
      q,
      [size, size, size * 1.32],
      (u, v, n) => {
        const c = mix([245, 66, 12], [255, 212, 53], hash(i, 13))
        return add(mul(c, 0.65 + 0.55 * dot(n, light)), paper, 0.45 * spec(n, [-0.22, 0.65, 0.726], 8))
      },
      p => p,
      16
    )
  }
  await mesh.finish()
  await contact('iris', names)
}
await camera()
await iris()
