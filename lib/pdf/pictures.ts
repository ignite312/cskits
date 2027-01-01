import { canvasToBlob, MAX_CANVAS_PIXELS, releaseCanvas } from '@/lib/canvas'
import { baseName } from '@/lib/files'
import { drawPage, openPdf } from './engine'

export type PageFormat = 'jpg' | 'png'

/** Save chosen pages as pictures. `dpi` is how many pixels each printed inch gets. */
export async function pagesToPictures(file: File, pages: number[], format: PageFormat, dpi: number, onProgress?: (done: number, total: number) => void): Promise<{ name: string; blob: Blob }[]> {
  const digits = String(Math.max(...pages)).length
  const doc = await openPdf(file)
  const out: { name: string; blob: Blob }[] = []
  for (const number of pages) {
    const page = await doc.getPage(number)
    const { width, height } = page.getViewport({ scale: dpi / 72 })
    // A poster-sized page would be too big to draw, so it gets the most pixels that still work.
    const fit = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)))
    const canvas = await drawPage(file, number, width * fit, height * fit)
    const blob = await canvasToBlob(canvas, format === 'jpg' ? 'image/jpeg' : 'image/png', format === 'jpg' ? 0.92 : undefined)
    releaseCanvas(canvas)
    out.push({ name: `${baseName(file.name)}-page-${String(number).padStart(digits, '0')}.${format}`, blob })
    onProgress?.(out.length, pages.length)
  }
  return out
}
