import { chromium } from 'playwright-core'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function launch(extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'chrome-'))
  const args = [
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    ...(process.env.SWIFT ? ['--use-angle=swiftshader'] : [])
  ]
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args,
    downloadsPath: dir,
    ...extra
  })
  browser.on('disconnected', () => rm(dir, { force: true, recursive: true }).catch(() => {}))
  return browser
}
