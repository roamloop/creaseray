import { test } from 'node:test'
import assert from 'node:assert/strict'
import { continuousLoop } from '../scripts/continuity.mjs'

test('decoded loop check catches a single interrupted frame, including the loop boundary', () => {
  const count = 32,
    width = 8,
    height = 24,
    stride = width * height * 3
  const rgb = new Uint8Array(count * stride)
  for (let n = 0; n < count; n++) rgb.fill(100 + 2 * Math.abs(count / 2 - n), n * stride, (n + 1) * stride)
  const stats = continuousLoop(rgb, width, height, count)
  assert.equal(stats.lastToFirst, 2)
  assert.equal(stats.maxBandDip, 2)
  for (const i of [0, 15, count - 1]) {
    const fault = rgb.slice()
    fault.fill(0, i * stride + stride / 4, i * stride + stride / 2)
    assert.throws(() => continuousLoop(fault, width, height, count), /dark band/)
  }
  const frozen = rgb.slice()
  frozen.copyWithin(stride, 0, stride)
  assert.throws(() => continuousLoop(frozen, width, height, count), /frozen pose/)
})
