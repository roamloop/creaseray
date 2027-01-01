// Colour diagnostics for the known proofs. These predicates are deliberately
// fixture-specific. They complement inspection of the full composed frames.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { continuousLoop } from './continuity.mjs'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const pixels = path => sharp(path).removeAlpha().raw().toBuffer()
export const command = (bin, ...args) => execFileSync(bin, args, { maxBuffer: 160 * 1024 * 1024 })

// Auxiliary downloads are deleted with the isolated browser session.
export function checkDecode(file) {
  command('ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-f', 'null', '-')
}

export async function decode(path, width, height, tw = 270, th = 480) {
  const data = await readFile(path)
  const [stream] = JSON.parse(
    command(
      'ffprobe',
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-count_frames',
      '-show_entries',
      'stream=width,height,duration,nb_read_frames,codec_name',
      '-of',
      'json',
      path
    )
  ).streams
  assert.deepEqual([stream.width, stream.height, +stream.nb_read_frames], [width, height, 180])
  assert.ok(Math.abs(+stream.duration - 6) < 0.01)
  assert.equal(data.subarray(4, 8).toString(), 'ftyp')
  assert.equal(stream.codec_name, 'h264')
  const bytes = command(
    'ffmpeg',
    '-v',
    'error',
    '-xerror',
    '-i',
    path,
    '-an',
    '-vf',
    `scale=${tw}:${th}`,
    '-fps_mode',
    'passthrough',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-'
  )
  const motion = continuousLoop(bytes, tw, th, 180)
  const stride = tw * th * 3
  return {
    info: {
      width,
      height,
      frames: 180,
      duration: +stream.duration,
      codec: stream.codec_name,
      sha256: sha(data),
      motion
    },
    frame: i => bytes.subarray(i * stride, (i + 1) * stride)
  }
}

const warm = (r, g, b) => r > 145 && g > 125 && r > b + 10
export function borders(rgb, w = 2720, h = 770) {
  assert.equal(rgb.length, w * h * 3)
  let top = h,
    bottom = -1,
    left = w,
    right = -1
  const edges = [0, 0, 0, 0]
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 3) {
      if (!warm(rgb[i], rgb[i + 1], rgb[i + 2])) continue
      if (!y) edges[0]++
      if (y === h - 1) edges[1]++
      if (!x) edges[2]++
      if (x === w - 1) edges[3]++
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      left = Math.min(left, x)
      right = Math.max(right, x)
    }
  assert.ok(top < h * 0.3 && bottom > h * 0.44 && right - left > w * 0.08, 'missing subject')
  assert.deepEqual(edges, [0, 0, 0, 0], 'warm pixels on top, bottom, left, right')
  return { edges, clearance: [top, h - 1 - bottom, left, w - 1 - right] }
}

// Eight-connected warm regions exclude the lamps and signs. Count the
// longest vertical cut on the temple and detached matter above the head.
export function silhouette(rgb, w, h, fish = false) {
  const map = new Uint8Array(w * h)
  for (let y = Math.floor((fish ? 0.16 : 0.215) * h); y < (fish ? 0.88 : 0.681) * h; y++) {
    for (let x = Math.floor(0.052 * w); x < 0.948 * w; x++) {
      const i = y * w + x,
        r = rgb[3 * i],
        g = rgb[3 * i + 1],
        b = rgb[3 * i + 2]
      if (
        fish
          ? r > 142 && g > 45 && r > g + 12 && g > b + 8
          : r > 91 && g > 68 && r > b + 19 && r > g + 4 && g > b + 6
      )
        map[i] = 1
    }
  }
  const components = []
  const queue = new Uint32Array(map.length)
  const dirs = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]
  for (let i = 0; i < map.length; i++) {
    if (!map[i]) continue
    let head = 0,
      size = 1,
      left = w,
      right = -1,
      top = h,
      bottom = -1
    map[i] = 0
    queue[0] = i
    while (head < size) {
      const j = queue[head++],
        x = j % w,
        y = Math.floor(j / w)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      for (const step of dirs)
        if (map[j + step]) {
          map[j + step] = 0
          queue[size++] = j + step
        }
    }
    if (size >= 0.00016 * w * h)
      components.push({ size, left, right, top, bottom, indices: queue.slice(0, size) })
  }
  components.sort((a, b) => b.size - a.size)
  const main = components[0]
  assert.ok(main && main.size > 0.008 * w * h, 'subject missing')
  const { top, bottom, left, right } = main
  let cut = 0,
    run = 0
  const side = new Int32Array(h)
  for (const i of main.indices) side[Math.floor(i / w)] = Math.max(side[Math.floor(i / w)], i % w)
  for (let y = top; y < top + (bottom - top) * 0.56; y++) {
    run = side[y] === side[y - 1] ? run + 1 : 1
    cut = Math.max(cut, run)
  }
  const detached = components
    .slice(1)
    .filter(
      c =>
        c.bottom < top - 2 &&
        c.right > Math.max(0.27 * w, left - 0.05 * w) &&
        c.left < Math.min(0.73 * w, right + 0.05 * w) &&
        c.size > 0.0004 * w * h
    )
  const centre = Math.round((1000 * (left + right + 1)) / 2 / w) / 1000
  return { left, right, top, bottom, centre, px: bottom - top + 1, templeRun: cut, above: detached.length }
}

export async function contactSheet(inputs, columns, cellWidth, cellHeight, file) {
  const images = await Promise.all(
    inputs.map(async (input, i) => ({
      input: await sharp(input)
        .resize(cellWidth, cellHeight, { fit: 'cover', position: 'centre' })
        .png()
        .toBuffer(),
      left: (i % columns) * (cellWidth + 3),
      top: Math.floor(i / columns) * (cellHeight + 3)
    }))
  )
  const width = columns * (cellWidth + 3) - 3,
    height = Math.ceil(inputs.length / columns) * (cellHeight + 3) - 3
  await sharp({ create: { width, height, channels: 3, background: '#11141c' } })
    .composite(images)
    .png()
    .toFile(file)
}
