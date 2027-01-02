import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { panelPoint, rigFor, unfold } from '../src/rig.js'
import { bearing, initial } from '../src/stage.js'
import { chassis, height, span } from '../src/cabinet.js'
import { aquarium } from '../src/water.js'

function close(actual, want, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - want) < tolerance, `${actual} vs ${want}`)
}
test('the LED rig has two equal runs and an outside turn with a 5 mm pixel pitch', () => {
  const rig = rigFor(initial)
  assert.deepEqual(rig, {
    left: 6800,
    right: 6800,
    height: 3850,
    bend: -90,
    eye: [0, -1780, 15600],
    pixels: [1360, 1360, 770],
    gap: [0, 0]
  })
  assert.deepEqual(
    rig.pixels.map((p, i) => [rig.left, rig.right, rig.height][i] / p),
    [5, 5, 5]
  )
  assert.equal(panelPoint(rig, 0.5, 0.5)[0], 0)
  assert.ok(panelPoint(rig, 1, 1)[2] < 0)
})
test('eye rays through both physical panels round trip, including near the crease', () => {
  for (const angle of [65, 90, 135])
    for (const yaw of [-18, 0, 18])
      for (const pitch of [-1.6, 0, 1.6]) {
        const rig = rigFor({ ...initial, manual: true, angle, yaw, pitch })
        for (const u of [0, 0.11, 0.4999, 0.5, 0.5001, 0.65, 1])
          for (const v of [0, 0.25, 0.5, 0.81, 1]) {
            const p = panelPoint(rig, u, v)
            for (const depth of [0.6, 0.85, 1, 1.16]) {
              const ray = p.map((x, i) => rig.eye[i] + depth * (x - rig.eye[i]))
              const [su, sv] = unfold(rig, ray)
              close(su, u)
              close(sv, v)
            }
          }
      }
})
test('filleted preview chassis is symmetric and tangent with a continuous metre scale', () => {
  for (const angle of [65, 90, 104, 135]) {
    const section = chassis(angle)
    const turn = ((180 - angle) * Math.PI) / 360
    const hinge = turn * 0.56
    for (const s of [0.0, 0.05, hinge, hinge + 0.1, span]) {
      const [x, y, z] = section(s, 1.2)
      const mirror = section(-s, 1.2)
      close(x, -mirror[0])
      close(y, mirror[1])
      close(z, mirror[2])
      const next = section(s + 0.00001, 1.2)
      close(Math.hypot(x - next[0], z - next[2]), 0.00001)
    }
    const end = section(span, 0),
      prev = section(span - 1, 0)
    close(end[2] - prev[2], -Math.sin(turn))
  }
})
test('six-second camera sweep is periodic and a dragged camera stays put', () => {
  for (const aspect of [9 / 16, 16 / 9, 1]) {
    for (const t of [0, 0.1, 0.38, 0.996])
      close(bearing(initial, t, aspect), bearing(initial, t + 1, aspect))
    for (const t of [0, 0.5, 1]) close(bearing({ ...initial, manual: true, yaw: 18 }, t, aspect), 18)
  }
})
test('rising air stays inside the curved opening from low and oblique views', t => {
  const air = aquarium()
  t.after(() => air.dispose())
  const matrix = new Matrix4()
  const mouth = { x: 2.1, y: -0.88, z: 2.6 }
  for (const angle of [65, 90, 135]) {
    const section = chassis(angle)
    const [x, , z] = section(span, 0)
    const jamb = { x: x + 0.017, y: z - 0.012 }
    for (const yaw of [-18, 18]) {
      const a = (yaw * Math.PI) / 180
      const eye = { x: 11.2 * Math.sin(a), y: -4.56, z: 11.2 * Math.cos(a) }
      const project = (x, z) => (eye.z * (x - eye.x)) / (eye.z - z)
      for (let frame = 0; frame < 180; frame += 3) {
        air.update(frame / 180, { mouth, eye, jamb })
        assert.ok(air.mesh.count > 0)
        for (let i = 0; i < air.mesh.count; i++) {
          air.mesh.getMatrixAt(i, matrix)
          const m = matrix.elements
          const u = project(m[12], m[14])
          // Intersect the actual fillet, independently of the two-plane
          // approximation used to fade the particles during playback.
          let lo = -span,
            hi = span
          for (let j = 0; j < 15; j++) {
            const mid = (lo + hi) / 2
            const [sx, , sz] = section(mid, 0)
            if (project(sx, sz) < u) lo = mid
            else hi = mid
          }
          const f = (eye.z - section(lo, 0)[2]) / (eye.z - m[14])
          assert.ok(Math.abs(eye.x + f * (m[12] - eye.x)) + f * m[0] < x)
          assert.ok(Math.abs(eye.y + f * (m[13] - eye.y)) + f * m[5] < height / 2)
        }
      }
    }
  }
})
