// Decode the retained downloads at their original resolution. A valid
// container and a smooth thumbnail are both weaker than actual frame data.
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { command, sha } from './visual-metrics.mjs'
import { json } from './studio-kit.mjs'

const portraits = JSON.parse(await readFile('proof/portraits.json'))
const expected = [...JSON.parse(await readFile('proof/verified.json')).motion, ...portraits.crops]
const retained = (await readdir('proof'))
  .filter(file => /\.(gif|mp4|webm)$/i.test(file))
  .map(file => 'proof/' + file)
assert.deepEqual(retained.sort(), expected.map(m => m.file).sort(), 'Unexpected or missing media')
const results = []
for (const { file, width, height, sha256, duration, frames, codec } of expected) {
  const data = await readFile(file)
  assert.equal(sha(data), sha256, 'stale proof ' + file)
  const streams = JSON.parse(
    command(
      'ffprobe',
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,duration,color_space',
      '-of',
      'json',
      file
    )
  ).streams
  assert.equal(streams.length, 1, 'unexpected audio or extra track')
  const [s] = streams
  assert.deepEqual([s.codec_type, s.codec_name, s.width, s.height], ['video', codec, width, height])
  if (codec === 'h264') {
    assert.equal(s.pix_fmt, 'yuv420p')
    assert.equal(s.r_frame_rate, '30/1')
  }
  assert.ok(Math.abs(Number(s.duration) - duration) < 0.001)
  const hashes = command(
    'ffmpeg',
    '-nostdin',
    '-v',
    'error',
    '-xerror',
    '-i',
    file,
    '-an',
    '-fps_mode',
    'passthrough',
    '-f',
    'framehash',
    '-hash',
    'sha256',
    '-'
  )
    .toString()
    .split('\n')
    .filter(row => /^\d+,/.test(row))
    .map(row => row.split(',').at(-1).trim())
  assert.equal(hashes.length, frames, file)
  assert.equal(new Set(hashes).size, frames, 'repeated decoded image ' + file)
  console.log(file, width + 'x' + height, hashes.length, 'distinct frames')
  results.push({
    file,
    bytes: data.length,
    sha256,
    codec,
    format: s.pix_fmt,
    colorSpace: s.color_space,
    width,
    height,
    duration,
    frames,
    distinct: hashes.length,
    sequenceSha256: sha(hashes.join('\n'))
  })
}
const samples = [...new Set([0, 23, 45, 68, 96, portraits.reel.minFrame, 135, 179])]
if (samples.length < 8) samples.push(112)
samples.sort((a, b) => a - b)
command(
  'ffmpeg',
  '-nostdin',
  '-v',
  'error',
  '-xerror',
  '-i',
  'proof/hero-reel-9x16.mp4',
  '-vf',
  'select=' +
    samples.map(n => 'eq(n\\,' + n + ')').join('+') +
    ',scale=288:512:flags=lanczos,tile=4x2:padding=3:color=0x11141c',
  '-frames:v',
  '1',
  '-y',
  'proof/hero-sweep.png'
)
const decoded = results.reduce((a, b) => a + b.frames, 0)
await json('proof/decoded.json', { decoded, results, samples })
console.log(decoded, 'full-resolution frames across', results.length, 'files')
