// A closed surface inside one layer must not fold back through itself at
// the edges of a lens or a petal. Bound its rate of change between nearby
// pixels, without modifying coverage or bridging between separate layers.
// Two chamfer sweeps make upper and lower cones meet at a steep step.
export function limitSlopes(data, covered, w, h, stride, step) {
  const n = w * h
  const lower = new Float32Array(n),
    upper = new Float32Array(n)
  for (let i = 0; i < n; i++) lower[i] = upper[i] = data[stride * i]
  const limit = (i, j, cost) => {
    if (!covered[j]) return
    lower[i] = Math.min(lower[i], lower[j] + cost)
    upper[i] = Math.max(upper[i], upper[j] - cost)
  }
  for (const dir of [1, -1]) {
    for (let j = 0; j < n; j++) {
      const i = dir > 0 ? j : n - 1 - j
      if (!covered[i]) continue
      const x = i % w
      if (x - dir >= 0 && x - dir < w) limit(i, i - dir, step)
      limit(i, i - dir * w, step)
      if (x > 0) limit(i, i - dir * w - 1, step * Math.SQRT2)
      if (x < w - 1) limit(i, i - dir * w + 1, step * Math.SQRT2)
    }
  }
  for (let i = 0; i < n; i++) if (covered[i]) data[stride * i] = Math.round((lower[i] + upper[i]) * 0.5)
}
