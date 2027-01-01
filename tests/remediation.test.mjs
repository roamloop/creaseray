import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropEdges, preferInset, refinedPhoto, edgeColors, prepare } from '../src/fields.js'
import {
  projectedPanel,
  fitSilhouette,
  rigFor,
  unfold,
  fitPicture,
  pictureWindow,
  lipScale
} from '../src/rig.js'
import { initial } from '../src/stage.js'

function portrait() {
  const w = 112,
    h = 200,
    n = w * h
  const color = new Uint8Array(n * 4),
    mask = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const x = i % w,
      y = Math.floor(i / w)
    if (y > 12 && x > 14) mask[i] = 255
    color.set(mask[i] ? [245, 180, 90, 255] : [15, 62, 200, 255], 4 * i)
  }
  return prepare({ width: w, height: h, color, alpha: false }, mask, null)
}
test('a cropped side leaves the focus near the crease, even with stray hair on the other side', () => {
  const photo = portrait()
  for (let i = 0; i < 6; i++) photo.fields[i * 26 * photo.width * 4 + 1] = 255
  assert.deepEqual(cropEdges(photo), [0, 1, 1, 0])
  assert.equal(preferInset(photo), false)
  assert.ok(Math.abs(photo.focus[0]) < 0.1)
})
test('a combined head and side cut selects the inset while native transparency stays editable', () => {
  const photo = portrait()
  for (let i = 0; i < photo.width * 13; i++) photo.fields[4 * i + 1] = i % photo.width > 45 ? 255 : 0
  assert.deepEqual(cropEdges(photo), [0, 1, 1, 1])
  assert.ok(preferInset(photo))
  assert.ok(!preferInset({ ...photo, alpha: true }))
})
test('fringe cleanup extends warm foreground RGB without changing coverage or full photo bytes', () => {
  const photo = portrait(),
    i = 100 * photo.width + 14
  photo.fields[i * 4 + 1] = 81
  const original = photo.color.slice(),
    mask = photo.fields.slice()
  const colors = edgeColors(photo)
  assert.ok(colors[4 * i] > 180 && colors[4 * i + 2] < 132)
  assert.equal(colors[(i - 20) * 4 + 2], original[(i - 20) * 4 + 2])
  assert.deepEqual(photo.color, original)
  assert.deepEqual(photo.fields, mask)
  assert.equal(edgeColors({ ...photo, picture: true }), photo.color)
})
test('an applied mask updates coverage in place without changing focus, retained heights or scene depth', () => {
  const photo = portrait()
  const mask = photo.fields.filter((_, i) => i % 4 === 1)
  mask.fill(0, photo.width * 73, photo.width * 94)
  const output = refinedPhoto(photo, mask)
  assert.deepEqual(output.focus, photo.focus)
  assert.equal(output.color, photo.color)
  assert.notDeepEqual(output.fields, photo.fields)
  for (let i = 0; i < mask.length; i++) {
    assert.equal(output.fields[4 * i + 1], mask[i])
    assert.equal(output.fields[4 * i + 2], photo.fields[4 * i + 2])
    if (mask[i]) assert.equal(output.fields[4 * i], photo.fields[4 * i])
  }
  assert.throws(() => refinedPhoto(photo, new Uint8Array(1)), /mask/)
  assert.throws(() => refinedPhoto(photo, mask.fill(0)), /mask/)
})
test('one fitted silhouette stays inside both projected trapezoids through the sweep, including off-axis eyes', () => {
  for (const angle of [65, 90, 135])
    for (const yaw of [-18, 0, 18])
      for (const pitch of [-1.6, 0, 1.6]) {
        const rig = rigFor({ ...initial, angle, yaw, pitch, manual: true })
        const [left, mid, right] = projectedPanel(rig)
        assert.ok(left.x < 0 && mid.x === 0 && right.x > 0)
        const samples = Array.from({ length: 180 }, (_, i) => {
          const t = (i * Math.PI) / 90
          return {
            x: 2.8 + 3.2 * Math.sin(t),
            top: 2.65 + 0.58 * Math.cos(t),
            bottom: -2 + 0.8 * Math.sin(t)
          }
        })
        const [scale, dx, dy] = fitSilhouette(rig, samples)
        assert.ok(scale > 0 && scale < 1)
        for (const { x, top, bottom } of samples)
          for (const y of [top, bottom]) {
            const [u, v] = unfold(rig, [(x * scale + dx) * 1000, (y * scale + dy) * 1000, 0])
            assert.ok(u > 0 && u < 1 && v > 0 && v < 1, [angle, yaw, pitch, u, v].join(' '))
          }
      }
})
test('plate fitting leaves a contained still unchanged and accounts for edge height near a return', () => {
  const rig = rigFor(initial)
  const mark = x => [{ x, top: 1.7, bottom: -1.73 }]
  assert.deepEqual(fitSilhouette(rig, mark(0)), [1, 0, 0])
  assert.ok(fitSilhouette(rig, mark(3.44))[0] < 0.95)
})

test('a contained picture fits behind the illustrated opening even with maximum pan and a low eye', () => {
  for (const aspect of [0.5625, 1, 1.75, 3.1])
    for (const angle of [65, 90, 135])
      for (const sign of [-1, 1]) {
        const state = {
          ...initial,
          angle,
          manual: true,
          yaw: sign * 18,
          pitch: -1.6,
          scale: 1.44,
          x: -sign * 1.7,
          y: 1.1
        }
        const rig = rigFor(state)
        const [size, x, y] = fitPicture(rig, aspect, state)
        const { height, width, y: cy } = pictureWindow(aspect)
        const inset = { ...rig, height: rig.height * lipScale }
        for (let k = -0.5; k <= 0.5; k += 0.0625)
          for (const j of [-0.5, 0.5]) {
            const qx = (state.x + state.scale * width * k) * size + x
            const qy = (state.y + cy + state.scale * height * j) * size + y
            const [u, v] = unfold(inset, [1000 * qx, 1000 * qy, 0])
            assert.ok(u > 0 && u < 1 && v > 0 && v < 1)
          }
      }
})
