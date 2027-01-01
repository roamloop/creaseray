// Static preview. Binds exclusively to loopback, enumerates dist/ files,
// accepts GET and HEAD and sends no requests. No upload route or telemetry.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join, extname } from 'node:path'
import { spawn } from 'node:child_process'
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.onnx': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8'
}
// Local review is opt-in. Only named, locally prepared artifacts
// can be requested. Never expose the source tree, inputs or working files.
const reviewFiles = [
  'README.md',
  'REPORT_V1.md',
  'THIRD_PARTY_NOTICES.md',
  ...[
    'hero-reel-9x16',
    'hero-wide-16x9',
    'photo-reel-9x16',
    'strip-loop',
    'portrait-440-9x16',
    'portrait-555-9x16',
    'portrait-tight-9x16'
  ].flatMap(name => ['mp4', 'webm'].map(ext => 'proof/' + name + '.' + ext)),
  ...[
    'hero-loop.gif',
    'rig.json',
    'fold.pdf',
    'fold-letter.pdf',
    'distribution.json',
    'portraits.json',
    'plates.json',
    'return.json',
    'retriever-a4.pdf',
    'retriever-letter.pdf',
    'hygiene.json',
    'mcp.json',
    'parity.json',
    'pages.json',
    'reference.json',
    'rehearsal.json',
    'pages-live.json',
    'browser.json',
    'smoke.json',
    'verified.json',
    'playback.json',
    'decoded.json',
    'playback-portraits.json',
    'playback-single.json'
  ].map(name => 'proof/' + name),
  ...[
    'before-after',
    'pages-320',
    'pages-568',
    'pages-844',
    'pages-mobile-cue',
    'pages-desktop-cue',
    'retriever-fold-view',
    'tufted-fold-view',
    'tufted-strip',
    'retriever-strip',
    'retriever-a4',
    'retriever-letter',
    'portrait-studio',
    'portrait-export',
    'hero-sweep',
    'portrait-desktop',
    'retriever-oblique',
    'pages-desktop-photo',
    'pages-desktop',
    'pages-desktop-zh',
    'pages-mobile',
    'pages-mobile-zh',
    'mobile-screen-390',
    'relief-study',
    'led-macro',
    'fold-view',
    'fold-preview',
    'strip',
    'reel-frame-000',
    'reel-frame-045',
    'reel-frame-090',
    'reel-frame-097',
    'gif-frame-030',
    ...[
      'default',
      'orbit-left',
      'orbit-right',
      'twilight-plaza',
      'rangefinder',
      'gallery',
      'zh',
      'real-photo-upload',
      'photo-left',
      'photo-right',
      'full-photo',
      'print-led',
      'uncut-plate',
      'tufted-plate',
      'dirty-return',
      'dirty-return-zh',
      'refine',
      'calibration',
      'measured-screen',
      'screen-exports',
      'project-reopened',
      'obj-zh',
      'local-processing',
      'export-menu'
    ].map(key => 'desktop-' + key + '-1440'),
    ...[
      'default',
      'reel-preview',
      'real-photo',
      'export-zh',
      'midpoint',
      'smallest',
      'dirty-return',
      'dirty-return-zh',
      'refine',
      'portrait-440',
      'portrait-555',
      'portrait-tight'
    ].map(key => 'mobile-' + key + '-390')
  ].map(name => 'proof/' + name + '.png')
]
Object.assign(types, {
  '.md': 'text/plain; charset=utf-8',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4'
})
export async function serve(port = 4173, includeProof = false, pages = false, mount = '/') {
  if (!/^\/(?:[\w-]+\/)*$/.test(mount)) throw Error('Expected a directory path')
  const root = fileURLToPath(new URL(pages ? '../dist-pages/' : '../dist/', import.meta.url))
  const models = pages ? ' https://huggingface.co https://*.huggingface.co https://*.hf.co' : ''
  const files = new Map()
  async function collect(dir) {
    for (const item of await readdir(join(root, dir), { withFileTypes: true })) {
      const name = dir + item.name
      if (item.isDirectory()) await collect(name + '/')
      else if (item.isFile()) files.set('/' + name, join(root, name))
    }
  }
  await collect('')
  if (files.has('/mark.svg')) files.set('/favicon.ico', files.get('/mark.svg'))
  if (includeProof && !pages) for (const name of reviewFiles) files.set('/' + name, join(root, '..', name))
  if (!files.has('/index.html')) throw Error('Build the studio with npm run build.')
  const server = createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    const target = req.url.split('?')[0]
    if (!target.startsWith(mount)) return res.writeHead(404).end()
    const route = target.slice(mount.length - 1)
    const path = files.get(route === '/' ? '/index.html' : route)
    if (!path) return res.writeHead(404).end()
    try {
      const { size } = await stat(path)
      const video = ['.mp4', '.webm'].includes(extname(path))
      const part = video && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
      const start = part ? Number(part[1]) : 0
      const end = part && part[2] ? Math.min(Number(part[2]), size - 1) : size - 1
      if (part && (start > end || start >= size))
        return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
      res.writeHead(part ? 206 : 200, {
        ...(video ? { 'Accept-Ranges': 'bytes' } : {}),
        ...(part ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size } : {}),
        'Content-Type': types[extname(path)] || 'application/octet-stream',
        'Content-Length': end - start + 1,
        'Cache-Control': route.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-cache',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': pages ? 'unsafe-none' : 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          route === '/workbench.html'
            ? "default-src 'none'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'"
            : "default-src 'self'; connect-src 'self'" +
              models +
              "; img-src 'self' data: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval' blob:; object-src 'none'; frame-ancestors 'none'"
      })
      if (req.method === 'HEAD') return res.end()
      const stream = createReadStream(path, part ? { start, end } : undefined)
      stream.on('error', () => res.destroy())
      res.on('close', () => stream.destroy())
      stream.pipe(res)
    } catch {
      if (!res.headersSent) res.writeHead(404)
      res.end()
    }
  })
  await new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const url = 'http://127.0.0.1:' + server.address().port + mount
  return {
    url,
    server,
    close: () =>
      new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
      })
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2)
  const port = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 4173
  const { url } = await serve(port, args.includes('--proof'), args.includes('--pages'))
  console.log('CreaseRay  ' + url + '\nPress Control-C to stop the local preview.')
  if (args.includes('--open') && process.platform === 'darwin')
    spawn('open', [url], { stdio: 'ignore' }).unref()
}
