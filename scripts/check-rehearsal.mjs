// Keep paired testing on loopback. Capture the launch URL in the test
// directory and visit that same file in the test browser.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { launch } from './chrome.mjs'
import { temporary, json } from './studio-kit.mjs'
const cli = resolve('creaseray.mjs')
const result = await temporary(async cwd => {
  const bin = join(cwd, 'bin')
  await mkdir(bin)
  const urlLog = join(cwd, 'launch')
  const platformLauncher = process.platform === 'darwin' ? 'open' : 'xdg-open'
  if (process.platform !== 'win32') {
    await writeFile(join(bin, platformLauncher), '#!/bin/sh\nprintf "%s" "$1" > "$CAPTURE_FILE"\n', {
      mode: 0o755
    })
  }
  const launchArgs = process.platform === 'win32' ? [] : ['--open']
  const info = JSON.parse(
    execFileSync(process.execPath, [cli, '--wall', '--letter', ...launchArgs, '--out', 'demo'], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, CREASERAY_JSON: '1', CAPTURE_FILE: urlLog, PATH: bin }
    })
  )
  assert.deepEqual(info.size, [2496, 864])
  assert.equal(info.splitAfter, 1536)
  const file = pathToFileURL(join(cwd, 'demo', 'preview.html')).href
  if (launchArgs.length) {
    let actual
    for (let i = 0; i < 40 && !actual; i++) {
      actual = await readFile(urlLog, 'utf8').catch(() => null)
      if (!actual) await delay(50)
    }
    assert.equal(actual, file)
  }
  const report = {
    wall: info.size,
    split: info.splitAfter,
    launchArgument: !!launchArgs.length,
    clockReads: 0,
    consoleErrors: 0,
    pageErrors: 0,
    externalRequests: 0
  }
  const browser = await launch()
  let child
  try {
    const ctx = await browser.newContext({ viewport: { width: 760, height: 480 } })
    ctx.on('request', r => {
      if (r.url().startsWith('http') && new URL(r.url()).hostname !== '127.0.0.1') report.externalRequests++
      if (r.url().endsWith('/time')) report.clockReads++
    })
    ctx.on('console', msg => {
      if (msg.type() === 'error') {
        console.log(msg.text().slice(0, 120))
        report.consoleErrors++
      }
    })
    ctx.on('weberror', () => report.pageErrors++)
    const preview = await ctx.newPage()
    await preview.goto(file)
    await preview.waitForSelector('html[data-ready="1"]')
    await preview.locator('#rig').click()
    assert.equal(await preview.locator('#format').inputValue(), 'letter')
    await preview.close()
    child = spawn(process.execPath, [cli, '--try', '--pair', '--bind', '127.0.0.1', '--out', 'paired'], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const lines = createInterface({ input: child.stdout })
    const addresses = []
    for await (const line of lines) {
      if (/^(Left|Right)\s/.test(line)) addresses.push(line.trim().split(/\s+/)[1])
      if (addresses.length === 2) break
    }
    assert.equal(addresses.length, 2)
    const panels = await Promise.all(
      addresses.map(async (address, index) => {
        const uri = new URL(address)
        assert.equal(uri.hostname, '127.0.0.1')
        assert.equal(uri.hash, index === 0 ? '#left' : '#right')
        const p = await ctx.newPage()
        await p.goto(uri.href)
        await p.waitForSelector('html[data-ready="1"] body.pair')
        assert.ok(await p.locator('#export').isHidden())
        await p.waitForFunction(
          () => performance.getEntriesByType('resource').filter(e => e.name.endsWith('/time')).length >= 4
        )
        return p
      })
    )
    const frame = p => p.locator('#screen').evaluate(canvas => canvas.toDataURL())
    const first = await Promise.all(panels.map(frame))
    assert.notEqual(first[0], first[1])
    await Promise.all(
      panels.map((p, i) =>
        p.waitForFunction(url => document.getElementById('screen').toDataURL() !== url, first[i])
      )
    )
    assert.equal(report.clockReads, 8)
    assert.equal(report.consoleErrors + report.pageErrors + report.externalRequests, 0)
    report.distinctAnimatedPanels = panels.length
    return report
  } finally {
    if (child?.exitCode === null) {
      const closed = once(child, 'exit')
      child.kill()
      await closed
    }
    await browser.close()
  }
})
await json('proof/rehearsal.json', result)
console.log('Wall, Letter preview, URL, two loopback panels and eight clock reads passed.')
