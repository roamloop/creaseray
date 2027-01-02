import { smoothDepth, preferInset, refinedPhoto } from './fields.js'
import { createStage, initial, bearing } from './stage.js'
import { sampleSource, photoSource, releaseSource } from './relief.js'
import { bringPhoto, cancelImport } from './importer.js'
import { language, setLanguage, t } from './i18n.js'
import { $, all, shell, displayState, translate, transport, timeline } from './ui.js'

import { archive } from './assets.js'
import { readProject, restore } from './project-data.js'
let savedProject = null
if (archive) {
  const script = document.getElementById('studio-project')
  savedProject = restore(JSON.parse(script.textContent))
  script.remove()
}
const source = savedProject?.photo ? null : sampleSource(savedProject?.art ?? 'silk')
shell()
const canvas = $('scene'),
  host = $('viewport'),
  page = document.documentElement
const small = matchMedia('(max-width: 610px), (pointer: coarse) and (max-height: 610px)').matches
const state = { ...initial }
let view,
  art = 'silk',
  mode = 'free',
  phase = 0,
  dirty = true,
  ready = false,
  photo = null
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  last = 0,
  drag = null
let busy = '',
  abort,
  noticeTimer,
  loadTicket = 0,
  saveUrl = null
const clip = (x, min, max) => Math.max(min, Math.min(max, x))
const refresh = () => {
  dirty = true
}
function labels() {
  translate()
  transport(playing)
  displayState(state, art, mode)
  page.dataset.subject = art
  const summary = document.querySelector('[data-save="project"] small span')
  summary.dataset.word = art === 'photo' ? 'projectPhoto' : 'projectNote'
  summary.textContent = t(summary.dataset.word)
}
function resize() {
  if (!view || busy === 'export') return
  const free = mode === 'free'
  const style = getComputedStyle(host)
  const w = host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const h = host.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  const ratio = mode === 'wide' ? 16 / 9 : 9 / 16
  const width = free ? w : Math.min(w, h * ratio)
  const height = free ? h : width / ratio
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  const dpr = Math.min(
    Math.max(devicePixelRatio, small ? 2 : 1),
    small ? 2.5 : 2,
    Math.sqrt(2600000 / (width * height))
  )
  const compact = free && w > h && h <= 620
  view.size(width * dpr, height * dpr, compact ? 'compact' : mode)
  refresh()
}
function tick(now) {
  requestAnimationFrame(tick)
  if (!ready || busy === 'export' || busy === 'tools' || document.hidden) {
    last = 0
    return
  }
  const advancing = playing && $('save-menu').hidden
  if (!dirty && (!advancing || now - last < 1000 / 32)) return
  if (advancing && last) phase = (phase + Math.min(100, now - last) / 6000) % 1
  last = advancing ? now : 0
  view.draw(state, phase)
  timeline(phase)
  dirty = false
}
function togglePlay() {
  if (busy) return
  playing = !playing
  last = 0
  transport(playing)
  refresh()
}
// Hold the selected export instant while the sheet is open. The scrubber
// updates Studio and the plate together. Skip superseded reads on a fast drag.
let previewId = 0,
  previewFrame = 0
function platePreview() {
  const n = ++previewId,
    at = phase
  const active = () => n === previewId && !$('save-menu').hidden && !busy
  const canvas = $('plate')
  $('plate-phase').value = Math.round(at * 6000)
  $('plate-phase').style.setProperty('--part', at * 100 + '%')
  $('plate-clock').value = (at * 6).toFixed(2) + ' s'
  if (!canvas.dataset.phase) $('plate-status').textContent = t('projecting')
  delete canvas.dataset.phase
  cancelAnimationFrame(previewFrame)
  previewFrame = requestAnimationFrame(async () => {
    try {
      const { previewPlate } = await import('./press.js')
      if (!active()) return
      await previewPlate(view, { ...state }, at, canvas, active)
      if (active()) $('plate-status').textContent = ''
    } catch {
      if (active()) {
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
        $('plate-status').textContent = t('previewError')
      }
    }
  })
}
function closeMenus() {
  if (!$('save-menu').hidden) {
    previewId++
    cancelAnimationFrame(previewFrame)
    last = 0
    $('plate').getContext('2d').clearRect(0, 0, $('plate').width, $('plate').height)
    delete $('plate').dataset.phase
    refresh()
  }
  all('.popup').forEach(m => (m.hidden = true))
  all('[data-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'))
}
function removeToast() {
  clearTimeout(noticeTimer)
  $('toast').hidden = true
  $('follow').onclick = null
  if (saveUrl) {
    URL.revokeObjectURL(saveUrl)
    saveUrl = null
  }
}
function dismiss() {
  const opener = document.querySelector('[data-toggle][aria-expanded=true]')
  closeMenus()
  removeToast()
  opener?.focus({ preventScroll: true })
}
let orbited = false
function restoreHint() {
  if (!orbited) $('hint').hidden = false
}
function quiet() {
  $('hint').hidden = true
}
function notice(message, action, handle) {
  removeToast()
  quiet()
  $('note').textContent = message
  $('toast').hidden = false
  $('follow').hidden = !action
  $('follow').textContent = action ? t(action) : ''
  $('follow').onclick = handle || null
  noticeTimer = setTimeout(removeToast, action ? 18000 : 5500)
}
function fatal(key) {
  ready = false
  page.dataset.ready = '0'
  $('reason').textContent = t(key)
  $('fatal').hidden = false
}
function task(type) {
  busy = type
  document.body.dataset.busy = String(!!type)
  for (const e of [$('dock'), document.querySelector('.actions')]) e.inert = !!type
  if (busy) {
    quiet()
    closeMenus()
    removeToast()
  }
  $('progress').hidden = !busy
  $('detail').textContent = t(type === 'import' ? 'private' : 'exporting')
}
function progress(key, value) {
  $('task').textContent = t(key)
  $('meter').value = value
  $('pct').value = Math.floor(value) + '%'
}
function changeMode(value) {
  mode = value
  host.dataset.mode = mode
  quiet()
  closeMenus()
  labels()
  resize()
}
function setStage(style) {
  state.stage = style
  closeMenus()
  labels()
  refresh()
}
function resetView() {
  Object.assign(state, { manual: false, yaw: 0, pitch: 0, zoom: 1 })
  displayState(state, art, mode)
  refresh()
}
function resetSubject() {
  Object.assign(state, { x: 0, y: 0, scale: 1, whole: false, background: true })
  resetView()
}
async function switchArt(name) {
  if (!ready || busy) return
  const ticket = ++loadTicket
  closeMenus()
  removeToast()
  quiet()
  if (art === name) return
  try {
    if (name === 'photo' && photo) {
      art = 'photo'
      resetSubject()
      state.whole = preferInset(photo)
      showPhoto()
      return
    }
    const next = await sampleSource(name)
    if (ticket !== loadTicket) {
      releaseSource(next)
      return
    }
    view.setSource(next)
    art = name
    resetSubject()
    labels()
    refresh()
  } catch {
    notice(t('sampleError'))
  }
}
function thumbnail() {
  const thumb = $('personal')
  thumb.hidden = !photo
  $('dock').classList.toggle('has-photo', !!photo)
  const el = thumb.querySelector('canvas')
  const ctx = el.getContext('2d')
  ctx.clearRect(0, 0, el.width, el.height)
  if (!photo) return
  // Only the already oriented, resized pixels are used. No file URL, name,
  // metadata, browser storage or additional full-resolution decode.
  const { width, height, color } = photo
  const buffer = new OffscreenCanvas(width, height)
  buffer
    .getContext('2d')
    .putImageData(new ImageData(new Uint8ClampedArray(color.buffer), width, height), 0, 0)
  const k = Math.max(el.width / width, el.height / height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(buffer, (el.width - width * k) / 2, (el.height - height * k) / 2, width * k, height * k)
  buffer.width = 0
}
function showPhoto() {
  const input = { ...photo, background: state.background && !state.whole, picture: state.whole }
  if (state.whole && !photo.alpha) {
    if (!photo.wrap) {
      const { width: w, height: h } = photo
      const plane = new Uint8Array(w * h)
      for (let i = 0; i < plane.length; i++) plane[i] = photo.fields[i * 4 + 2]
      const broad = smoothDepth(plane, w, h, Math.max(2, Math.round(Math.min(w, h) * 0.034)))
      photo.wrap = photo.fields.slice()
      for (let i = 0; i < broad.length; i++) {
        photo.wrap[4 * i] = Math.round(broad[i])
        photo.wrap[4 * i + 1] = 255
      }
    }
    input.fields = photo.wrap
    input.focus = [0, 0, 1]
  }
  view.setSource(photoSource(input))
  $('whole').disabled = photo.alpha || photo.picture
  $('backdrop').disabled = photo.alpha || state.whole
  labels()
  refresh()
}
function applyProject(saved, next) {
  cancelImport()
  setLanguage(saved.language)
  Object.assign(state, saved.state)
  playing = saved.playing && !matchMedia('(prefers-reduced-motion: reduce)').matches
  last = 0
  phase = saved.phase
  mode = saved.mode
  host.dataset.mode = mode
  photo = saved.photo
  art = saved.art
  thumbnail()
  for (const field of ['depth', 'matte', 'composition', 'photoSize', 'inferenceMs'])
    delete page.dataset[field]
  if (photo) {
    showPhoto()
    page.dataset.composition = photo.mode
    page.dataset.photoSize = photo.width + 'x' + photo.height
  } else view.setSource(next)
  labels()
  resize()
  timeline(phase)
  quiet()
}
async function openProject(file) {
  const ticket = ++loadTicket
  task('import')
  progress('decode', 5)
  try {
    const saved = await readProject(file)
    const next = saved.photo ? null : await sampleSource(saved.art)
    if (ticket !== loadTicket) {
      if (next) releaseSource(next)
      return
    }
    task('')
    applyProject(saved, next)
  } catch {
    if (ticket !== loadTicket) return
    task('')
    notice(t('projectError'))
  }
}
async function measure(file = null, refine = false) {
  if (!ready || busy || archive) return
  ++loadTicket
  closeMenus()
  removeToast()
  quiet()
  busy = 'tools'
  try {
    const { screenTools } = await import('./tools.js')
    const result = await screenTools({
      state,
      phase,
      language,
      playing,
      art,
      photo: art === 'photo' ? photo : null,
      file,
      refine
    })
    if (result?.page) {
      const url = URL.createObjectURL(result.page)
      download(url, 'creaseray.html')
      notice(t('complete') + ' · creaseray.html', 'again', () => download(url, 'creaseray.html'))
      saveUrl = url
    }
    if (result?.mask && photo && refine) {
      photo = refinedPhoto(photo, result.mask)
      showPhoto()
    }
  } catch {
    notice(t('measureError'))
  } finally {
    busy = ''
    last = 0
    refresh()
  }
}
function beginImport(file, fast = false) {
  if (!file || !ready || busy) return
  if (!archive && /\.obj$/i.test(file.name)) return measure(file)
  if (/\.html?$/i.test(file.name)) return openProject(file)
  ++loadTicket
  task('import')
  progress('decode', 0)
  const retry = () => beginImport(file, true)
  function error(key) {
    task('')
    notice(t(key), 'retry', retry)
  }
  try {
    bringPhoto(file, {
      progress,
      error,
      fast,
      done(result, stats) {
        try {
          task('')
          photo = result
          art = 'photo'
          thumbnail()
          resetSubject()
          state.whole = preferInset(result)
          showPhoto()
          if ($('disclosure')) restoreHint()
          page.dataset.matte = stats.matte
          page.dataset.depth = stats.depth
          page.dataset.composition = result.mode
          page.dataset.photoSize = stats.width + 'x' + stats.height
          page.dataset.inferenceMs = stats.elapsed
          if (archive) notice(t('offlineImport'))
          else if (stats.matte === 'none') notice(t('failedCut'), 'retry', retry)
          else if (stats.depth === 'none') notice(t('flat'), 'retry', retry)
          else if (result.picture) notice(t('noCut'))
        } catch {
          error('workerError')
        }
      }
    })
  } catch {
    error('workerError')
  }
}
function cancel() {
  if (busy === 'import') {
    ++loadTicket
    cancelImport()
    task('')
  }
  if (busy === 'export') abort?.abort()
}
function download(url, name) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
}
async function save(kind) {
  if (!ready || busy) return
  if (kind === 'measure') return measure()
  const fixed = { ...state }
  const saved = [canvas.style.width, canvas.style.height, host.dataset.mode]
  ++loadTicket
  abort = new AbortController()
  task('export')
  progress('saving', 0)
  try {
    const { renderFile } = await import('./export.js')
    const file = await renderFile({
      kind,
      view,
      state: fixed,
      phase,
      art,
      mode,
      language,
      playing,
      photo: art === 'photo' ? photo : null,
      signal: abort.signal,
      progress,
      frame(w, h) {
        const ratio = w / h
        const width = Math.min(host.clientWidth - 20, (host.clientHeight - 64) * ratio)
        canvas.style.width = width + 'px'
        canvas.style.height = width / ratio + 'px'
        host.dataset.mode = 'export'
        view.size(w, h, ratio > 1 ? 'wide' : 'vertical')
      }
    })
    if (abort.signal.aborted) return
    const url = URL.createObjectURL(file.blob)
    download(url, file.name)
    notice(t('complete') + ' · ' + file.name, 'again', () => download(url, file.name))
    saveUrl = url
  } catch (e) {
    if (!abort.signal.aborted) notice(t(e.message === 'noEncoder' ? 'noEncoder' : 'exportError'))
  } finally {
    abort = null
    task('')
    ;[canvas.style.width, canvas.style.height, host.dataset.mode] = saved
    last = 0
    resize()
  }
}
function interactions() {
  if ($('got-it'))
    $('got-it').onclick = () => {
      $('disclosure').hidden = true
      restoreHint()
    }
  $('lang').onclick = () => {
    setLanguage(language === 'en' ? 'zh' : 'en')
    closeMenus()
    removeToast()
    labels()
  }
  all('button[data-mode]').forEach(b => (b.onclick = () => changeMode(b.dataset.mode)))
  all('[data-toggle]').forEach(
    b =>
      (b.onclick = () => {
        const pop = $(b.dataset.toggle),
          show = b.getAttribute('aria-expanded') !== 'true'
        closeMenus()
        quiet()
        removeToast()
        pop.hidden = !show
        if (show && pop.id === 'save-menu') {
          const print = b.id === 'fold-print'
          pop.classList.toggle('print', print)
          pop.dataset.label = print ? 'foldTitle' : 'select'
          pop.setAttribute('aria-label', t(pop.dataset.label))
          pop.scrollTop = 0
          last = 0
          platePreview()
        }
        b.setAttribute('aria-expanded', String(show))
        if (show && b.matches(':focus-visible'))
          pop.querySelector('button:not([hidden])')?.focus({ preventScroll: true })
      })
  )
  all('[data-dismiss]').forEach(b => (b.onclick = dismiss))
  all('[data-location]').forEach(b => (b.onclick = () => setStage(b.dataset.location)))
  all('button[data-art]').forEach(b => (b.onclick = () => switchArt(b.dataset.art)))
  all('[data-save]').forEach(b => (b.onclick = () => save(b.dataset.save)))
  all('[data-var]').forEach(
    el =>
      (el.oninput = () => {
        const field = el.dataset.var
        state[field] = Number(el.value) / (field === 'angle' ? 1 : 100)
        displayState(state, art, mode)
        refresh()
      })
  )
  $('forget').onclick = async () => {
    await switchArt('silk')
    if (art !== 'photo') {
      cancelImport()
      photo = null
      thumbnail()
      for (const field of ['depth', 'matte', 'composition', 'photoSize', 'inferenceMs'])
        delete page.dataset[field]
    }
  }
  if (!archive) $('refine-mask').onclick = () => measure(null, true)
  $('quick').onclick = () => save(mode === 'wide' ? 'wide' : 'vertical')
  $('restore').onclick = () => {
    Object.assign(state, { ...initial, stage: state.stage })
    if (art === 'photo') {
      state.whole = preferInset(photo)
      showPhoto()
    }
    labels()
    refresh()
  }
  for (const [id, key] of [
    ['backdrop', 'background'],
    ['whole', 'whole']
  ]) {
    $(id).onchange = () => {
      state[key] = $(id).checked
      showPhoto()
    }
  }
  $('play').onclick = togglePlay
  $('seek').oninput = () => {
    if (playing) togglePlay()
    phase = Number($('seek').value) / 6000
    timeline(phase)
    refresh()
  }
  $('plate-phase').oninput = () => {
    phase = Number($('plate-phase').value) / 6000
    timeline(phase)
    refresh()
    platePreview()
  }
  $('reset-view').onclick = resetView
  $('open').onclick = () => {
    closeMenus()
    $('file').click()
  }
  $('file').onchange = () => {
    beginImport($('file').files[0])
    $('file').value = ''
  }
  $('cancel').onclick = cancel
  $('reload').onclick = () => location.reload()
  window.addEventListener('pointerdown', e => {
    if (!e.target.closest('.popup,[data-toggle]')) closeMenus()
  })
  window.addEventListener('dragover', e => {
    e.preventDefault()
    if (busy || !e.dataTransfer.types.includes('Files')) return
    e.dataTransfer.dropEffect = 'copy'
    $('drag').hidden = false
  })
  window.addEventListener('dragleave', e => {
    if (!e.relatedTarget) $('drag').hidden = true
  })
  window.addEventListener('drop', e => {
    e.preventDefault()
    $('drag').hidden = true
    beginImport(e.dataTransfer.files[0])
  })
  window.addEventListener('paste', e => {
    if (e.clipboardData.files.length) beginImport(e.clipboardData.files[0])
  })
  canvas.addEventListener('pointerdown', e => {
    if (!ready || busy || !e.isPrimary || e.button !== 0) return
    drag = {
      id: e.pointerId,
      start: e.clientX,
      y: e.clientY,
      yaw: bearing(state, phase, canvas.clientWidth / canvas.clientHeight),
      pitch: state.pitch
    }
    canvas.setPointerCapture(e.pointerId)
    canvas.classList.add('dragging')
    quiet()
  })
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return
    orbited = true
    state.manual = true
    state.yaw = clip(drag.yaw + ((drag.start - e.clientX) / canvas.clientWidth) * 76, -18, 18)
    state.pitch = clip(drag.pitch + (e.clientY - drag.y) * 0.012, -1.6, 1.6)
    refresh()
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, e => {
      if (drag?.id !== e.pointerId) return
      drag = null
      canvas.classList.remove('dragging')
    })
  }
  canvas.addEventListener('dblclick', resetView)
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      cancel()
      dismiss()
      return
    }
    if (busy || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input,summary')) return
    if (e.code === 'Space' && !e.target.matches('button')) {
      e.preventDefault()
      togglePlay()
    }
    if (e.code === 'KeyR') resetView()
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      state.yaw = clip(
        bearing(state, phase, canvas.clientWidth / canvas.clientHeight) + (e.key === 'ArrowRight' ? 3 : -3),
        -18,
        18
      )
      state.manual = true
      orbited = true
      quiet()
      refresh()
    }
  })
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    cancel()
    fatal('context')
  })
  window.addEventListener('resize', resize)
  window.addEventListener('pagehide', () => {
    if (saveUrl) URL.revokeObjectURL(saveUrl)
  })
}
async function start() {
  labels()
  interactions()
  try {
    view = createStage(canvas, small)
    resize()
    if (savedProject) {
      applyProject(savedProject, await source)
      savedProject = null
    } else view.setSource(await source)
    view.draw(state, phase)
    performance.mark('creaseray-first-draw')
    ready = true
    dirty = false
    page.dataset.ready = '1'
    page.dataset.grid = view.info.grid
    requestAnimationFrame(tick)
  } catch (e) {
    fatal(e.message === 'webgl2' ? 'webgl' : 'sampleError')
  }
}
start()
