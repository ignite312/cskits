/** Just enough of the TrueType format to measure text and to put only the letters that are used into a PDF. */

export class Font {
  private tables = new Map<string, Uint8Array>()
  private chars = new Map<number, number>()
  private advances: Uint16Array
  private offsets: Uint32Array
  readonly unitsPerEm: number
  readonly box: number[]
  readonly ascent: number
  readonly descent: number

  constructor(
    readonly name: string,
    bytes: Uint8Array,
    readonly italic = 0
  ) {
    const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const count = file.getUint16(4)
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 16
      const tag = String.fromCharCode(...bytes.subarray(at, at + 4))
      this.tables.set(tag, bytes.subarray(file.getUint32(at + 8), file.getUint32(at + 8) + file.getUint32(at + 12)))
    }
    const head = this.view('head')
    this.unitsPerEm = head.getUint16(18)
    this.box = [36, 38, 40, 42].map((at) => head.getInt16(at))
    const hhea = this.view('hhea')
    this.ascent = hhea.getInt16(4)
    this.descent = hhea.getInt16(6)

    const glyphs = this.view('maxp').getUint16(4)
    const hmtx = this.view('hmtx')
    const measured = hhea.getUint16(34)
    this.advances = Uint16Array.from({ length: glyphs }, (_, i) => hmtx.getUint16(Math.min(i, measured - 1) * 4))
    const loca = this.view('loca')
    const long = head.getInt16(50) === 1
    this.offsets = Uint32Array.from({ length: glyphs + 1 }, (_, i) => (long ? loca.getUint32(i * 4) : loca.getUint16(i * 2) * 2))
    this.readChars()
  }

  private view(tag: string): DataView {
    const table = this.tables.get(tag)!
    return new DataView(table.buffer, table.byteOffset, table.byteLength)
  }

  private readChars() {
    const cmap = this.view('cmap')
    for (let i = 0; i < cmap.getUint16(2); i++) {
      const at = cmap.getUint32(4 + i * 8 + 4)
      const format = cmap.getUint16(at)
      if (format === 12) {
        for (let g = 0; g < cmap.getUint32(at + 12); g++) {
          const from = cmap.getUint32(at + 16 + g * 12)
          const to = cmap.getUint32(at + 20 + g * 12)
          for (let c = from; c <= to; c++) this.chars.set(c, cmap.getUint32(at + 24 + g * 12) + c - from)
        }
      } else if (format === 4) {
        const segments = cmap.getUint16(at + 6) / 2
        for (let s = 0; s < segments; s++) {
          const to = cmap.getUint16(at + 14 + s * 2)
          const from = cmap.getUint16(at + 16 + (segments + s) * 2)
          const delta = cmap.getInt16(at + 16 + (segments * 2 + s) * 2)
          const place = at + 16 + (segments * 3 + s) * 2
          const range = cmap.getUint16(place)
          for (let c = from; c <= to && c < 0xffff; c++) {
            const glyph = range ? cmap.getUint16(place + range + (c - from) * 2) : c
            if (glyph || !range) this.chars.set(c, (glyph + delta) & 0xffff)
          }
        }
      }
    }
  }

  /** The glyph for a character, or 0 when this font doesn't have it. */
  glyph(code: number): number {
    return this.chars.get(code) ?? 0
  }

  /** In thousandths of the text size. */
  width(glyph: number): number {
    return (this.advances[glyph] * 1000) / this.unitsPerEm
  }

  /** The same font with every unused glyph emptied. Numbers stay as they are, so nothing else has to change. */
  subset(used: Iterable<number>): Uint8Array {
    const glyf = this.tables.get('glyf')!
    const view = this.view('glyf')
    const keep = new Set([0, ...used])
    // Letters with accents are often built from other glyphs, which have to come along.
    for (const glyph of keep) {
      let at = this.offsets[glyph]
      if (this.offsets[glyph + 1] === at || view.getInt16(at) >= 0) continue
      at += 10
      for (;;) {
        const flags = view.getUint16(at)
        keep.add(view.getUint16(at + 2))
        at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0)
        if (!(flags & 0x20)) break
      }
    }
    const count = this.advances.length
    const loca = new DataView(new ArrayBuffer((count + 1) * 4))
    const parts: Uint8Array[] = []
    let size = 0
    for (let g = 0; g < count; g++) {
      loca.setUint32(g * 4, size)
      if (!keep.has(g)) continue
      const part = glyf.subarray(this.offsets[g], this.offsets[g + 1])
      parts.push(part)
      size += part.length + (-part.length & 3)
    }
    loca.setUint32(count * 4, size)
    const shapes = new Uint8Array(size)
    let to = 0
    for (const part of parts) {
      shapes.set(part, to)
      to += part.length + (-part.length & 3)
    }
    const head = this.tables.get('head')!.slice()
    new DataView(head.buffer).setInt16(50, 1)
    new DataView(head.buffer).setUint32(8, 0)
    return pack([
      ['glyf', shapes],
      ['head', head],
      ['hhea', this.tables.get('hhea')!],
      ['hmtx', this.tables.get('hmtx')!],
      ['loca', new Uint8Array(loca.buffer)],
      ['maxp', this.tables.get('maxp')!],
    ])
  }
}

function pack(tables: [string, Uint8Array][]): Uint8Array {
  const start = 12 + tables.length * 16
  const out = new Uint8Array(tables.reduce((sum, [, t]) => sum + t.length + (-t.length & 3), start))
  const view = new DataView(out.buffer)
  const power = Math.floor(Math.log2(tables.length))
  view.setUint32(0, 0x00010000)
  view.setUint16(4, tables.length)
  view.setUint16(6, 16 << power)
  view.setUint16(8, power)
  view.setUint16(10, tables.length * 16 - (16 << power))
  let at = start
  tables.forEach(([tag, table], i) => {
    const entry = 12 + i * 16
    for (let c = 0; c < 4; c++) out[entry + c] = tag.charCodeAt(c)
    out.set(table, at)
    view.setUint32(entry + 4, sum(view, at, table.length))
    view.setUint32(entry + 8, at)
    view.setUint32(entry + 12, table.length)
    at += table.length + (-table.length & 3)
  })
  const head = start + tables.slice(0, tables.findIndex(([tag]) => tag === 'head')).reduce((n, [, t]) => n + t.length + (-t.length & 3), 0)
  view.setUint32(head + 8, (0xb1b0afba - sum(view, 0, out.length)) >>> 0)
  return out
}

function sum(view: DataView, at: number, length: number): number {
  let total = 0
  for (let i = at; i < at + length; i += 4) total = (total + view.getUint32(i)) >>> 0
  return total
}
