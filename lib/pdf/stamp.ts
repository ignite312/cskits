import { Told } from '@/lib/errors'
import { PDFDocument } from 'pdf-lib'
import { bytesToBlob } from '@/lib/files'
import { embedPicture, loadForEditing, pictureMatrix, type Progress } from './build'
import { toBanglaDigits } from '@/lib/digits'
import { markMaker, type Mark } from './mark'
import { asSeen, chain, within, type Matrix } from './place'

export type Spot = 'top-left' | 'top' | 'top-right' | 'bottom-left' | 'bottom' | 'bottom-right'
export type NumberStyle = 'plain' | 'of' | 'word' | 'dashes'

export type Numbers = {
  spot: Spot
  style: NumberStyle
  digits: 'en' | 'bn'
  /** In points. */
  size: number
  /** The first page that gets a number, counted from 1. */
  from: number
  /** The number on that page. */
  start: number
}

export type Watermark = {
  what: { text: string; colour: string } | { picture: File }
  layout: 'across' | 'straight' | 'tiled'
  /** 0 to 1: how much of the page it covers. */
  size: number
  /** 0 to 1. */
  opacity: number
}

export type Stamp = { numbers: Numbers | null; watermark: Watermark | null }

/** Set when `file` holds only some pages of a longer document, as the preview does. */
export type Place = { first: number; total: number }

const EDGE = 28

/** What is printed on a page, or null when that page gets no number. */
export function numberText(n: Numbers, page: number, total: number): string | null {
  if (page < n.from) return null
  const here = String(n.start + page - n.from)
  const last = String(n.start + total - n.from)
  const word = n.digits === 'bn' ? 'পৃষ্ঠা' : 'Page'
  const text = { plain: here, of: `${here} / ${last}`, word: `${word} ${here}`, dashes: `- ${here} -` }[n.style]
  return n.digits === 'bn' ? toBanglaDigits(text) : text
}

/** Put page numbers, a watermark or both on every page. Nothing already on the page is changed. */
export async function stampPdf(file: File, { numbers, watermark }: Stamp, place?: Place, onProgress?: Progress): Promise<Blob> {
  if (!numbers && !watermark) throw new Told('stampNothing')
  const doc = await loadForEditing(file)
  const pages = doc.getPages()
  const first = place?.first ?? 1
  const total = place?.total ?? pages.length
  const words = markMaker(doc)
  const sign = watermark && (await watermarkMark(doc, watermark, words))

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    const { width, height, toPage } = asSeen(page)
    if (watermark && sign) {
      for (const at of watermarkPlaces(watermark, sign, width, height)) within(page, chain(at, toPage), () => sign.draw(page, watermark.opacity))
    }
    const text = numbers && numberText(numbers, first + i, total)
    if (numbers && text) {
      const mark = await words(text, numbers.size, { colour: '#1a1a1a' })
      within(page, chain(numberPlace(numbers.spot, mark, width, height), toPage), () => mark.draw(page, 1))
    }
    onProgress?.(i + 1, pages.length)
  }
  return bytesToBlob(await doc.save({ updateFieldAppearances: false }), 'application/pdf')
}

function numberPlace(spot: Spot, mark: Mark, width: number, height: number): Matrix {
  const edge = Math.min(EDGE, width * 0.06, height * 0.06)
  const x = spot.endsWith('left') ? edge : spot.endsWith('right') ? width - edge - mark.width : (width - mark.width) / 2
  const y = spot.startsWith('top') ? height - edge - mark.height : edge
  return [1, 0, 0, 1, x, y]
}

async function watermarkMark(doc: PDFDocument, { what }: Watermark, words: ReturnType<typeof markMaker>): Promise<Mark> {
  if ('text' in what) {
    const text = what.text.replace(/\s+/g, ' ').trim()
    if (!text) throw new Told('watermarkWords')
    return words(text, 100, { colour: what.colour, bold: true })
  }
  const { image, orientation } = await embedPicture(doc, what.picture)
  const [width, height] = orientation >= 5 ? [image.height, image.width] : [image.width, image.height]
  const upright = pictureMatrix(orientation, 0, 0, width, height)
  return { width, height, draw: (page, opacity) => within(page, upright, () => page.drawImage(image, { x: 0, y: 0, width: 1, height: 1, opacity })) }
}

/** Where each copy goes, as a matrix from the mark's own box to the page as it is seen. */
export function watermarkPlaces({ layout, size }: Pick<Watermark, 'layout' | 'size'>, mark: { width: number; height: number }, width: number, height: number): Matrix[] {
  const angle = layout === 'straight' ? 0 : layout === 'across' ? Math.atan2(height, width) : Math.PI / 6
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  // The biggest the turned mark can be and still stay on the page.
  const most = Math.min(width / (mark.width * cos + mark.height * sin), height / (mark.width * sin + mark.height * cos))
  const scale = most * (layout === 'tiled' ? 0.12 + size * 0.38 : 0.2 + size * 0.75)
  const centred = (x: number, y: number): Matrix =>
    chain([scale, 0, 0, scale, (-mark.width * scale) / 2, (-mark.height * scale) / 2], [cos, sin, -sin, cos, x, y])
  if (layout !== 'tiled') return [centred(width / 2, height / 2)]

  const across = (mark.width * cos + mark.height * sin) * scale * 1.35
  const down = (mark.width * sin + mark.height * cos) * scale * 1.5
  const columns = Math.ceil(width / across) + 1
  const rows = Math.ceil(height / down) + 1
  const places: Matrix[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      places.push(centred(width / 2 + (column - (columns - 1) / 2 + (row % 2 ? 0.25 : -0.25)) * across, height / 2 + (row - (rows - 1) / 2) * down))
    }
  }
  return places
}
