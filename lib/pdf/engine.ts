import type { PDFDocumentProxy } from 'pdfjs-dist'
import { context2d, makeCanvas, type AnyCanvas } from '@/lib/canvas'
import { LockedPdfError, UnreadablePdfError } from './errors'

/** Opening and drawing PDFs with pdf.js. Everything it needs is served from our own /vendor folder. */

type PdfJs = typeof import('pdfjs-dist')
type Engine = { pdfjs: PdfJs; worker: InstanceType<PdfJs['PDFWorker']> }

let engine: Promise<Engine> | null = null

function loadEngine(): Promise<Engine> {
  engine ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js'
    return { pdfjs, worker: new pdfjs.PDFWorker() }
  })
  engine.catch(() => (engine = null))
  return engine
}

const documents = new WeakMap<Blob, Promise<PDFDocumentProxy>>()

export function openPdf(file: File): Promise<PDFDocumentProxy> {
  let opening = documents.get(file)
  if (!opening) {
    opening = load(file)
    documents.set(file, opening)
    opening.catch(() => documents.delete(file))
  }
  return opening
}

async function load(file: File): Promise<PDFDocumentProxy> {
  const { pdfjs, worker } = await loadEngine()
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    worker,
    // A crafted font could run code through this option in pdf.js 3 (CVE-2024-4367).
    isEvalSupported: false,
    cMapUrl: '/vendor/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/vendor/standard_fonts/',
  })
  let doc: PDFDocumentProxy
  try {
    doc = await task.promise
  } catch (error) {
    if ((error as Error)?.name === 'PasswordException') throw new LockedPdfError(file.name)
    throw new UnreadablePdfError(file.name)
  }
  // Some PDFs open without a password but are still encrypted, and cannot be edited.
  if (await doc.getPermissions()) {
    void task.destroy()
    throw new LockedPdfError(file.name, true)
  }
  return doc
}

/** Free a PDF that is no longer on screen. Opening it again later still works. */
export function closePdf(file: File) {
  const opening = documents.get(file)
  documents.delete(file)
  opening?.then((doc) => doc.loadingTask.destroy()).catch(() => {})
}

/** Draw one page so that it fits inside a box, in real pixels. `bare` leaves out the boxes of a form, for a screen that shows its own. */
export async function drawPage(file: File, pageNumber: number, maxWidth: number, maxHeight: number, bare = false): Promise<AnyCanvas> {
  const doc = await openPdf(file)
  const page = await doc.getPage(pageNumber)
  const natural = page.getViewport({ scale: 1 })
  const scale = Math.min(maxWidth / natural.width, maxHeight / natural.height)
  const viewport = page.getViewport({ scale })
  const canvas = makeCanvas(viewport.width, viewport.height)
  const ctx = context2d(canvas)
  await page.render({ canvasContext: ctx as CanvasRenderingContext2D, viewport, ...(bare && { annotationMode: (await loadEngine()).pdfjs.AnnotationMode.ENABLE_FORMS }) }).promise
  page.cleanup()
  return canvas
}
