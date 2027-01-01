import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, rgb } from 'pdf-lib'
import { deflate } from 'pako'
import { beforeAll, describe, expect, it } from 'vitest'
import { context2d } from '@/lib/canvas'
import { encodePicture } from '@/lib/image/reencode'
import { buildPdf, splitPages } from '@/lib/pdf/build'
import { compressPdf } from '@/lib/pdf/compress'
import { makeSheet, planSheet } from '@/lib/pdf/sheet'
import { bytesOf, fileFrom, pixelsOf, scene } from './helpers'

const N = (s: string) => PDFName.of(s)
const pdfFile = (bytes: Uint8Array, name = 'a.pdf') => new File([bytes as BlobPart], name, { type: 'application/pdf' })

async function book(pages: number, linkFrom = 1, linkTo = pages): Promise<File> {
  const doc = await PDFDocument.create()
  doc.setTitle('Old book')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([300 + i, 400])
    page.drawText(`Page ${i}`, { x: 40, y: 200, font, size: 30 })
    page.node.set(N('Extra'), doc.context.register(doc.context.stream(new Uint8Array(20_000).map((_, n) => (n * i * 31) ^ (n >> 3)))))
  }
  const target = doc.getPage(linkTo - 1).ref
  const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 90, 30], Dest: [target, 'XYZ', 0, 400, null] })
  doc.getPage(linkFrom - 1).node.addAnnot(doc.context.register(link))
  return pdfFile(await doc.save({ useObjectStreams: false }))
}

const load = async (blob: Blob) => PDFDocument.load(await blob.arrayBuffer())
const widths = (doc: PDFDocument) => doc.getPages().map((p) => p.getWidth())
function links(doc: PDFDocument, page: number): PDFDict[] {
  const annots = doc.getPage(page).node.Annots()
  return annots ? annots.asArray().map((_, i) => annots.lookup(i, PDFDict)) : []
}

describe('building PDFs', () => {
  it('takes pages in any order, repeats and turns them', async () => {
    const file = await book(5)
    const doc = await load(
      await buildPdf([
        { kind: 'pdf', file, page: 3 },
        { kind: 'pdf', file, page: 1, turn: 90 },
        { kind: 'pdf', file, page: 3, turn: -90 },
      ])
    )
    expect(widths(doc)).toEqual([303, 301, 303])
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 270])
    expect(doc.getTitle()).toBe('Old book')
  })

  it('does not drag other pages in through links, and keeps links that still work', async () => {
    const file = await book(12)
    const one = await buildPdf([{ kind: 'pdf', file, page: 1 }])
    expect(one.size).toBeLessThan(file.size / 6)
    expect(links(await load(one), 0)).toHaveLength(0)

    const both = await load(await buildPdf([{ kind: 'pdf', file, page: 12 }, { kind: 'pdf', file, page: 1 }]))
    const [link] = links(both, 1)
    expect(link.lookup(N('Dest'), PDFArray).get(0)).toBe(both.getPage(0).ref)
  })

  it('mixes files and pictures, and leaves JPG data untouched', async () => {
    const photo = await fileFrom(scene(400, 200), 'p.jpg', 'image/jpeg')
    const clear = scene(100, 300)
    context2d(clear).clearRect(0, 0, 50, 50)
    const png = await fileFrom(clear, 'q.png', 'image/png')
    const webp = await fileFrom(scene(120, 120), 'r.webp', 'image/webp')
    const a = await book(2)
    const b = await book(2)
    const blob = await buildPdf(
      [{ kind: 'image', file: photo }, { kind: 'pdf', file: a, page: 2 }, { kind: 'image', file: png }, { kind: 'pdf', file: b, page: 1 }, { kind: 'image', file: webp }],
      'a4-margin'
    )
    const doc = await load(blob)
    expect(widths(doc).map(Math.round)).toEqual([842, 302, 595, 301, 595])
    const jpeg = await bytesOf(photo)
    const stored = doc.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFRawStream && Buffer.from(o.contents).equals(Buffer.from(jpeg)))
    expect(stored).toBe(true)
    const fitted = await load(await buildPdf([{ kind: 'image', file: photo }], 'picture'))
    const { width, height } = fitted.getPage(0).getSize()
    expect(width / height).toBeCloseTo(2, 3)
  })

  it('splits into one file per page', async () => {
    const parts = await splitPages(await book(11), [2, 11])
    expect(parts.map((p) => p.name)).toEqual(['a-page-02.pdf', 'a-page-11.pdf'])
    expect(widths(await load(parts[1].blob))).toEqual([311])
  })

  it('explains protected and broken files', async () => {
    const junk = pdfFile(new TextEncoder().encode('hello'), 'notes.pdf')
    await expect(buildPdf([{ kind: 'pdf', file: junk, page: 1 }])).rejects.toThrow(/notes\.pdf could not be opened/)
  })
})

describe('shrinking PDFs', () => {
  let scan: Uint8Array
  beforeAll(async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (let i = 0; i < 2; i++) {
      const image = await doc.embedJpg(await bytesOf(await fileFrom(scene(2400, 3200, 30 + i), 's.jpg', 'image/jpeg', 0.97)))
      const page = doc.addPage([595, 842])
      page.drawImage(image, { x: 0, y: 0, width: 595, height: 842 })
      page.drawText('Searchable words', { x: 50, y: 50, font, size: 20, color: rgb(0, 0, 0) })
    }
    // A raw picture, a grey one, a repeated logo and something nothing uses.
    const raw = new Uint8Array(300 * 300 * 3).map((_, i) => (i % 900) / 4)
    const logo = new Uint8Array(20_000).map((_, i) => (i * 7919) & 255)
    const page = doc.addPage([595, 842])
    const add = (key: string, data: Uint8Array, dict: Record<string, unknown>) =>
      page.node.setXObject(N(key), doc.context.register(doc.context.stream(data, { Type: 'XObject', Subtype: 'Image', BitsPerComponent: 8, ...dict } as never)))
    add('Raw', raw, { Width: 300, Height: 300, ColorSpace: 'DeviceRGB' })
    add('Grey', deflate(raw.subarray(0, 90_000)), { Width: 300, Height: 300, ColorSpace: 'DeviceGray', Filter: 'FlateDecode' })
    for (const key of ['L1', 'L2']) add(key, logo, { Width: 100, Height: 200, ColorSpace: 'DeviceGray' })
    page.drawText(' ')
    doc.context.register(doc.context.stream(new Uint8Array(200_000).map((_, i) => (i * i) & 255)))
    scan = await doc.save({ useObjectStreams: false })
  })

  const images = (doc: PDFDocument) =>
    doc.context.enumerateIndirectObjects().flatMap(([, o]) => (o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Image') ? [o] : []))

  it('packs better without touching picture pixels', async () => {
    const before = images(await PDFDocument.load(scan))
    const result = await compressPdf(scan, 'exact', encodePicture)
    expect(result.bytes.length).toBeLessThan(scan.length - 150_000)
    expect(result.pictures).toBe(0)
    const doc = await PDFDocument.load(result.bytes)
    expect(doc.getPageCount()).toBe(3)
    const after = images(doc)
    expect(after).toHaveLength(before.length - 1)
    const jpegs = (list: PDFRawStream[]) => list.filter((o) => o.dict.lookup(N('Filter')) === N('DCTDecode'))
    const [x, y] = await Promise.all([jpegs(before)[0], jpegs(after)[0]].map((o) => pixelsOf(new Blob([o.contents as BlobPart]))))
    expect(Buffer.from(x.data).equals(Buffer.from(y.data))).toBe(true)
  })

  it('goes smaller at each level and keeps the text', async () => {
    const clear = await compressPdf(scan, 'clear', encodePicture)
    const small = await compressPdf(scan, 'small', encodePicture)
    expect(clear.pictures).toBeGreaterThanOrEqual(2)
    expect(clear.bytes.length).toBeLessThan(scan.length * 0.6)
    expect(small.bytes.length).toBeLessThan(clear.bytes.length * 0.6)
    const grey = images(await PDFDocument.load(small.bytes)).map((o) => [o.dict.lookup(N('Filter'))?.toString(), o.dict.lookup(N('ColorSpace'))?.toString()])
    for (const [filter, space] of grey) if (filter === '/DCTDecode') expect(space).toBe('/DeviceRGB')
  })

  it('meets a size limit, or says that it could not', async () => {
    const met = await compressPdf(scan, { target: 300_000 }, encodePicture)
    expect(met.reached).toBe(true)
    expect(met.bytes.length).toBeLessThanOrEqual(300_000)
    const missed = await compressPdf(scan, { target: 2_000 }, encodePicture)
    expect(missed.reached).toBe(false)
    expect(missed.bytes.length).toBeLessThan(scan.length)
  })

  it('gives the original back when nothing can be saved', async () => {
    const once = (await compressPdf(scan, 'exact', encodePicture)).bytes
    const twice = await compressPdf(once, 'exact', encodePicture)
    expect(twice.bytes.length).toBeLessThanOrEqual(once.length)
  })

  it('writes files for a second opinion', async () => {
    const dir = process.env.CSKITS_OUT
    if (!dir) return
    const { writeFileSync } = await import('node:fs')
    writeFileSync(`${dir}/scan.pdf`, scan)
    for (const level of ['exact', 'clear', 'small'] as const) writeFileSync(`${dir}/${level}.pdf`, (await compressPdf(scan, level, encodePicture)).bytes)
  })
})

describe('print sheet', () => {
  it('fills the paper without overlapping the edge', async () => {
    const [w, h] = [(35 / 25.4) * 72, (45 / 25.4) * 72]
    expect(planSheet('a4', w, h).count).toBeGreaterThanOrEqual(25)
    expect(planSheet('4x6', w, h).count).toBeGreaterThanOrEqual(6)
    const jpeg = await bytesOf(await fileFrom(scene(413, 531), 'p.jpg', 'image/jpeg'))
    const sheet = await makeSheet(jpeg, 'a4', w, h)
    expect((await load(sheet.blob)).getPageCount()).toBe(1)
    await expect(makeSheet(jpeg, '4x6', 900, 900)).rejects.toThrow(/bigger than/)
  })
})
