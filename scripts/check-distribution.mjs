// Measure the actual web roots, including the files Vite's chunk table omits.
// A repository checkout without model snapshots can still audit Pages alone.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { models } from '../src/models.js'

const mib = 1024 ** 2
const sha = data => createHash('sha256').update(data).digest('hex')
function verifyModel(data, expected) {
  const hash =
    expected.length === 64
      ? sha(data)
      : createHash('sha1')
          .update('blob ' + data.length + '\0')
          .update(data)
          .digest('hex')
  assert.equal(hash, expected, 'model snapshot changed')
}
export async function measure(root) {
  const pages = root === 'dist-pages'
  assert.ok(pages || root === 'dist')
  const assets = new Set(['NOTICE.txt', 'mark.svg', 'og-preview.png'])
  for (const dir of ['art', 'licenses']) {
    for (const f of await readdir('public/' + dir)) assets.add(dir + '/' + f)
  }
  const expected = new Map()
  if (!pages)
    for (const [name, , files] of models) {
      for (const [key, digest] of Object.entries(files))
        expected.set('models/onnx-community/' + name + '/' + key, digest)
    }
  const required = new Set(['index.html', 'workbench.html', 'offline.json'])
  const totals = { art: 0, licenses: 0, runtime: 0, scripts: 0, other: 0, models: 0 }
  const entries = []
  let weights = 0
  for (const actual of (await readdir(root, { recursive: true })).sort()) {
    const path = join(root, actual)
    const file = actual.replaceAll('\\', '/')
    const meta = await lstat(path)
    assert.ok(!meta.isSymbolicLink(), file)
    assert.doesNotMatch(file, /(?:^|\/)fixtures(?:\/|$)|\.jpe?g$/i)
    if (pages) assert.doesNotMatch(file, /(?:^|\/)models(?:\/|$)|\.onnx(?:$|\.)/i)
    if (meta.isDirectory()) continue
    if (pages) assert.ok(meta.size < 25 * mib, file + ' exceeds the 25 MiB file budget')
    const data = await readFile(path)
    assert.ok(!/sharp|libvips/i.test(data.toString('latin1')), file + ' contains a native adapter')
    if (assets.delete(file)) {
      assert.ok(data.equals(await readFile(join('public', file))), file + ' differs from public')
    } else if (expected.has(file)) {
      verifyModel(data, expected.get(file))
      expected.delete(file)
      if (file.endsWith('.onnx')) weights++
    } else if (!required.delete(file)) assert.match(file, /^assets\/[\w.-]+\.(wasm|js|css)$/)
    if (file === 'workbench.html')
      assert.ok(!data.includes('https://cdn.jsdelivr.net/'), 'standalone opt-in loader in app')
    if (file === 'og-preview.png') {
      assert.equal(data.subarray(1, 4).toString(), 'PNG')
      assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [1200, 630])
    }
    if (file === 'index.html') {
      const head = data.toString().split('</head>')[0]
      assert.match(head, /property="og:title"\s+content="[^"]+"/)
      assert.match(head, /property="og:description"\s+content="[^"]+"/)
      const url = 'https://roamloop.github.io/creaseray/'
      assert.ok(head.includes(`property="og:url" content="${url}"`))
      assert.ok(head.includes(`property="og:image" content="${url}og-preview.png"`))
      assert.ok(head.includes('name="twitter:card" content="summary_large_image"'))
    }
    const kind = file.startsWith('art/')
      ? 'art'
      : file.startsWith('licenses/') || file === 'NOTICE.txt'
        ? 'licenses'
        : file.endsWith('.wasm')
          ? 'runtime'
          : file.endsWith('.js')
            ? 'scripts'
            : file.startsWith('models/')
              ? 'models'
              : 'other'
    totals[kind] += meta.size
    entries.push({ file, bytes: meta.size, sha256: sha(data) })
  }
  assert.deepEqual([...assets, ...expected.keys(), ...required], [])
  const total = Object.values(totals).reduce((n, v) => n + v, 0)
  if (pages) assert.ok(total <= 28 * mib, 'Pages exceeds the 28 MiB budget')
  const largest = entries.reduce((a, b) => (a.bytes > b.bytes ? a : b))
  if (pages) assert.match(largest.file, /ort-wasm-simd-threaded\.jsep-.*\.wasm$/)
  const ort = await readFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm')
  assert.equal(entries.filter(e => e.file.endsWith('.wasm')).length, 1)
  assert.equal(entries.find(e => e.file.endsWith('.wasm')).sha256, sha(ort))
  return {
    total,
    totals,
    files: entries.length,
    weights,
    largest,
    treeSha256: sha(JSON.stringify(entries))
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const local = await measure('dist')
  const pages = await measure('dist-pages')
  assert.equal(local.weights, 4)
  assert.equal(pages.weights, 0)
  await mkdir('proof', { recursive: true })
  await writeFile('proof/distribution.json', JSON.stringify({ local, pages }, null, 2) + '\n')
  console.log({ local, pages })
}
