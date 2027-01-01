// The clock belongs to the exporter while it is active. Sampling [0, 1)
// avoids duplicating the first pose at the loop boundary.
import { rigFor } from './rig.js'
const duration = 6
const fileBase = (job, w, h) =>
  job.kind === 'stripLoop' ? 'strip' : 'creaseray-' + (w < h ? '9x16' : '16x9')
const yieldUI = () => new Promise(resolve => setTimeout(resolve, 0))
const time = (index, fps) => Math.round((index * 1e6) / fps)
const sizeOf = { vertical: [1080, 1920], wide: [1920, 1080], gif: [480, 300] }
async function webCodecs(job, w, h) {
  if (!globalThis.VideoEncoder || !globalThis.VideoFrame) return null
  const fps = 30,
    count = fps * duration
  let config
  const codecs =
    job.kind === 'stripLoop'
      ? ['avc1.64002A', 'avc1.4D402A', 'avc1.42002A', 'vp09.00.50.08', 'vp8']
      : ['avc1.640028', 'avc1.4D4028', 'avc1.420028', 'vp09.00.41.08', 'vp8']
  for (const codec of codecs) {
    const candidate = {
      codec,
      width: w,
      height: h,
      bitrate: 14_000_000,
      framerate: fps,
      latencyMode: 'quality'
    }
    if (codec.startsWith('avc')) candidate.avc = { format: 'avc' }
    try {
      const { supported } = await VideoEncoder.isConfigSupported(candidate)
      if (supported) {
        config = candidate
        break
      }
    } catch {
      /* Try the next encoder. */
    }
  }
  if (!config) return null
  const avc = config.codec.startsWith('avc')
  const {
    Output,
    Mp4OutputFormat,
    WebMOutputFormat,
    BufferTarget,
    EncodedPacket,
    EncodedVideoPacketSource
  } = await import('mediabunny')
  const target = new BufferTarget()
  const output = new Output({
    format: avc ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target
  })
  const track = new EncodedVideoPacketSource(avc ? 'avc' : config.codec === 'vp8' ? 'vp8' : 'vp9')
  output.addVideoTrack(track, { frameRate: fps })
  let failure,
    writes = Promise.resolve(),
    packets = 0,
    finalized = false
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      const packet = EncodedPacket.fromEncodedChunk(chunk)
      writes = writes
        .then(async () => {
          if (failure || job.signal.aborted) return
          await track.add(packet, metadata)
          packets++
        })
        .catch(e => {
          failure = e
        })
    },
    error(e) {
      failure = e
    }
  })
  try {
    encoder.configure(config)
    await output.start()
    for (let i = 0; i < count; i++) {
      job.signal.throwIfAborted()
      if (failure) throw failure
      await job.view.draw(job.state, i / count)
      const videoFrame = new VideoFrame(job.view.canvas, {
        timestamp: time(i, fps),
        duration: time(i + 1, fps) - time(i, fps),
        alpha: 'discard'
      })
      try {
        encoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 })
      } finally {
        videoFrame.close()
      }
      job.progress('video', ((i + 1) / count) * 97)
      if (i % 3 === 0) await yieldUI()
      while (encoder.encodeQueueSize > 5 && !failure) {
        job.signal.throwIfAborted()
        await yieldUI()
      }
      await writes
    }
    await encoder.flush()
    await writes
    if (failure) throw failure
    if (packets !== count) throw new Error('Incomplete video')
    job.signal.throwIfAborted()
    track.close()
    job.progress('saving', 99)
    await output.finalize()
    finalized = true
    const ext = avc ? 'mp4' : 'webm'
    return {
      name: fileBase(job, w, h) + '.' + ext,
      blob: new Blob([target.buffer], { type: 'video/' + ext })
    }
  } finally {
    if (encoder.state !== 'closed') encoder.close()
    if (!finalized) await output.cancel().catch(() => {})
  }
}

async function recorder(job, w, h) {
  if (!globalThis.MediaRecorder || !job.view.canvas.captureStream) throw new Error('noEncoder')
  const mimeType = [
    'video/mp4;codecs=avc1.42E028',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ].find(type => MediaRecorder.isTypeSupported(type))
  if (!mimeType) throw new Error('noEncoder')
  const fps = 30
  job.progress('recording', 0)
  await job.view.draw(job.state, 0)
  const stream = job.view.canvas.captureStream(fps)
  const parts = []
  try {
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 })
    let failed = false
    const complete = new Promise(resolve => {
      rec.ondataavailable = e => {
        if (e.data.size) parts.push(e.data)
      }
      rec.onerror = () => {
        failed = true
        resolve()
      }
      rec.onstop = resolve
    })
    rec.start()
    const start = performance.now()
    try {
      for (let i = 0; i < duration * fps; i++) {
        job.signal.throwIfAborted()
        if (failed) throw new Error('noEncoder')
        const phase = i / (duration * fps)
        await job.view.draw(job.state, phase)
        job.progress('recording', phase * 99)
        const remaining = start + ((i + 1) * 1000) / fps - performance.now()
        await new Promise(resolve => setTimeout(resolve, Math.max(0, remaining)))
      }
    } finally {
      if (rec.state !== 'inactive') rec.stop()
      await complete
    }
    if (failed || !parts.length) throw new Error('noEncoder')
    const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
    return {
      name: fileBase(job, w, h) + '.' + ext,
      blob: new Blob(parts, { type: 'video/' + ext })
    }
  } finally {
    stream.getTracks().forEach(t => t.stop())
  }
}

// One RGB565 lookup for the whole movie, keyed at bin centres. An ordered
// perturbation stays locked to the pixel grid so skies don't shimmer with
// independently quantized palette choices or randomized diffusion noise.
export function orderedIndex(palette, applyPalette, width) {
  const table = new Uint8Array(65536 * 4)
  for (let i = 0; i < 65536; i++) {
    table[4 * i] = (i >> 11) * 8 + 4
    table[4 * i + 1] = ((i >> 5) & 63) * 4 + 2
    table[4 * i + 2] = (i & 31) * 8 + 4
    table[4 * i + 3] = 255
  }
  const lut = applyPalette(table, palette, 'rgb565')
  const pattern = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  const adjust = pattern.map(v => (v - 7.5) * 0.89)
  const clamp = x => (x < 0 ? 0 : x > 255 ? 255 : x)
  return pixels => {
    const out = new Uint8Array(pixels.length / 4)
    for (let i = 0; i < out.length; i++) {
      const at = 4 * i
      const offset = adjust[(((i / width) & 3) << 2) | (i & 3)]
      const r = clamp(pixels[at] + offset),
        g = clamp(pixels[at + 1] + offset),
        b = clamp(pixels[at + 2] + offset)
      out[i] = lut[((r & 248) << 8) | ((g & 252) << 3) | (b >> 3)]
    }
    return out
  }
}

async function gif(job, w, h) {
  const { GIFEncoder, applyPalette, quantize } = await import('gifenc')
  const fps = 15,
    n = duration * fps
  const encoder = GIFEncoder()
  // Readback only. All rendering, displacement and projection are in WebGL.
  const scratch = new OffscreenCanvas(w, h)
  const ctx = scratch.getContext('2d', { willReadFrequently: true })
  function pixels(i) {
    job.view.draw(job.state, i / n)
    ctx.drawImage(job.view.canvas, 0, 0, w, h)
    return ctx.getImageData(0, 0, w, h).data
  }
  // Fit one palette over the entire orbit to avoid flashes between frames.
  const samples = new Uint8Array(w * h * 4)
  for (let i = 0; i < 6; i++) {
    job.signal.throwIfAborted()
    const rgba = pixels(i * 15)
    for (let j = i; j < w * h; j += 6) samples.set(rgba.subarray(j * 4, j * 4 + 4), j * 4)
    job.progress('encoding', i + 1)
    await yieldUI()
  }
  const palette = quantize(samples, 128, { format: 'rgb565' })
  const index = orderedIndex(palette, applyPalette, w)
  for (let i = 0; i < n; i++) {
    job.signal.throwIfAborted()
    const rgba = pixels(i)
    const indices = index(rgba)
    // GIF is centisecond based. Alternating 7, 6, 7 ticks sums to exactly 6 s.
    const delay = (Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)) * 10
    encoder.writeFrame(indices, w, h, {
      palette: i === 0 ? palette : undefined,
      repeat: 0,
      delay,
      colorDepth: 7
    })
    job.progress('encoding', 6 + ((i + 1) / n) * 93)
    await yieldUI()
  }
  encoder.finish()
  return { blob: new Blob([encoder.bytesView()], { type: 'image/gif' }), name: 'creaseray-loop.gif' }
}

export async function renderFile(job) {
  const { kind, signal } = job
  signal.throwIfAborted()
  if (kind === 'project') {
    const { projectFile } = await import('./project.js')
    return projectFile(job)
  }
  if (kind === 'still') {
    job.view.draw(job.state, job.phase)
    const blob = await new Promise(resolve => job.view.canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw Error('snapshot')
    return { blob, name: 'creaseray-frame.png' }
  }
  if (kind === 'stripLoop') {
    const rig = rigFor(job.state)
    const [left, right, h] = rig.pixels,
      w = left + right
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const context = canvas.getContext('2d', { alpha: false })
    const plate = await job.view.openPlate(job.state, rig)
    const view = {
      canvas,
      async draw(_, phase) {
        const pixels = await plate.draw(phase)
        context.putImageData(new ImageData(pixels, w, h), 0, 0)
      }
    }
    try {
      return await movie({ ...job, view }, w, h)
    } finally {
      plate.dispose()
      canvas.width = 0
    }
  }
  if (!(kind in sizeOf)) {
    const { printOrStrip } = await import('./press.js')
    return printOrStrip(job)
  }
  const [w, h] = sizeOf[kind]
  job.frame(w, h)
  if (kind === 'gif') return gif(job, w, h)
  return movie(job, w, h)
}
async function movie(job, w, h) {
  const { signal } = job
  try {
    const result = await webCodecs(job, w, h)
    if (result) return result
  } catch {
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  return recorder(job, w, h)
}
