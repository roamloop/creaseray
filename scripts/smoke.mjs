import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { checkDecode } from './visual-metrics.mjs'
import {
  runBrowser,
  fallbackInference,
  studio,
  json,
  checkLayout,
  waitPhoto,
  chooseFile,
  click,
  download,
  mobile,
  settle
} from './studio-kit.mjs'

const report = await runBrowser(async ({ dir, browser, site, monitor }) => {
  const result = { viewports: [], tests: [] }
  const ok = message => {
    console.log('OK', message)
    result.tests.push(message)
  }
  const current = await studio(browser, site, monitor)
  await current.open()
  const p = current.p
  const sizes = [
    [1440, 940],
    [1366, 650],
    [1280, 720],
    [1280, 621],
    [1024, 768],
    [821, 1180],
    [791, 900],
    [790, 700],
    [620, 670],
    [611, 700],
    [610, 800],
    [580, 737],
    [433, 900],
    [430, 932],
    [390, 844],
    [385, 740],
    [371, 699],
    [366, 790],
    [365, 787],
    [355, 634],
    [320, 568],
    [844, 390],
    [736, 414],
    [667, 375],
    [568, 320]
  ]
  async function responsive(imported, zh) {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await checkLayout(p, 'studio ' + width + (imported ? ' with photo' : ''))
      if (!imported && !zh) result.viewports.push([width, height])
      if ([320, 390, 611, 790, 821, 844, 1280, 1440].includes(width)) {
        for (const b of ['#stage', '#settings', '#more', '#fold-print']) {
          await click(p, b)
          if (b === '#fold-print') {
            await p.locator('#plate[data-phase]').waitFor()
            assert.equal(await p.locator('#more').getAttribute('aria-expanded'), 'false')
            assert.ok(await p.locator('[data-save=vertical]').isHidden())
            for (const paper of ['fold', 'letter']) {
              const rect = await p.locator('[data-save=' + paper + ']').boundingBox()
              assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height, paper + ' at ' + width)
            }
          }
          await checkLayout(p, 'panel ' + b + ' ' + width)
          await p.keyboard.press('Escape')
          assert.equal(await p.locator(b).getAttribute('aria-expanded'), 'false')
        }
      }
    }
    await p.setViewportSize({ width: 1440, height: 940 })
  }
  await responsive(false, false)
  await click(p, '#lang')
  await responsive(false, true)
  await click(p, '#lang')
  ok('Responsive layout and menus in English and Chinese')
  await chooseFile(p, { name: 'invalid.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('unreadable') })
  await p.locator('#toast').waitFor({ state: 'visible' })
  assert.match(await p.innerText('#note'), /open this image/)
  await p.keyboard.press('Escape')
  assert.ok(await p.locator('#open').isEnabled())
  ok('Invalid image recovery')
  await chooseFile(p)
  await p.locator('#progress').waitFor({ state: 'visible' })
  await click(p, '#cancel')
  await p.locator('#progress').waitFor({ state: 'hidden' })
  assert.equal(await p.locator('html').getAttribute('data-subject'), 'silk')
  ok('Import cancellation retains the current sculpture')
  await click(p, '#quick')
  await p.locator('#progress').waitFor({ state: 'visible' })
  await click(p, '#cancel')
  await p.locator('#progress').waitFor({ state: 'hidden' })
  assert.ok(await p.locator('#toast').isHidden())
  ok('Video cancellation restores the editor')
  const alpha = await sharp('public/art/frame-sm.webp').png().toBuffer()
  await chooseFile(p, { name: 'camera.png', mimeType: 'image/png', buffer: alpha })
  const native = await waitPhoto(p)
  assert.equal(native.matte, 'alpha')
  assert.ok(native.depth !== 'none')
  assert.equal(await p.locator('#whole').isDisabled(), true)
  ok('Transparent PNG uses native coverage')
  await click(p, 'button[data-art=frame]')
  await p.waitForFunction(() => document.documentElement.dataset.subject === 'frame')
  await chooseFile(p, 'public/art/frame-sm.webp')
  const webp = await waitPhoto(p)
  assert.equal(webp.matte, 'alpha')
  assert.notEqual(webp.depth, 'none')
  ok('WebP picker retains native coverage and computed depth')
  await responsive(true, false)
  await click(p, '#lang')
  await responsive(true, true)
  ok('Responsive layout and menus with an imported thumbnail in both languages')
  await click(p, '#lang')
  await click(p, '#settings')
  await click(p, '#forget')
  await p.waitForFunction(() => document.querySelector('#personal').hidden)
  assert.equal(await p.locator('html').getAttribute('data-depth'), null)
  ok('Remove photo releases the thumbnail and worker')
  const stats = await fallbackInference(p, 'dist')
  result.workerFallback = stats
  assert.equal(stats.matte, 'modnet-wasm-fp16')
  assert.equal(stats.depth, 'wasm-q8')
  ok('Built worker with MODNet fp16 and Depth Anything q8 on WASM')
  await p.close()

  const phone = await studio(browser, site, monitor, { viewport: mobile })
  await phone.open()
  const touch = phone.p
  const devtools = await touch.context().newCDPSession(touch)
  const swipe = async (from, to) => {
    const point = x => ({ x, y: 375, id: 1 })
    await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(from)] })
    for (let i = 1; i <= 9; i++)
      await devtools.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point(from + ((to - from) * i) / 9)]
      })
    await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await settle(touch)
  }
  await swipe(344, 48)
  const measureEye = async name =>
    JSON.parse(await readFile((await download(touch, 'rig', join(dir, name))).file)).eye
  const right = await measureEye('right')
  await swipe(48, 344)
  const left = await measureEye('left')
  assert.equal(right[0], 4821)
  assert.equal(left[0], -4821)
  await touch.locator('#reset-view').tap()
  assert.deepEqual(await measureEye('centre'), [0, -1780, 15600])
  await touch.locator('button[data-mode="vertical"]').tap()
  const box = await touch.locator('#scene').boundingBox()
  assert.ok(Math.abs(box.width / box.height - 9 / 16) < 0.001)
  await checkLayout(touch, 'touch reel')
  ok('Mobile touch orbit reaches both stops, recentres and opens the 9:16 frame')
  await phone.p.close()
  const legacy = await studio(browser, site, monitor)
  await legacy.p.addInitScript(() => {
    Object.defineProperty(window, 'VideoEncoder', { value: undefined })
  })
  await legacy.open()
  const recording = await download(legacy.p, 'quick', join(dir, 'recorded'))
  const stream = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,nb_read_frames:format=duration',
      '-of',
      'json',
      recording.file
    ])
  )
  const { codec_name, width, height, nb_read_frames } = stream.streams[0]
  assert.equal(width, 1080)
  assert.equal(height, 1920)
  assert.ok(Number(nb_read_frames) > 1)
  checkDecode(recording.file)
  result.recorder = {
    decoded: true,
    codec: codec_name,
    width,
    height,
    frames: Number(nb_read_frames),
    duration: Number(stream.format.duration) || null
  }
  ok('Real-time MediaRecorder fallback with WebCodecs disabled')
  await legacy.p.close()

  const recovery = await studio(browser, site, monitor)
  await recovery.p.addInitScript(() => {
    Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    Object.defineProperty(window, 'MediaRecorder', { value: undefined })
  })
  await recovery.open()
  await click(recovery.p, '#quick')
  await recovery.p.locator('#toast').waitFor({ state: 'visible' })
  assert.match(await recovery.p.innerText('#note'), /Try GIF/)
  const gif = await download(recovery.p, 'gif', join(dir, 'restored'))
  assert.equal((await sharp(gif.file, { animated: true }).metadata()).pages, 90)
  checkDecode(gif.file)
  result.fallbackGif = { frames: 90, decoded: true }
  ok('Unavailable video encoders leave a working GIF export')
  await recovery.p.close()

  const unsupported = await studio(browser, site, monitor)
  await unsupported.p.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : orig.call(this, type, ...args)
    }
  })
  await unsupported.p.goto(site.href)
  await unsupported.p.locator('#fatal').waitFor({ state: 'visible' })
  assert.match(await unsupported.p.innerText('#reason'), /WebGL 2/)
  ok('Missing WebGL 2 shows a readable message')
  await unsupported.p.close()
  return result
})
await json('proof/smoke.json', report)
