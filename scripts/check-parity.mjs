// Use only production controls. Compare the re-opened pixels, dimensions,
// rig and exported documents with the artifacts that produced them.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { checkDecode } from './visual-metrics.mjs'
import { strictRig } from '../creaseray.mjs'
import {
  desktop,
  mobile,
  studio,
  click,
  art,
  location,
  scrub,
  settle,
  chooseFile,
  waitPhoto,
  checkLayout,
  download,
  runBrowser,
  json,
  fixture,
  round
} from './studio-kit.mjs'

const command = (program, ...args) => execFileSync(program, args, { maxBuffer: 32 * 1024 * 1024 })
const read = async path => JSON.parse(await readFile(path, 'utf8'))
const bytes = async path => (await stat(path)).size
const png = async file => sharp(file).removeAlpha().raw().toBuffer()
const raster = p => p.locator('#scene').evaluate(canvas => canvas.toDataURL())
const diff = (a, b) => {
  assert.equal(a.length, b.length)
  let error = 0
  for (let i = 0; i < a.length; i++) error += Math.abs(a[i] - b[i])
  return round(error / a.length)
}
const compare = async (a, b) =>
  diff(...(await Promise.all([a, b].map(url => png(Buffer.from(url.split(',')[1], 'base64'))))))
async function media(file) {
  const {
    streams: [s]
  } = JSON.parse(
    command(
      'ffprobe',
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,nb_read_frames,codec_name,duration',
      '-of',
      'json',
      file
    )
  )
  const { width, height, nb_read_frames, codec_name, duration } = s
  assert.ok(+nb_read_frames >= 72 && Math.abs(duration - 6) < 0.08)
  checkDecode(file)
  return { width, height, frames: +nb_read_frames, codec: codec_name, seconds: +duration, decoded: true }
}
function dimensions(file, fmt) {
  const info = command('pdfinfo', file).toString()
  assert.match(info, /Pages:\s+1\b/)
  const [, w, h] = info.match(/Page size:\s+([0-9.]+) x ([0-9.]+)/)
  if (fmt === 'letter') assert.deepEqual([+w, +h], [792, 612])
  else assert.ok(Math.abs(+w - 841.89) < 0.2 && Math.abs(+h - 595.28) < 0.2)
  return [Number(w), Number(h)]
}
async function offline(browser, file, report, classic = false) {
  const p = await browser.newPage({ viewport: desktop, reducedMotion: 'reduce', acceptDownloads: true })
  const ctx = p.context()
  p.on('console', m => {
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 100))
      report.consoleErrors++
    }
  })
  p.on('pageerror', e => {
    console.log(e.message.slice(0, 100))
    report.pageErrors++
  })
  ctx.on('request', req => {
    if (!/^(data:|blob:)/.test(req.url()) && req.url() !== pathToFileURL(file).href) report.extraRequests++
  })
  await ctx.setOffline(true)
  await p.goto(pathToFileURL(file).href)
  await p.waitForSelector('html[data-ready="1"]')
  await settle(p)
  assert.equal(
    await p
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content')
      .then(v => v.includes("connect-src 'none'")),
    true
  )
  if (!classic) await checkLayout(p, 'standalone studio')
  return p
}
const result = await runBrowser(async ({ browser, site, monitor, dir }) => {
  const page = await studio(browser, site, monitor)
  const p = page.p
  const output = { offline: { extraRequests: 0, pageErrors: 0, consoleErrors: 0 }, passed: [] }
  const pass = name => {
    output.passed.push(name)
    console.log('OK', name)
  }
  const local = (kind, name = kind) => download(p, kind, join(dir, name)).then(f => f.file)
  await page.open()
  await click(p, '#more')
  await p.locator('#plate[data-phase]').waitFor()
  await checkLayout(p, 'print and LED menu')
  await p.screenshot({ path: 'proof/desktop-print-led-1440.png' })
  await p.keyboard.press('Escape')
  const strip = await local('strip')
  const rig = await read(await local('rig'))
  assert.deepEqual(strictRig(rig), rig)
  const motion = await download(p, 'stripLoop', join(dir, 'strip-loop'))
  const video = await media(motion.file)
  const [left, right, h] = rig.pixels
  assert.deepEqual([video.width, video.height, video.frames], [left + right, h, 180])
  const first = command(
    'ffmpeg',
    '-loglevel',
    'error',
    '-i',
    motion.file,
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1'
  )
  const error = diff(first, await png(strip))
  assert.ok(error < 7, 'Encoded frame and raw strip diverged: ' + error)
  output.strip = { ...video, split: left, meanChannelDifference: error }
  pass('Calibrated PNG, rig and six-second controller movie')
  const letter = await download(p, 'letter', join(dir, 'fold-letter'))
  output.letterPoints = dimensions(letter.file, 'letter')
  pass('US Letter print')
  await location(p, 'dusk')
  await art(p, 'iris')
  await scrub(p, 1730)
  await click(p, '#settings')
  await p.locator('#relief').fill('126')
  await p.locator('#angle').fill('102')
  await p.keyboard.press('Escape')
  await click(p, '#lang')
  const before = await raster(p)
  const project = await local('project', 'sample')
  const saved = await offline(browser, project, output.offline)
  assert.equal(await saved.locator('html').getAttribute('lang'), 'zh-CN')
  assert.equal(await saved.locator('#seek').inputValue(), '1730')
  assert.equal(await saved.locator('#angle').inputValue(), '102')
  assert.equal(await saved.locator('#relief').inputValue(), '126')
  output.offline.sampleBytes = await bytes(project)
  output.offline.sampleDifference = await compare(before, await raster(saved))
  assert.ok(output.offline.sampleDifference < 0.2)
  await art(saved, 'frame')
  await location(saved, 'night')
  const resaved = (await download(saved, 'project', join(dir, 'resave'))).file
  await saved.close()
  const again = await offline(browser, resaved, output.offline)
  assert.equal(await again.locator('html').getAttribute('data-subject'), 'frame')
  const sheet = await download(again, 'fold', join(dir, 'offline-fold'))
  dimensions(sheet.file, 'a4')
  await again.close()
  pass('Single HTML sample, edited and saved again with no network, A4 re-export')
  await click(p, '#lang')
  await click(p, '#settings')
  await click(p, '#restore')
  await p.keyboard.press('Escape')
  await location(p, 'night')
  await chooseFile(p)
  await waitPhoto(p)
  await scrub(p, 450)
  await click(p, '#settings')
  await p.locator('#backdrop').uncheck()
  await p.keyboard.press('Escape')
  await settle(p)
  const original = await raster(p)
  const photo = await local('project', 'photo')
  const html = await readFile(photo, 'utf8')
  assert.ok(!html.includes('retriever.jpg') && !html.includes('file:///'))
  const copy = await offline(browser, photo, output.offline)
  assert.equal(await copy.locator('#backdrop').isChecked(), false)
  output.offline.photoBytes = await bytes(photo)
  output.offline.photoDifference = await compare(original, await raster(copy))
  assert.ok(output.offline.photoDifference < 0.2)
  await copy.screenshot({ path: 'proof/desktop-project-reopened-1440.png' })
  await art(copy, 'silk')
  const fresh = await download(copy, 'project', join(dir, 'no-photo'))
  const raw = await readFile(fresh.file, 'utf8')
  const seed = JSON.parse(raw.match(/id="studio-project">(.+?)<\/script>/)[1])
  assert.ok(!('photo' in seed))
  assert.ok(raw.length < html.length * 0.65)
  await copy.close()
  await art(p, 'frame')
  await chooseFile(p, photo)
  await waitPhoto(p)
  output.offline.reimportDifference = await compare(original, await raster(p))
  assert.ok(output.offline.reimportDifference < 0.2)
  const still = await local('still')
  const snap = await png(Buffer.from(original.split(',')[1], 'base64'))
  assert.ok(diff(snap, await png(still)) < 0.2)
  pass('Photo HTML reopen, private sample export, import back into studio and still PNG')

  await click(p, '#more')
  await click(p, '[data-save=measure]')
  const frame = p.frameLocator('#workspace iframe')
  const f = id => frame.locator('#' + id)
  const action = id => f(id).click()
  const ready = () => frame.locator('html[data-ready="1"]').waitFor({ timeout: 24000 })
  const exact = async (id, name = id) => {
    await action('export')
    const event = p.waitForEvent('download', { timeout: 160000 })
    await action(id)
    const item = await event
    const path = join(dir, 'desk-' + name + '.' + item.suggestedFilename().split('.').at(-1))
    await item.saveAs(path)
    assert.equal(await item.failure(), null)
    await f('exports').waitFor({ state: 'hidden' })
    return path
  }
  await ready()
  assert.match(await f('info').innerText(), /1024/)
  assert.match(await f('ai-status').innerText(), /cutout/)
  await p.screenshot({ path: 'proof/desktop-measured-screen-1440.png' })
  for (const id of ['fit', 'portal', 'pop']) {
    await action(id)
    assert.equal(await f(id).getAttribute('aria-pressed'), 'true')
  }
  await action('auto')
  await action('pop')
  await action('ai-toggle')
  assert.equal(await f('ai-toggle').getAttribute('aria-pressed'), 'false')
  await action('ai-toggle')
  await f('strength').fill('73')
  await f('depth').fill('68')
  await f('depthCut').fill('25')
  await f('zoom').fill('105')
  await frame.locator('#arrange summary').click()
  await f('pan').fill('4')
  await f('tilt').fill('5')
  await f('backdrop').check()
  await action('refine')
  await action('remove-cut')
  const board = f('refine-image')
  const bounds = await board.boundingBox()
  const stroke = async (x, y) => {
    const a = bounds.x + bounds.width * x,
      b = bounds.y + bounds.height * y
    await p.mouse.move(a, b)
    await p.mouse.down()
    await p.mouse.move(a + 18, b - 6, { steps: 6 })
    await p.mouse.up()
  }
  await stroke(0.1, 0.1)
  await action('undo-cut')
  await action('keep-cut')
  await stroke(0.54, 0.46)
  await action('save-cut')
  await f('refine-dialog').waitFor({ state: 'hidden' })
  pass('Rig handoff, all compositions, depth cut, mask strokes, undo, backdrop and framing')
  await action('camera')
  await f('return').waitFor({ state: 'visible' })
  await action('return')
  await action('paper')
  await action('fold')
  await action('fold')
  await action('led')
  await action('rig')
  const custom = {
    left: 3200,
    right: 2400,
    height: 1700,
    eye: [-300, -500, 10000],
    gap: [6, 8],
    pixels: [640, 480, 340],
    bend: -86
  }
  await f('json').setInputFiles({
    name: 'rig.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(custom))
  })
  await p.waitForFunction(
    () =>
      document.querySelector('#workspace iframe').contentDocument.querySelector('input[name=v0]').value ===
      '3200'
  )
  await f('format').selectOption('letter')
  await f('fixed').check()
  await f('window-width').fill('1800')
  await f('window-height').fill('1350')
  await frame.locator('#venueForm button[type=submit]').click()
  await f('venue').waitFor({ state: 'hidden' })
  assert.deepEqual(await read(await exact('preset', 'fixed')), { ...custom, window: [1800, 1350] })
  await action('rig')
  await f('fixed').uncheck()
  await p.screenshot({ path: 'proof/desktop-calibration-1440.png' })
  await frame.locator('#venueForm button[type=submit]').click()
  await f('venue').waitFor({ state: 'hidden' })
  assert.deepEqual(await read(await exact('preset')), custom)
  const panel = await sharp(await exact('pixels')).metadata()
  assert.deepEqual([panel.width, panel.height], [1120, 340])
  dimensions(await exact('pdf'), 'letter')
  const image = await sharp(await exact('still')).metadata()
  assert.equal(Math.max(image.width, image.height), 1920)
  output.calibration = custom
  pass(
    'Paper folding, eye inspection, measured window, unequal panels, gaps, Letter, still and rig round trip'
  )
  await action('pop')
  await action('export')
  await p.screenshot({ path: 'proof/desktop-screen-exports-1440.png' })
  await frame.locator('#exports .close').click()
  const standalone = await exact('standalone')
  const fileCopy = await offline(browser, standalone, output.offline, true)
  assert.equal(await fileCopy.locator('#pop').getAttribute('aria-pressed'), 'true')
  assert.match(await fileCopy.locator('#size').innerText(), /640.*480/)
  assert.ok(await fileCopy.locator('#refine').isVisible())
  await fileCopy.locator('#rig').click()
  assert.equal(await fileCopy.locator('#format').inputValue(), 'letter')
  await fileCopy.close()
  pass('Measured interactive HTML reopens with its photo, mask and rig without network')
  output.screenVideos = {}
  for (const [view, kind] of [
    ['led', 'motion'],
    ['led', 'story'],
    ['strip', 'motion']
  ]) {
    await action(view)
    const key = view + '-' + kind
    const file = await exact(kind, key)
    const info = await media(file)
    assert.equal(info.frames, 180)
    if (view === 'strip') assert.deepEqual([info.width, info.height], [1120, 340])
    output.screenVideos[key] = info
    pass('Measured video ' + key)
  }
  await action('led')
  await f('file').setInputFiles(fixture)
  await f('ai-status').filter({ hasText: 'Local cutout' }).waitFor({ timeout: 35000 })
  await action('return-studio')
  await action('discard')
  await p.locator('#workspace').waitFor({ state: 'detached' })
  assert.equal(await p.locator('html').getAttribute('data-subject'), 'photo')
  assert.ok((await compare(original, await raster(p))) < 0.2)
  const mesh =
    'v -1 0 0\nv 1 0 0\nv 0 1 0\nv 0 -1 0\nv 0 0 1\nv 0 0 -1\nf 1 3 5\nf 2 5 3\nf 1 5 4\nf 2 4 5\nf 1 6 3\nf 2 3 6\nf 1 4 6\nf 2 6 4\n'
  await chooseFile(p, { name: 'crystal.obj', mimeType: 'model/obj', buffer: Buffer.from(mesh) })
  await ready()
  await f('materials').waitFor({ state: 'visible' })
  for (const metal of ['jade', 'titanium', 'gold']) {
    await action(metal)
    assert.equal(await f(metal).getAttribute('aria-pressed'), 'true')
  }
  await frame.locator('#arrange summary').click()
  await f('axis').selectOption({ label: 'Y' })
  await f('roll').fill('14')
  await f('turn').fill('44')
  await action('language')
  await p.screenshot({ path: 'proof/desktop-obj-zh-1440.png' })
  assert.match(await f('export').innerText(), /导出/)
  await action('return-studio')
  await action('discard')
  await p.locator('#workspace').waitFor({ state: 'detached' })
  pass('Direct screen photo inference and direct OBJ import, three finishes, rotation, axis and Chinese')
  await p.close()
  const phone = await studio(browser, site, monitor, { viewport: mobile })
  await phone.open()
  await click(phone.p, '#more')
  await click(phone.p, '[data-save=measure]')
  const mobileDesk = phone.p.frameLocator('#workspace iframe')
  await mobileDesk.locator('html[data-ready="1"]').waitFor()
  output.mobileOverflow = await mobileDesk
    .locator('html')
    .evaluate(e => Math.max(0, e.scrollWidth - e.clientWidth))
  assert.equal(output.mobileOverflow, 0)
  await phone.p.screenshot({ path: 'proof/mobile-screen-390.png', scale: 'css' })
  await mobileDesk.locator('#return-studio').click()
  await phone.p.close()
  pass('Mobile screen tools and return to studio')
  for (const k of ['extraRequests', 'pageErrors', 'consoleErrors']) assert.equal(output.offline[k], 0, k)
  return output
})
await json('proof/parity.json', result)
