import { readPhoto, maskBounds, nativeMask, prepare } from './fields.js'
import { revisions } from './models.js'
const pages = import.meta.env.MODE === 'pages'
function lookup(name) {
  const revision = revisions[name]
  if (!revision) throw Error('Unknown snapshot')
  return { local_files_only: !pages, revision }
}
const depthID = 'onnx-community/depth-anything-v2-small'
const matteID = 'onnx-community/ormbg-ONNX'
// The public 12,984,781-byte fp16 MODNet conversion is named modnet-webnn.
// All foreground models run on WASM, including on WebGPU devices.
const fastID = 'onnx-community/modnet-webnn'
let runtime
const cache = new Map()
let percent = 0
function update(key, next) {
  percent = Math.max(percent, Math.floor(next))
  postMessage({ type: 'progress', key, percent })
}
function report(key, offset, scale) {
  return event => {
    if (event.status === 'progress' && event.file?.endsWith('.onnx'))
      update(key, offset + (event.progress || 0) * 0.01 * scale)
  }
}
async function setup(base) {
  const tf = await import('@huggingface/transformers')
  tf.env.allowLocalModels = !pages
  tf.env.allowRemoteModels = pages
  tf.env.localModelPath = new URL('models/', base).href
  tf.env.useBrowserCache = pages
  tf.env.backends.onnx.wasm.wasmPaths = {
    wasm: new URL('../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm', import.meta.url)
      .href
  }
  tf.env.backends.onnx.wasm.proxy = false
  tf.env.backends.onnx.wasm.numThreads = crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 2)
    : 1
  tf.env.backends.onnx.logLevel = 'error'
  return tf
}
async function segment(tf, img, name) {
  if (!cache.has(name)) {
    const opts = {
      ...lookup(name),
      session_options: { logSeverityLevel: 3 },
      progress_callback: report('cutLoad', 10, 32)
    }
    const proc = await tf.AutoProcessor.from_pretrained(name, opts)
    // ORMBG uses MaxPool ceil_mode. Never inherit a depth device for matting.
    const model = await tf.AutoModel.from_pretrained(name, { ...opts, device: 'wasm', dtype: 'fp16' })
    cache.set(name, { proc, model })
  }
  update('cut', 45)
  const { proc, model } = cache.get(name)
  const { pixel_values } = await proc(img)
  const result = await model(name === fastID ? { input: pixel_values } : { pixel_values })
  const tensor = result.alphas || result.output || Object.values(result)[0]
  const m = await tf.RawImage.fromTensor(tensor[0].mul(255).to('uint8')).resize(img.width, img.height)
  const alpha = new Uint8Array(img.width * img.height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = m.data[i * m.channels]
  return alpha
}
async function hasF16() {
  try {
    const adapter = await navigator.gpu?.requestAdapter()
    return !!adapter?.features.has('shader-f16')
  } catch {
    return false
  }
}
async function measure(tf, img, device) {
  if (!cache.has(device)) {
    const dtype = device === 'webgpu' ? 'q4f16' : 'q8'
    const pipe = await tf.pipeline('depth-estimation', depthID, {
      dtype,
      device,
      session_options: { logSeverityLevel: 3 },
      ...lookup(depthID),
      progress_callback: report('depthLoad', 58, 19)
    })
    cache.set(device, pipe)
  }
  update('depth', 80)
  const pipe = cache.get(device)
  // DPT can otherwise enlarge a panorama until its short edge reaches 518.
  // Constrain both token axes to 14-pixel multiples within a 518-pixel square.
  const long = Math.max(img.width, img.height)
  const dims = value => Math.max(14, Math.min(518, Math.round((value * 37) / long) * 14))
  pipe.processor.image_processor.size = { width: dims(img.width), height: dims(img.height) }
  pipe.processor.image_processor.config.keep_aspect_ratio = false
  const prediction = await pipe(img)
  return new Uint8Array(prediction.depth.data)
}
self.onmessage = async ({ data: { file, base, fast, wasmOnly } }) => {
  percent = 0
  const start = performance.now()
  let photo
  try {
    update('decode', 2)
    photo = await readPhoto(file)
  } catch (error) {
    postMessage({
      type: 'error',
      key: ['size', 'empty'].includes(error.message) ? error.message : 'invalid'
    })
    return
  }
  const stats = { matte: 'none', depth: 'none', width: photo.width, height: photo.height }
  let mask = nativeMask(photo.color),
    depth = null
  const failed = []
  try {
    update('runtime', 7)
    runtime ??= setup(base)
    const tf = await runtime
    const img = new tf.RawImage(
      new Uint8ClampedArray(photo.color.slice().buffer),
      photo.width,
      photo.height,
      4
    ).rgb()
    if (photo.alpha) stats.matte = 'alpha'
    else {
      for (const name of fast ? [fastID, matteID] : [matteID, fastID]) {
        try {
          update('cutLoad', 10)
          const m = await segment(tf, img, name)
          const { ratio } = maskBounds(m, img.width, img.height)
          if (name === fastID && (ratio < 0.016 || ratio > 0.98)) continue
          mask = m
          stats.matte = name === matteID ? 'ormbg-wasm-fp16' : 'modnet-wasm-fp16'
          break
        } catch {
          failed.push(name === matteID ? 'ormbg' : 'modnet')
        }
      }
    }
    update('depthLoad', 56)
    const plans = !wasmOnly && (await hasF16()) ? ['webgpu', 'wasm'] : ['wasm']
    for (const device of plans) {
      try {
        depth = await measure(tf, img, device)
        stats.depth = device === 'webgpu' ? 'webgpu-q4f16' : 'wasm-q8'
        break
      } catch {
        failed.push(device)
      }
    }
  } catch {
    runtime = null
    failed.push('runtime')
  }
  update('finish', 94)
  const result = prepare(photo, mask, depth)
  stats.elapsed = Math.round(performance.now() - start)
  stats.failed = failed
  postMessage({ type: 'result', photo: result, stats }, [result.color.buffer, result.fields.buffer])
}
