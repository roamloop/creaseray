// Check the actual downloaded files in a stock Chrome HTML media player.
// This exercises the same loopback-only URLs as the optional review server.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runBrowser, json, studio } from './studio-kit.mjs'

const portraits = process.argv.includes('--portraits')
const motion = portraits
  ? JSON.parse(await readFile('proof/portraits.json')).crops
  : JSON.parse(await readFile('proof/verified.json')).motion
const single = process.argv.includes('--single')
const report = await runBrowser(
  async ({ browser, site, monitor }) => {
    const { p } = await studio(browser, site, monitor)
    // Load a text resource to establish a same-origin page without the editor.
    await p.goto(new URL('NOTICE.txt', site).href)
    const results = []
    for (const batch of single ? motion.map(m => [m]) : [motion]) {
      const played = await p.evaluate(async items => {
        document.body.replaceChildren()
        document.body.style.cssText =
          'display:flex;align-items:center;margin:0;background:#090b12;min-height:100vh;'
        return Promise.all(
          items.map(async item => {
            const src = new URL(item.file, location.href).href
            const view = document.createElement(item.codec === 'gif' ? 'img' : 'video')
            view.style.cssText = 'width:' + 100 / items.length + 'vw;max-height:90vh;object-fit:contain;'
            document.body.append(view)
            if (item.codec === 'gif') {
              view.src = src
              await view.decode()
              return {
                file: item.file,
                decoded: true,
                width: view.naturalWidth,
                height: view.naturalHeight
              }
            }
            view.muted = true
            view.playsInline = true
            view.src = src
            const done = new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(Error('Playback timeout')), 25000)
              view.onended = () => {
                clearTimeout(timer)
                resolve()
              }
              view.onerror = () => {
                clearTimeout(timer)
                reject(Error('Decode error ' + view.error?.code))
              }
            })
            await Promise.all([done, view.play()])
            const quality = view.getVideoPlaybackQuality()
            return {
              file: item.file,
              width: view.videoWidth,
              height: view.videoHeight,
              ended: view.ended,
              duration: view.duration,
              totalFrames: quality.totalVideoFrames,
              droppedFrames: quality.droppedVideoFrames
            }
          })
        )
      }, batch)
      results.push(...played)
    }
    for (const [i, value] of results.entries()) {
      const { file, width, height, duration, frames, codec } = motion[i]
      assert.equal(value.file, file)
      assert.deepEqual([value.width, value.height], [width, height])
      if (codec === 'gif') assert.ok(value.decoded)
      else {
        assert.ok(value.ended)
        assert.ok(Math.abs(value.duration - duration) < 0.01)
        assert.equal(value.totalFrames, frames)
        assert.ok(value.droppedFrames < value.totalFrames * 0.1)
      }
      console.log(
        'Chrome',
        file,
        value.ended ? value.totalFrames + ' frames, ' + value.droppedFrames + ' dropped' : 'image decoded'
      )
    }
    await p.close()
    return { mode: single ? 'individual' : 'simultaneous', results }
  },
  { includeProof: true }
)
await json(
  portraits
    ? 'proof/playback-portraits.json'
    : single
      ? 'proof/playback-single.json'
      : 'proof/playback.json',
  report
)
