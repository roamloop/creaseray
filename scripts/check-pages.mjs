// Landing and presets run on loopback. --live adds a real photo and follows
// the Hub's own CDN redirects. Never log redirect query strings.
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { silhouette } from './visual-metrics.mjs'
import { measure } from './check-distribution.mjs'
import { models } from '../src/models.js'
import { launch } from './chrome.mjs'
import { serve } from './serve.mjs'
import {
  fallbackInference,
  temporary,
  studio,
  location,
  art,
  click,
  checkLayout,
  desktop,
  mobile,
  fixture,
  json,
  settle
} from './studio-kit.mjs'
const live = process.argv.includes('--live')
const allowed = new Map()
for (const [name, rev, entries] of models) {
  for (const file of Object.keys(entries)) {
    allowed.set(`https://huggingface.co/onnx-community/${name}/resolve/${rev}/${file}`, entries[file])
  }
}
// Compare the bytes Chrome really put in its model cache with the
// revision manifest, independently of the offline model directory.
async function cachedFiles(page, requests) {
  const files = await page.evaluate(async urls => {
    const result = []
    const cache = await caches.open('transformers-cache')
    for (const url of new Set(urls)) {
      const response = await cache.match(url)
      if (!response) throw Error('Snapshot missing from cache')
      const data = await response.arrayBuffer()
      const weight = url.endsWith('.onnx')
      const content = weight ? data : await new Blob(['blob ' + data.byteLength + '\0', data]).arrayBuffer()
      const digest = await crypto.subtle.digest(weight ? 'SHA-256' : 'SHA-1', content)
      result.push({
        url,
        bytes: data.byteLength,
        hash: Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
      })
    }
    return result
  }, requests)
  for (const f of files) assert.equal(f.hash, allowed.get(f.url), f.url)
  return { matched: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0) }
}
async function exercise(browser, site, viewport, layoutOnly = '') {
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
  const { p, open } = await studio(browser, site, monitor, {
    viewport,
    pages: true,
    isMobile: layoutOnly === 'phone' || viewport === mobile
  })
  const ctx = p.context(),
    requests = [],
    violations = [],
    redirects = new Set(),
    networkErrors = []
  let upload = false
  const runtime = new Map()
  ctx.on('response', r => {
    const u = new URL(r.url())
    if (upload && u.origin === site.origin && /photo\.worker|transformers\.web|\.wasm$/.test(u.pathname)) {
      runtime.set(u.pathname.split('/').at(-1), Number(r.headers()['content-length']))
    }
  })
  ctx.on('request', r => {
    if (!/^https?:/.test(r.url())) return
    const u = new URL(r.url())
    if (u.origin === site.origin) {
      if (!u.pathname.startsWith(site.pathname)) violations.push('request outside site root')
      if (/\/models\/|\.onnx$/.test(u.pathname)) violations.push('local weights')
      if (!upload && /photo\.worker|transformers\.web|\.wasm$/.test(u.pathname))
        violations.push('early inference runtime')
      return
    }
    if (r.method() !== 'GET' || r.postData() || !upload) violations.push('unexpected request')
    if (r.redirectedFrom()) {
      redirects.add(u.hostname)
      if (u.protocol !== 'https:' || !/(^|\.)(huggingface\.co|hf\.co)$/.test(u.hostname))
        violations.push('redirect host')
    } else if (!allowed.has(u.href)) violations.push('unpinned model')
    else requests.push(u.href)
  })
  ctx.on('requestfailed', r => {
    if (!r.url().startsWith('blob:')) networkErrors.push(new URL(r.url()).pathname)
  })
  await ctx.route('**/*', async route => {
    const req = route.request()
    const u = new URL(req.url())
    if (req.method() !== 'GET' || req.postData()) return route.abort()
    if (u.origin === site.origin) return route.continue()
    if (!upload || !allowed.has(u.href)) return route.abort()
    return route.continue()
  })
  const first = await open()
  assert.match(first.version, /WebGL 2/)
  const layouts = []
  const disclosure = []
  const layout = async label => {
    layouts.push(await checkLayout(p, label))
    if (!(await p.locator('#disclosure').isVisible())) return
    const info = await p.locator('#disclosure span').evaluate(el => {
      const r = el.getBoundingClientRect(),
        css = getComputedStyle(el)
      return {
        size: parseFloat(css.fontSize),
        lines: Math.round(r.height / parseFloat(css.lineHeight)),
        text: el.textContent,
        room: r.right <= document.getElementById('got-it').getBoundingClientRect().left
      }
    })
    assert.match(info.text, /130 MB/)
    assert.match(info.text, /Hugging Face/)
    assert.ok(info.size >= 12 && info.lines <= 2 && info.lines >= 1 && info.room, label)
    disclosure.push({ label, size: info.size, lines: info.lines })
  }
  await layout('default')
  // Read the unobscured canvas. A screen grab would miss the very part
  // of the fin covered by a misplaced dock.
  const laptop = layoutOnly === 'laptop'
  const clearance = async () => {
    assert.ok(await p.locator('#disclosure').isVisible())
    const bytes = await p.locator('#scene').evaluate(c => c.toDataURL().split(',')[1])
    const rgb = await sharp(Buffer.from(bytes, 'base64'))
      .resize(viewport.width, viewport.height)
      .removeAlpha()
      .raw()
      .toBuffer()
    const fin = silhouette(rgb, viewport.width, viewport.height, true).bottom
    const dockGap = (await p.locator('#dock').boundingBox()).y - fin - 1
    assert.ok(dockGap >= (laptop ? 12 : 0), 'lower fin clearance ' + dockGap + 'px')
    if (laptop) assert.ok((await p.locator('#open').boundingBox()).height >= 45)
    return { fin, dockGap }
  }
  const { fin, dockGap } = await clearance()
  const cold = { ...monitor }
  if (layoutOnly) {
    const size = viewport.width + (laptop ? 'x' + viewport.height : '')
    await p.screenshot({ path: 'proof/pages-' + size + '.png', scale: 'css' })
    await click(p, '#lang')
    await layout('Chinese')
    assert.match(await p.locator('#disclosure').innerText(), /照片/)
    const zh = await clearance()
    if (laptop) console.log(size + ' fin clearance (EN / ZH)', dockGap, '/', zh.dockGap, 'px')
    await click(p, '#lang')
    await click(p, '#got-it')
    await p.locator('#hint').waitFor()
    const cueGap = (await p.locator('#hint').boundingBox()).y - fin - 1
    assert.ok(cueGap >= (laptop ? 12 : 0), 'orbit cue clearance ' + cueGap + 'px')
    await p.close()
    for (const k of [
      'externalRequests',
      'otherMethods',
      'modelReads',
      'consoleErrors',
      'pageErrors',
      'httpErrors',
      'warnings'
    ])
      assert.equal(monitor[k], 0, k)
    assert.deepEqual([...violations, ...networkErrors], [])
    return { viewport, first, cold, layouts, disclosure, fin, dockGap, zh, cueGap, monitor }
  }
  assert.ok(await p.locator('#disclosure').isVisible())
  assert.match(await p.locator('#disclosure').innerText(), /Hugging Face/)
  const name = viewport === mobile ? 'mobile' : 'desktop'
  const shot = async suffix => p.screenshot({ scale: 'css', path: 'proof/pages-' + name + suffix + '.png' })
  await shot('')
  await click(p, '#lang')
  await layout('Chinese')
  assert.match(await p.locator('#disclosure').innerText(), /照片/)
  await shot('-zh')
  await click(p, '#lang')
  for (const [id, subject] of [
    ['dusk', 'frame'],
    ['gallery', 'iris'],
    ['night', 'silk']
  ]) {
    await location(p, id)
    await art(p, subject)
    await layout(id)
    assert.equal(await p.locator('[data-location=' + id + ']').getAttribute('aria-pressed'), 'true')
  }
  if (viewport === desktop) {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [611, 700],
      [661, 700],
      [844, 390],
      [568, 320],
      [1024, 768]
    ]) {
      await p.setViewportSize({ width, height })
      for (const locale of ['en', 'zh']) {
        await layout('disclosure ' + width + ' ' + locale)
        await click(p, '#lang')
      }
    }
    await p.setViewportSize(desktop)
    await settle(p)
  }
  // The secondary editor is also a preset-only workflow until import.
  await click(p, '#more')
  await click(p, '[data-save=measure]')
  const frame = p.frameLocator('#workspace iframe')
  await frame.locator('html[data-ready="1"]').waitFor({ timeout: 22000 })
  assert.match(await frame.locator('.local').textContent(), /Hugging Face/)
  await frame.locator('#return-studio').click()
  await p.locator('#workspace').waitFor({ state: 'detached' })
  await layout('screen tools return')
  await click(p, '#got-it')
  await p.locator('#hint').waitFor()
  assert.equal(await p.locator('#hint').textContent(), 'Drag to orbit')
  assert.ok(await p.locator('#disclosure').isHidden())
  await shot('-cue')
  await p.locator('#scene').focus()
  await p.keyboard.press('ArrowLeft')
  assert.ok(await p.locator('#hint').isHidden())
  await click(p, '#reset-view')
  const landing = { ...monitor }
  for (const k of [
    'externalRequests',
    'otherMethods',
    'modelReads',
    'consoleErrors',
    'pageErrors',
    'httpErrors'
  ])
    assert.equal(landing[k], 0, k + ' on landing')
  let photo, firstTransfer, repeat, wasmFallback, verifiedCache
  if (live && viewport === desktop) {
    upload = true
    await p.locator('#file').setInputFiles(fixture)
    await p.waitForFunction(() => document.documentElement.dataset.subject === 'photo', null, {
      timeout: 240000
    })
    await settle(p)
    photo = await p.evaluate(() => ({ ...document.documentElement.dataset }))
    console.log('First photo', photo.matte, photo.depth, photo.inferenceMs + ' ms')
    assert.equal(photo.matte, 'ormbg-wasm-fp16')
    assert.match(photo.depth, /^(webgpu-q4f16|wasm-q8)$/)
    assert.equal(monitor.modelReads, 2)
    assert.ok(requests.some(x => x.includes('/ormbg-ONNX/')))
    assert.ok(requests.some(x => x.includes('/depth-anything-v2-small/')))
    await layout('import')
    assert.equal(await p.locator('#disclosure').isVisible(), false)
    firstTransfer = {
      ...monitor,
      cache: await cachedFiles(p, requests),
      runtime: Object.fromEntries(runtime)
    }
    assert.equal(runtime.size, 3, 'local worker, inference JS and WASM')
    firstTransfer.bodyBytes = firstTransfer.cache.bytes + [...runtime.values()].reduce((a, b) => a + b, 0)
    assert.ok(firstTransfer.bodyBytes > 125e6 && firstTransfer.bodyBytes < 142e6)
    assert.equal(firstTransfer.cache.matched, 6)
    await shot('-photo')
    // Close the first worker and the tab's model sessions. Exercise the
    // browser cache independently of that in-memory inference cache.
    await open()
    await p.locator('#file').setInputFiles(fixture)
    await p.waitForFunction(() => document.documentElement.dataset.subject === 'photo', null, {
      timeout: 240000
    })
    repeat = {
      reads: monitor.modelReads - firstTransfer.modelReads,
      external: monitor.externalRequests - firstTransfer.externalRequests,
      ms: Number(await p.locator('html').getAttribute('data-inference-ms'))
    }
    assert.equal(repeat.reads, 0, 'repeat weight downloads')
    assert.equal(repeat.external, 0, 'repeat external downloads')
    assert.equal(await p.locator('html').getAttribute('data-matte'), 'ormbg-wasm-fp16')
    assert.equal(await p.locator('html').getAttribute('data-depth'), photo.depth)
    await click(p, '#settings')
    await click(p, '#forget')
    await p.locator('#personal').waitFor({ state: 'hidden' })
    wasmFallback = await fallbackInference(p, 'dist-pages')
    assert.equal(wasmFallback.matte, 'modnet-wasm-fp16')
    assert.equal(wasmFallback.depth, 'wasm-q8')
    verifiedCache = await cachedFiles(p, requests)
    console.log('Verified cache', verifiedCache)
    console.log('Reload and WASM', repeat, wasmFallback.matte, wasmFallback.depth)
  }
  assert.deepEqual(violations, [])
  assert.deepEqual(networkErrors, [])
  for (const k of ['otherMethods', 'consoleErrors', 'pageErrors', 'httpErrors'])
    assert.equal(monitor[k], 0, k)
  await p.close()
  return {
    first,
    landing,
    cold,
    fin,
    dockGap,
    layouts,
    disclosure,
    orbitCueAfterDismiss: true,
    photo,
    firstTransfer,
    repeat,
    wasmFallback,
    verifiedCache,
    requests,
    redirectHosts: [...redirects],
    monitor
  }
}
const result = await temporary(async () => {
  const bundle = await measure('dist-pages')
  const endpoint = await serve(0, false, true, '/creaseray/')
  let browser
  try {
    browser = await launch()
    const site = new URL(endpoint.url)
    const desktopCheck = await exercise(browser, site, desktop)
    const mobileCheck = await exercise(browser, site, mobile)
    const small = []
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [844, 390]
    ])
      small.push(await exercise(browser, site, { width, height }, 'phone'))
    const laptops = []
    for (const [width, height] of [
      [1280, 621],
      [1280, 720],
      [1366, 650]
    ])
      laptops.push(await exercise(browser, site, { width, height }, 'laptop'))
    return {
      source: live ? 'live HTTPS' : 'landing only',
      mount: site.pathname,
      browser: browser.version(),
      bundle,
      desktop: desktopCheck,
      mobile: mobileCheck,
      small,
      laptops
    }
  } finally {
    await browser?.close()
    await endpoint.close()
  }
})
await json(live ? 'proof/pages-live.json' : 'proof/pages.json', result)
console.log(
  result.source,
  result.bundle,
  'bytes. Startup model requests',
  result.desktop.landing.modelReads + result.mobile.landing.modelReads
)
