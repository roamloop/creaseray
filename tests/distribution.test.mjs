import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { models, revisions } from '../src/models.js'
import { words } from '../src/i18n.js'
import { kits } from '../src/relief.js'

const read = path => readFile(path, 'utf8')
test('both languages identify three fictional stages and seven generic signs', async () => {
  assert.deepEqual(words.night, ['Neon Crossing', '霓虹十字'])
  assert.deepEqual(words.dusk, ['Twilight Plaza', '暮色广场'])
  assert.deepEqual(words.nightLong, ['Neon Crossing at Night', '霓虹十字 · 夜景'])
  assert.deepEqual(words.duskLong, ['Twilight Plaza Concrete', '暮色广场 · 黄昏清水混凝土'])
  const city = await read('src/city.js')
  const signs = [...city.matchAll(/^\s+sign\([^'"]*'([^']+)'/gm)].map(m => m[1].replace(/\s/g, ''))
  assert.deepEqual(signs, ['音楽堂', '映画館', '光影', '夜食', '珈琲', '青空', '食堂'])
})
test('only generated color layers, coverage and depth maps and previews are public artwork', async () => {
  const files = Object.values(kits)
    .flat()
    .flatMap(id => [id + '.webp', id + '-da.png'])
  files.push(
    ...Object.keys(kits).map(id => id + '-sm.webp'),
    ...['night', 'dusk', 'gallery'].map(id => id + '-stage.webp')
  )
  assert.deepEqual((await readdir('public/art')).sort(), files.sort())
})
test('the offline and remote model sets use identical commits and published credits', async () => {
  const docs = await Promise.all(['public/NOTICE.txt', 'THIRD_PARTY_NOTICES.md'].map(read))
  assert.deepEqual(Object.keys(revisions).sort(), [
    'onnx-community/depth-anything-v2-small',
    'onnx-community/modnet-webnn',
    'onnx-community/ormbg-ONNX'
  ])
  for (const [name, revision, files] of models) {
    assert.match(revision, /^[a-f0-9]{40}$/)
    const url = 'https://huggingface.co/onnx-community/' + name + '/blob/' + revision + '/README.md'
    for (const text of docs) assert.ok(text.includes(url))
    for (const [file, hash] of Object.entries(files))
      assert.equal(hash.length, file.endsWith('.onnx') ? 64 : 40)
  }
})
test('native image dependencies remain development-only and primary licenses match the lock', async () => {
  const { packages } = JSON.parse(await read('package-lock.json'))
  const expected = {
    three: 'MIT',
    mediabunny: 'MPL-2.0',
    gifenc: 'MIT',
    '@huggingface/transformers': 'Apache-2.0',
    sharp: 'Apache-2.0',
    'onnxruntime-web': 'MIT',
    platform: 'MIT',
    protobufjs: 'BSD-3-Clause'
  }
  const docs = await read('THIRD_PARTY_NOTICES.md')
  for (const [name, license] of Object.entries(expected)) {
    const pkg = packages['node_modules/' + name]
    assert.equal(pkg.license, license)
    assert.ok(docs.includes(pkg.version))
  }
  assert.ok(packages[''].devDependencies.sharp)
  assert.equal(packages[''].dependencies.sharp, undefined)
  for (const [path, pkg] of Object.entries(packages))
    if (/sharp|libvips/.test(path)) assert.ok(pkg.dev, path)
})
