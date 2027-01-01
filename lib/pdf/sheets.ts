import { PDFDocument, drawObject, rgb } from 'pdf-lib'
import { bytesToBlob } from '@/lib/files'
import { loadForEditing, type Progress } from './build'
import { asSeen, chain, drawNotesIntoPage, invert, visibleBox, within } from './place'

export type PerSheet = 2 | 4 | 6 | 9 | 16
export type PaperSize = 'a4' | 'a3' | 'letter'

export type SheetPlan = {
  perSheet: PerSheet
  paper: PaperSize
  /** across: 1 2 on the first row. down: 1 2 in the first column. */
  order: 'across' | 'down'
  lines: boolean
}

const PAPERS: Record<PaperSize, [number, number]> = { a4: [595.28, 841.89], a3: [841.89, 1190.55], letter: [612, 792] }
const GRIDS: Record<PerSheet, [number, number][]> = {
  2: [[1, 2], [2, 1]],
  4: [[2, 2]],
  6: [[2, 3], [3, 2]],
  9: [[3, 3]],
  16: [[4, 4]],
}
/** Most home printers cannot print closer to the edge than this. */
const EDGE = 17
const GAP = 9

type Shape = { width: number; height: number }

/** The way to turn the paper, and the rows and columns, that print the pages biggest. */
export function planGrid(perSheet: PerSheet, paper: PaperSize, page: Shape) {
  const [short, long] = PAPERS[paper]
  let best: { width: number; height: number; columns: number; rows: number; cellWidth: number; cellHeight: number; scale: number } | null = null
  for (const [width, height] of [[short, long], [long, short]]) {
    for (const [columns, rows] of GRIDS[perSheet]) {
      const cellWidth = (width - EDGE * 2 - GAP * (columns - 1)) / columns
      const cellHeight = (height - EDGE * 2 - GAP * (rows - 1)) / rows
      const scale = Math.min(cellWidth / page.width, cellHeight / page.height)
      if (!best || scale > best.scale + 1e-6) best = { width, height, columns, rows, cellWidth, cellHeight, scale }
    }
  }
  return best!
}

export const sheetCount = (pages: number, perSheet: number) => Math.ceil(pages / perSheet)

/** Print several pages on each sheet of paper. Text stays text, so it prints sharp however small. */
export async function sheetsPdf(file: File, { perSheet, paper, order, lines }: SheetPlan, onProgress?: Progress): Promise<Blob> {
  const from = await loadForEditing(file)
  const out = await PDFDocument.create({ updateMetadata: false })
  const pages = from.getPages()
  // A page with no content at all cannot be copied, so its place is left empty.
  const full = pages.filter((page) => {
    drawNotesIntoPage(from, page)
    return page.node.Contents()
  })
  const copies = await out.embedPages(
    full,
    full.map((page) => {
      const { x, y, width, height } = visibleBox(page)
      return { left: x, bottom: y, right: x + width, top: y + height }
    }),
    full.map(() => [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number])
  )
  const copyOf = new Map(full.map((page, i) => [page, copies[i]]))
  const grid = planGrid(perSheet, paper, usualShape(pages.map(asSeen)))

  for (let i = 0; i < pages.length; i++) {
    const at = i % perSheet
    const sheet = at === 0 ? out.addPage([grid.width, grid.height]) : out.getPage(out.getPageCount() - 1)
    const column = order === 'across' ? at % grid.columns : Math.floor(at / grid.rows)
    const row = order === 'across' ? Math.floor(at / grid.columns) : at % grid.rows
    const left = EDGE + column * (grid.cellWidth + GAP)
    const top = grid.height - EDGE - row * (grid.cellHeight + GAP)

    const seen = asSeen(pages[i])
    const scale = Math.min(grid.cellWidth / seen.width, grid.cellHeight / seen.height)
    const width = seen.width * scale
    const height = seen.height * scale
    const x = left + (grid.cellWidth - width) / 2
    const y = top - (grid.cellHeight + height) / 2
    const copy = copyOf.get(pages[i])
    if (copy) {
      const name = sheet.node.newXObject('Page', copy.ref)
      within(sheet, chain(invert(seen.toPage), [scale, 0, 0, scale, x, y]), () => sheet.pushOperators(drawObject(name)))
    }
    if (lines) sheet.drawRectangle({ x, y, width, height, borderWidth: 0.5, borderColor: rgb(0.55, 0.6, 0.6) })
    onProgress?.(i + 1, pages.length)
  }
  const title = from.getTitle()
  if (title) out.setTitle(title)
  return bytesToBlob(await out.save(), 'application/pdf')
}

/** The shape most pages have, so one odd cover does not decide for the rest. */
function usualShape(shapes: Shape[]): Shape {
  const counts = new Map<string, { shape: Shape; count: number }>()
  for (const shape of shapes) {
    const key = (shape.width / shape.height).toFixed(2)
    const entry = counts.get(key) ?? { shape, count: 0 }
    entry.count++
    counts.set(key, entry)
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0].shape
}
