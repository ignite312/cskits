import { Told } from '@/lib/errors'
import {
  PDFDocument,
  PDFImage,
  concatTransformationMatrix,
  degrees,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
} from 'pdf-lib'
import { canvasToBlob, context2d, releaseCanvas } from '@/lib/canvas'
import { baseName, bytesToBlob } from '@/lib/files'
import { decodeToCanvas } from '@/lib/image/decode'
import { readOrientation } from '@/lib/image/jpeg'
import { LockedPdfError, UnreadablePdfError } from './errors'
import { putBackLink, takeInnerLinks, type InnerLink } from './links'
import type { Matrix } from './place'

export type PageSource =
  | { kind: 'pdf'; file: File; page: number; turn?: number }
  | { kind: 'image'; file: File; turn?: number }

export type ImagePageSize = 'a4-margin' | 'a4-full' | 'picture'

export type Progress = (done: number, total: number) => void

const A4 = { short: 595.28, long: 841.89 }
const MARGIN = 36

export async function loadForEditing(file: File): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { updateMetadata: false })
  } catch (error) {
    if ((error as Error)?.message?.includes('encrypted')) throw new LockedPdfError(file.name)
    throw new UnreadablePdfError(file.name)
  }
}

type Source = { doc: PDFDocument; links: InnerLink[][]; refs: string[]; copies: PDFPage[] }

/** Build one PDF from pages and pictures, in the order given. */
export async function buildPdf(pages: PageSource[], imageSize: ImagePageSize = 'a4-margin', onProgress?: Progress): Promise<Blob> {
  if (!pages.length) throw new Told('noPages')
  const out = await PDFDocument.create()
  const sources = new Map<File, Source>()
  const images = new Map<File, { image: PDFImage; orientation: number }>()
  const placed: { page: PDFPage; source: Source; index: number }[] = []

  for (let i = 0; i < pages.length; i++) {
    const item = pages[i]
    if (item.kind === 'image') {
      let picture = images.get(item.file)
      if (!picture) images.set(item.file, (picture = await embedPicture(out, item.file)))
      const page = addPicturePage(out, picture.image, picture.orientation, imageSize)
      if (item.turn) page.setRotation(degrees(item.turn))
    } else {
      let source = sources.get(item.file)
      if (!source) sources.set(item.file, (source = await readSource(out, item.file, pages)))
      const page = out.addPage(source.copies.shift()!)
      if (item.turn) page.setRotation(degrees((((page.getRotation().angle + item.turn) % 360) + 360) % 360))
      placed.push({ page, source, index: item.page - 1 })
    }
    onProgress?.(i + 1, pages.length)
  }

  for (const { page, source, index } of placed) {
    for (const link of source.links[index]) {
      const target = placed.find((p) => p.source === source && source.refs[p.index] === link.target.page)
      if (target) putBackLink(page, link, target.page)
    }
  }

  if (sources.size === 1 && !images.size) {
    const title = [...sources.values()][0].doc.getTitle()
    if (title) out.setTitle(title)
  }
  out.setProducer('KagojKit')
  out.setCreator('KagojKit')
  return bytesToBlob(await out.save(), 'application/pdf')
}

/** Copy every page needed from one file in a single go, so fonts and pictures they share are stored once. */
async function readSource(out: PDFDocument, file: File, pages: PageSource[]): Promise<Source> {
  const doc = await loadForEditing(file)
  const links = takeInnerLinks(doc)
  const wanted = pages.flatMap((p) => (p.kind === 'pdf' && p.file === file ? [p.page - 1] : []))
  const copies = await out.copyPages(doc, wanted)
  return { doc, links, copies, refs: doc.getPages().map((p) => p.ref.toString()) }
}

/** One PDF for each chosen page. */
export async function splitPages(file: File, pages: number[], onProgress?: Progress): Promise<{ name: string; blob: Blob }[]> {
  const digits = String(Math.max(...pages)).length
  const out: { name: string; blob: Blob }[] = []
  for (const page of pages) {
    const blob = await buildPdf([{ kind: 'pdf', file, page }])
    out.push({ name: `${baseName(file.name)}-page-${String(page).padStart(digits, '0')}.pdf`, blob })
    onProgress?.(out.length, pages.length)
  }
  return out
}

export async function embedPicture(out: PDFDocument, file: File): Promise<{ image: PDFImage; orientation: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    // JPG and PNG go in untouched, so no quality is lost.
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      return { image: await out.embedJpg(bytes), orientation: readOrientation(bytes) }
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return { image: await out.embedPng(bytes), orientation: 1 }
  } catch {
    // An unusual file. Let the browser open it instead.
  }
  const canvas = await decodeToCanvas(file, file.name)
  const { data } = context2d(canvas, true).getImageData(0, 0, canvas.width, canvas.height)
  let clear = false
  for (let i = 3; i < data.length && !clear; i += 4) clear = data[i] < 255
  const lossless = clear || /gif|bmp|png/.test(file.type)
  const blob = await canvasToBlob(canvas, lossless ? 'image/png' : 'image/jpeg', 0.92)
  releaseCanvas(canvas)
  const buffer = await blob.arrayBuffer()
  return { image: lossless ? await out.embedPng(buffer) : await out.embedJpg(buffer), orientation: 1 }
}

/** How each camera rotation note places the stored picture on the page, as [a b c d e f]. */
const PLACEMENT: Record<number, Matrix> = {
  1: [1, 0, 0, 1, 0, 0],
  2: [-1, 0, 0, 1, 1, 0],
  3: [-1, 0, 0, -1, 1, 1],
  4: [1, 0, 0, -1, 0, 1],
  5: [0, -1, -1, 0, 1, 1],
  6: [0, -1, 1, 0, 0, 1],
  7: [0, 1, 1, 0, 0, 0],
  8: [0, 1, -1, 0, 1, 0],
}

/** Takes a picture's 1 by 1 drawing to a box on the page, the right way up. */
export function pictureMatrix(orientation: number, x: number, y: number, w: number, h: number): Matrix {
  const [a, b, c, d, e, f] = PLACEMENT[orientation]
  return [a * w, b * h, c * w, d * h, x + e * w, y + f * h]
}

function addPicturePage(out: PDFDocument, image: PDFImage, orientation: number, size: ImagePageSize): PDFPage {
  const sideways = orientation >= 5
  const width = sideways ? image.height : image.width
  const height = sideways ? image.width : image.height

  let page: PDFPage
  let margin = 0
  if (size === 'picture') {
    const scale = A4.long / Math.max(width, height)
    page = out.addPage([width * scale, height * scale])
  } else {
    page = out.addPage(width > height ? [A4.long, A4.short] : [A4.short, A4.long])
    margin = size === 'a4-margin' ? MARGIN : 0
  }
  const scale = Math.min((page.getWidth() - margin * 2) / width, (page.getHeight() - margin * 2) / height)
  const w = width * scale
  const h = height * scale
  const x = (page.getWidth() - w) / 2
  const y = (page.getHeight() - h) / 2

  const key = page.node.newXObject('Image', image.ref)
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...pictureMatrix(orientation, x, y, w, h)),
    drawObject(key),
    popGraphicsState()
  )
  return page
}
