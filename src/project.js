import { archive, embedded } from './assets.js'
import { marker, snapshot } from './project-data.js'

const safe = value => JSON.stringify(value).replaceAll('<', '\\u003c')
async function fetchLocal(path, signal) {
  const response = await fetch('./' + path, { signal, mode: 'same-origin', redirect: 'error' })
  if (!response.ok) throw Error('Missing project resource')
  return response
}
async function dataURL(name, signal) {
  const body = await (await fetchLocal(name, signal)).blob()
  const reader = new FileReader()
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve([name, reader.result])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(body)
  })
}
async function resources(signal) {
  if (archive)
    return {
      code: document.getElementById('studio-editor').textContent,
      css: document.getElementById('studio-css').textContent,
      terms: JSON.parse(document.getElementById('studio-notices').textContent),
      assets: embedded
    }
  const { code, css, names, terms } = await (await fetchLocal('offline.json', signal)).json()
  const assets = Object.fromEntries(await Promise.all(names.map(name => dataURL(name, signal))))
  return { code, css, terms, assets }
}
export async function projectFile(job) {
  job.progress('saving', 8)
  const { code, css, terms, assets } = await resources(job.signal)
  job.signal.throwIfAborted()
  job.progress('saving', 78)
  const content = safe(snapshot(job))
  const script = code.replace(/<\/script/gi, '<\\/script')
  // Rebuild from the editor's own source, never document.outerHTML. This
  // excludes extensions, notifications, old scenes and the original filename.
  const html = `<!doctype html>
<html lang="${job.language}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#080b12"><title>CreaseRay · Offline project</title>
<link rel="icon" href="${assets['mark.svg']}">
<style id="studio-css">${css}</style></head>
<body><main id="viewport" data-mode="free"><canvas id="scene" tabindex="0" data-label="canvas"></canvas></main>
<div id="ui"></div>
${marker}${content}</script>
<script type="application/json" id="studio-assets">${safe(assets)}</script>
<script type="application/json" id="studio-notices">${safe(terms)}</script>
<script id="studio-editor">${script}</script></body></html>`
  return { name: 'creaseray-project.html', blob: new Blob([html], { type: 'text/html;charset=utf-8' }) }
}
