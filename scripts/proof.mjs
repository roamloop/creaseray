import assert from 'node:assert/strict'
import {
  desktop,
  mobile,
  json,
  round,
  runBrowser,
  studio,
  checkLayout,
  settle,
  scrub,
  orbit,
  art,
  location,
  click,
  download,
  dragFile,
  chooseFile,
  waitPhoto
} from './studio-kit.mjs'
import { beforeAfter, reliefStudy } from './sheet.mjs'

const report = await runBrowser(async ({ browser, site, monitor }) => {
  const data = {
    startedUTC: new Date().toISOString(),
    boot: [],
    shots: [],
    downloads: [],
    layoutChecks: 0,
    maxHorizontalOverflow: 0,
    photos: []
  }
  const getStudio = (viewport, opts) => studio(browser, site, monitor, { viewport, ...opts })
  async function measure(page) {
    const info = await page.open()
    const { width, height } = page.p.viewportSize()
    const sample = { width, height, drawMs: info.draw, twoAnimationFramesMs: info.ready, grid: info.grid }
    data.boot.push(sample)
    data.gpu = {
      driver: info.renderer,
      version: info.version,
      hdr: info.hdr,
      crossOriginIsolated: info.isolation
    }
    console.log('First draw', sample.drawMs, 'ms', width + 'x' + height)
  }
  async function layout(p, label) {
    const m = await checkLayout(p, label)
    data.maxHorizontalOverflow = Math.max(data.maxHorizontalOverflow, m.overflow)
    data.layoutChecks++
  }
  async function shot(p, name, live = false) {
    if (!live) {
      await settle(p)
      await p.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)))
    }
    await p.mouse.move(1, 1)
    const path = 'proof/' + name + '.png'
    await p.screenshot({ path, scale: 'css', animations: 'allow' })
    await layout(p, name)
    data.shots.push(name)
  }
  async function save(p, kind, name) {
    const info = await download(p, kind, 'proof/' + name)
    data.downloads.push(info)
    console.log('Saved', info.file, info.ms + ' ms')
  }
  async function framebuffer(p) {
    await settle(p)
    const png = await p.locator('#scene').evaluate(c => c.toDataURL('image/png').split(',')[1])
    return Buffer.from(png, 'base64')
  }
  async function selectPhoto(p, flow) {
    const desktop = flow === 'drop'
    await (desktop ? dragFile(p) : chooseFile(p))
    await p.locator('#progress').waitFor({ state: 'visible' })
    if (desktop) {
      await p.waitForFunction(() => document.getElementById('meter').value > 0)
      await shot(p, 'desktop-local-processing-1440')
    }
    const result = await waitPhoto(p)
    assert.equal(result.matte, 'ormbg-wasm-fp16')
    assert.ok(['wasm-q8', 'webgpu-q4f16'].includes(result.depth))
    assert.equal(result.photoSize, '1024x768')
    console.log(flow, result)
    await shot(p, desktop ? 'desktop-real-photo-upload-1440' : 'mobile-real-photo-390')
    if (desktop) {
      await beforeAfter(await framebuffer(p))
      await orbit(p, 'left')
      await shot(p, 'desktop-photo-left-1440')
      await orbit(p, 'right')
      await shot(p, 'desktop-photo-right-1440')
      await click(p, '#reset-view')
      await save(p, 'quick', 'photo-reel-9x16')
    }
    await click(p, '#settings')
    await layout(p, 'photo controls')
    for (let i = 0; i < 4; i++) {
      await click(p, '#backdrop')
      await settle(p)
    }
    await click(p, '#whole')
    await p.keyboard.press('Escape')
    await p.locator('#settings').blur()
    if (desktop) await shot(p, 'desktop-full-photo-1440')
    await click(p, '#settings')
    await click(p, '#whole')
    await p.keyboard.press('Escape')
    await art(p, 'frame')
    await art(p, 'photo')
    assert.ok(await p.locator('#personal').isVisible())
    await click(p, '#settings')
    await click(p, '#forget')
    await p.waitForFunction(
      () =>
        document.documentElement.dataset.subject === 'silk' && document.querySelector('#personal').hidden
    )
    await settle(p)
    const times = await p.evaluate(() =>
      performance.getEntriesByName('creaseray-inpaint-gpu').map(m => m.duration)
    )
    result.inpaintGpuMs = times.map(round)
    data.photos.push({ flow, ...result })
  }

  // Both default screenshots use the normal, playing studio. The next
  // captures share one paused time and differ only by real pointer movement.
  const first = await getStudio(desktop, { reducedMotion: 'no-preference' })
  const p = first.p
  await measure(first)
  await shot(p, 'desktop-default-1440', true)
  const phase = await p.locator('#seek').inputValue()
  await p.waitForFunction(phase => document.querySelector('#seek').value !== phase, phase)
  await click(p, '#play')
  await scrub(p, 0)
  await orbit(p, 'left')
  await shot(p, 'desktop-orbit-left-1440')
  await click(p, '#reset-view')
  await orbit(p, 'right')
  await shot(p, 'desktop-orbit-right-1440')
  const fullRelief = await framebuffer(p)
  await click(p, '#settings')
  await p.locator('#relief').fill('0')
  await p.locator('#breakout').fill('0')
  const recessed = await framebuffer(p)
  await reliefStudy(recessed, fullRelief)
  await click(p, '#restore')
  await p.keyboard.press('Escape')
  await click(p, '#reset-view')
  await location(p, 'dusk')
  await shot(p, 'desktop-twilight-plaza-1440')
  await art(p, 'frame')
  await shot(p, 'desktop-rangefinder-1440')
  await location(p, 'gallery')
  await art(p, 'iris')
  await shot(p, 'desktop-gallery-1440')
  await location(p, 'night')
  await art(p, 'silk')
  await click(p, '#lang')
  assert.equal(await p.locator('html').getAttribute('lang'), 'zh-CN')
  await click(p, '#settings')
  await shot(p, 'desktop-zh-1440')
  await p.locator('#relief').fill('133')
  await p.locator('#breakout').fill('88')
  await p.locator('#angle').fill('108')
  assert.equal(await p.locator('#angle-value').innerText(), '108°')
  await click(p, '#restore')
  await click(p, '#lang')
  await click(p, '#more')
  await p.locator('#plate[data-phase]').waitFor()
  await shot(p, 'desktop-export-menu-1440')
  await p.keyboard.press('Escape')
  await p.locator('#more').blur()
  await save(p, 'quick', 'hero-reel-9x16')
  await save(p, 'wide', 'hero-wide-16x9')
  await save(p, 'gif', 'hero-loop')
  await save(p, 'strip', 'strip')
  await save(p, 'stripLoop', 'strip-loop')
  await save(p, 'letter', 'fold-letter')
  await save(p, 'fold', 'fold')
  await save(p, 'rig', 'rig')
  await p.keyboard.press('Escape')
  await selectPhoto(p, 'drop')
  for (const [name, expected] of [
    ['camera', 'depth-assisted'],
    ['bridge', 'scene']
  ]) {
    await chooseFile(p, 'tests/fixtures/' + name + '.jpg')
    const result = await waitPhoto(p)
    console.log(name, result)
    if (result.depth === 'webgpu-q4f16') assert.equal(result.composition, expected)
    assert.notEqual(result.depth, 'none')
    assert.equal(result.matte, 'ormbg-wasm-fp16')
    await p.keyboard.press('Escape')
    await shot(p, 'desktop-real-' + name + '-1440')
    data.photos.push({ flow: 'picker', sample: name, ...result })
    await art(p, 'silk')
  }
  await p.close()

  const second = await getStudio(mobile, { reducedMotion: 'no-preference' })
  const phone = second.p
  await measure(second)
  await shot(phone, 'mobile-default-390', true)
  await click(phone, '#play')
  await scrub(phone, 0)
  await click(phone, 'button[data-mode="vertical"]')
  await shot(phone, 'mobile-reel-preview-390')
  await click(phone, 'button[data-mode=free]')
  await selectPhoto(phone, 'picker')
  await click(phone, '#lang')
  await click(phone, '#more')
  await phone.locator('#plate[data-phase]').waitFor()
  await shot(phone, 'mobile-export-zh-390')
  await phone.close()

  // Fresh browser contexts, HTTP cache and origin storage. Platform shader
  // caches may still be shared by the operating system.
  for (const vp of [desktop, mobile, desktop, mobile]) {
    const trial = await getStudio(vp)
    await measure(trial)
    await trial.p.close()
  }
  console.log('Network and browser events', monitor)
  return data
})
await json('proof/browser.json', report)
