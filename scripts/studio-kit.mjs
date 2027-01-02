// Run only against a built, loopback-only copy of the app. These helpers
// operate the same controls and download events available to a visitor.
import { mkdir, mkdtemp, rm, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { serve } from './serve.mjs'
import { launch } from './chrome.mjs'

export const desktop = { width: 1440, height: 940 }
export const mobile = { width: 390, height: 844 }
export const fixture = 'tests/fixtures/retriever.jpg'
export const json = (path, obj) => writeFile(path, JSON.stringify(obj, null, 2) + '\n')
export const round = n => Math.round(n * 100) / 100
export async function temporary(run) {
  const previous = process.env.TMPDIR
  // Child processes use the resolved working directory in file URLs.
  // On macOS the default temporary directory can start with a symlink.
  const base = await realpath(tmpdir())
  const dir = await mkdtemp(join(base, 'v1-harden-cr-proof-'))
  process.env.TMPDIR = dir
  try {
    await mkdir('proof', { recursive: true })
    return await run(dir)
  } finally {
    if (previous) process.env.TMPDIR = previous
    else delete process.env.TMPDIR
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
  }
}
export const settle = p =>
  p.evaluate(
    () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  )
export const click = (p, selector) => p.locator(selector).click()
export async function scrub(p, ms) {
  await p.locator('#seek').fill(String(ms))
  await p.locator('#seek').blur()
  await settle(p)
}
export async function orbit(p, side) {
  const r = await p.locator('#scene').boundingBox()
  const x = r.x + r.width * (side === 'left' ? 0.18 : 0.82)
  const y = r.y + r.height * 0.48
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(2 * r.x + r.width - x, y, { steps: 16 })
  await p.mouse.up()
  await settle(p)
}
export async function art(p, id) {
  await click(p, 'button[data-art=' + id + ']')
  await p.waitForFunction(id => document.documentElement.dataset.subject === id, id)
  await settle(p)
}
export async function location(p, id) {
  await click(p, '#stage')
  await click(p, '[data-location=' + id + ']')
  await settle(p)
}
export async function studio(browser, site, monitor, options = {}) {
  const { pages = false, ...contextOptions } = options
  const viewport = options.viewport || desktop
  const isMobile = options.isMobile ?? viewport.width <= 610
  const p = await browser.newPage({
    viewport,
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: isMobile ? 3 : 1,
    reducedMotion: 'reduce',
    acceptDownloads: true,
    locale: 'en-US',
    ...contextOptions
  })
  p.setDefaultTimeout(12000)
  p.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') {
      console.log(m.type(), m.text().slice(0, 420))
      if (m.type() === 'error') monitor.consoleErrors++
      else monitor.warnings++
    }
  })
  p.on('pageerror', e => {
    console.log('Uncaught', e.message.slice(0, 320))
    monitor.pageErrors++
  })
  p.context().on('request', r => {
    if (!/^(blob:|data:)/.test(r.url()) && new URL(r.url()).origin !== site.origin)
      monitor.externalRequests++
    if (!['GET', 'HEAD'].includes(r.method())) monitor.otherMethods++
    if (/\.onnx($|\?)/.test(r.url())) monitor.modelReads++
    monitor.requests++
  })
  p.on('response', r => {
    if (r.status() >= 400) monitor.httpErrors++
  })
  async function open() {
    const count = monitor.modelReads
    await p.goto(site.href, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 35000 })
    await settle(p)
    const values = await p.evaluate(() => {
      const gl = document.getElementById('scene').getContext('webgl2')
      const gpu = gl.getExtension('WEBGL_debug_renderer_info')
      const mark = performance.getEntriesByName('creaseray-first-draw')[0]
      return {
        draw: mark.startTime,
        ready: performance.now(),
        isolation: crossOriginIsolated,
        renderer: gpu ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        grid: Number(document.documentElement.dataset.grid),
        version: gl.getParameter(gl.VERSION),
        hdr: !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
      }
    })
    assert.equal(monitor.modelReads, count, 'startup must not load a neural model')
    assert.equal(values.isolation, !pages)
    assert.equal(values.grid, isMobile ? 128 : 256)
    return { ...values, draw: round(values.draw), ready: round(values.ready) }
  }
  return { p, open }
}
export async function checkLayout(p, label) {
  await settle(p)
  const metric = await p.evaluate(() => {
    const overflow = Math.max(
      0,
      document.body.scrollWidth - innerWidth,
      document.documentElement.scrollWidth - innerWidth
    )
    const out = []
    for (const node of document.querySelectorAll(
      '.top,.brand,.actions,.formats,.modes,#fold-print,.paper-options,#viewport,#scene,#ui,.bottom,#dock,.dock-row,.transport,.popup:not([hidden]),.floating:not([hidden]),.menu-row,#open,#settings,#stage,#disclosure,#plate,#refine-mask,#hint'
    )) {
      if (node.getClientRects().length === 0) continue
      const r = node.getBoundingClientRect()
      // The desktop popover is anchored to .bottom and intentionally
      // extends past the dock. Its own viewport bounds are checked above.
      const clipped = !node.classList.contains('bottom') && node.scrollWidth > node.clientWidth + 1
      if (r.left < -0.9 || r.right > innerWidth + 0.9 || clipped) out.push(node.id || node.className)
    }
    // The format controls can share a row or sit below the brand. Check
    // their actual hit areas, including the two ways to open the sheet.
    const buttons = ['.brand', '.modes', '#lang', '#fold-print', '.export-control', '#dock', '#save-menu']
    const visible = buttons.filter(name => {
      const el = document.querySelector(name)
      return el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
    })
    const collisions = []
    for (const [i, name] of visible.entries()) {
      const a = document.querySelector(name).getBoundingClientRect()
      for (const other of visible.slice(i + 1)) {
        const b = document.querySelector(other).getBoundingClientRect()
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
          collisions.push([name, other])
      }
    }
    return { width: innerWidth, height: innerHeight, overflow, out, collisions }
  })
  assert.equal(metric.overflow, 0, 'Horizontal overflow on ' + label)
  assert.deepEqual(metric.out, [], 'Clipped content on ' + label)
  assert.deepEqual(metric.collisions, [], 'Overlapping controls on ' + label)
  return metric
}
export async function dragFile(p, file = fixture) {
  const contents = await readFile(file)
  const transfer = await p.evaluateHandle(encoded => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], 'photo.jpg', { type: 'image/jpeg' })
    )
    return transfer
  }, contents.toString('base64'))
  try {
    await p.dispatchEvent('#scene', 'dragover', { dataTransfer: transfer })
    await p.locator('#drag').waitFor({ state: 'visible' })
    await p.dispatchEvent('#drag', 'drop', { dataTransfer: transfer })
  } finally {
    await transfer.dispose()
  }
}
export async function chooseFile(p, file = fixture) {
  const chooser = p.waitForEvent('filechooser')
  await click(p, '#open')
  await (await chooser).setFiles(file)
}
export async function waitPhoto(p) {
  await p.waitForFunction(
    () =>
      document.documentElement.dataset.subject === 'photo' && document.getElementById('progress').hidden,
    null,
    { timeout: 120000 }
  )
  await settle(p)
  const stats = await p.evaluate(() => {
    const { matte, depth, photoSize, inferenceMs, composition } = document.documentElement.dataset
    return { matte, depth, composition, photoSize, workerMs: Number(inferenceMs) }
  })
  const longSide = Math.max(...stats.photoSize.split('x').map(Number))
  assert.ok(longSide <= 1024 && longSide > 0)
  return stats
}
export async function download(p, kind, prefix) {
  const begin = Date.now()
  const event = p.waitForEvent('download', { timeout: 180000 })
  if (kind === 'quick') await click(p, '#quick')
  else {
    await click(p, kind === 'fold' || kind === 'letter' ? '#fold-print' : '#more')
    await click(p, '[data-save=' + kind + ']')
  }
  const file = await event
  const actual = file.suggestedFilename()
  const path = prefix + '.' + actual.split('.').at(-1)
  await file.saveAs(path)
  assert.equal(await file.failure(), null)
  await p.locator('#progress').waitFor({ state: 'hidden' })
  await settle(p)
  return { file: path, ms: Date.now() - begin }
}
export async function runBrowser(run, { includeProof = false } = {}) {
  return temporary(async dir => {
    const site = await serve(0, includeProof)
    let browser
    const monitor = {
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
      warnings: 0,
      externalRequests: 0,
      otherMethods: 0,
      modelReads: 0,
      requests: 0
    }
    try {
      browser = await launch()
      const report = await run({ dir, browser, site: new URL(site.url), monitor })
      for (const k of ['consoleErrors', 'pageErrors', 'httpErrors', 'externalRequests', 'otherMethods'])
        assert.equal(monitor[k], 0, k)
      return { ...report, browser: browser.version(), monitor }
    } finally {
      await browser?.close()
      await site.close()
    }
  })
}

export async function fallbackInference(p, root) {
  // Exercise the same built worker with the two explicit recovery flags.
  // The weights and input bytes are real, with no fake inference results.
  const worker = (await readdir(join(root, 'assets'))).find(file => /^photo\.worker-.*\.js$/.test(file))
  assert.ok(worker)
  return p.evaluate(
    async ({ path, encoded }) => {
      const pool = new Worker(path, { type: 'module' })
      try {
        const file = new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], 'test.jpg', {
          type: 'image/jpeg'
        })
        const ready = new Promise((resolve, reject) => {
          const id = setTimeout(() => reject(new Error('Fallback worker timeout')), 180000)
          pool.onmessage = ({ data }) => {
            if (data.type === 'progress') return
            clearTimeout(id)
            if (data.type === 'result') resolve(data.stats)
            else reject(new Error(data.key))
          }
          pool.onerror = e => reject(new Error(e.message))
        })
        pool.postMessage({ file, base: location.href, fast: true, wasmOnly: true })
        return await ready
      } finally {
        pool.terminate()
      }
    },
    { path: './assets/' + worker, encoded: (await readFile(fixture)).toString('base64') }
  )
}
