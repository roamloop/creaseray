// By default replay the exact cases recorded against 0.3.0 in Stage 1.
// An optional reference entry allows an independent in-memory comparison.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import * as current from '../creaseray.mjs'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const frozen = JSON.parse(await readFile('tests/fixtures/reference-0.3.0.json', 'utf8'))
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const file = process.argv[2] ? pathToFileURL(process.argv[2]) : null
const baseline = frozen.sourceSha256
const tests = await readFile('test.mjs')
assert.equal(frozen.baseline, '0.3.0')
assert.equal(sha(tests), frozen.unchangedTestsSha256)
assert.deepEqual(Object.keys(current), frozen.exports)
let other
if (file) {
  const source = await readFile(file, 'utf8')
  assert.match(source, /const VERSION = "0\.3\.0"/)
  assert.equal(sha(source), baseline)
  assert.equal(sha(tests), sha(await readFile(new URL('test.mjs', file))))
  other = await import(file.href)
  assert.deepEqual(Object.keys(other), Object.keys(current))
  assert.deepEqual(Object.keys(other.C), Object.keys(current.C))
}
const art = () => {
  const w = 192,
    h = 144
  const data = new Uint32Array(w * h)
  for (let i = 0; i < data.length; i++) {
    const x = i % w,
      y = Math.floor(i / w)
    data[i] =
      Math.hypot((x - 97) * 0.78, y - 71) < 42 ? 0xff0079ee + (((x * 7 + y * 11) % 200) << 16) : 0xfff4f5f8
  }
  return current.C.fromPixels(w, h, data)
}
const obj = 'v -1 -1 0\nv 1 -1 0\nv 0 1 0\nv 0 0 1\nf 1 2 4\nf 1 4 3\nf 3 4 2\nf 1 3 2\n'
const measured = {
  left: 2500,
  right: 4500,
  height: 3000,
  bend: -90,
  eye: [210, -750, 10800],
  pixels: [320, 576, 384],
  gap: [6, 12]
}
const cases = [
  ['paper', 'a4', current.C.card, null, {}, 0.2],
  ['paper-letter', 'letter', current.C.card, null, {}, 0.2],
  ['wall', 'a4', current.C.cityRig, null, {}, 0.4],
  ...['auto', 'pop', 'portal', 'fit'].map((mode, i) => [
    'image-' + mode,
    'a4',
    measured,
    art,
    { mode, depth: 0.53, strength: 0.69 },
    0.15 + i * 0.21
  ]),
  ['plane', 'letter', { ...measured, window: [900, 675] }, art, { mode: 'fit' }, 0.5],
  ...['jade', 'titanium', 'gold'].map((metal, i) => [
    'obj-' + metal,
    'a4',
    measured,
    () => current.C.parseOBJ(obj),
    { metal },
    i * 0.31
  ])
]
const report = {
  baseline: '0.3.0',
  sourceSha256: baseline,
  unchangedTestsSha256: sha(tests),
  exports: Object.keys(current),
  cases: []
}
for (const [name, format, rig, make, options, phase] of cases) {
  const prior = frozen.cases[report.cases.length]
  assert.equal(prior.name, name)
  assert.equal(prior.format, format)
  const run = api => api.bundle(structuredClone(rig), make?.() ?? null, phase, format, options)
  const next = run(current)
  const previous = other && run(other)
  const results = {}
  for (const file of ['strip.png', 'fold.pdf', 'rig.json']) {
    const digest = sha(next.files.get(file))
    assert.equal(prior.identical[file], digest, name + ' ' + file)
    if (previous) assert.equal(sha(previous.files.get(file)), digest, name + ' ' + file)
    results[file] = digest
  }
  assert.ok(next.files.get('preview.html').includes('CreaseRay ' + version), 'wrong preview version')
  report.cases.push({ name, format, identical: results })
}
assert.deepEqual(report, frozen)
if (file) assert.equal(sha(await readFile(file)), baseline)
report.comparison = file ? 'direct and frozen' : 'frozen SHA-256s'
await writeFile('proof/reference.json', JSON.stringify(report, null, 2) + '\n')
console.log(
  cases.length + ' reference cases × 3 identical outputs. Browser HTML has updated studio code and version.'
)
