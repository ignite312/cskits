// Puts the PDF reader's own files in public/vendor, so the site never asks another server for them.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', 'pdfjs-dist')
const to = join(root, 'public', 'vendor')

if (!existsSync(from)) {
  console.error('pdfjs-dist is missing. Run npm install first.')
  process.exit(1)
}
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
cpSync(join(from, 'build', 'pdf.worker.min.js'), join(to, 'pdf.worker.min.js'))
cpSync(join(from, 'cmaps'), join(to, 'cmaps'), { recursive: true })
cpSync(join(from, 'standard_fonts'), join(to, 'standard_fonts'), { recursive: true })
