// The exact denied words stay outside the checkout, including the proof.
// Supply regular expressions through the environment. Require rg's clean
// no-match exit code, so unreadable paths and syntax errors cannot pass.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync, execFileSync } from 'node:child_process'
import { copyFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { json, temporary } from './studio-kit.mjs'
const operands = ['PRIVATE_TERMS', 'OLD_SIGNS', 'BLOCKED_MODEL', 'AMBIGUOUS_SIGN']
const pattern = Object.fromEntries(
  operands.map(key => {
    const value = process.env[key]
    if (!value) throw new Error('Missing scan expression ' + key)
    return [key, value]
  })
)
const fingerprints = Object.fromEntries(
  operands.map(key => [key, createHash('sha256').update(pattern[key]).digest('hex')])
)
const options = { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 8388608 }
const scan = (name, args, input) => {
  const r = spawnSync('rg', args, { ...options, input })
  assert.equal(r.status, 1, name + ' scan had matches or did not complete')
  assert.equal(r.stdout, '')
  assert.equal(r.stderr, '')
  return { check: name, exit: r.status, matches: 0 }
}
const opts = ['--hidden', '--no-ignore', '-g', '!node_modules/**']
const names = execFileSync('rg', ['--files', ...opts, '.'], options)
const checks = operands.map(key => {
  const flag = key === 'AMBIGUOUS_SIGN' ? ['-aiw', '-g', '!*.onnx'] : ['-ai']
  return scan(key, [...flag, '-l', ...opts, pattern[key], '.'])
})
for (const key of ['PRIVATE_TERMS', 'BLOCKED_MODEL']) {
  checks.push(
    scan(key + ' installed packages', [
      '-ai',
      '--hidden',
      '--no-ignore',
      '-l',
      pattern[key],
      'node_modules/'
    ])
  )
}
checks.push(
  scan(
    'file paths',
    [
      '-i',
      operands
        .slice(0, 3)
        .map(k => pattern[k])
        .join('|')
    ],
    names
  )
)
checks.push(scan('native tooling', ['-ai', '--no-ignore', '-l', 'sharp|libvips', 'dist', 'dist-pages']))
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const paths = [
  ...['bridge', 'retriever', 'camera'].map(name => 'tests/fixtures/' + name + '.jpg'),
  'proof/desktop-real-camera-1440.png',
  'proof/desktop-real-bridge-1440.png',
  ...['440', '555', 'tight'].map(shot => 'proof/portrait-' + shot + '-9x16.mp4'),
  'public/models/any',
  'dist/index.html',
  'dist-pages/index.html',
  `release/creaseray-${version}.mcpb`
]
const ignored = await temporary(async dir => {
  await copyFile('.gitignore', join(dir, '.gitignore'))
  const git = (...args) =>
    execFileSync('git', ['-C', dir, '-c', 'core.excludesFile=/dev/null', ...args], options)
  git('init', '-q')
  const result = git('check-ignore', '--no-index', '-v', ...paths)
    .trimEnd()
    .split('\n')
  assert.deepEqual(
    result.map(row => row.split('\t')[1]),
    paths
  )
  return result
})
const proof = {
  expressionSha256: fingerprints,
  scope:
    'Each regular file including ignored outputs. Installed modules are checked separately. The unspaced sign check excludes ONNX weights.',
  checks,
  ignored
}
await json('proof/hygiene.json', proof)
console.log(checks.length, 'clean searches and', ignored.length, 'verified ignore matches.')
