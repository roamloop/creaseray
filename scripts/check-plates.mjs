// Compare final diode bytes with both embedded images and with the small
// design-eye preview the photographer actually sees before downloading.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  studio,
  checkLayout,
  chooseFile,
  waitPhoto,
  fixture,
  scrub,
  click,
  download,
  runBrowser,
  json,
  round
} from './studio-kit.mjs'
import { decode, command, pixels, borders, sha } from './visual-metrics.mjs'
import { foldedPhoto } from './fold-view.mjs'

async function tufted(path) {
  // Native-alpha target with two separate 6-pixel tips and a cropped base.
  const svg = `<svg width="620" height="1000" xmlns="http://www.w3.org/2000/svg">
   <path fill="#ffc56d" d="M121 1000Q28 598 116 345Q78 173 91 31L97 31Q163 142 194 204Q308 158 426 204Q492 73 523 19L529 19Q545 162 504 345Q598 591 499 1000Z"/>
   <path fill="#984426" d="M108 116L167 248L120 288ZM511 109L453 247L497 284Z"/>
   <path fill="#ce6629" d="M255 472L310 550L367 472Z"/>
   <g fill="#402d25"><circle cx="205" cy="388" r="48"/><circle cx="405" cy="388" r="48"/></g>
   <g fill="#fff8e3"><circle cx="188" cy="371" r="12"/><circle cx="388" cy="371" r="12"/></g>
 </svg>`
  await sharp(Buffer.from(svg)).png().toFile(path)
}
async function previewDifference(p, strip, rig, dir) {
  const data = await p.locator('#plate').evaluate(c => c.toDataURL().split(',')[1])
  const { data: raw, info } = await sharp(Buffer.from(data, 'base64'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const file = join(dir, 'eye.png')
  await foldedPhoto(strip, rig, file, info.width, info.height)
  const independent = await pixels(file)
  let n = 0,
    error = 0
  for (let i = 0; i < raw.length / 4; i++) {
    if (raw[4 * i + 3] === 0) continue
    for (let c = 0; c < 3; c++) error += Math.abs(independent[3 * i + c] - raw[4 * i + c])
    n++
  }
  assert.ok(n > info.width * info.height * 0.36, 'empty preview')
  const mean = round(error / (3 * n))
  assert.ok(mean < 4, 'design-eye preview differs ' + mean)
  return mean
}
async function verifySheets(p, dir, name, strip, plate) {
  const sheets = []
  for (const [kind, format] of [
    ['fold', 'a4'],
    ['letter', 'letter']
  ]) {
    const prefix =
      name === 'retriever' ? join('proof', name + '-' + format) : join(dir, name + '-' + format)
    const pdf = (await download(p, kind, prefix)).file
    const image = join(dir, 'embedded-' + name + '-' + format)
    const labels = command('pdfinfo', pdf).toString()
    assert.match(labels, format === 'a4' ? /841\.89 x 595\.27\d pts \(A4\)/ : /792 x 612 pts \(letter\)/i)
    command('pdfimages', '-png', pdf, image)
    const pixelsInPage = await pixels(image + '-000.png')
    assert.equal(sha(pixelsInPage), sha(plate), format + ' image differs from ' + strip)
    const bounds = borders(pixelsInPage)
    command('pdftoppm', '-scale-to', '1380', '-singlefile', '-png', pdf, prefix)
    sheets.push({ format, ...bounds, rgbIdentical: true, rendered: true })
  }
  return sheets
}
function checkTips(raw) {
  const peaks = []
  for (const [l, r] of [
    [700, 1360],
    [1360, 2020]
  ]) {
    let peak = 770
    for (let y = 0; y < 250; y++)
      for (let x = l; x < r; x++) {
        const i = 3 * (2720 * y + x)
        if (raw[i] > 150 && raw[i + 1] > 115 && raw[i] > raw[i + 2] + 58) peak = Math.min(peak, y)
      }
    assert.ok(peak >= 8 && peak < 118, 'missing tip or tip on rim ' + peak)
    peaks.push(peak)
  }
  return peaks
}

// A clean border cannot detect an intact muzzle pushed behind the back
// wall at high relief. Stress both projection and depth at an oblique eye.
async function oblique(p, dir) {
  await click(p, '#settings')
  await p.locator('#composition summary').click()
  for (const [id, value] of Object.entries({
    angle: 135,
    breakout: 155,
    relief: 170,
    scale: 144,
    x: -170,
    y: -110
  })) {
    await p.locator('#' + id).fill(String(value))
  }
  await p.keyboard.press('Escape')
  await p.mouse.move(1150, 303)
  await p.mouse.down()
  await p.mouse.move(255, 617, { steps: 9 })
  await p.mouse.up()
  await scrub(p, 0)
  const rig = JSON.parse(await readFile((await download(p, 'rig', join(dir, 'oblique'))).file))
  assert.equal(rig.bend, -45)
  assert.deepEqual(rig.eye, [4821, -180, 14836])
  const file = (await download(p, 'strip', join(dir, 'oblique'))).file
  const plate = await pixels(file)
  const row = borders(plate)
  let pink = 0,
    coat = 0
  for (let k = 0; k < plate.length; k += 3) {
    const r = plate[k],
      g = plate[k + 1],
      b = plate[k + 2]
    if (r > 100 && r > g + 30 && b > g + 6 && r > b + 5) pink++
    if (r > 145 && g > 125 && r > b + 10) coat++
  }
  assert.ok(pink > 3000 && coat > 200000, 'muzzle hidden in alcove ' + JSON.stringify({ pink, coat }))
  await foldedPhoto(file, rig, 'proof/retriever-oblique.png')
  await click(p, '#settings')
  await click(p, '#restore')
  await p.keyboard.press('Escape')
  return { rig, ...row, pink, coat }
}
const report = await runBrowser(async ({ browser, site, monitor, dir }) => {
  const { p, open } = await studio(browser, site, monitor)
  await open()
  const crop = join(dir, 'crop.jpg'),
    tips = join(dir, 'tips.png')
  await sharp(fixture)
    .extract({ left: 440, top: 0, width: 810, height: 1440 })
    .jpeg({ quality: 95 })
    .toFile(crop)
  await tufted(tips)
  const results = []
  let obliqueTest
  for (const [name, source] of [
    ['retriever', fixture],
    ['portrait', crop],
    ['tufted', tips]
  ]) {
    await chooseFile(p, source)
    const stats = await waitPhoto(p)
    await scrub(p, 0)
    const rig = JSON.parse(await readFile((await download(p, 'rig', join(dir, name + '-rig'))).file))
    await click(p, '#more')
    const canvas = p.locator('#plate')
    const ready = async ms => p.locator('#plate[data-phase="' + ms + '"]').waitFor()
    await ready(0)
    const fit = await canvas.getAttribute('data-fit')
    const initial = await canvas.evaluate(c => c.toDataURL())
    for (const ms of [1500, 3000, 4500, 0]) {
      await p.locator('#plate-phase').fill(String(ms))
      await ready(ms)
      assert.equal(await canvas.getAttribute('data-fit'), fit, 'fit changed during sweep')
      assert.equal(await p.locator('#seek').inputValue(), String(ms))
      assert.equal(
        (await canvas.evaluate(c => c.toDataURL())) === initial,
        !ms,
        'stale or unstable preview'
      )
    }
    await p.locator('#plate-phase').blur()
    await p.mouse.move(1, 1)
    await checkLayout(p, 'preview ' + name)
    if (name === 'retriever') await p.screenshot({ path: 'proof/desktop-uncut-plate-1440.png' })
    if (name === 'tufted') await p.screenshot({ path: 'proof/desktop-tufted-plate-1440.png' })
    await p.keyboard.press('Escape')
    const strip = (await download(p, 'strip', join(name === 'portrait' ? dir : 'proof', name + '-strip')))
      .file
    const plate = await pixels(strip)
    const row = borders(plate)
    const peaks = name === 'tufted' ? checkTips(plate) : undefined
    await click(p, '#more')
    await ready(0)
    const previewMAE = await previewDifference(p, strip, rig, dir)
    await p.keyboard.press('Escape')
    if (name !== 'portrait') await foldedPhoto(strip, rig, 'proof/' + name + '-fold-view.png')
    const sheets = await verifySheets(p, dir, name, strip, plate)
    let movie
    if (name === 'retriever') {
      const file = (await download(p, 'stripLoop', join(dir, 'dog-loop'))).file
      const { info } = await decode(file, 2720, 770, 272, 77)
      const edge = filter =>
        command(
          'ffmpeg',
          '-v',
          'error',
          '-xerror',
          '-i',
          file,
          '-an',
          '-vf',
          filter,
          '-pix_fmt',
          'rgb24',
          '-f',
          'rawvideo',
          '-'
        )
      const counts = []
      for (const filter of ['crop=iw:2:0:0', 'crop=iw:2:0:ih-2', 'crop=2:ih:0:0', 'crop=2:ih:iw-2:0']) {
        const data = edge(filter)
        let n = 0
        for (let i = 0; i < data.length; i += 3)
          if (data[i] > 145 && data[i + 1] > 125 && data[i] > data[i + 2] + 10) n++
        counts.push(n)
      }
      assert.deepEqual(counts, [0, 0, 0, 0])
      movie = { ...info, outerTwoRowsOrColumns: counts }
      obliqueTest = await oblique(p, dir)
      console.log('Oblique', obliqueTest)
    }
    console.log(name, { fit, ...row, peaks, previewMAE })
    results.push({ name, stats, fit, ...row, peaks, previewMAE, stripRgbSha256: sha(plate), sheets, movie })
  }
  await p.close()
  return {
    results,
    obliqueTest,
    edgeOrder: ['top', 'bottom', 'left', 'right'],
    warm: 'R > 145 and G > 125 and R > B + 10',
    scrubTimes: [0, 1500, 3000, 4500, 0]
  }
})
await json('proof/plates.json', report)
