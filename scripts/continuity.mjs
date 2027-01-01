import assert from 'node:assert/strict'

// Use these thresholds only on the smooth proof loops, never on a film
// with deliberate hard cuts. Check the wrap exactly like every other step.
export function continuousLoop(rgb, width, height, frames) {
  const stride = width * height * 3
  assert.equal(rgb.length, frames * stride)
  const jumps = []
  const bands = []
  // Twelve horizontal strips catch a partial scanout even if the rest of
  // the frame still moves correctly and the container decodes normally.
  const rows = 12
  for (let i = 0; i < frames; i++) {
    const start = i * stride,
      next = ((i + 1) % frames) * stride
    let abs = 0
    const band = []
    for (let row = 0; row < rows; row++) {
      const a = Math.floor((row * height) / rows) * width * 3
      const b = Math.floor(((row + 1) * height) / rows) * width * 3
      let sum = 0
      for (let j = a; j < b; j++) {
        const c = rgb[start + j]
        sum += c
        abs += Math.abs(c - rgb[next + j])
      }
      band.push(sum / (b - a))
    }
    bands.push(band)
    jumps.push(abs / stride)
  }
  let maxDip = 0
  for (let i = 0; i < frames; i++) {
    const prev = bands[(i + frames - 1) % frames],
      next = bands[(i + 1) % frames]
    for (let row = 0; row < rows; row++) {
      const expected = Math.min(prev[row], next[row])
      const dip = expected - bands[i][row]
      maxDip = Math.max(maxDip, dip)
      assert.ok(dip < 9 || dip < expected * 0.42, `dark band at frame ${i}, row ${row}`)
    }
  }
  const wrap = jumps.at(-1),
    interior = jumps.slice(0, -1)
  const median = [...jumps].sort((a, b) => a - b)[Math.floor(frames / 2)]
  const peak = Math.max(...jumps)
  assert.ok(Math.min(...jumps) > 0.01, 'frozen pose')
  assert.ok(peak < Math.max(3, median * 3.5), `discontinuity after frame ${jumps.indexOf(peak)}`)
  assert.ok(wrap < Math.max(...interior) * 1.25, 'loop cut')
  const rounded = v => Math.round(v * 100) / 100
  return {
    min: rounded(Math.min(...interior)),
    max: rounded(Math.max(...interior)),
    median: rounded(median),
    lastToFirst: rounded(wrap),
    maxBandDip: rounded(maxDip)
  }
}
