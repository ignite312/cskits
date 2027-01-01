// Puts the files of the PDF reader and the picture reader in public/vendor, so the site never asks another server for them.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const modules = join(root, 'node_modules')
const from = join(modules, 'pdfjs-dist')
const reader = join(modules, 'tesseract.js')
const to = join(root, 'public', 'vendor')

if (!existsSync(from) || !existsSync(reader)) {
  console.error('Some packages are missing. Run npm install first.')
  process.exit(1)
}
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
cpSync(join(from, 'build', 'pdf.worker.min.js'), join(to, 'pdf.worker.min.js'))
cpSync(join(from, 'cmaps'), join(to, 'cmaps'), { recursive: true })
cpSync(join(from, 'standard_fonts'), join(to, 'standard_fonts'), { recursive: true })

// The browser picks one of the three engines, the fastest that it can run.
cpSync(join(reader, 'dist', 'worker.min.js'), join(to, 'reader', 'worker.min.js'))
cpSync(join(reader, 'LICENSE.md'), join(to, 'reader', 'LICENSE.md'))
for (const kind of ['', '-simd', '-relaxedsimd']) {
  const name = `tesseract-core${kind}-lstm.wasm.js`
  cpSync(join(modules, 'tesseract.js-core', name), join(to, 'reader', name))
}
for (const language of ['ben', 'eng']) {
  const name = `${language}.traineddata.gz`
  cpSync(join(modules, '@tesseract.js-data', language, '4.0.0_best_int', name), join(to, 'reader', name))
}
