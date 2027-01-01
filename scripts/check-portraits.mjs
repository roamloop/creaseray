import assert from 'node:assert/strict'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  studio,
  mobile,
  checkLayout,
  chooseFile,
  waitPhoto,
  fixture,
  scrub,
  download,
  json,
  runBrowser
} from './studio-kit.mjs'
import { decode, pixels, silhouette, contactSheet, command } from './visual-metrics.mjs'

const phases = [0, 1500, 3000, 4500]
const result = await runBrowser(async ({ browser, site, monitor, dir }) => {
  const { p, open } = await studio(browser, site, monitor, { viewport: mobile })
  await open()
  const still = () => p.screenshot({ scale: 'css' })
  const studioFrames = [],
    reelFrames = [],
    desktopFrames = [],
    poses = [],
    crops = []
  const desk = await studio(browser, site, monitor)
  await desk.open()
  for (const time of [...new Set([...Array.from({ length: 24 }, (_, i) => i * 250), 3200])].sort(
    (a, b) => a - b
  )) {
    await scrub(p, time)
    const shot = await still()
    const bounds = silhouette(await pixels(shot), 390, 844, true)
    poses.push({ time, px: bounds.px })
    if (time === 3200) await p.screenshot({ path: 'proof/mobile-midpoint-390.png', scale: 'css' })
  }
  const narrowest = Math.min(...poses.map(f => f.px))
  const smallest = poses.find(f => f.px === narrowest)
  await scrub(p, smallest.time)
  await p.screenshot({ path: 'proof/mobile-smallest-390.png', scale: 'css' })
  await scrub(p, 0)
  console.log(
    'Mobile opening, 3.2s, minimum height',
    poses[0].px,
    poses.find(f => f.time === 3200).px,
    narrowest
  )
  assert.ok(narrowest >= 0.17 * 844, 'subject retreats on mobile')
  assert.ok(narrowest >= 0.75 * poses[0].px, 'large swing relative to the mobile opening')
  const hero = await decode('proof/hero-reel-9x16.mp4', 1080, 1920, 360, 640)
  const heights = Array.from({ length: 180 }, (_, i) => silhouette(hero.frame(i), 360, 640, true).px * 3)
  const reel = {
    opening: heights[0],
    at3200: heights[96],
    min: Math.min(...heights),
    minFrame: heights.indexOf(Math.min(...heights)),
    max: Math.max(...heights),
    frames: heights.length,
    sha256: hero.info.sha256
  }
  console.log('Reel subject heights', reel)
  assert.ok(reel.min >= 0.2 * 1920, 'subject retreats on reel')
  assert.ok(reel.min >= 0.75 * reel.opening, 'large swing relative to the reel opening')
  for (const [name, left, top, height] of [
    ['440', 440, 0, 1440],
    ['555', 555, 0, 1440],
    ['tight', 620, 280, 810]
  ]) {
    const source = join(dir, name + '.jpg')
    await sharp(fixture).extract({ left, top, width: 810, height }).jpeg({ quality: 95 }).toFile(source)
    await chooseFile(p, source)
    const stats = await waitPhoto(p)
    const inset = await p.locator('#whole').isChecked()
    assert.equal(stats.matte, 'ormbg-wasm-fp16')
    assert.equal(inset, name === 'tight', 'unexpected composition for ' + name)
    const frames = []
    await chooseFile(desk.p, source)
    await waitPhoto(desk.p)
    await checkLayout(desk.p, 'desktop ' + name)
    assert.equal(await desk.p.locator('#whole').isChecked(), inset)
    const check = (m, label, tolerance = 0.145) => {
      assert.ok(Math.abs(m.centre - 0.5) < tolerance, label + ' off centre ' + JSON.stringify(m))
      assert.equal(m.above, 0, label + ' disconnected patch ' + JSON.stringify(m))
      if (!inset) assert.ok(m.templeRun <= 12, label + ' long vertical crop ' + JSON.stringify(m))
    }
    for (const time of phases) {
      await scrub(p, time)
      const image = await still()
      const metric = silhouette(await pixels(image), 390, 844)
      check(metric, name + ' studio ' + time)
      await scrub(desk.p, time)
      const desktopImage = await desk.p.screenshot({ scale: 'css' })
      desktopFrames.push(desktopImage)
      const thumb = await sharp(desktopImage).resize(520, 340).removeAlpha().raw().toBuffer()
      const wide = silhouette(thumb, 520, 340)
      check(wide, 'desktop ' + name + ' at ' + time, 0.13)
      frames.push({ time, studio: metric, desktop: wide })
      studioFrames.push(image)
      if (!time) {
        await checkLayout(p, 'portrait ' + name)
        await p.screenshot({ path: 'proof/mobile-portrait-' + name + '-390.png', scale: 'css' })
      }
    }
    await scrub(p, 0)
    const file = (await download(p, 'quick', 'proof/portrait-' + name + '-9x16')).file
    const clip = await decode(file, 1080, 1920, 390, 694)
    const all = Array.from({ length: clip.info.frames }, (_, n) => silhouette(clip.frame(n), 390, 694))
    for (const [index, bounds] of all.entries()) check(bounds, name + ' frame ' + index)
    const sweep = {
      minCenter: Math.min(...all.map(m => m.centre)),
      maxCenter: Math.max(...all.map(m => m.centre)),
      detached: all.reduce((s, m) => s + m.above, 0),
      longestVertical: Math.max(...all.map(m => m.templeRun))
    }
    for (const f of frames) {
      const n = (f.time * 30) / 1000
      f.video = all[n]
      const shot = join(dir, 'clip-' + name + '-' + n + '.png')
      command(
        'ffmpeg',
        '-v',
        'error',
        '-xerror',
        '-i',
        file,
        '-vf',
        'select=eq(n\\,' + n + ')',
        '-frames:v',
        '1',
        shot
      )
      reelFrames.push(shot)
    }
    console.log(
      name,
      stats.photoSize,
      inset ? 'inset' : 'cutout',
      frames.map(f => [f.studio.centre, f.video.centre])
    )
    crops.push({
      name,
      input: { left, top, width: 810, height },
      stats,
      inset,
      file,
      ...clip.info,
      sweep,
      samples: frames
    })
    await p.keyboard.press('Escape')
  }
  await contactSheet(studioFrames, 4, 390, 392, 'proof/portrait-studio.png')
  await contactSheet(reelFrames, 4, 390, 392, 'proof/portrait-export.png')
  await contactSheet(desktopFrames, 4, 432, 282, 'proof/portrait-desktop.png')
  await desk.p.close()
  await p.close()
  return {
    poses,
    smallest,
    reel,
    crops,
    diagnostic:
      'Warm connected regions on known images. Measurements at CSS width 390 for the crops, 360 for the full hero decode. Desktop at width 520. Inspect all three contact sheets for contours.'
  }
})
await json('proof/portraits.json', result)
