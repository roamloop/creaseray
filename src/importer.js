let instance
export function cancelImport() {
  instance?.terminate()
  instance = null
}
export function bringPhoto(file, { progress, done, error, wasmOnly = false, fast = false }) {
  const worker = (instance ??= new Worker(new URL('./photo.worker.js', import.meta.url), {
    type: 'module'
  }))
  worker.onerror = event => {
    event.preventDefault()
    cancelImport()
    error('workerError')
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      progress(data.key, data.percent)
      return
    }
    // A completed worker only needs its model sessions. Let go of the
    // callbacks and the source File after a successful transfer.
    worker.onmessage = null
    worker.onerror = null
    if (data.type === 'error') error(data.key)
    if (data.type === 'result') done(data.photo, data.stats)
  }
  worker.postMessage({ file, base: new URL('./', document.baseURI).href, fast, wasmOnly })
}
