import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { vi } from 'vitest'
import { fileFrom, scene } from './helpers'

/** Fills in what jsdom lacks, so whole screens can open and save real files. */
export async function prepareBrowser() {
  // jsdom's own files can't be read back, so use Node's.
  Object.assign(globalThis, await import('node:buffer').then(({ Blob, File }) => ({ Blob, File })))
  // pdf.js runs its worker code in this thread when it finds it here.
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)

  // Give jsdom's canvas elements real pixels.
  type Real = OffscreenCanvas & { inner: unknown }
  const real = new WeakMap<HTMLCanvasElement, Real>()
  const of = (element: HTMLCanvasElement) => {
    let canvas = real.get(element)
    if (!canvas || canvas.width !== Math.max(1, element.width) || canvas.height !== Math.max(1, element.height)) {
      canvas = new OffscreenCanvas(element.width, element.height) as Real
      real.set(element, canvas)
    }
    return canvas
  }
  Object.defineProperty(HTMLCanvasElement.prototype, 'inner', { get(this: HTMLCanvasElement) { return of(this).inner } })
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return of(this).getContext('2d') } as never
  HTMLCanvasElement.prototype.toBlob = function (done, type, quality) { void of(this).convertToBlob({ type, quality }).then(done) }
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  let n = 0
  URL.createObjectURL = () => `blob:test/${++n}`
  URL.revokeObjectURL = () => {}
  const { readFileSync } = await import('node:fs')
  globalThis.fetch = vi.fn(async (url) => new Response(readFileSync(String(url).startsWith('/fonts/') ? `public${url}` : 'public/models/person.bin')))
}

export async function pdf(pages: number, name: string, width = 300) {
  const doc = await PDFDocument.create()
  for (let i = 1; i <= pages; i++) doc.addPage([width + i, 400])
  return new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' })
}
/** A file from tests/files. */
/** Stands in for tesseract.js: tells these pages in turn, then the last one again. Words with a ? are ones it is not sure of. */
export function fakeReader() {
  const pages: string[] = []
  const word = (text: string) => ({ text: text.replace('?', ''), confidence: text.includes('?') ? 40 : 95 })
  return {
    pages,
    createWorker: async () => ({
      terminate: async () => {},
      recognize: async () => {
        const text = pages.length > 1 ? pages.shift()! : pages[0]
        const lines = text.split('\n').map((line) => ({ words: line.split(' ').map(word) }))
        return { data: { text: text.replaceAll('?', ''), confidence: text.startsWith('~') ? 40 : 92, blocks: [{ paragraphs: [{ lines }] }] } }
      },
    }),
  }
}

export const sample = async (name: string) => new File([(await import('node:fs')).readFileSync(`tests/files/${name}`) as BlobPart], name, { type: 'application/pdf' })
export const photo = (w = 400, h = 300, name = 'me.jpg') => fileFrom(scene(w, h), name, 'image/jpeg')
export const choose = (label: string, files: File | File[]) => userEvent.upload(screen.getByLabelText(label, { selector: 'input' }), files)
