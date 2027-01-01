import { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString, type PDFRef } from 'pdf-lib'
import type { FontKey } from './fonts'
import type { Formula } from './math'
import type { Atom, Type } from './text'
import type { Font } from './ttf'

/** Writes pages straight as PDF drawing commands. Measures run down from the top left corner of the page, in points. */

export type Color = readonly [number, number, number]
export type Ink = { color: Color; slant?: boolean; squeeze?: number }

const n = (value: number) => String(Math.round(value * 1000) / 1000)
const hex = (value: number) => value.toString(16).padStart(4, '0')
const utf16 = (text: string) => Array.from({ length: text.length }, (_, i) => hex(text.charCodeAt(i))).join('')

/** The glyphs that were used, by font, each with the text it stands for. */
export type Used = Map<FontKey, Map<number, number[]>>

export class Sheet {
  private out: string[] = []
  private color = ''
  links: { x: number; y: number; w: number; h: number; to: string }[] = []
  spots: { id: string; x: number; y: number }[] = []

  constructor(
    readonly width: number,
    readonly height: number,
    private used: Used
  ) {}

  private paint(color: Color) {
    const next = color.map((c) => n(c / 255)).join(' ')
    if (next === this.color) return
    this.color = next
    this.out.push(`${next} rg`)
  }

  fill(x: number, y: number, w: number, h: number, color: Color) {
    this.paint(color)
    this.out.push(`${n(x)} ${n(this.height - y - h)} ${n(w)} ${n(h)} re f`)
  }

  /** Draws atoms from x on, standing on the line at y. */
  text(atoms: Atom[], x: number, y: number, size: number, { color, slant, squeeze = 1 }: Ink) {
    if (!atoms.length) return
    this.paint(color)
    const up = this.height - y
    const matrix = (at: number, rise = 0) => `${n(squeeze)} 0 ${slant ? '.2' : '0'} 1 ${n(at)} ${n(up + rise)} Tm`
    const scale = (size / 1000) * squeeze
    this.out.push('BT')
    let font = ''
    let pen = NaN
    let run = ''
    const flush = () => {
      if (run) this.out.push(`<${run}> Tj`)
      run = ''
    }
    for (const atom of atoms) {
      if (atom.font !== font) {
        flush()
        font = atom.font
        this.out.push(`/${font} ${n(size)} Tf`)
      }
      let used = this.used.get(atom.font)
      if (!used) this.used.set(atom.font, (used = new Map()))
      for (const { id, codes } of atom.glyphs) if (!used.has(id)) used.set(id, codes)
      if (atom.whole) {
        flush()
        this.out.push(`/Span <</ActualText <feff${utf16(atom.text)}>>> BDC`)
        for (const glyph of atom.glyphs) this.out.push(`${matrix(x + glyph.x * scale, (glyph.y * size) / 1000)} <${hex(glyph.id)}> Tj`)
        this.out.push('EMC')
        pen = NaN
      } else {
        if (pen !== x) {
          flush()
          this.out.push(matrix(x))
          pen = x
        }
        run += hex(atom.glyphs[0].id)
        pen += atom.width * scale
      }
      x += atom.width * scale
      if (atom.loose) pen = NaN
    }
    flush()
    this.out.push('ET')
  }

  /** Something printed that isn't part of the text, so copying passes over it. */
  aside(draw: () => void) {
    this.out.push('/Span <</ActualText <feff>>> BDC')
    draw()
    this.out.push('EMC')
  }

  formula({ signs, bars }: Formula, x: number, y: number, size: number, color: Color) {
    this.paint(color)
    const s = size / 1000
    this.out.push(`q ${s.toFixed(6)} 0 0 ${s.toFixed(6)} ${n(x)} ${n(this.height - y)} cm`)
    for (const { d, m, clip } of signs) {
      this.out.push('q')
      if (clip) this.out.push(`${n(clip.x)} ${n(clip.y)} ${n(clip.w)} ${n(clip.h)} re W n`)
      this.out.push(`${m.map(n).join(' ')} cm`, outline(d), 'f Q')
    }
    for (const bar of bars) this.out.push(`${n(bar.x)} ${n(bar.y)} ${n(bar.w)} ${n(bar.h)} re f`)
    this.out.push('Q')
  }

  content() {
    return this.out.join('\n')
  }
}

const shapes = new Map<string, string>()

/** An SVG outline as PDF commands. Only the absolute commands that the formulas use. */
function outline(d: string): string {
  const done = shapes.get(d)
  if (done) return done
  const out: string[] = []
  let [x, y, cx, cy] = [0, 0, 0, 0]
  let last = ''
  const curve = (qx: number, qy: number, tx: number, ty: number) => {
    out.push(`${n(x + (2 * (qx - x)) / 3)} ${n(y + (2 * (qy - y)) / 3)} ${n(tx + (2 * (qx - tx)) / 3)} ${n(ty + (2 * (qy - ty)) / 3)} ${n(tx)} ${n(ty)} c`)
    ;[x, y, cx, cy] = [tx, ty, qx, qy]
  }
  for (const [, command, list] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const v = (list.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const step = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, Z: 0 }[command]
    if (step === undefined) throw new Error(`Unknown outline command ${command}`)
    if (command === 'Z') out.push('h')
    for (let i = 0; step && i + step <= v.length; i += step) {
      if (command === 'Q') curve(v[i], v[i + 1], v[i + 2], v[i + 3])
      else if (command === 'T') curve(last === 'Q' || last === 'T' ? 2 * x - cx : x, last === 'Q' || last === 'T' ? 2 * y - cy : y, v[i], v[i + 1])
      else if (command === 'C') {
        out.push(`${v.slice(i, i + 6).map(n).join(' ')} c`)
        ;[x, y] = [v[i + 4], v[i + 5]]
      } else {
        x = command === 'V' ? x : v[i]
        y = command === 'H' ? y : command === 'V' ? v[i] : v[i + 1]
        out.push(`${n(x)} ${n(y)} ${command === 'M' && i === 0 ? 'm' : 'l'}`)
      }
      last = command
    }
    last = command
  }
  const made = out.join('\n')
  shapes.set(d, made)
  return made
}

/** What each glyph number means, so that text can be copied and searched. */
function unicodeMap(used: Map<number, number[]>): string {
  const lines = [...used].filter(([, codes]) => codes.length).map(([id, codes]) => `<${hex(id)}> <${utf16(String.fromCodePoint(...codes))}>`)
  const blocks: string[] = []
  for (let i = 0; i < lines.length; i += 100) {
    const part = lines.slice(i, i + 100)
    blocks.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`)
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`
}

function embed(pdf: PDFDocument, font: Font, used: Map<number, number[]>, at: number): PDFRef {
  const { context } = pdf
  const scale = (value: number) => Math.round((value * 1000) / font.unitsPerEm)
  // Six letters in front of the name say that the font holds only some of its glyphs.
  const name = `${String.fromCharCode(65 + at).repeat(6)}+${font.name}`
  const ids = [...used.keys()].sort((a, b) => a - b)
  const file = context.register(context.flateStream(font.subset(ids)))
  const descriptor = context.register(
    context.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: font.box.map(scale), ItalicAngle: font.italic, Ascent: scale(font.ascent), Descent: scale(font.descent), CapHeight: 729, StemV: /Bold/.test(font.name) ? 140 : 80, FontFile2: file })
  )
  const inner = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: name,
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
      FontDescriptor: descriptor,
      CIDToGIDMap: 'Identity',
      DW: 0,
      W: ids.flatMap((id) => [id, [Math.round(font.width(id) * 100) / 100]]),
    })
  )
  return context.register(
    context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [inner], ToUnicode: context.register(context.flateStream(unicodeMap(used))) })
  )
}

export type Bookmark = { title: string; id: string; items: Bookmark[] }

export async function writePdf(sheets: Sheet[], type: Type, used: Used, title: string, author: string, bookmarks: Bookmark[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const { context } = pdf
  pdf.setTitle(title, { showInWindowTitleBar: true })
  if (author) pdf.setAuthor(author)
  pdf.setCreator('CSKits')
  pdf.setProducer('CSKits')
  const fonts = context.register(context.obj(Object.fromEntries([...used].map(([key, glyphs], i) => [key, embed(pdf, type.fonts[key]!, glyphs, i)]))))
  const pages = sheets.map((sheet) => {
    const page = pdf.addPage([sheet.width, sheet.height])
    page.node.set(PDFName.of('Resources'), context.obj({ Font: fonts }))
    page.node.set(PDFName.of('Contents'), context.register(context.flateStream(sheet.content())))
    return page
  })

  const places = new Map<string, ReturnType<typeof context.obj>>()
  sheets.forEach((sheet, i) =>
    sheet.spots.forEach(({ id, x, y }) => places.set(id, context.obj([pages[i].ref, 'XYZ', Math.max(0, x - 6), sheet.height - y + 4, 0])))
  )
  sheets.forEach((sheet, i) => {
    const links = sheet.links.flatMap(({ x, y, w, h, to }) => {
      const Dest = places.get(to)
      const Rect = [x, sheet.height - y - h, x + w, sheet.height - y]
      return Dest ? [context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect, Border: [0, 0, 0], Dest }))] : []
    })
    if (links.length) pages[i].node.set(PDFName.of('Annots'), context.obj(links))
  })

  const outlineOf = (items: Bookmark[], parent: PDFRef): { First: PDFRef; Last: PDFRef } => {
    const refs = items.map(() => context.nextRef())
    items.forEach((item, i) => {
      const entry = context.obj({ Title: PDFHexString.fromText(item.title), Parent: parent, Dest: places.get(item.id) })
      if (i) entry.set(PDFName.of('Prev'), refs[i - 1])
      if (i < refs.length - 1) entry.set(PDFName.of('Next'), refs[i + 1])
      if (item.items.length) {
        const { First, Last } = outlineOf(item.items, refs[i])
        entry.set(PDFName.of('First'), First)
        entry.set(PDFName.of('Last'), Last)
        // Below zero means folded.
        entry.set(PDFName.of('Count'), PDFNumber.of(-item.items.length))
      }
      context.assign(refs[i], entry)
    })
    return { First: refs[0], Last: refs[refs.length - 1] }
  }
  if (bookmarks.length) {
    const ref = context.nextRef()
    context.assign(ref, context.obj({ Type: 'Outlines', ...outlineOf(bookmarks, ref), Count: bookmarks.length }))
    pdf.catalog.set(PDFName.of('Outlines'), ref)
  }
  return pdf.save({ useObjectStreams: true, updateFieldAppearances: false })
}
