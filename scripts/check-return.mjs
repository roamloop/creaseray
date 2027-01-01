// Exercise real dialogs, real file inputs and the downloaded HTML. The
// measurement values are different on every axis from the Studio preset.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { readProject } from '../src/project-data.js'
import {
  studio,
  mobile,
  desktop,
  click,
  checkLayout,
  scrub,
  orbit,
  chooseFile,
  waitPhoto,
  download,
  runBrowser,
  json
} from './studio-kit.mjs'
import { sha } from './visual-metrics.mjs'

const rig = {
  left: 3200,
  right: 2400,
  height: 1700,
  eye: [-300, -500, 10000],
  gap: [6, 8],
  pixels: [640, 480, 340],
  bend: -86
}
const numbers = [3200, 2400, 1700, 640, 480, 340, -300, -500, 10000, 6, 8, -86]
async function checkRig(frame) {
  await frame.locator('#rig').click()
  assert.equal(await frame.locator('#format').inputValue(), 'letter')
  const values = await frame
    .locator('#venueForm input[name^=v]')
    .evaluateAll(inputs => inputs.map(v => v.valueAsNumber))
  assert.deepEqual(values, numbers)
  await frame.locator('#venue .close').click()
}
async function verifyOffline(browser, html, maskDigest, monitor) {
  const ctx = await browser.newContext({ offline: true, reducedMotion: 'reduce' })
  try {
    const page = await ctx.newPage()
    page.on('pageerror', () => monitor.pageErrors++)
    page.on('console', m => {
      if (m.type() === 'error') monitor.consoleErrors++
    })
    page.on('request', r => {
      if (/^https?:/.test(r.url())) monitor.externalRequests++
    })
    await page.goto(pathToFileURL(html).href)
    await page.locator('html[data-ready="1"]').waitFor()
    const seed = await page.locator('#seed').evaluate(el => {
      const { spec, format, config } = JSON.parse(el.textContent)
      return { spec, format, strokes: config.neuralStrokes?.length }
    })
    assert.deepEqual(seed, { spec: rig, format: 'letter', strokes: 1 })
    await checkRig(page)
    await click(page, '#refine')
    assert.equal(await page.locator('#undo-cut').isEnabled(), true)
    assert.equal(await maskHash(page), maskDigest, 'reopened mask differs')
    await click(page, '#undo-cut')
    assert.notEqual(await maskHash(page), maskDigest, 'saved brush stroke no longer editable')
  } finally {
    await ctx.close()
  }
}
const maskHash = async frame => sha(await frame.locator('#refine-image').evaluate(c => c.toDataURL()))
async function brush(p, frame, x = 0.69, y = 0.5) {
  await frame.locator('#remove-cut').click()
  const r = await frame.locator('#refine-image').boundingBox()
  const [u, v] = [r.x + r.width * x, r.y + r.height * y]
  await p.mouse.move(u, v)
  await p.mouse.down()
  await p.mouse.move(u + 19, v - 4, { steps: 6 })
  await p.mouse.up()
  assert.ok(await frame.locator('#undo-cut').isEnabled())
}
async function run({ browser, site, monitor, dir }, viewport) {
  const phone = viewport.width === 390
  const { p, open } = await studio(browser, site, monitor, { viewport })
  const frame = p.frameLocator('#workspace iframe'),
    f = id => frame.locator('#' + id),
    action = id => f(id).click()
  const shot = name =>
    p.screenshot({
      path: 'proof/' + (phone ? 'mobile-' : 'desktop-') + name + '-' + viewport.width + '.png',
      scale: 'css'
    })
  const exited = () => p.locator('#workspace').waitFor({ state: 'detached' })
  const enter = async () => {
    await click(p, '#more')
    await click(p, '[data-save=measure]')
    await frame.locator('html[data-ready="1"]').waitFor()
  }
  const saved = async key =>
    readProject(new Blob([await readFile((await download(p, 'project', join(dir, key))).file)]))
  await open()
  await chooseFile(p)
  await waitPhoto(p)
  await scrub(p, 1725)
  await orbit(p, 'right')
  await click(p, '#settings')
  await p.locator('#relief').fill('122')
  await p.locator('#angle').fill('96')
  await p.keyboard.press('Escape')
  const first = await saved('before')
  await p.keyboard.press('Escape')
  await click(p, '#refine-mask')
  await f('refine-dialog').waitFor()
  await brush(p, frame, 0.85, 0.56)
  await shot('refine')
  await action('save-cut')
  await exited()
  const next = await saved('after')
  assert.deepEqual(first.state, next.state)
  assert.deepEqual(first.photo.focus, next.photo.focus)
  assert.equal(next.phase, first.phase)
  assert.deepEqual(next.photo.color, first.photo.color)
  let edited = 0
  for (let i = 1; i < next.photo.fields.length; i += 4)
    if (first.photo.fields[i] !== next.photo.fields[i]) edited++
  assert.ok(edited > 300, 'no changed brush area')
  await p.keyboard.press('Escape')
  await click(p, '#refine-mask')
  await f('refine-dialog').waitFor()
  await p.keyboard.press('Escape')
  await exited()
  await checkLayout(p, 'refine return')
  await enter()
  await action('rig')
  await f('json').setInputFiles({
    name: 'rig.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rig))
  })
  await p.waitForFunction(
    () =>
      document.querySelector('#workspace iframe').contentDocument.querySelector('input[name=v0]').value ===
      '3200'
  )
  await f('format').selectOption('letter')
  await frame.locator('#venueForm button[type=submit]').click()
  await f('venue').waitFor({ state: 'hidden' })
  // The guard must already work without a stroke.
  await action('return-studio')
  await f('leave').waitFor()
  await action('stay')
  await checkRig(frame)
  await action('pop')
  await action('refine')
  await brush(p, frame)
  await action('save-cut')
  await action('refine')
  const maskDigest = await maskHash(frame)
  await frame.locator('#refine-dialog .close').click()
  await f('return-studio').focus()
  await p.keyboard.press('Escape')
  await f('leave').waitFor()
  assert.equal(await f('leave').evaluate(d => d.scrollWidth > d.clientWidth + 1), false)
  await shot('dirty-return')
  await p.keyboard.press('Escape')
  await f('leave').waitFor({ state: 'hidden' })
  await checkRig(frame)
  // The top-level dialog's native cancel event also routes through the guard.
  await p.locator('#workspace').evaluate(d => d.requestClose())
  await f('leave').waitFor()
  await action('stay')
  await action('return-studio')
  const waiting = p.waitForEvent('download')
  await action('save-return')
  const copy = await waiting
  const file = join(dir, 'interactive-' + viewport.width + '.html')
  await copy.saveAs(file)
  assert.equal(await copy.failure(), null)
  await exited()
  await verifyOffline(browser, file, maskDigest, monitor)
  await p.keyboard.press('Escape')
  await click(p, '#more')
  assert.match(await p.locator('[data-save=rig]').innerText(), /Studio rig/)
  await p.keyboard.press('Escape')
  const studioRig = JSON.parse(await readFile((await download(p, 'rig', join(dir, 'studio'))).file))
  assert.equal(studioRig.left, studioRig.right)
  assert.equal(studioRig.left, 6800)
  // A stroke-only edit is dirty too, even with untouched measurements.
  await enter()
  await action('pop')
  await action('refine')
  await brush(p, frame)
  await action('save-cut')
  await action('return-studio')
  await action('discard')
  await exited()
  await enter()
  await action('return-studio')
  await exited()
  // A paper-only change must also trigger the translated guard.
  await click(p, '#lang')
  await enter()
  await action('rig')
  await f('format').selectOption('letter')
  await frame.locator('#venueForm button[type=submit]').click()
  await f('venue').waitFor({ state: 'hidden' })
  await action('return-studio')
  await f('leave').waitFor()
  for (const [id, label] of [
    ['save-return', '保存交互网页'],
    ['stay', '继续编辑'],
    ['discard', '放弃修改']
  ])
    assert.equal((await f(id).innerText()).trim(), label)
  await shot('dirty-return-zh')
  await action('discard')
  await exited()
  await p.close()
  return {
    viewport,
    rig,
    format: 'letter',
    edits: edited,
    studioCompositionPreserved: true,
    measuredMaskSha256: maskDigest,
    verified: [
      'measurement only',
      'mask and rig',
      'button',
      'Escape',
      'native cancel',
      'Stay',
      'Save interactive page',
      'offline reopen',
      'undo after reopen',
      'separate Studio rig',
      'discard',
      'clean return',
      'paper only in Chinese'
    ]
  }
}
const report = await runBrowser(async context => {
  const results = []
  for (const viewport of [desktop, mobile]) {
    results.push(await run(context, viewport))
    console.log('Guard, mask and offline reopen', viewport.width, results.at(-1).edits)
  }
  return { results }
})
await json('proof/return.json', report)
