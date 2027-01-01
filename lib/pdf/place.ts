import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
} from 'pdf-lib'

/** [a b c d e f], the way PDF writes it. */
export type Matrix = [number, number, number, number, number, number]

const N = (text: string) => PDFName.of(text)

/** Do `first`, then `second`. */
export function chain(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first
  const [A, B, C, D, E, F] = second
  return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F]
}

export function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

/**
 * The page the way a reader sees it: cropped and turned. `toPage` takes a point measured from the
 * bottom left corner the reader sees to where the file itself keeps that point.
 */
export function asSeen(page: PDFPage): { width: number; height: number; toPage: Matrix } {
  const { x, y, width, height } = visibleBox(page)
  switch (((page.getRotation().angle % 360) + 360) % 360) {
    case 90:
      return { width: height, height: width, toPage: [0, 1, -1, 0, x + width, y] }
    case 180:
      return { width, height, toPage: [-1, 0, 0, -1, x + width, y + height] }
    case 270:
      return { width: height, height: width, toPage: [0, -1, 1, 0, x, y + height] }
    default:
      return { width, height, toPage: [1, 0, 0, 1, x, y] }
  }
}

/** The crop box, kept inside the paper, as readers do. */
export function visibleBox(page: PDFPage) {
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  const x = Math.max(media.x, crop.x)
  const y = Math.max(media.y, crop.y)
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : media
}

/** Everything `draw` puts on the page goes through this matrix. */
export function within(page: PDFPage, matrix: Matrix, draw: () => void) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix))
  draw()
  page.pushOperators(popGraphicsState())
}

const numbers = (value: unknown, count: number): number[] | null => {
  if (!(value instanceof PDFArray) || value.size() !== count) return null
  const list = value.asArray().map((_, i) => value.lookup(i))
  return list.every((v) => v instanceof PDFNumber) ? list.map((v) => (v as PDFNumber).asNumber()) : null
}

const HIDDEN = 2
const NO_VIEW = 32

/**
 * Filled-in form boxes, stamps and notes sit on top of a page, not in it. Draw them into the page,
 * so they are still there after the page itself is placed on another sheet.
 */
export function drawNotesIntoPage(doc: PDFDocument, page: PDFPage) {
  const annots = page.node.Annots()
  if (!annots) return
  for (let i = 0; i < annots.size(); i++) {
    const annot = annots.lookup(i)
    if (annot instanceof PDFDict) drawNote(doc, page, annot)
  }
  page.node.delete(N('Annots'))
}

export function drawNote(doc: PDFDocument, page: PDFPage, annot: PDFDict) {
  const flags = annot.lookup(N('F'))
  if (flags instanceof PDFNumber && flags.asNumber() & (HIDDEN | NO_VIEW)) return
  if (annot.lookup(N('Subtype')) === N('Popup')) return
  const looks = annot.lookup(N('AP'))
  if (!(looks instanceof PDFDict)) return
  let holder = looks
  let key = N('N')
  const normal = looks.lookup(key)
  if (normal instanceof PDFDict && !(normal instanceof PDFStream)) {
    // A tick box keeps one drawing for each of its states.
    const state = annot.lookup(N('AS'))
    if (!(state instanceof PDFName)) return
    holder = normal
    key = state
  }
  const form = holder.lookup(key)
  const rect = numbers(annot.lookup(N('Rect')), 4)
  if (!(form instanceof PDFStream) || !rect) return
  const box = numbers(form.dict.lookup(N('BBox')), 4)
  if (!box) return
  const own = (numbers(form.dict.lookup(N('Matrix')), 6) ?? [1, 0, 0, 1, 0, 0]) as Matrix

  // Where the drawing's own box lands, then the stretch that fits it to the note's place on the page.
  const corners = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[0], box[3]],
    [box[2], box[3]],
  ].map(([x, y]) => [own[0] * x + own[2] * y + own[4], own[1] * x + own[3] * y + own[5]])
  const xs = corners.map((c) => c[0])
  const ys = corners.map((c) => c[1])
  const [left, bottom, right, top] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  if (!(right > left) || !(top > bottom)) return
  const sx = Math.abs(rect[2] - rect[0]) / (right - left)
  const sy = Math.abs(rect[3] - rect[1]) / (top - bottom)
  const x = Math.min(rect[0], rect[2]) - left * sx
  const y = Math.min(rect[1], rect[3]) - bottom * sy

  const raw = holder.get(key)
  const ref = raw instanceof PDFRef ? raw : doc.context.register(form)
  if (!form.dict.has(N('Subtype'))) form.dict.set(N('Subtype'), N('Form'))
  const name = page.node.newXObject('Note', ref)
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, x, y), drawObject(name), popGraphicsState())
}
