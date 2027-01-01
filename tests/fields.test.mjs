import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {
  selectMatte,
  fit,
  dimensions,
  nativeMask,
  maskBounds,
  prepare,
  smoothDepth
} from '../src/fields.js'
import { contacts } from '../src/relief.js'

const bufferOf = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
test('parse real photo headers before decode and clamp both dimensions', async () => {
  // A public checkout intentionally omits the large local integration
  // fixtures. Still exercise real encoded headers without a network request.
  const jpeg = await readFile(new URL('./fixtures/retriever.jpg', import.meta.url)).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return sharp({ create: { width: 1920, height: 1440, channels: 3, background: '#1b6397' } })
      .jpeg()
      .toBuffer()
  })
  assert.deepEqual(dimensions(bufferOf(jpeg)), [1920, 1440])
  for (const spec of [{ format: 'png' }, { format: 'webp' }, { format: 'webp', lossless: true }]) {
    const sample = await sharp(jpeg).resize(519, 307).toFormat(spec.format, spec).toBuffer()
    assert.deepEqual(dimensions(bufferOf(sample)), [519, 307])
  }
  for (const [w, h, x, y] of [
    [1920, 1440, 1024, 768],
    [350, 4900, 73, 1024],
    [42, 13, 42, 13],
    [1024, 512, 1024, 512],
    [1, 30000, 1, 1024]
  ])
    assert.deepEqual(fit(w, h), [x, y])
  assert.throws(() => fit(0, 1))
  assert.throws(() => fit(Infinity, 2))
  assert.equal(dimensions(new ArrayBuffer(1)), null)
})
test('the continuous photo field is smooth at discontinuities, even at the source boundary', () => {
  const field = new Uint8Array(200)
  for (let y = 0; y < 10; y++) field.fill(255, y * 20 + 10, (y + 1) * 20)
  const soft = smoothDepth(field, 20, 10, 2)
  for (let y = 0; y < 10; y++) {
    assert.equal(soft[20 * y], 0)
    assert.equal(soft[20 * y + 19], 255)
    for (let x = 1; x < 20; x++) assert.ok(soft[y * 20 + x] >= soft[y * 20 + x - 1])
  }
})
function make(w = 96, h = 72, alpha = false) {
  const color = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w)
    color.set([187, 121, 44, alpha ? (x > 9 && x <= 71 && y > 15 ? 255 : 0) : 255], i * 4)
  }
  return { color, width: w, height: h, alpha }
}
test('native alpha controls the silhouette, contour depth is extended, and bottom contact is explicit', () => {
  const photo = make(96, 72, true)
  const mask = nativeMask(photo.color)
  const bounds = maskBounds(mask, 96, 72)
  assert.equal(bounds.top, 16)
  assert.equal(bounds.left, 10)
  const result = prepare(photo, mask, null)
  assert.equal(result.picture, false)
  assert.ok(result.focus[2] > 1)
  assert.deepEqual(contacts(result).toArray(), [0, 0, 1, 0])
  const sample = (x, y) => result.fields.slice(4 * (x + y * 96), 4 * (x + y * 96) + 4)
  assert.ok(sample(43, 39)[0] > sample(10, 17)[0])
  assert.ok(sample(8, 19)[0] > 0)
  assert.equal(sample(8, 19)[1], 0)
  assert.equal(sample(12, 19)[1], 255)
})
test('empty and opaque inferred mattes switch to a complete continuous photo', () => {
  const photo = make()
  for (const v of [0, 255]) {
    const mask = new Uint8Array(96 * 72).fill(v)
    const depth = mask.map((_, i) => Math.round((i % 96) * 2.6))
    const result = prepare(photo, mask, depth)
    assert.equal(result.picture, true)
    assert.deepEqual(result.focus, [0, 0, 1])
    assert.deepEqual(contacts(result).toArray(), [1, 1, 1, 1])
    assert.ok(result.fields[4 * 90 + 2] > result.fields[4 * 6 + 2])
  }
})

test('rejects a fragmented foreground unless depth identifies the same continuous product', () => {
  const w = 120,
    h = 80,
    n = w * h
  const on = i => i % w >= 27 && i % w < 94 && Math.floor(i / w) >= 11 && Math.floor(i / w) < 68
  const z = new Uint8Array(n).map((_, i) => (on(i) ? 206 : 28))
  const partial = z.map((_, i) => (on(i) ? (i % 5 === 0 ? 255 : 157) : 0))
  const repaired = selectMatte(partial, z, w, h)
  assert.equal(repaired.mode, 'depth-assisted')
  for (let i = 0; i < n; i++) assert.equal(repaired.mask[i], on(i) ? 255 : 0)
  const inverse = z.map(v => 255 - v)
  assert.equal(selectMatte(partial, inverse, w, h).mode, 'scene')
  const clean = z.map((_, i) => (on(i) ? 255 : 0))
  assert.equal(selectMatte(clean, inverse, w, h).mode, 'model')
})
test('overlapping foreground depths stay continuous while the source matte is preserved', () => {
  const w = 184,
    h = 160
  const { color } = make(w, h)
  const mask = new Uint8Array(w * h).map((_, i) => (i % w > 11 && i % w < w - 10 ? 255 : 0))
  const depth = mask.map((_, i) => (i % w < 84 ? 60 : 200))
  const result = prepare({ color, width: w, height: h, alpha: false }, mask, depth)
  for (let i = 0; i < mask.length; i++) {
    assert.equal(result.fields[i * 4 + 1], mask[i])
    if (i % w > 0 && mask[i] && mask[i - 1])
      assert.ok(Math.abs(result.fields[i * 4] - result.fields[i * 4 - 4]) <= 9)
  }
})
