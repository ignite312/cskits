import { LineCapStyle, PDFArray, PDFDict, PDFDocument, PDFName, PDFStream, PDFWidgetAnnotation, componentsToColor, type PDFImage, type PDFPage } from 'pdf-lib'
import { bytesToBlob } from '@/lib/files'
import { embedPicture, loadForEditing, type Progress } from './build'
import { OFF, type Answers, type Box } from './fields'
import { SHAPES, SHAPE_LINE, type Item } from './items'
import { LINE, PAD, fitText, letterBase, lettersOf } from './letters'
import { markMaker, toRgb, type Words } from './mark'
import { asSeen, chain, drawNote, within, type Matrix } from './place'
import { isSigned } from './signed'

const N = (text: string) => PDFName.of(text)

/**
 * Writes the answers and everything else into the page itself, so it looks the same in every reader.
 * `answers` holds only the boxes that were changed. The others stay as they are, and can still be filled in.
 */
export async function fillPdf(file: File, boxes: Box[], answers: Answers, items: Item[], onProgress?: Progress): Promise<{ blob: Blob; signed: boolean }> {
  const doc = await loadForEditing(file)
  const signed = isSigned(doc)
  const words = markMaker(doc)
  const pages = doc.getPages()

  const changed = new Set(Object.keys(answers))
  if (changed.size) {
    settleFields(doc, answers)
    for (const box of boxes) {
      const text = answers[box.name]
      if (!text || !changed.has(box.name) || (box.kind !== 'text' && box.kind !== 'list')) continue
      await writeInBox(pages[box.page - 1], box, box.kind === 'list' ? (box.options.find((o) => o.value === text)?.label ?? text) : text, words)
    }
  }

  const pictures = new Map<File, Promise<{ image: PDFImage }>>()
  for (const [i, item] of items.entries()) {
    const page = pages[item.page - 1]
    const { height, toPage } = asSeen(page)
    if (item.kind === 'text') {
      for (const [n, line] of item.text.split('\n').entries()) {
        if (!line.trim()) continue
        const mark = await words(line, item.size, { colour: item.colour })
        const base = item.y + item.size * (n * LINE + letterBase(mark.family))
        within(page, chain([1, 0, 0, 1, item.x - mark.inset, height - base - mark.base], toPage), () => mark.draw(page, 1))
      }
    } else if (item.kind === 'picture') {
      if (!pictures.has(item.picture)) pictures.set(item.picture, embedPicture(doc, item.picture))
      const { image } = await pictures.get(item.picture)!
      const at: Matrix = [1, 0, 0, 1, item.x, height - item.y - item.height]
      within(page, chain(at, toPage), () => page.drawImage(image, { x: 0, y: 0, width: item.width, height: item.height }))
    } else {
      within(page, chain([1, 0, 0, 1, item.x, height - item.y], toPage), () => drawShape(page, item.kind, item.size, item.colour))
    }
    onProgress?.(i + 1, items.length)
  }
  // The boxes that were left alone keep the look they came with.
  return { blob: bytesToBlob(await doc.save({ updateFieldAppearances: false }), 'application/pdf'), signed }
}

function drawShape(page: PDFPage, kind: 'tick' | 'cross', size: number, colour: string) {
  page.drawSvgPath(SHAPES[kind], { x: 0, y: 0, scale: size / 24, borderColor: toRgb(colour), borderWidth: SHAPE_LINE, borderLineCap: LineCapStyle.Round })
}

/* ---------- Form boxes ---------- */

async function writeInBox(page: PDFPage, box: Box, text: string, words: Words) {
  const ink = { colour: box.colour }
  const { size, lines } = fitText(text, box)
  const { height, toPage } = asSeen(page)
  const put = async (part: string, size: number, x: (width: number) => number, base: number) => {
    if (!part.trim()) return
    const mark = await words(part, size, ink)
    within(page, chain([1, 0, 0, 1, x(mark.width - mark.inset * 2) - mark.inset, height - base - mark.base], toPage), () => mark.draw(page, 1))
  }
  const shift = { left: () => box.left + PAD, center: (width: number) => box.left + (box.width - width) / 2, right: (width: number) => box.left + box.width - PAD - width }[box.align]
  // One line sits in the middle of its box, many start at the top.
  const first = box.lines ? box.top + PAD + size * 0.95 : box.top + box.height / 2 + size * 0.36
  if (box.cells) {
    const cell = box.width / box.most
    const letters = lettersOf(lines[0]).slice(0, box.most)
    const skip = box.align === 'right' ? box.most - letters.length : box.align === 'center' ? Math.floor((box.most - letters.length) / 2) : 0
    for (const [i, letter] of letters.entries()) await put(letter, size, (width) => box.left + cell * (skip + i) + (cell - width) / 2, first)
    return
  }
  for (const [n, line] of lines.entries()) await put(line, size, shift, first + n * size * LINE)
}

/** Draws the frames and ticks of every box with a new answer into the page, and takes those boxes out of the form. */
function settleFields(doc: PDFDocument, answers: Answers) {
  const form = doc.getForm()
  const gone = new Set<PDFDict>()
  const unseen = new Set<PDFDict>()
  for (const field of form.getFields()) {
    const answer = answers[field.getName()]
    if (answer === undefined) continue
    for (const widget of field.acroField.getWidgets()) {
      gone.add(widget.dict)
      const on = widget.getOnValue()
      if (!on) continue
      const ticked = on.decodeText() === answer
      widget.dict.set(N('AS'), ticked ? on : N(OFF))
      if (ticked && !hasLook(widget.dict, on)) unseen.add(widget.dict)
    }
    form.acroForm.removeField(field.acroField)
  }
  for (const page of doc.getPages()) {
    const annots = page.node.Annots()
    if (!annots) continue
    for (let i = annots.size() - 1; i >= 0; i--) {
      const annot = annots.lookup(i)
      if (!(annot instanceof PDFDict) || !gone.has(annot)) continue
      if (annot.get(N('AS'))) drawNote(doc, page, annot)
      else drawFrame(page, PDFWidgetAnnotation.fromDict(annot))
      if (unseen.has(annot)) tickBox(page, annot)
      annots.remove(i)
    }
  }
}

function hasLook(widget: PDFDict, state: PDFName) {
  const looks = widget.lookup(N('AP'))
  const normal = looks instanceof PDFDict ? looks.lookup(N('N')) : null
  return normal instanceof PDFStream || (normal instanceof PDFDict && normal.has(state))
}

/** The paper and the edge of a box. Its words are written over them, in letters that hold Bangla too. */
function drawFrame(page: PDFPage, widget: PDFWidgetAnnotation) {
  const looks = widget.getAppearanceCharacteristics()
  const color = componentsToColor(looks?.getBackgroundColor())
  const borderColor = componentsToColor(looks?.getBorderColor())
  const line = borderColor ? (widget.getBorderStyle()?.getWidth() ?? 1) : 0
  if (!color && !line) return
  const { x, y, width, height } = widget.getRectangle()
  page.drawRectangle({ x: x + line / 2, y: y + line / 2, width: width - line, height: height - line, color, borderColor: line ? borderColor : undefined, borderWidth: line })
}

/** For a form that never says what its ticks look like. */
function tickBox(page: PDFPage, widget: PDFDict) {
  const rect = widget.lookup(N('Rect'))
  if (!(rect instanceof PDFArray)) return
  const { x, y, width, height } = rect.asRectangle()
  const size = Math.min(width, height)
  within(page, [1, 0, 0, 1, x + (width - size) / 2, y + (height + size) / 2], () => drawShape(page, 'tick', size, '#000000'))
}
