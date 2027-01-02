import { C, documentHTML } from './creaseray.mjs'
import { defineConfig } from 'vite'
import { offlinePayload } from './scripts/offline.mjs'
import { cp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browserImages } from './scripts/browser-only.mjs'

const workbench = () => documentHTML(C.cityRig, null, 0, 'a4', {}, { studio: true })
function webFiles(pages) {
  return {
    name: 'creaseray:static-files',
    configureServer(server) {
      server.middlewares.use('/workbench.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(workbench())
      })
      server.middlewares.use('/offline.json', async (_req, res, next) => {
        try {
          res.setHeader('Content-Type', 'application/json')
          res.end(await offlinePayload())
        } catch (error) {
          next(error)
        }
      })
    },
    async writeBundle({ dir }) {
      await writeFile(join(dir, 'workbench.html'), workbench())
      await writeFile(join(dir, 'offline.json'), await offlinePayload())
      const entries = ['NOTICE.txt', 'licenses', 'mark.svg', 'og-preview.png', 'art']
      if (!pages) entries.push('models')
      for (const entry of entries) await cp(join('public', entry), join(dir, entry), { recursive: true })
    }
  }
}
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp'
}
export default defineConfig(({ mode }) => ({
  plugins: [webFiles(mode === 'pages')],
  base: './',
  worker: { format: 'es', plugins: () => [browserImages()] },
  build: {
    outDir: mode === 'pages' ? 'dist-pages' : 'dist',
    copyPublicDir: false,
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 1024,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three[\\/]build[\\/]three\.core\.js/ },
            { name: 'three-webgl', test: /three[\\/]build[\\/]three\.module\.js/ },
            { name: 'video-muxer', test: /node_modules[\\/]mediabunny/ }
          ]
        }
      }
    }
  },
  preview: { headers },
  server: {
    headers,
    watch: { ignored: ['**/proof/**', '**/dist/**', '**/dist-pages/**', '**/public/models/**'] }
  }
}))
