import { mkdirSync, writeFileSync } from 'node:fs'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { closePdf, openPdf } from '@/lib/pdf/engine'
import { drawWords } from '@/lib/pdf/mark'
import { numberText, stampPdf, watermarkPlaces, type Numbers, type Watermark } from '@/lib/pdf/stamp'
import { planGrid, sheetCount, sheetsPdf } from '@/lib/pdf/sheets'
import { takePart } from '@/lib/pdf/part'
import { asSeen, chain, invert, type Matrix } from '@/lib/pdf/place'
import { context2d, makeCanvas } from '@/lib/canvas'
import { bytesOf, fileFrom } from './helpers'

beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)
})

const numbers: Numbers = { spot: 'bottom', style: 'plain', digits: 'en', size: 11, from: 1, start: 1 }
const asFile = (data: Blob | Uint8Array, name = 'a.pdf') => new File([data as BlobPart], name, { type: 'application/pdf' })

/** Each page says which one it is. `turn` and `crop` are the two things that move what a reader sees. */
async function book(pages: number, { turn = 0, crop = false, size = [400, 600] as [number, number] } = {}) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage(size)
    page.drawText(`Leaf ${i}`, { x: 150, y: 300, size: 24, font })
    if (crop) page.setCropBox(50, 80, 300, 400)
    if (turn) page.setRotation(degrees(turn))
  }
  return asFile(await doc.save())
}

/** The words on a page and where a reader sees them, in parts of the page's width and height from the top left. */
async function wordsOn(blob: Blob, page = 1) {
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
async function picturesOn(blob: Blob, page = 1) {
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

describe('placing things on a page', () => {
  it('undoes what it does', () => {
    const m: Matrix = [0, 2, -3, 0, 40, 7]
    expect(chain(m, invert(m)).map((n) => Math.round(n * 1e6) / 1e6 + 0)).toEqual([1, 0, 0, 1, 0, 0])
  })

  it('knows how wide a turned and cropped page looks', async () => {
    const doc = await PDFDocument.load(await bytesOf(await book(1, { turn: 90, crop: true })))
    const { width, height } = asSeen(doc.getPage(0))
    expect([width, height]).toEqual([400, 300])
  })
})

describe('page numbers', () => {
  it('words them in each style', () => {
    expect(numberText({ ...numbers, style: 'of' }, 3, 12)).toBe('3 / 12')
    expect(numberText({ ...numbers, style: 'word', digits: 'bn' }, 10, 12)).toBe('পৃষ্ঠা ১০')
    expect(numberText({ ...numbers, style: 'dashes' }, 3, 12)).toBe('- 3 -')
  })

  it('can leave a cover out and start from any number', () => {
    const n = { ...numbers, from: 2, start: 1, style: 'of' as const }
    expect(numberText(n, 1, 5)).toBeNull()
    expect(numberText(n, 2, 5)).toBe('1 / 4')
    expect(numberText(n, 5, 5)).toBe('4 / 4')
  })

  it.each([0, 90, 180, 270])('sit in the corner a reader sees when the page is cropped and turned by %i', async (turn) => {
    const blob = await stampPdf(await book(2, { turn, crop: true }), { numbers: { ...numbers, spot: 'bottom-right', style: 'word' }, watermark: null })
    const { found } = await wordsOn(blob, 2)
    const number = found.find((w) => w.text === 'Page 2')!
    expect(number.x).toBeGreaterThan(0.75)
    expect(number.x).toBeLessThan(1)
    expect(number.y).toBeGreaterThan(0.88)
    expect(number.y).toBeLessThan(1)
    expect(found.some((w) => w.text === 'Leaf 2')).toBe(true)
  })

  it('draw Bangla, and number a part the way the whole would be', async () => {
    const file = await book(9)
    const part = await takePart(file, [7])
    const blob = await stampPdf(part, { numbers: { ...numbers, spot: 'top-left', style: 'of' }, watermark: null }, { first: 7, total: 9 })
    expect((await wordsOn(blob)).found.map((w) => w.text)).toContain('7 / 9')
    const bangla = await stampPdf(part, { numbers: { ...numbers, spot: 'top-left', digits: 'bn', size: 14 }, watermark: null })
    const [number, ...more] = await picturesOn(bangla)
    expect(more).toEqual([])
    expect(number.left).toBeLessThan(0.1)
    expect(number.bottom).toBeLessThan(0.1)
    const canvas = await drawWords('৭', 60, { colour: '#000000' }, 'sans-serif')
    const { data } = context2d(canvas, true).getImageData(0, 0, canvas.width, canvas.height)
    expect(data.filter((v, i) => i % 4 === 3 && v > 200).length).toBeGreaterThan(50)
  })
})

describe('a watermark', () => {
  const mark: Watermark = { what: { text: 'DRAFT', colour: '#b3261e' }, layout: 'across', size: 1, opacity: 0.3 }

  it('never leaves the page, whatever its shape', () => {
    for (const [w, h] of [[400, 600], [600, 400], [300, 900]])
      for (const box of [{ width: 300, height: 100 }, { width: 100, height: 900 }])
        for (const layout of ['across', 'straight'] as const) {
          const [[a, b, c, d, e, f]] = watermarkPlaces({ layout, size: 1 }, box, w, h)
          for (const [x, y] of [[0, 0], [box.width, 0], [0, box.height], [box.width, box.height]]) {
            expect(a * x + c * y + e).toBeGreaterThan(0)
            expect(a * x + c * y + e).toBeLessThan(w)
            expect(b * x + d * y + f).toBeGreaterThan(0)
            expect(b * x + d * y + f).toBeLessThan(h)
          }
        }
  })

  it('goes on every page and leaves the words there', async () => {
    const blob = await stampPdf(await book(3), { numbers, watermark: mark })
    for (const page of [1, 3]) expect((await wordsOn(blob, page)).found.map((w) => w.text)).toEqual([`Leaf ${page}`, 'DRAFT', `${page}`])
  })

  it('can be a picture, stored once however often it is repeated', async () => {
    const canvas = makeCanvas(300, 200)
    const ctx = context2d(canvas)
    ctx.fillStyle = '#103050'
    ctx.fillRect(20, 20, 200, 120)
    const picture = await fileFrom(canvas, 'logo.png', 'image/png')
    const file = await book(4)
    const once = await stampPdf(file, { numbers: null, watermark: { ...mark, what: { picture }, layout: 'straight' } })
    const many = await stampPdf(file, { numbers: null, watermark: { ...mark, what: { picture }, layout: 'tiled' } })
    expect(many.size - once.size).toBeLessThan(6000)
    expect((await picturesOn(many, 4)).length).toBeGreaterThan(8)
    const [logo] = await picturesOn(once, 4)
    expect((logo.left + logo.right) / 2).toBeCloseTo(0.5)
    expect((logo.top + logo.bottom) / 2).toBeCloseTo(0.5)
    expect(((logo.right - logo.left) * 400) / ((logo.bottom - logo.top) * 600)).toBeCloseTo(300 / 200, 1)
  })
})

describe('several pages on one sheet', () => {
  it('turns the paper the way that prints biggest', () => {
    expect(planGrid(2, 'a4', { width: 595, height: 842 })).toMatchObject({ columns: 2, rows: 1, width: 841.89 })
    expect(planGrid(2, 'a4', { width: 960, height: 540 })).toMatchObject({ columns: 1, rows: 2, width: 595.28 })
    expect(planGrid(4, 'a4', { width: 595, height: 842 })).toMatchObject({ columns: 2, rows: 2, width: 595.28 })
    expect(sheetCount(9, 4)).toBe(3)
  })

  it.each([0, 90, 180, 270])('puts pages in reading order, upright, when they are turned by %i', async (turn) => {
    const blob = await sheetsPdf(await book(5, { turn, crop: true }), { perSheet: 4, paper: 'a4', order: 'across', lines: true })
    const { found, pages } = await wordsOn(blob)
    expect(pages).toBe(2)
    const at = (n: number) => found.find((w) => w.text === `Leaf ${n}`)!
    expect(at(1).x).toBeLessThan(at(2).x)
    expect(at(1).y).toBeLessThan(at(3).y)
    expect(at(3).x).toBeLessThan(at(4).x)
    expect((await wordsOn(blob, 2)).found.map((w) => w.text)).toEqual(['Leaf 5'])
  })

  it('can run down the columns', async () => {
    const { found } = await wordsOn(await sheetsPdf(await book(4), { perSheet: 4, paper: 'letter', order: 'down', lines: false }))
    const at = (n: number) => found.find((w) => w.text === `Leaf ${n}`)!
    expect(at(1).y).toBeLessThan(at(2).y)
    expect(at(1).x).toBeLessThan(at(3).x)
  })

  it('keeps what is typed in a form, and leaves room for an empty page', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([400, 600])
    const page = doc.addPage([400, 600])
    const field = doc.getForm().createTextField('name')
    field.setText('Rahima')
    field.addToPage(page, { x: 50, y: 400, width: 200, height: 30, borderColor: rgb(0, 0, 0) })
    const { found } = await wordsOn(await sheetsPdf(asFile(await doc.save()), { perSheet: 2, paper: 'a4', order: 'across', lines: true }))
    expect(found.map((w) => w.text)).toEqual(['Rahima'])
    expect(found[0].x).toBeGreaterThan(0.5)
  })
})

// A second opinion on real files, when the machine has one: KITS_LOOK=folder npx vitest run tests/marks.test.ts
describe.runIf(process.env.KITS_LOOK)('files to look at', () => {
  it('writes them', async () => {
    const out = process.env.KITS_LOOK!
    mkdirSync(out, { recursive: true })
    const file = await book(10, { size: [595, 842] })
    const turned = await book(3, { turn: 90, crop: true })
    const put = async (name: string, blob: Blob) => writeFileSync(`${out}/${name}.pdf`, await bytesOf(blob))
    await put('both', await stampPdf(file, { numbers: { ...numbers, style: 'of', size: 14 }, watermark: { what: { text: 'DRAFT', colour: '#b3261e' }, layout: 'across', size: 0.7, opacity: 0.2 } }))
    await put('tiled', await stampPdf(turned, { numbers: { ...numbers, spot: 'top-right' }, watermark: { what: { text: 'SAMPLE COPY', colour: '#1f5fa8' }, layout: 'tiled', size: 0.5, opacity: 0.2 } }))
    await put('nine', await sheetsPdf(file, { perSheet: 9, paper: 'a4', order: 'across', lines: true }))
    await put('two', await sheetsPdf(turned, { perSheet: 2, paper: 'a4', order: 'across', lines: true }))
  })
})
