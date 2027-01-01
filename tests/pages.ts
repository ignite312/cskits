import { closePdf, openPdf } from '@/lib/pdf/engine'
import { chain, type Matrix } from '@/lib/pdf/place'

/** Reading a finished PDF back, the way a person would see it. */

export const asFile = (data: Blob | Uint8Array, name = 'a.pdf') => new File([data as BlobPart], name, { type: 'application/pdf' })

/** The words on a page and where a reader sees them, in parts of the page's width and height from the top left. */
export async function wordsOn(blob: Blob, page = 1) {
  const file = asFile(blob)
  const doc = await openPdf(file)
  const sheet = await doc.getPage(page)
  const view = sheet.getViewport({ scale: 1 })
  const { items } = await sheet.getTextContent()
  const found = items.flatMap((item) => {
    if (!('str' in item) || !item.str.trim()) return []
    const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5])
    return [{ text: item.str, x: x / view.width, y: y / view.height }]
  })
  closePdf(file)
  return { found, width: view.width, height: view.height, pages: doc.numPages }
}

/** Where each picture lands, in parts of the page a reader sees, from the top left. */
export async function picturesOn(blob: Blob, page = 1) {
  const { OPS } = await import('pdfjs-dist')
  const file = asFile(blob)
  const sheet = await (await openPdf(file)).getPage(page)
  const view = sheet.getViewport({ scale: 1 })
  const { fnArray, argsArray } = await sheet.getOperatorList()
  const stack: Matrix[] = []
  let now: Matrix = [1, 0, 0, 1, 0, 0]
  const found: { left: number; top: number; right: number; bottom: number }[] = []
  fnArray.forEach((fn: number, i: number) => {
    if (fn === OPS.save) stack.push(now)
    if (fn === OPS.restore) now = stack.pop()!
    if (fn === OPS.transform) now = chain(argsArray[i] as Matrix, now)
    if (fn !== OPS.paintImageXObject) return
    const [x0, y0] = view.convertToViewportPoint(now[4], now[5])
    const [x1, y1] = view.convertToViewportPoint(now[0] + now[2] + now[4], now[1] + now[3] + now[5])
    found.push({ left: Math.min(x0, x1) / view.width, right: Math.max(x0, x1) / view.width, top: Math.min(y0, y1) / view.height, bottom: Math.max(y0, y1) / view.height })
  })
  closePdf(file)
  return found
}
