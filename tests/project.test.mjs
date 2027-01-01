import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readProject, restore, snapshot, marker } from '../src/project-data.js'
import { initial } from '../src/stage.js'
const data = () => ({
  state: { ...initial, manual: true, yaw: -18, pitch: 1.6, relief: 1.7, angle: 65 },
  phase: 1,
  mode: 'wide',
  language: 'zh',
  playing: false,
  art: 'photo',
  photo: {
    width: 257,
    height: 83,
    color: Uint8Array.from({ length: 257 * 83 * 4 }, (_, i) => i % 255),
    fields: Uint8Array.from({ length: 257 * 83 * 4 }, (_, i) => (i * 29) % 256),
    alpha: false,
    picture: false,
    focus: [-0.2, 0.4, 1.9],
    mode: 'model'
  }
})
test('offline project preserves every field and pixel over multiple encoding blocks', () => {
  const value = data()
  assert.deepEqual(restore(JSON.parse(JSON.stringify(snapshot(value)))), value)
})
test('a shared sample cannot include the photo cache or transient file data', () => {
  const value = data()
  value.photo.filename = 'private-input.jpg'
  value.photo.wrap = value.photo.fields
  const actual = snapshot(value)
  assert.ok(!('filename' in actual.photo))
  assert.ok(!('wrap' in actual.photo))
  value.art = 'iris'
  assert.ok(!('photo' in snapshot(value)))
})
test('reopening an HTML project imports only its fixed data record', async () => {
  const value = data()
  const file = new Blob([
    '<img src="ignored">',
    marker,
    JSON.stringify(snapshot(value)),
    '</script><script>throw Error()</script>'
  ])
  assert.deepEqual(await readProject(file), value)
  await assert.rejects(readProject(new Blob(['<html>no project</html>'])))
  await assert.rejects(readProject({ size: 25 * 1024 * 1024 }))
})
test('invalid photo geometry and out-of-bounds studio values cannot be imported', () => {
  for (const mutate of [
    s => (s.photo.width = 1025),
    s => (s.photo.height = 2.1),
    s => (s.photo.focus[2] = 70),
    s => (s.photo.color = '!'),
    s => (s.photo.fields = ''),
    s => (s.language = null),
    s => (s.state.zoom = Infinity),
    s => (s.state.stage = 'other'),
    s => (s.state.manual = 0),
    s => (s.art = 'background'),
    s => (s.phase = -1),
    s => (s.state.yaw = 18.5),
    s => (s.state.pitch = NaN),
    s => (s.state.relief = 3),
    s => (s.state.breakout = 2)
  ]) {
    const s = snapshot(data())
    mutate(s)
    assert.throws(() => restore(s))
  }
})
