import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { continuousLoop } from './continuity.mjs'
import { foldedPhoto } from './fold-view.mjs'
import { temporary, json, round } from './studio-kit.mjs'

const command = (name, args) => execFileSync(name, args, { maxBuffer: 32 * 1024 * 1024 })
const hash = buffer => createHash('sha256').update(buffer).digest('hex')
const probe = (path, fields) =>
  JSON.parse(
    command('ffprobe', [
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      fields,
      '-of',
      'json',
      path
    ])
  )
async function checkMotion(path, w, h, count) {
  const buf = await readFile(path)
  const gif = path.endsWith('.gif')
  if (!gif) {
    if (path.endsWith('.mp4')) assert.equal(buf.subarray(4, 8).toString(), 'ftyp')
    else assert.equal(buf.readUInt32BE(0), 0x1a45dfa3)
  } else {
    assert.match(buf.subarray(0, 6).toString(), /^GIF8[79]a$/)
    assert.equal(buf.at(-1), 0x3b)
    assert.equal(2 << (buf[10] & 7), 128)
    const meta = await sharp(path, { animated: true }).metadata()
    assert.equal(meta.pages, count)
    assert.equal(meta.loop, 0)
    assert.equal(
      meta.delay.reduce((total, v) => total + v, 0),
      6000
    )
    assert.ok(meta.delay.every(ms => ms === 60 || ms === 70))
  }
  const info = probe(
    path,
    'stream=codec_name,width,height,pix_fmt,nb_read_frames,r_frame_rate,duration:format=duration'
  )
  const stream = info.streams[0]
  const duration = Number(info.format.duration)
  assert.equal(stream.width, w)
  assert.equal(stream.height, h)
  assert.equal(Number(stream.nb_read_frames), count)
  assert.ok(Math.abs(duration - 6) < 0.01)
  if (!gif) {
    if (path.endsWith('.mp4')) assert.equal(stream.codec_name, 'h264')
    assert.equal(stream.r_frame_rate, '30/1')
    const packet = probe(path, 'frame=best_effort_timestamp_time').frames
    assert.equal(packet.length, count)
    for (let i = 0; i < count; i++)
      assert.ok(
        Math.abs(Number(packet[i].best_effort_timestamp_time) - i / 30) < 0.001,
        'video time stamp ' + i
      )
  }
  // Decode every frame. Compare successive thumbnails and include the wrap
  // to spot frozen pictures or an accidental jump at the loop boundary.
  const [tw, th] = w < h ? [72, 128] : [128, 72]
  const clip = command('ffmpeg', [
    '-v',
    'error',
    '-xerror',
    '-i',
    path,
    '-an',
    '-vf',
    'scale=' + tw + ':' + th,
    '-fps_mode',
    'passthrough',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-'
  ])
  const frameMeanAbsoluteRGB = continuousLoop(clip, tw, th, count)
  return {
    file: path,
    bytes: buf.length,
    sha256: hash(buf),
    width: w,
    height: h,
    codec: stream.codec_name,
    format: stream.pix_fmt,
    duration,
    frames: count,
    fps: count / duration,
    ...(gif ? { globalPalette: 128, repeat: 'forever' } : {}),
    frameMeanAbsoluteRGB
  }
}
async function extract(input, n, prefix) {
  const file = `proof/${prefix}-${String(n).padStart(3, '0')}.png`
  await command('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-xerror',
    '-i',
    input,
    '-vf',
    `select=eq(n\\,${n})`,
    '-frames:v',
    '1',
    file
  ])
  return file
}
async function verifyImage(path, w, h) {
  const decoded = sharp(path)
  const m = await decoded.metadata()
  assert.deepEqual([m.width, m.height], [w, h], path)
  const stats = await decoded.stats()
  assert.ok(
    stats.channels.slice(0, 3).some(ch => ch.stdev > 15),
    'blank image ' + path
  )
}
async function verifyPrint(dir) {
  const rig = JSON.parse(await readFile('proof/rig.json'))
  assert.deepEqual(rig, {
    left: 6800,
    right: 6800,
    height: 3850,
    bend: -90,
    eye: [0, -1780, 15600],
    pixels: [1360, 1360, 770],
    gap: [0, 0]
  })
  const p = 'proof/fold.pdf'
  const sheet = command('pdfinfo', [p]).toString()
  assert.match(sheet, /Pages:\s*1\b/)
  assert.match(sheet, /841\.89 x 595\.27\d pts \(A4\)/)
  const labels = command('pdftotext', ['-layout', p, '-']).toString()
  for (const word of ['FOLD', '134.5 mm', '50 mm', '90 degrees', '35.2 mm', '308.6 mm'])
    assert.ok(labels.includes(word), word)
  const name = join(dir, 'embedded')
  command('pdfimages', ['-png', p, name])
  await verifyImage('proof/strip.png', 2720, 770)
  const rgb = path => sharp(path).removeAlpha().raw().toBuffer()
  assert.equal(
    hash(await rgb(name + '-000.png')),
    hash(await rgb('proof/strip.png')),
    'embedded print and raw plate should agree'
  )
  const letter = 'proof/fold-letter.pdf'
  const sheet2 = command('pdfinfo', [letter]).toString()
  assert.match(sheet2, /Pages:\s*1\b/)
  assert.match(sheet2, /792 x 612 pts \(letter\)/i)
  const marks = command('pdftotext', ['-layout', letter, '-']).toString()
  for (const word of ['FOLD', '125.7 mm', '50 mm', '90 degrees', '32.9 mm', '288.4 mm'])
    assert.ok(marks.includes(word), word)
  command('pdfimages', ['-png', letter, name + '-letter'])
  assert.equal(hash(await rgb(name + '-letter-000.png')), hash(await rgb('proof/strip.png')), 'Letter RGB')
  command('pdftoppm', ['-scale-to', '1512', '-singlefile', '-png', p, 'proof/fold-preview'])
  await foldedPhoto('proof/strip.png', rig, 'proof/fold-view.png')
  await verifyImage('proof/fold-view.png', 1440, 780)
  return {
    pages: 1,
    mediaBoxPoints: [841.89, 595.276],
    size: 'A4 landscape',
    printAndStripRgbEqual: true,
    letter: { pages: 1, mediaBoxPoints: [792, 612], printAndStripRgbEqual: true },
    physicalRig: rig
  }
}
const output = await temporary(async dir => {
  const report = JSON.parse(await readFile('proof/browser.json'))
  const motion = []
  for (const [file, w, h, count] of [
    ['hero-reel-9x16', 1080, 1920, 180],
    ['hero-wide-16x9', 1920, 1080, 180],
    ['photo-reel-9x16', 1080, 1920, 180],
    ['strip-loop', 2720, 770, 180],
    ['hero-loop', 480, 300, 90]
  ]) {
    const capture = report.downloads.find(d => d.file.startsWith('proof/' + file + '.'))
    assert.ok(capture, 'Missing browser download ' + file)
    const checked = await checkMotion(capture.file, w, h, count)
    console.log(
      checked.file,
      checked.width + 'x' + checked.height,
      checked.frames,
      checked.duration + 's',
      checked.codec
    )
    motion.push(checked)
  }
  const frames = []
  for (const index of [0, 45, 90, 97]) {
    const path = await extract(motion[0].file, index, 'reel-frame')
    await verifyImage(path, 1080, 1920)
    frames.push(path)
  }
  const gifFrame = await extract(motion.find(item => item.codec === 'gif').file, 30, 'gif-frame')
  await verifyImage(gifFrame, 480, 300)
  const mandatory = [
    'desktop-default-1440',
    'desktop-orbit-left-1440',
    'desktop-orbit-right-1440',
    'desktop-twilight-plaza-1440',
    'desktop-real-photo-upload-1440',
    'desktop-zh-1440',
    'mobile-default-390',
    'mobile-reel-preview-390'
  ]
  for (const name of mandatory) assert.ok(report.shots.includes(name), 'missing ' + name)
  for (const name of report.shots) {
    const [w, h] = name.endsWith('390') ? [390, 844] : [1440, 940]
    await verifyImage('proof/' + name + '.png', w, h)
  }
  await verifyImage('proof/before-after.png', 1480, 584)
  await verifyImage('proof/relief-study.png', 1520, 578)
  await verifyImage('proof/led-macro.png', 960, 400)
  // A uniform stage makes it possible to distinguish the three emitters
  // from a colored texture. Inspect the actual captured close-up.
  const pixels = await sharp('proof/led-macro.png').removeAlpha().raw().toBuffer()
  const count = [0, 0, 0, 0]
  for (let i = 0; i < pixels.length; i += 3) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2]
    const peak = Math.max(r, g, b)
    if (peak < 40) count[3]++
    else if (peak - Math.min(r, g, b) > 80) count[peak === r ? 0 : peak === g ? 1 : 2]++
  }
  const [red, green, blue, dark] = count.map(n => round((n * 300) / pixels.length))
  assert.ok(Math.min(red, green, blue) > 1 && dark > 5, 'RGB dies and black matrix must remain distinct')
  const ledMacro = { zoom: 60, red, green, blue, dark, unit: 'percent of pixels' }
  const print = await verifyPrint(dir)
  return { motion, frames, gifFrame, print, ledMacro, checkedScreenshots: report.shots.length }
})
await json('proof/verified.json', output)
console.log('All required images, motions, controller pixels and the print sheet verified.')
