import { mkdirSync, writeFileSync } from 'node:fs'
import { PDFDocument as Fork } from '@cantoo/pdf-lib'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist'
import { beforeAll, describe, expect, it } from 'vitest'
import { openPdf } from '@/lib/pdf/engine'
import { addPassword, passwordFits, removePassword } from '@/lib/pdf/password'

beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)
})

const asFile = (data: Blob | Uint8Array, name = 'a.pdf') => new File([data as BlobPart], name, { type: 'application/pdf' })

async function letter() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  doc.setTitle('Result sheet')
  doc.setAuthor('Rahima')
  for (let i = 1; i <= 3; i++) doc.addPage([400, 600]).drawText(`Leaf ${i}`, { x: 50, y: 300, size: 24, font })
  const field = doc.getForm().createTextField('name')
  field.setText('Karim')
  field.addToPage(doc.getPage(0), { x: 50, y: 100, width: 200, height: 24 })
  return asFile(await doc.save(), 'letter.pdf')
}

/** What a reader that is not ours sees, given this password. */
async function readWith(blob: Blob, password?: string) {
  const doc = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()), password, isEvalSupported: false }).promise
  const words: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    words.push(items.map((item) => ('str' in item ? item.str : '')).join(''))
  }
  const { info } = (await doc.getMetadata()) as unknown as { info: Record<string, string> }
  const fields = await doc.getFieldObjects()
  return { words, title: info.Title, author: info.Author, field: (fields?.name as { value?: string }[] | undefined)?.map((f) => f.value).find(Boolean), limits: await doc.getPermissions() }
}
const whole = { words: ['Leaf 1', 'Leaf 2', 'Leaf 3'], title: 'Result sheet', author: 'Rahima', field: 'Karim' }

describe('adding a password', () => {
  it('locks the file with AES-256, and the password opens all of it', async () => {
    const locked = await addPassword(await letter(), 'open sesame')
    await expect(readWith(locked)).rejects.toMatchObject({ name: 'PasswordException' })
    await expect(readWith(locked, 'Open sesame')).rejects.toMatchObject({ name: 'PasswordException' })
    expect(await readWith(locked, 'open sesame')).toMatchObject(whole)
    const raw = Buffer.from(await locked.arrayBuffer()).toString('latin1')
    expect(raw).toMatch(/\/AESV3/)
    expect(raw).not.toMatch(/Rahima|Result sheet/)
    if (process.env.KITS_LOOK) {
      mkdirSync(process.env.KITS_LOOK, { recursive: true })
      writeFileSync(`${process.env.KITS_LOOK}/locked.pdf`, Buffer.from(raw, 'latin1'))
      writeFileSync(`${process.env.KITS_LOOK}/unlocked.pdf`, Buffer.from(await (await removePassword(asFile(locked), 'open sesame')).arrayBuffer()))
    }
  })

  it('takes a Bangla password, however the letters were typed', async () => {
    const [one, two] = ['\u09DF', '\u09AF\u09BC'].map((y) => `পরিচ${y} ১২`)
    expect(one).not.toBe(two)
    const locked = await addPassword(await letter(), one)
    expect(await readWith(await removePassword(asFile(locked), two))).toMatchObject(whole)
    expect(await readWith(await removePassword(asFile(locked), one))).toMatchObject(whole)
  })

  it('refuses a password longer than a PDF can keep', async () => {
    expect(passwordFits('a'.repeat(127))).toBe(true)
    expect(passwordFits('ক'.repeat(43))).toBe(false)
    await expect(addPassword(await letter(), 'a'.repeat(128))).rejects.toMatchObject({ said: ['passwordLong'] })
  })

  it('explains why an archive PDF cannot have one', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    const xml = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description></rdf:RDF></x:xmpmeta>'
    const stream = doc.context.stream(xml, { Type: 'Metadata', Subtype: 'XML' })
    doc.catalog.set(doc.context.obj('Metadata') as never, doc.context.register(stream))
    await expect(addPassword(asFile(await doc.save(), 'archive.pdf'), 'abcdefgh')).rejects.toMatchObject({ said: ['archivePdf', 'archive.pdf'] })
  })
})

describe('removing a password', () => {
  it('gives back the same file, title and form included, which every tool can open', async () => {
    const locked = asFile(await addPassword(await letter(), 'open sesame'))
    await expect(openPdf(locked)).rejects.toMatchObject({ limits: false })
    const free = await removePassword(locked, 'open sesame')
    expect(await readWith(free)).toMatchObject({ ...whole, limits: null })
    expect((await openPdf(asFile(free))).numPages).toBe(3)
  })

  it('says no to a wrong or empty password', async () => {
    const locked = asFile(await addPassword(await letter(), 'open sesame'))
    for (const wrong of ['', 'sesame', 'OPEN SESAME']) await expect(removePassword(locked, wrong)).rejects.toMatchObject({ said: ['passwordWrong'] })
  })

  it('lifts limits only for someone who knows the password behind them', async () => {
    const doc = await Fork.load(new Uint8Array(await (await letter()).arrayBuffer()))
    doc.encrypt({ userPassword: '', ownerPassword: 'owner', permissions: { printing: false } })
    const limited = asFile(await doc.save())
    await expect(openPdf(limited)).rejects.toMatchObject({ limits: true })
    await expect(removePassword(limited, 'guess')).rejects.toMatchObject({ said: ['passwordWrong'] })
    expect((await readWith(await removePassword(limited, 'owner'))).limits).toBeNull()
  })

  it.each(['RC4-40', 'RC4-128', 'AES-128'])('opens files locked the older way, %s', async (way) => {
    const { readFile } = await import('node:fs/promises')
    const old = asFile(new Uint8Array(await readFile(new URL(`./files/locked-${way}.pdf`, import.meta.url))))
    for (const known of ['abc', 'own']) expect((await readWith(await removePassword(old, known))).words.map((words) => words.slice(0, 6))).toEqual(['Leaf 1', 'Leaf 2', 'Leaf 3'])
    await expect(removePassword(old, 'nope')).rejects.toMatchObject({ said: ['passwordWrong'] })
  })
})
