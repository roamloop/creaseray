// Reproducibly stage the Apache-2.0 ONNX snapshots and the matching ORT runtime.
// Local build only. The slim build uses the same manifest in the worker.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { models } from '../src/models.js'
function matches(bytes, expected) {
  if (expected.length === 40)
    return (
      createHash('sha1')
        .update('blob ' + bytes.length + '\0')
        .update(bytes)
        .digest('hex') === expected
    )
  return createHash('sha256').update(bytes).digest('hex') === expected
}
async function fetchBytes(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(150000) })
    if (res.ok) return Buffer.from(await res.arrayBuffer())
  } catch {}
  return execFileSync('curl', ['--retry', '2', '--max-time', '240', '-fsSL', url], { maxBuffer: 100000000 })
}
for (const [name, commit, files] of models) {
  const root = 'public/models/onnx-community/' + name + '/'
  await mkdir(root + 'onnx', { recursive: true })
  for (const [key, expected] of Object.entries(files)) {
    const path = root + key
    let data = await readFile(path).catch(() => null)
    if (data && matches(data, expected)) continue
    console.log('Fetching', name, key)
    data = await fetchBytes(
      'https://huggingface.co/onnx-community/' + name + '/resolve/' + commit + '/' + key
    )
    if (!matches(data, expected)) throw new Error('Unexpected file contents for ' + key)
    await writeFile(path, data)
  }
}
console.log('Local model snapshots ready.')
