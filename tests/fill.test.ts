import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFName, degrees } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'
import { context2d, makeCanvas } from '@/lib/canvas'
import { OFF, readForm, type Answers } from '@/lib/pdf/fields'
import { fillPdf } from '@/lib/pdf/fill'
import type { Item } from '@/lib/pdf/items'
import { fitText, lettersOf, textWidth } from '@/lib/pdf/letters'
import { bytesOf, fileFrom } from './helpers'
import { asFile, picturesOn, wordsOn } from './pages'

let form: File
beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)
  form = asFile(await readFile(new URL('files/form.pdf', import.meta.url)), 'form.pdf')
})

/** Files to look at, when asked for. */
async function keep(name: string, blob: Blob) {
  const out = process.env.KITS_LOOK
  if (!out) return
  mkdirSync(out, { recursive: true })
  writeFileSync(`${out}/${name}.pdf`, await bytesOf(blob))
}

async function signature() {
  const canvas = makeCanvas(300, 120)
  const ctx = context2d(canvas)
  ctx.strokeStyle = '#1a2b8c'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(10, 90)
  ctx.bezierCurveTo(80, -40, 120, 160, 180, 40)
  ctx.lineTo(290, 60)
  ctx.stroke()
  return fileFrom(canvas, 'signature.png', 'image/png')
}

const names = async (blob: Blob) => (await PDFDocument.load(await bytesOf(blob))).getForm().getFields().map((f) => f.getName()).sort()
const fill = async (answers: Answers, items: Item[] = []) => (await fillPdf(form, (await readForm(form)).boxes, answers, items)).blob

describe('reading a form', () => {
  it('finds every box, where it is and what it takes', async () => {
    const { boxes, answers, sizes } = await readForm(form)
    expect(sizes).toHaveLength(1)
    expect(boxes.map((b) => [b.name, b.kind]).filter(([, kind]) => kind !== 'pick')).toEqual([
      ['name', 'text'],
      ['sid', 'text'],
      ['dept', 'list'],
      ['help', 'tick'],
      ['about', 'text'],
    ])
    expect(boxes.filter((b) => b.name === 'year').map((b) => b.on)).toEqual(['1', '2', '3', '4'])
    const at = (name: string) => boxes.find((b) => b.name === name)!
    expect(at('name')).toMatchObject({ label: 'Full name', page: 1, left: 200, width: 320, height: 24, size: 12, lines: false })
    expect(at('name').top).toBeCloseTo(118, 0)
    expect(at('sid')).toMatchObject({ cells: true, most: 10 })
    expect(at('about').lines).toBe(true)
    expect(at('dept').options.map((o) => o.label)).toEqual(['CSE', 'EEE', 'Civil', 'Physics'])
    expect(answers).toMatchObject({ name: '', dept: 'CSE', help: OFF, year: OFF })
  })

  it('finds nothing in a flat file', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([300, 400])
    expect(await readForm(asFile(await doc.save()))).toEqual({ sizes: [{ width: 300, height: 400 }], boxes: [], answers: {} })
  })
})

describe('filling the boxes', () => {
  it('writes the answers into the page, and leaves the other boxes as they were', async () => {
    const help = (await readForm(form)).boxes.find((b) => b.name === 'help')!.on
    const blob = await fill({ name: 'Nusrat Jahan', sid: '20231045', help, year: '3' })
    await keep('fill-form', blob)
    expect(await names(blob)).toEqual(['about', 'dept'])
    const { found } = await wordsOn(blob)
    const name = found.find((f) => f.text === 'Nusrat Jahan')!
    expect(name.x * 595).toBeCloseTo(202, 0)
    expect(name.y * 842).toBeGreaterThan(128)
    expect(name.y * 842).toBeLessThan(138)
    // One letter in each of the ten cells.
    const cells = found.filter((f) => /^\d$/.test(f.text) && f.y * 842 > 160 && f.y * 842 < 182)
    expect(cells.map((c) => c.text).join('')).toBe('20231045')
    cells.forEach((cell, i) => expect(Math.floor((cell.x * 595 - 200) / 20)).toBe(i))
  })

  it('can change an answer that was already there', async () => {
    const blob = await fill({ dept: 'Physics' })
    const { found } = await wordsOn(blob)
    expect(found.some((f) => f.text === 'Physics')).toBe(true)
    expect(found.some((f) => f.text === 'CSE')).toBe(false)
  })

  it('writes Bangla as a picture in the right box', async () => {
    const blob = await fill({ name: 'নুসরাত জাহান' })
    const [mark] = await picturesOn(blob)
    expect(mark.left * 595).toBeGreaterThan(199)
    expect(mark.left * 595).toBeLessThan(203)
    expect(mark.top * 842).toBeGreaterThan(115)
    expect(mark.bottom * 842).toBeLessThan(145)
  })

  it('breaks long answers into lines that fit', async () => {
    const text = 'I like graphs and number theory, and I have helped with two contests. '.repeat(6).trim()
    const blob = await fill({ about: text })
    await keep('fill-long', blob)
    const lines = (await wordsOn(blob)).found.filter((f) => f.y * 842 > 318 && f.y * 842 < 422 && f.x * 595 >= 200)
    expect(lines.length).toBeGreaterThan(3)
    expect(lines.map((l) => l.text).join(' ')).toBe(text)
  })

  const box = { width: 104, height: 20, size: 12, lines: false, cells: false }
  it('makes letters smaller only when the answer is too long', () => {
    expect(fitText('Rahim', box).size).toBe(12)
    const long = fitText('Rahim Uddin Ahmed Chowdhury', box)
    expect(long.size).toBeLessThan(12)
    expect(textWidth('Rahim Uddin Ahmed Chowdhury', long.size)).toBeLessThanOrEqual(100.5)
  })

  it('keeps a Bangla letter and its sign together', () => {
    expect(lettersOf('কি2')).toEqual(['কি', '2'])
  })
})

describe('putting things on a page', () => {
  /** A page that is turned and cropped, so what a reader sees is not where the file says it is. */
  async function page(turn: number, crop: boolean) {
    const doc = await PDFDocument.create()
    const sheet = doc.addPage([400, 600])
    if (crop) sheet.setCropBox(50, 80, 300, 400)
    sheet.setRotation(degrees(turn))
    return asFile(await doc.save())
  }

  it.each([
    [0, false],
    [90, false],
    [180, true],
    [270, true],
  ])('puts text and a signature where they were dropped, turned by %i and cropped: %s', async (turn, crop) => {
    const picture = await signature()
    const { blob } = await fillPdf(await page(turn, crop), [], {}, [
      { id: 1, page: 1, x: 60, y: 90, kind: 'text', text: 'Dhaka\n1 January', size: 20, colour: '#111111' },
      { id: 2, page: 1, x: 120, y: 200, kind: 'picture', picture, width: 100, height: 40 },
      { id: 3, page: 1, x: 30, y: 30, kind: 'tick', size: 24, colour: '#1f5fa8' },
      { id: 4, page: 1, x: 60, y: 30, kind: 'cross', size: 24, colour: '#1f5fa8' },
    ])
    await keep(`fill-items-${turn}`, blob)
    const { found, width, height } = await wordsOn(blob)
    expect(found.map((f) => f.text)).toEqual(['Dhaka', '1 January'])
    expect(found[0].x * width).toBeCloseTo(60, 0)
    expect(found[0].y * height).toBeGreaterThan(90 + 15)
    expect(found[0].y * height).toBeLessThan(90 + 23)
    expect((found[1].y - found[0].y) * height).toBeCloseTo(25, 1)
    const [mark] = await picturesOn(blob)
    expect(mark.left * width).toBeCloseTo(120, 1)
    expect(mark.top * height).toBeCloseTo(200, 1)
    expect(mark.right * width).toBeCloseTo(220, 1)
    expect(mark.bottom * height).toBeCloseTo(240, 1)
  })

  it('leaves the form alone when only something was added', async () => {
    const blob = await fill({}, [{ id: 1, page: 1, x: 70, y: 490, kind: 'picture', picture: await signature(), width: 120, height: 48 }])
    expect(await names(blob)).toEqual(['about', 'dept', 'help', 'name', 'sid', 'year'])
  })

  it('stores a picture used twice only once', async () => {
    const picture = await signature()
    const item = { page: 1, x: 70, kind: 'picture', picture, width: 120, height: 48 } as const
    const blob = await fill({}, [{ ...item, id: 1, y: 490 }, { ...item, id: 2, y: 600 }])
    const doc = await PDFDocument.load(await bytesOf(blob))
    const pictures = doc.context.enumerateIndirectObjects().filter(([, o]) => (o as { dict?: { get(n: PDFName): unknown } }).dict?.get(PDFName.of('Subtype')) === PDFName.of('Image'))
    expect(pictures.length).toBeLessThanOrEqual(2)
  })
})
