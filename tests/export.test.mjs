import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { paper } from '../src/paper.js'
import { rigFor } from '../src/rig.js'
import { orderedIndex, renderFile } from '../src/export.js'
import gifenc from 'gifenc'

test('the paper writer points every xref offset at a real object and uses a full A4 media box', () => {
  const rig = rigFor({ manual: true, yaw: -18, pitch: 1, angle: 67 })
  const result = paper({ w: 2, h: 1 }, rig, 'a4', deflateSync(new Uint8Array(6)))
  const text = Buffer.from(result).toString('latin1')
  assert.match(text, /^%PDF-1\.4/)
  assert.match(text, /\/MediaBox \[0 0 841\.89 595\.276\]/)
  assert.match(text, /67 degrees/)
  assert.match(text, /mm left/)
  assert.match(text, /134.5 mm from the left/)
  const xref = Number(text.match(/startxref\n(\d+)/)[1])
  assert.equal(text.substring(xref, xref + 4), 'xref')
  const entries = [...text.matchAll(/^(\d{10}) 00000 n/gm)]
  assert.equal(entries.length, 7)
  for (const [i, m] of entries.entries()) assert.equal(text.substring(+m[1], +m[1] + 7), i + 1 + ' 0 obj')
})
test('fixed GIF colour indexing is repeatable and never exceeds the palette', () => {
  const fn = orderedIndex(
    [
      [0, 0, 0],
      [127, 127, 127],
      [255, 255, 255]
    ],
    gifenc.applyPalette,
    12
  )
  const field = new Uint8ClampedArray(192).map((v, i) => (i % 4 === 3 ? 255 : i))
  assert.deepEqual(fn(field), fn(field))
  assert.equal(fn(field)[0], 0)
  assert.ok(fn(field).every(i => i < 3))
})
test('cancellation happens before opening a codec or a display render', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(renderFile({ kind: 'vertical', signal: controller.signal }), { name: 'AbortError' })
})
test('a rig export never needs pixel data and includes the selected crease angle', async () => {
  const file = await renderFile({
    kind: 'rig',
    state: { angle: 87, pitch: 0 },
    signal: new AbortController().signal
  })
  assert.equal(file.name, 'rig.json')
  assert.equal(JSON.parse(await file.blob.text()).bend, -93)
})
