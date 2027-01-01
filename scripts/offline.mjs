// Build the same WebGL editor as a self-contained script. This entry is
// fetched only on project export. Never bundle model weights in a project.
import { build } from 'vite'
import { resolve } from 'node:path'
import { readFile, readdir } from 'node:fs/promises'

export async function offlinePayload() {
  const output = await build({
    configFile: false,
    mode: 'archive',
    publicDir: false,
    logLevel: 'error',
    resolve: { alias: [{ find: './importer.js', replacement: resolve('src/offline-importer.js') }] },
    build: {
      write: false,
      target: 'es2022',
      copyPublicDir: false,
      sourcemap: false,
      lib: { entry: resolve('src/main.js'), name: 'CreaseRay', formats: ['iife'] },
      rolldownOptions: { output: { codeSplitting: false } }
    }
  })
  const chunks = [output].flat().flatMap(r => r.output)
  if (chunks.length !== 1 || chunks[0].type !== 'chunk' || chunks[0].imports.length) {
    throw Error('Project editor must be one self-contained script')
  }
  const css = await readFile('src/style.css', 'utf8')
  const names = [
    'mark.svg',
    ...(await readdir('public/art'))
      .filter(n => /\.(png|webp)$/.test(n))
      .sort()
      .map(n => 'art/' + n)
  ]
  const terms = await Promise.all(
    ['Apache-2.0', 'Three', 'gifenc', 'gifenc-credits', 'MPL-2.0', 'Vite'].map(file =>
      readFile('public/licenses/' + file + '.txt', 'utf8')
    )
  )
  const heading = (await readFile('public/NOTICE.txt', 'utf8')).split('Local inference')[0]
  return JSON.stringify({ code: chunks[0].code, css, names, terms: [heading, ...terms].join('\n\n') })
}
