// Use the editor's renderer for the stage picker, diagnostic view and
// social preview. Pass --social to regenerate just the preview.
import sharp from 'sharp'
import { createServer } from 'vite'
import { launch } from './chrome.mjs'
import { temporary } from './studio-kit.mjs'

const images = await temporary(async () => {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error'
  })
  let browser
  try {
    await server.listen()
    browser = await launch()
    const p = await browser.newPage({ reducedMotion: 'reduce' })
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    p.on('console', m => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(server.resolvedUrls.local[0])
    await p.waitForFunction(() => document.documentElement.dataset.ready === '1')
    const result = await p.evaluate(async social => {
      const { createStage, initial } = await import('/src/stage.js')
      const { photoSource, sampleSource } = await import('/src/relief.js')
      const canvas = document.createElement('canvas')
      const view = createStage(canvas, false)
      try {
        const images = {}
        view.size(2400, 1260, 'wide')
        view.setSource(await sampleSource('silk'))
        view.draw({ ...initial, zoom: 1.23 }, 0)
        images.preview = canvas.toDataURL().split(',')[1]
        if (social) return images
        view.size(760, 496)
        view.setSource(
          photoSource({
            width: 4,
            height: 4,
            color: new Uint8Array(64),
            fields: new Uint8Array(64),
            alpha: true,
            background: false
          })
        )
        const state = { ...initial, manual: true, yaw: -9, zoom: 1.1 }
        for (const stage of ['night', 'dusk', 'gallery']) {
          view.draw({ ...state, stage }, 0)
          images[stage] = canvas.toDataURL().split(',')[1]
        }
        view.size(960, 400)
        view.draw({ ...state, stage: 'gallery', yaw: 0, zoom: 60 }, 0)
        images.closeup = canvas.toDataURL().split(',')[1]
        return images
      } finally {
        view.dispose()
      }
    }, process.argv.includes('--social'))
    if (errors.length) throw new Error(errors.join('\n'))
    return result
  } finally {
    await browser?.close()
    await server.close()
  }
})
for (const [stage, image] of Object.entries(images)) {
  const rgb = Buffer.from(image, 'base64')
  if (stage === 'preview') {
    await sharp(rgb)
      .resize(1200, 630)
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toFile('public/og-preview.png')
  } else if (stage === 'closeup') await sharp(rgb).png().toFile('proof/led-macro.png')
  else
    await sharp(rgb)
      .resize(190, 124)
      .webp({ quality: 90 })
      .toFile('public/art/' + stage + '-stage.webp')
}
console.log('Rendered the 1200 × 630 social preview.')
if (images.closeup) console.log('Rendered all three cabinet cards and a 60× LED close-up.')
