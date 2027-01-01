// The measured-screen workspace is a separate document. Seed it with an
// explicit rig and the selected art, and keep its edits out of the WebGL scene.
import { kits } from './relief.js'
import { asset } from './assets.js'
import { bringPhoto, cancelImport } from './importer.js'
import { t } from './i18n.js'
import { rigFor } from './rig.js'
function canvas(width, height) {
  return Object.assign(document.createElement('canvas'), { width, height })
}
function field(photo, channel) {
  const { width, height, fields } = photo
  const image = new ImageData(width, height)
  for (let i = 0; i < fields.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = fields[i + channel]
    image.data[i + 3] = 255
  }
  const output = canvas(width, height)
  output.getContext('2d').putImageData(image, 0, 0)
  return output.toDataURL()
}
function photoAsset(photo, refine) {
  const { width, height, color, alpha, picture } = photo
  const c = canvas(width, height)
  const rgba = new Uint8ClampedArray(refine && alpha ? color.slice().buffer : color.buffer)
  if (refine && alpha) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  c.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0)
  const result = { src: c.toDataURL(), depthSrc: field(photo, 2) }
  if (refine || (!alpha && !picture)) result.aiAlphaSrc = field(photo, 1)
  return result
}
async function sampleAsset(art) {
  // Composite the studio's own orthographic layers with their coverage maps.
  const image = async file => {
    const im = new Image()
    im.src = asset('art/' + file)
    await im.decode()
    return im
  }
  let result
  for (const layer of kits[art]) {
    const [color, mask] = await Promise.all([image(layer + '.webp'), image(layer + '-da.png')])
    const { width: w, height: h } = color
    result ??= canvas(w, h)
    const part = canvas(w, h)
    const ctx = part.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(color, 0, 0)
    const rgb = ctx.getImageData(0, 0, w, h)
    ctx.drawImage(mask, 0, 0)
    const data = ctx.getImageData(0, 0, w, h).data
    for (let i = 0; i < data.length; i += 4) rgb.data[i + 3] = data[i + 1]
    ctx.putImageData(rgb, 0, 0)
    result.getContext('2d').drawImage(part, 0, 0)
    part.width = 0
  }
  return { src: result.toDataURL() }
}
async function analyze(image, report) {
  const file = await new Promise(resolve => image.toBlob(resolve, 'image/png'))
  if (!file) throw Error('decode')
  return new Promise((resolve, reject) => {
    bringPhoto(file, {
      progress: (key, value) => report(t(key) + ' ' + value + '%'),
      done(photo, stats) {
        if (stats.matte === 'none' && stats.depth === 'none') return reject(Error('model'))
        const { width, height, fields } = photo
        const mask = new Uint8Array(width * height)
        const depth = new Uint8Array(width * height)
        for (let i = 0; i < mask.length; i++) {
          mask[i] = fields[i * 4 + 1]
          depth[i] = fields[i * 4 + 2]
        }
        resolve({ mask, depth, width, height })
      },
      error: reject
    })
  })
}
export async function screenTools({ state, phase, language, playing, art, photo, file, refine = false }) {
  const input = file ? null : photo ? photoAsset(photo, refine) : await sampleAsset(art)
  const dialog = document.createElement('dialog')
  dialog.id = 'workspace'
  if (refine) dialog.classList.add('refining')
  dialog.setAttribute('aria-label', t('measure'))
  const frame = document.createElement('iframe')
  frame.title = t('measureHint')
  frame.src = './workbench.html'
  const initial = {
    spec: rigFor(state),
    phase,
    asset: input,
    config: {
      lang: language,
      mode: state.whole ? 'portal' : 'auto',
      stage: 'led',
      view: 'led',
      paused: !playing,
      backdrop: !!photo && state.background
    }
  }
  let working = false
  let result = null
  frame.studio = {
    initial,
    file,
    refine,
    finish(value = null) {
      result = value
      dialog.close()
    },
    remote: import.meta.env.MODE === 'pages',
    async analyze(image, report) {
      if (working) cancelImport()
      working = true
      try {
        return await analyze(image, report)
      } finally {
        working = false
      }
    }
  }
  // A native cancel on the host must follow the same path as the arrow
  // even when focus has moved outside the embedded document.
  dialog.oncancel = e => {
    e.preventDefault()
    frame.studio?.back?.()
  }
  dialog.append(frame)
  const completed = new Promise((resolve, reject) => {
    dialog.onclose = resolve
    frame.onerror = () => reject(Error('workspace'))
    frame.onload = () => {
      if (!frame.contentDocument.getElementById('seed')) reject(Error('workspace'))
    }
  })
  document.body.append(dialog)
  dialog.showModal()
  try {
    await completed
    return result
  } finally {
    if (working) cancelImport()
    frame.studio = null
    dialog.remove()
  }
}
