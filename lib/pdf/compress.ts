import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFContext,
} from 'pdf-lib'
import { deflate, inflate } from 'pako'
import { readChannels, stripJpeg } from '@/lib/image/jpeg'
import { filterRows, unfilter } from '@/lib/image/png'
import { crc32 } from '@/lib/zip'

/** exact: nothing visible changes. clear: pictures re-saved at print quality. small: screen quality. */
export type PdfLevel = 'exact' | 'clear' | 'small' | { target: number }

export type PdfResult = {
  bytes: Uint8Array
  /** Pictures that were saved again at lower detail. */
  pictures: number
  signed: boolean
  /** Only set when a size limit was asked for. */
  reached: boolean | null
}

export type RawPicture = { data: Uint8Array; channels: 1 | 3 }
export type Picture = { jpeg: Uint8Array } | { raw: RawPicture }

/** Saves a picture as JPEG, no longer than `edge` on its long side. Tests pass their own. */
export type PictureEncoder = (
  picture: Picture,
  width: number,
  height: number,
  edge: number,
  quality: number
) => Promise<{ jpeg: Uint8Array; width: number; height: number } | null>

type Rung = { dpi: number; quality: number }

const CLEAR: Rung = { dpi: 200, quality: 0.82 }
const SMALL: Rung = { dpi: 130, quality: 0.65 }
const LADDER: Rung[] = [
  { dpi: 220, quality: 0.85 },
  { dpi: 170, quality: 0.75 },
  { dpi: 130, quality: 0.65 },
  { dpi: 110, quality: 0.5 },
  { dpi: 90, quality: 0.4 },
  { dpi: 72, quality: 0.3 },
]

const N = (text: string) => PDFName.of(text)

export async function compressPdf(
  original: Uint8Array,
  level: PdfLevel,
  encode: PictureEncoder,
  onProgress: (fraction: number) => void = () => {}
): Promise<PdfResult> {
  const doc = await PDFDocument.load(original, { updateMetadata: false })
  const signed = isSigned(doc)
  const target = typeof level === 'object' ? level.target : null
  const giveBack = (reached: boolean | null): PdfResult => ({ bytes: original, pictures: 0, signed, reached })
  if (target !== null && original.length <= target) return giveBack(true)

  const found = level === 'exact' ? [] : findPictures(doc)
  tidy(doc, level !== 'exact')
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) doc.context.assign(ref, pack(object, doc.context))
  }
  mergeDuplicates(doc)
  dropUnused(doc)
  onProgress(0.15)
  // Anything dropped as a duplicate or unused no longer needs work.
  const pictures = found.filter((p) => doc.context.lookup(p.ref) instanceof PDFRawStream)

  const save = () => doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false })

  const apply = async (rung: Rung, from: number, to: number) => {
    let changed = 0
    for (let i = 0; i < pictures.length; i++) {
      const p = pictures[i]
      const best = p.packed
      const edge = Math.max(64, Math.round((p.pageEdge / 72) * rung.dpi))
      const made = await encode(p.source(), p.width, p.height, edge, rung.quality).catch(() => null)
      // A small win is not worth saving the picture a second time.
      if (made && made.jpeg.length < best.getContentsSize() * 0.9) {
        doc.context.assign(p.ref, jpegStream(doc.context, best.dict, made, p.channels))
        changed++
      } else {
        doc.context.assign(p.ref, best)
      }
      onProgress(from + ((to - from) * (i + 1)) / pictures.length)
    }
    return changed
  }
  for (const p of pictures) p.packed = doc.context.lookup(p.ref) as PDFRawStream

  if (target === null) {
    const changed = level === 'exact' ? 0 : await apply(level === 'clear' ? CLEAR : SMALL, 0.15, 0.95)
    const bytes = await save()
    return bytes.length < original.length ? { bytes, pictures: changed, signed, reached: null } : giveBack(null)
  }

  let best: PdfResult | null = null
  const plain = await save()
  if (plain.length < original.length) best = { bytes: plain, pictures: 0, signed, reached: plain.length <= target }
  if (!best?.reached && pictures.length) {
    for (let r = 0; r < LADDER.length; r++) {
      const share = 0.8 / LADDER.length
      const changed = await apply(LADDER[r], 0.15 + share * r, 0.15 + share * (r + 1))
      const bytes = await save()
      if (bytes.length < (best?.bytes.length ?? original.length)) {
        best = { bytes, pictures: changed, signed, reached: bytes.length <= target }
      }
      if (best?.reached) break
    }
  }
  return best ?? giveBack(false)
}

function isSigned(doc: PDFDocument): boolean {
  return doc.context
    .enumerateIndirectObjects()
    .some(([, o]) => o instanceof PDFDict && o.has(N('ByteRange')) && o.has(N('Contents')))
}

/* ---------- Pictures ---------- */

type FoundPicture = {
  ref: PDFRef
  width: number
  height: number
  channels: 1 | 3
  /** Long side, in points, of the biggest page that shows it. */
  pageEdge: number
  packed: PDFRawStream
  source: () => Picture
}

function findPictures(doc: PDFDocument): FoundPicture[] {
  const { context } = doc
  const masks = new Set<string>()
  const images: [PDFRef, PDFRawStream][] = []
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(N('Subtype')) !== N('Image')) continue
    images.push([ref, object])
    for (const key of ['SMask', 'Mask']) {
      const mask = object.dict.get(N(key))
      if (mask instanceof PDFRef) masks.add(mask.toString())
    }
  }
  if (!images.length) return []
  const edges = pageEdges(doc)
  const found: FoundPicture[] = []
  for (const [ref, stream] of images) {
    if (masks.has(ref.toString())) continue
    const picture = readPicture(ref, stream, edges.byImage.get(ref.toString()) ?? edges.largest)
    if (picture) found.push(picture)
  }
  return found
}

function pageEdges(doc: PDFDocument) {
  const byImage = new Map<string, number>()
  let largest = 0
  for (const page of doc.getPages()) {
    const unit = page.node.lookup(N('UserUnit'))
    const edge = Math.max(page.getWidth(), page.getHeight()) * (unit instanceof PDFNumber ? unit.asNumber() : 1)
    largest = Math.max(largest, edge)
    const seen = new Set<string>()
    const visit = (resources: PDFObject | undefined) => {
      const objects = resources instanceof PDFDict ? resources.lookup(N('XObject')) : undefined
      if (!(objects instanceof PDFDict)) return
      for (const value of objects.values()) {
        const key = value.toString()
        if (!(value instanceof PDFRef) || seen.has(key)) continue
        seen.add(key)
        const stream = doc.context.lookup(value)
        if (!(stream instanceof PDFStream)) continue
        if (stream.dict.lookup(N('Subtype')) === N('Image')) byImage.set(key, Math.max(edge, byImage.get(key) ?? 0))
        else visit(stream.dict.lookup(N('Resources')))
      }
    }
    visit(page.node.Resources())
  }
  return { byImage, largest }
}

const number = (dict: PDFDict, key: string, fallback = 0) => {
  const value = dict.lookup(N(key))
  return value instanceof PDFNumber ? value.asNumber() : fallback
}

function filtersOf(dict: PDFDict): string[] {
  const filter = dict.lookup(N('Filter'))
  if (filter instanceof PDFName) return [filter.decodeText()]
  if (filter instanceof PDFArray) return filter.asArray().map((f) => (f instanceof PDFName ? f.decodeText() : '?'))
  return []
}

function parmsOf(dict: PDFDict, index = 0): PDFDict | null {
  const parms = dict.lookup(N('DecodeParms'))
  if (parms instanceof PDFDict) return index === 0 ? parms : null
  if (parms instanceof PDFArray) {
    const at = index < parms.size() ? parms.lookup(index) : undefined
    return at instanceof PDFDict ? at : null
  }
  return null
}

/** How many colour channels, or null for colour types that JPEG would spoil. */
function channelsOf(dict: PDFDict): 1 | 3 | null {
  const space = dict.lookup(N('ColorSpace'))
  if (space === N('DeviceGray')) return 1
  if (space === N('DeviceRGB')) return 3
  if (space instanceof PDFArray) {
    const kind = space.lookup(0)
    if (kind === N('CalGray')) return 1
    if (kind === N('CalRGB')) return 3
    const profile = kind === N('ICCBased') ? space.lookup(1) : undefined
    if (profile instanceof PDFStream) {
      const count = number(profile.dict, 'N')
      if (count === 1 || count === 3) return count
    }
  }
  return null
}

function readPicture(ref: PDFRef, stream: PDFRawStream, pageEdge: number): FoundPicture | null {
  const { dict } = stream
  const width = number(dict, 'Width')
  const height = number(dict, 'Height')
  if (width * height < 64 * 64 || width * height > 100_000_000) return null
  if (String(dict.lookup(N('ImageMask'))) === 'true') return null
  if (dict.lookup(N('Mask')) instanceof PDFArray || dict.has(N('Decode'))) return null
  const soft = dict.lookup(N('SMask'))
  if (soft instanceof PDFStream && soft.dict.has(N('Matte'))) return null
  const channels = channelsOf(dict)
  if (!channels) return null

  const filters = filtersOf(dict)
  const last = filters[filters.length - 1]
  const base = { ref, width, height, channels, pageEdge, packed: stream }
  if (last === 'DCTDecode' && (filters.length === 1 || (filters.length === 2 && filters[0] === 'FlateDecode'))) {
    if (parmsOf(dict, filters.length - 1)?.has(N('ColorTransform'))) return null
    const jpeg = filters.length === 2 ? inflate(stream.contents) : stream.contents
    if (readChannels(jpeg) !== channels) return null
    return { ...base, source: () => ({ jpeg: stripJpeg(jpeg, true) }) }
  }
  if ((filters.length === 0 || (filters.length === 1 && last === 'FlateDecode')) && number(dict, 'BitsPerComponent') === 8) {
    const parms = parmsOf(dict)
    const predictor = parms ? number(parms, 'Predictor', 1) : 1
    if (predictor !== 1 && predictor < 10) return null
    const rowBytes = width * channels
    return {
      ...base,
      source: () => {
        let data = filters.length ? inflate(stream.contents) : stream.contents
        if (predictor >= 10) data = unfilter(data, rowBytes, height, channels)
        if (data.length < rowBytes * height) throw new Error('Picture data is cut short')
        return { raw: { data, channels } }
      },
    }
  }
  return null
}

function jpegStream(context: PDFContext, from: PDFDict, made: { jpeg: Uint8Array; width: number; height: number }, channels: 1 | 3) {
  const dict = from.clone(context)
  dict.set(N('Filter'), N('DCTDecode'))
  dict.delete(N('DecodeParms'))
  dict.set(N('BitsPerComponent'), PDFNumber.of(8))
  dict.set(N('Width'), PDFNumber.of(made.width))
  dict.set(N('Height'), PDFNumber.of(made.height))
  dict.set(N('Length'), PDFNumber.of(made.jpeg.length))
  // Browsers always write three channels, so a grey picture needs a matching colour type.
  if (channels === 1) dict.set(N('ColorSpace'), N('DeviceRGB'))
  return PDFRawStream.of(dict, made.jpeg)
}

/* ---------- Packing that changes nothing you can see ---------- */

function tidy(doc: PDFDocument, dropPrivateData: boolean) {
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : null
    if (!dict) continue
    if (dict.lookup(N('Type')) === N('Page')) dict.delete(N('Thumb'))
    // Editing data that Illustrator and similar apps hide inside the file.
    if (dropPrivateData && dict.has(N('PieceInfo'))) dict.delete(N('PieceInfo'))
  }
}

const ASCII = new Set(['ASCII85Decode', 'ASCIIHexDecode', 'A85', 'AHx'])

function pack(stream: PDFRawStream, context: PDFContext): PDFRawStream {
  const { dict } = stream
  const type = dict.lookup(N('Type'))
  if (type === N('XRef') || type === N('ObjStm') || type === N('Metadata') || dict.has(N('F'))) return stream
  let contents = stream.contents
  let filters = filtersOf(dict)
  let changed: PDFDict | null = null
  const edit = () => (changed ??= dict.clone(context))

  // Text-encoded data is a quarter bigger than it needs to be. Undo that first.
  if (ASCII.has(filters[0]) || (filters.length === 1 && filters[0] === 'LZWDecode' && !parmsOf(dict))) {
    try {
      const only = context.obj({ Filter: filters[0] })
      contents = decodePDFRawStream(PDFRawStream.of(only, contents)).decode()
    } catch {
      return stream
    }
    const parms = dict.lookup(N('DecodeParms'))
    const copy = edit()
    filters = filters.slice(1)
    if (filters.length) copy.set(N('Filter'), context.obj(filters.map(N)))
    else copy.delete(N('Filter'))
    if (parms instanceof PDFArray && parms.size() > 1) copy.set(N('DecodeParms'), context.obj(parms.asArray().slice(1)))
    else copy.delete(N('DecodeParms'))
  }

  if (filters.length === 1 && filters[0] === 'DCTDecode') {
    contents = stripJpeg(contents, true)
  } else if (filters.length === 0 || (filters.length === 1 && filters[0] === 'FlateDecode')) {
    try {
      const plain = filters.length ? inflate(contents) : contents
      // pako returns nothing instead of throwing when the data is cut short.
      if (plain && (plain.length || !contents.length)) {
        const again = deflate(plain, { level: 9 })
        if (again.length < contents.length) {
          contents = again
          if (!filters.length) edit().set(N('Filter'), N('FlateDecode'))
        }
        const rows = predictRows(dict, plain)
        if (rows && rows.data.length < contents.length) {
          contents = rows.data
          edit().set(N('Filter'), N('FlateDecode'))
          edit().set(N('DecodeParms'), context.obj(rows.parms))
        }
      }
    } catch {
      return stream
    }
  }
  const final = changed as PDFDict | null
  if (!final && contents.length >= stream.contents.length) return stream
  const out = final ?? dict.clone(context)
  out.set(N('Length'), PDFNumber.of(contents.length))
  return PDFRawStream.of(out, contents)
}

/** Raw pictures pack much better when each row is stored as the change from the last, as PNG does. */
function predictRows(dict: PDFDict, plain: Uint8Array) {
  if (dict.lookup(N('Subtype')) !== N('Image') || number(dict, 'BitsPerComponent') !== 8 || parmsOf(dict)) return null
  const colors = channelsOf(dict)
  const columns = number(dict, 'Width')
  const rows = number(dict, 'Height')
  if (!colors || columns * rows < 1024 || plain.length < columns * rows * colors) return null
  const data = deflate(filterRows(plain.subarray(0, columns * rows * colors), columns * colors, rows, colors, true), { level: 9 })
  return { data, parms: { Predictor: 15, Colors: colors, BitsPerComponent: 8, Columns: columns } }
}

/** Merged files often hold the same font or logo many times. Keep one of each. */
function mergeDuplicates(doc: PDFDocument) {
  const { context } = doc
  const SHARED = new Set(['Font', 'FontDescriptor', 'ExtGState', 'Encoding'].map(N))
  for (let pass = 0; pass < 5; pass++) {
    const first = new Map<string, [PDFRef, PDFObject]>()
    const swap = new Map<string, PDFRef>()
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      let key: string
      if (object instanceof PDFRawStream) {
        key = `${object.contents.length}:${crc32(object.contents)}:${object.dict.toString()}`
      } else if (object instanceof PDFDict && SHARED.has(object.lookup(N('Type')) as PDFName)) {
        key = object.toString()
      } else continue
      const match = first.get(key)
      if (!match) first.set(key, [ref, object])
      else if (sameContents(match[1], object)) swap.set(ref.toString(), match[0])
    }
    if (!swap.size) return
    const fix = (value: PDFObject): PDFObject => (value instanceof PDFRef ? swap.get(value.toString()) ?? value : value)
    const walk = (value: PDFObject) => {
      if (value instanceof PDFStream) walk(value.dict)
      else if (value instanceof PDFDict) {
        for (const [key, child] of value.entries()) {
          const next = fix(child)
          if (next !== child) value.set(key, next)
          else walk(child)
        }
      } else if (value instanceof PDFArray) {
        for (let i = 0; i < value.size(); i++) {
          const child = value.get(i)
          const next = fix(child)
          if (next !== child) value.set(i, next)
          else walk(child)
        }
      }
    }
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (swap.has(ref.toString())) context.delete(ref)
      else walk(object)
    }
  }
}

function sameContents(a: PDFObject, b: PDFObject): boolean {
  if (!(a instanceof PDFRawStream) || !(b instanceof PDFRawStream)) return true
  return a.contents.length === b.contents.length && a.contents.every((byte, i) => byte === b.contents[i])
}

/** Delete objects nothing points at, such as pages an earlier app only hid. */
function dropUnused(doc: PDFDocument) {
  const { context } = doc
  const kept = new Set<string>()
  const queue: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info]
  while (queue.length) {
    const value = queue.pop()
    if (value instanceof PDFRef) {
      const key = value.toString()
      if (kept.has(key)) continue
      kept.add(key)
      queue.push(context.lookup(value))
    } else if (value instanceof PDFStream) queue.push(value.dict)
    else if (value instanceof PDFDict) for (const child of value.values()) queue.push(child)
    else if (value instanceof PDFArray) for (const child of value.asArray()) queue.push(child)
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!kept.has(ref.toString())) context.delete(ref)
}
